#!/usr/bin/env python3
"""Build Politiloggen onboarding geo layers from Geonorge sources.

Inputs (default paths under /tmp/geo-fetch):
  - Politidistrikt GeoJSON (EPSG:25833 UTM33)
  - Kommuner GeoJSON (EPSG:4258 geographic)

Outputs under public/data/:
  - districts.geojson
  - municipalities.geojson
  - district-municipality-map.json
  - geo-attribution.json
  - validation-report.json
"""
from __future__ import annotations

import json
import math
import os
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

from pyproj import Transformer
from shapely.geometry import MultiPolygon, Polygon, mapping, shape
from shapely.ops import transform as shp_transform, unary_union
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "public" / "data"
OUT.mkdir(parents=True, exist_ok=True)

DISTRICTS_SRC = Path(
    os.environ.get(
        "DISTRICTS_SRC",
        "/tmp/geo-fetch/Basisdata_0000_Norge_25833_Politidistrikt_GeoJSON.geojson",
    )
)
KOMMUNER_SRC = Path(
    os.environ.get(
        "KOMMUNER_SRC",
        "/tmp/geo-fetch/kommuner-raw/Basisdata_0000_Norge_4258_Kommuner_GeoJSON.geojson",
    )
)

# Simplify tolerances in degrees (~1 deg lat ≈ 111 km). 0.0008 ≈ 90 m.
DISTRICT_SIMPLIFY = float(os.environ.get("DISTRICT_SIMPLIFY", "0.0009"))
KOMMUNE_SIMPLIFY = float(os.environ.get("KOMMUNE_SIMPLIFY", "0.00045"))
# Ambiguous if top two districts both claim meaningful share of kommune area
AMBIGUOUS_RATIO = 0.15  # second best >= 15% of kommune area → ambiguous
MIN_SHARE = 0.02  # ignore sliver intersections below 2% of kommune area


def load_fc(path: Path) -> dict:
    with path.open(encoding="utf-8-sig") as f:
        return json.load(f)


def to_wgs84_geom(geom_25833):
    transformer = Transformer.from_crs("EPSG:25833", "EPSG:4326", always_xy=True)

    def _project(x, y, z=None):
        lon, lat = transformer.transform(x, y)
        return (lon, lat) if z is None else (lon, lat, z)

    return shp_transform(_project, geom_25833)


def clean_poly(geom):
    if geom is None or geom.is_empty:
        return None
    g = make_valid(geom)
    if g.geom_type == "GeometryCollection":
        polys = [p for p in g.geoms if p.geom_type in ("Polygon", "MultiPolygon") and not p.is_empty]
        if not polys:
            return None
        g = unary_union(polys)
    if g.geom_type == "Polygon":
        g = MultiPolygon([g])
    if g.geom_type != "MultiPolygon":
        return None
    # drop tiny holes/slivers via buffer(0)
    g = make_valid(g.buffer(0))
    if g.geom_type == "Polygon":
        g = MultiPolygon([g])
    if g.is_empty:
        return None
    return g


def simplify_geom(geom, tol: float):
    if geom is None:
        return None
    s = geom.simplify(tol, preserve_topology=True)
    return clean_poly(s) or clean_poly(geom)


def area_approx_km2(geom_wgs84) -> float:
    """Rough geodesic-ish area via equal-area projection EPSG:3035."""
    transformer = Transformer.from_crs("EPSG:4326", "EPSG:3035", always_xy=True)

    def _project(x, y, z=None):
        east, north = transformer.transform(x, y)
        return (east, north) if z is None else (east, north, z)

    projected = shp_transform(_project, geom_wgs84)
    return abs(projected.area) / 1_000_000.0


def kommune_name(props: dict) -> str:
    name = props.get("kommunenavn")
    if name:
        return name
    admin = props.get("administrativenhetnavn") or []
    if isinstance(admin, list):
        nor = [a for a in admin if isinstance(a, dict) and a.get("sprak") == "nor"]
        if nor:
            return nor[0].get("navn") or "Ukjent"
        if admin and isinstance(admin[0], dict):
            return admin[0].get("navn") or "Ukjent"
    return "Ukjent"


def main():
    fetch_date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    print("Loading districts…", DISTRICTS_SRC)
    dist_fc = load_fc(DISTRICTS_SRC)
    print("Loading kommuner…", KOMMUNER_SRC)
    kom_fc = load_fc(KOMMUNER_SRC)

    # Merge district polygons by politidistriktnummer
    by_num: dict[str, list] = defaultdict(list)
    meta_by_num: dict[str, dict] = {}
    for feat in dist_fc["features"]:
        props = feat["properties"]
        num = str(props.get("politidistriktnummer"))
        name = props.get("politidistriktnavn") or f"Distrikt {num}"
        geom = clean_poly(to_wgs84_geom(shape(feat["geometry"])))
        if geom is None:
            continue
        by_num[num].append(geom)
        meta_by_num[num] = {
            "id": num,
            "name": name,
            "label": name if name.endswith("politidistrikt") or "Sysselmester" in name else f"{name}",
        }

    district_features = []
    district_geoms = {}
    for num, geoms in sorted(by_num.items(), key=lambda x: x[0]):
        merged = clean_poly(unary_union(geoms))
        simplified = simplify_geom(merged, DISTRICT_SIMPLIFY)
        if simplified is None:
            print("WARN: empty district", num)
            continue
        district_geoms[num] = simplified
        meta = meta_by_num[num]
        district_features.append(
            {
                "type": "Feature",
                "id": num,
                "properties": {
                    "id": num,
                    "name": meta["name"],
                    "label": meta["name"],
                    "area_km2": round(area_approx_km2(simplified), 1),
                },
                "geometry": mapping(simplified),
            }
        )

    print(f"Districts: {len(district_features)}")
    for f in district_features:
        print(f"  {f['properties']['id']} {f['properties']['name']}")

    # Kommuner polygons only
    kommune_features_raw = []
    for feat in kom_fc["features"]:
        props = feat["properties"]
        if props.get("objtype") != "Kommune":
            continue
        if feat["geometry"]["type"] not in ("Polygon", "MultiPolygon"):
            continue
        knr = str(props.get("kommunenummer")).zfill(4)
        geom = clean_poly(shape(feat["geometry"]))
        if geom is None:
            continue
        kommune_features_raw.append(
            {
                "kommunenummer": knr,
                "name": kommune_name(props),
                "geom": geom,
            }
        )

    print(f"Kommuner polygons: {len(kommune_features_raw)}")

    # Assign by intersection area (equal-area for ranking)
    transformer_3035 = Transformer.from_crs("EPSG:4326", "EPSG:3035", always_xy=True)

    def project_3035(g):
        def _p(x, y, z=None):
            e, n = transformer_3035.transform(x, y)
            return (e, n) if z is None else (e, n, z)

        return shp_transform(_p, g)

    dist_proj = {num: project_3035(g) for num, g in district_geoms.items()}

    assignments = {}
    anomalies = []
    ambiguous = []
    unassigned = []

    for kom in kommune_features_raw:
        knr = kom["kommunenummer"]
        name = kom["name"]
        g = kom["geom"]
        gp = project_3035(g)
        kom_area = abs(gp.area)
        if kom_area <= 0:
            unassigned.append({"kommunenummer": knr, "name": name, "reason": "zero_area"})
            continue

        shares = []
        for num, dg in dist_proj.items():
            if not gp.bounds or not dg.bounds:
                continue
            # bbox reject
            minx, miny, maxx, maxy = gp.bounds
            dx0, dy0, dx1, dy1 = dg.bounds
            if maxx < dx0 or maxy < dy0 or minx > dx1 or miny > dy1:
                continue
            try:
                inter = gp.intersection(dg)
            except Exception:
                inter = gp.buffer(0).intersection(dg.buffer(0))
            a = abs(inter.area) if not inter.is_empty else 0.0
            if a / kom_area >= MIN_SHARE:
                shares.append((num, a / kom_area, a))

        shares.sort(key=lambda x: x[1], reverse=True)
        if not shares:
            unassigned.append({"kommunenummer": knr, "name": name, "reason": "no_intersection"})
            continue

        best_num, best_share, _ = shares[0]
        second_share = shares[1][1] if len(shares) > 1 else 0.0

        record = {
            "kommunenummer": knr,
            "name": name,
            "districtId": best_num,
            "districtName": meta_by_num[best_num]["name"],
            "share": round(best_share, 4),
            "candidates": [
                {
                    "districtId": n,
                    "districtName": meta_by_num[n]["name"],
                    "share": round(s, 4),
                }
                for n, s, _ in shares[:3]
            ],
        }

        if second_share >= AMBIGUOUS_RATIO and best_share < 0.85:
            ambiguous.append(record)
            # Still assign to best, but flag
            record["ambiguous"] = True
        elif best_share < 0.5:
            anomalies.append({**record, "reason": "best_share_below_50pct"})
            record["anomalous"] = True

        assignments[knr] = record

    # Build kommune geojson with districtId
    kommune_out_features = []
    for kom in kommune_features_raw:
        knr = kom["kommunenummer"]
        asg = assignments.get(knr)
        simplified = simplify_geom(kom["geom"], KOMMUNE_SIMPLIFY)
        if simplified is None:
            continue
        props = {
            "id": knr,
            "kommunenummer": knr,
            "name": kom["name"],
            "districtId": asg["districtId"] if asg else None,
            "districtName": asg["districtName"] if asg else None,
        }
        if asg and asg.get("ambiguous"):
            props["ambiguous"] = True
        if asg and asg.get("anomalous"):
            props["anomalous"] = True
        kommune_out_features.append(
            {
                "type": "Feature",
                "id": knr,
                "properties": props,
                "geometry": mapping(simplified),
            }
        )

    # Sort
    kommune_out_features.sort(key=lambda f: f["properties"]["kommunenummer"])
    district_features.sort(key=lambda f: f["properties"]["id"])

    # District → kommuner map
    by_district = defaultdict(list)
    for knr, asg in assignments.items():
        by_district[asg["districtId"]].append(
            {"kommunenummer": knr, "name": asg["name"], "share": asg["share"]}
        )
    for lst in by_district.values():
        lst.sort(key=lambda x: x["name"])

    districts_fc = {
        "type": "FeatureCollection",
        "name": "politidistrikter",
        "features": district_features,
    }
    kommuner_fc = {
        "type": "FeatureCollection",
        "name": "kommuner",
        "features": kommune_out_features,
    }

    mapping_out = {
        "generatedAt": fetch_date,
        "districtCount": len(district_features),
        "municipalityCount": len(kommune_out_features),
        "byDistrict": {
            num: {
                "id": num,
                "name": meta_by_num[num]["name"],
                "municipalities": by_district.get(num, []),
            }
            for num in sorted(district_geoms.keys())
        },
        "byMunicipality": {
            knr: {
                "kommunenummer": knr,
                "name": asg["name"],
                "districtId": asg["districtId"],
                "districtName": asg["districtName"],
                "share": asg["share"],
            }
            for knr, asg in sorted(assignments.items())
        },
    }

    validation = {
        "generatedAt": fetch_date,
        "districtCount": len(district_features),
        "municipalityCount": len(kommune_out_features),
        "assignedCount": len(assignments),
        "unassigned": unassigned,
        "ambiguous": ambiguous,
        "anomalies": anomalies,
        "municipalityCountsByDistrict": {
            num: len(by_district.get(num, [])) for num in sorted(district_geoms.keys())
        },
        "notes": [
            "Assignment uses geometry intersection area in EPSG:3035, not name or fylke.",
            f"Sliver intersections below {MIN_SHARE*100:.0f}% of kommune area are ignored.",
            f"Ambiguous if second-best district covers ≥{AMBIGUOUS_RATIO*100:.0f}% and best <85%.",
            "Svalbard (Sysselmesteren, 62) is included from Geonorge Politidistrikt layer.",
            "Cross-check against Politiet municipality lists is recorded separately when available.",
        ],
    }

    attribution = {
        "fetchDate": fetch_date,
        "crsOutput": "EPSG:4326 (WGS84; source ETRS89/EPSG:4258 treated as equivalent for web maps)",
        "simplification": {
            "districts_degrees": DISTRICT_SIMPLIFY,
            "municipalities_degrees": KOMMUNE_SIMPLIFY,
            "method": "Shapely Douglas-Peucker preserve_topology",
            "note": "Tolerances chosen to keep district/kommune shapes readable at national→regional zoom.",
        },
        "sources": [
            {
                "name": "Politisoner og -distrikter",
                "provider": "Politi- og lensmannsetaten / Kartverket",
                "uuid": "cf2f458c-8648-45cd-b106-d63a72686f95",
                "product": "Basisdata_0000_Norge_25833_Politidistrikt_GeoJSON",
                "sourceCrs": "EPSG:25833",
                "datauttaksdato_sample": "2024-11-15",
                "oppdateringsdato_sample": "2024-11-14",
                "license": "Norsk lisens for offentlige data (NLOD) / Åpne data via Geonorge",
                "attribution": "© Politi- og lensmannsetaten / Kartverket (Geonorge)",
                "catalog": "https://kartkatalog.geonorge.no/metadata/uuid/cf2f458c-8648-45cd-b106-d63a72686f95",
                "wfs": "https://wfs.geonorge.no/skwms1/wfs.politisonerdistrikter?service=WFS&Version=2.0.0&request=GetCapabilities",
            },
            {
                "name": "Administrative enheter kommuner",
                "provider": "Kartverket",
                "uuid": "041f1e6e-bdbc-4091-b48f-8a5990f3cc5b",
                "product": "Basisdata_0000_Norge_4258_Kommuner_GeoJSON",
                "sourceCrs": "EPSG:4258",
                "datauttaksdato_sample": "2025-12-10",
                "license": "Norsk lisens for offentlige data (NLOD) / Åpne data via Geonorge",
                "attribution": "© Kartverket (Geonorge)",
                "catalog": "https://kartkatalog.geonorge.no/metadata/uuid/041f1e6e-bdbc-4091-b48f-8a5990f3cc5b",
                "wfs": "https://wfs.geonorge.no/skwms1/wfs.administrative_enheter?service=WFS&acceptversions=2.0.0&request=GetCapabilities",
            },
        ],
        "basemapAttribution": "© OpenStreetMap © OpenMapTiles © OpenFreeMap",
    }

    def write_json(path: Path, obj):
        with path.open("w", encoding="utf-8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
        size = path.stat().st_size
        print(f"Wrote {path.relative_to(ROOT)} ({size/1e6:.2f} MB)")

    write_json(OUT / "districts.geojson", districts_fc)
    write_json(OUT / "municipalities.geojson", kommuner_fc)
    write_json(OUT / "district-municipality-map.json", mapping_out)
    write_json(OUT / "geo-attribution.json", attribution)
    write_json(OUT / "validation-report.json", validation)

    # Human-readable validation summary
    summary_path = ROOT / "data" / "VALIDATION.md"
    summary_path.parent.mkdir(parents=True, exist_ok=True)
    lines = [
        "# Kommune ↔ politidistrikt validation",
        "",
        f"Generated: {fetch_date} (UTC date)",
        "",
        f"- Districts: **{len(district_features)}**",
        f"- Municipalities: **{len(kommune_out_features)}**",
        f"- Assigned: **{len(assignments)}**",
        f"- Unassigned: **{len(unassigned)}**",
        f"- Ambiguous borders: **{len(ambiguous)}**",
        f"- Other anomalies: **{len(anomalies)}**",
        "",
        "## Counts by district",
        "",
    ]
    for num in sorted(district_geoms.keys()):
        lines.append(
            f"- `{num}` {meta_by_num[num]['name']}: {len(by_district.get(num, []))} kommuner"
        )
    lines += ["", "## Unassigned", ""]
    if unassigned:
        for u in unassigned:
            lines.append(f"- {u['kommunenummer']} {u['name']}: {u['reason']}")
    else:
        lines.append("_None_")
    lines += ["", "## Ambiguous (flagged; assigned to largest intersection)", ""]
    if ambiguous:
        for a in ambiguous:
            cands = ", ".join(f"{c['districtName']} ({c['share']:.1%})" for c in a["candidates"])
            lines.append(f"- {a['kommunenummer']} {a['name']}: {cands}")
    else:
        lines.append("_None_")
    lines += ["", "## Other anomalies", ""]
    if anomalies:
        for a in anomalies:
            lines.append(
                f"- {a['kommunenummer']} {a['name']}: {a.get('reason')} best={a['share']:.1%}"
            )
    else:
        lines.append("_None_")
    summary_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"Wrote {summary_path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

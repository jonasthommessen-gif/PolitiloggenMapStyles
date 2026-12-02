# Politiloggen map

MapLibre Style Spec basemaps for **Politiloggen** (Light + Dark), plus an **onboarding selection map** for choosing police districts and municipalities to follow.

## Quick start

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Starts at a Norway-wide overview with tappable political districts. Use **Mørk / Lys** to toggle themes, and **Mobil / Desktop** for an iPhone-frame preview (~390×844).

```bash
npm run build    # production bundle → dist/
npm run preview  # serve dist/
```

## Onboarding map

1. Norway-wide view with clear district borders
2. Tap a district → soft `fitBounds` focus (does **not** auto-select municipalities)
3. Municipality borders/names appear only for the focused district
4. Tap municipalities to follow, or use **Følg hele distriktet**
5. Selections persist (localStorage) when returning to Norway / switching districts
6. Visual states (blue scale only): **lighter/mid blue + thicker stroke** = active focus; **deeper/denser blue** = selected to follow

## Project layout

| Path | Purpose |
|------|---------|
| `styles/light.json` | Politiloggen Light (Maputnik-compatible) |
| `styles/dark.json` | Politiloggen Dark (Maputnik-compatible) |
| `src/tokens.json` | Shared palette tokens (reference) |
| `src/overlay-colors.js` | Onboarding overlay colors (light/dark) |
| `src/onboarding-layers.js` | MapLibre overlay layers + filters |
| `src/main.js` | Onboarding preview app |
| `public/data/` | Tidy local GeoJSON + attribution/validation |
| `scripts/generate-styles.mjs` | Regenerates both basemap styles from tokens |
| `scripts/build-onboarding-geo.py` | Builds overlay GeoJSON from Geonorge downloads |
| `data/VALIDATION.md` | Kommune↔distrikt validation notes |

## Geo data

Shipped under `public/data/` (no live WFS on every open):

| File | Contents |
|------|----------|
| `districts.geojson` | Current Politidistrikt polygons (incl. Sysselmesteren) |
| `municipalities.geojson` | Kommuner with `kommunenummer` + `districtId` |
| `district-municipality-map.json` | Lookup both ways |
| `geo-attribution.json` | Source, license, fetch date, simplification |
| `validation-report.json` | Assignment stats / anomalies |

### Sources

- **Politisoner og -distrikter** (Politi- og lensmannsetaten / Kartverket) — Geonorge UUID `cf2f458c-8648-45cd-b106-d63a72686f95`
- **Administrative enheter kommuner** (Kartverket) — Geonorge UUID `041f1e6e-bdbc-4091-b48f-8a5990f3cc5b`

License: NLOD / åpne data via Geonorge. Attribution: © Politi- og lensmannsetaten / Kartverket (Geonorge); basemap © OpenStreetMap / OpenMapTiles / OpenFreeMap.

Municipalities are assigned to districts by **geometry intersection area** (EPSG:3035), not by name or fylke. See `data/VALIDATION.md` for SSB cross-check notes.

Rebuild (requires raw Geonorge downloads — see script header):

```bash
python3 scripts/build-onboarding-geo.py
```

## Stack

- **MapLibre GL JS** renderer
- **OpenFreeMap** vector tiles (OpenMapTiles schema) — no API keys
- Verified endpoints:
  - Source TileJSON: `https://tiles.openfreemap.org/planet`
  - Sprites: `https://tiles.openfreemap.org/sprites/ofm_f384/ofm`
  - Glyphs: `https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf`
- Fonts: Noto Sans Regular / Bold / Italic (hosted by OpenFreeMap)

## Design decisions

### Shared hierarchy

Both modes share the same basemap layer order and zoom logic:

1. Land / landcover / parks  
2. Water & waterways  
3. Buildings (from z13, opacity ramps up)  
4. Paths → minor roads → major roads → motorways (subtle → cased)  
5. Rail (muted)  
6. Admin boundaries  
7. Labels: water → streets → suburb → village → town → city → country  

Dark is **not** an invert of light: land is warm charcoal (`#1C1B1A`); roads and buildings separate by **luminance**, not hue; labels are warm off-white (`#E6E1DF`).

### Palette tokens (summary)

| Role | Light | Dark |
|------|-------|------|
| Land | `#F3F4F5` | `#1C1B1A` |
| Water | `#A9B7C4` | `#2E3844` |
| Parks | `#D4DCD4` | `#252B27` |
| Buildings | `#DDDFE1` | `#2C2B29` |
| Labels | `#24272B` | `#E6E1DF` |
| Chrome accent | `#0B6BCB` | `#74A9FF` |
| Active district focus | `#0B6BCB` | `#B7DBFF` |
| Selected / follow | `#053D7A` | `#74A9FF` |
| Selected strong (kommune border) | `#04315F` | `#9ECBFF` |

## Edit basemap in Maputnik

1. Open [https://maputnik.github.io/editor/](https://maputnik.github.io/editor/)
2. Open → upload `styles/light.json` or `styles/dark.json`
3. After edits, save JSON back into `styles/`
4. Or change colors in `scripts/generate-styles.mjs` / `src/tokens.json` and run:

```bash
npm run generate:styles
```

## Attribution

Styles must preserve OpenFreeMap / OpenMapTiles / OpenStreetMap attribution. Overlay data must credit Geonorge / Kartverket / Politi- og lensmannsetaten (see `public/data/geo-attribution.json`).

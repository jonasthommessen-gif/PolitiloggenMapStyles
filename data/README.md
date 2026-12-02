# Onboarding geo pipeline

Raw Geonorge downloads are **not** committed. Tidy outputs live in `public/data/`.

## Rebuild

1. Download Politidistrikt GeoJSON (EPSG:25833) from Geonorge Atom / landsdekkende package.
2. Order Administrative enheter kommuner GeoJSON (EPSG:4258, Hele landet) via nedlasting.geonorge.no API.
3. Point env vars or place files at the defaults in `scripts/build-onboarding-geo.py`.
4. Run:

```bash
python3 scripts/build-onboarding-geo.py
# or
npm run generate:geo
```

Requires: `pip install shapely pyproj`

See `VALIDATION.md` and `public/data/geo-attribution.json`.

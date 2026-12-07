# PolitiloggenMapExplore

Exploration-only MapLibre map for **Figma Code Layer**: tap a politidistrikt → zoom and show that district’s kommuner.

No feed, onboarding, selection/følg, phone chrome, or Politiloggen API.

## Stack

- Vite + MapLibre GL
- OpenFreeMap tiles/fonts (no proxy)
- Geonorge-derived politidistrikt + kommune GeoJSON (same data as PolitiloggenMapStyles)

## Run locally

```bash
npm install
npm run dev
```

Build:

```bash
npm install
npm run build
npm run preview
```

Entry: `index.html` → `src/main.js`.

## Interaction

1. Full-bleed light basemap of Norway with district overlays.
2. Tap a district → focus fill + municipalities for that district.
3. Tap a municipality → zoom to it (explore only; nothing is selected).
4. Tap empty map while focused → return to Norway overview.

Sysselmesteren på Svalbard is included as a district (matching source data); it has no linked kommuner in the municipality layer.

## Import into Figma Code Layer

Hand this repo to a Figma agent / `send_code_to_figma` with GitHub:

| Field | Value |
| --- | --- |
| owner | `jonasthommessen-gif` |
| name | `PolitiloggenMapExplore` |
| ref | `main` (default) |

One-liner for a Figma agent:

> Import GitHub `jonasthommessen-gif/PolitiloggenMapExplore` branch `main` into Figma Code Layer — interactive MapLibre explore map; entry `index.html` / `src/main.js`; run `npm install && npm run dev`.

The map is interactive (WebGL). Ensure the Code Layer preview allows network access to `tiles.openfreemap.org` for basemap tiles, sprites, and fonts.

## Attribution

- Basemap: © OpenStreetMap · © OpenMapTiles · © OpenFreeMap
- Boundaries: © Politi- og lensmannsetaten / Kartverket (Geonorge), NLOD — see `public/data/geo-attribution.json`

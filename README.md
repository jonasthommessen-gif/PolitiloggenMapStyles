# Politiloggen (WoopWoop) — mobile preview

Mobile-first Politiloggen app preview: onboarding, area selection (list + MapLibre map), tema, notifications, and live feeds (**Jeg følger** / **Alle meldinger**).

## Quick start

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:5173](http://127.0.0.1:5173). Use the top bar for **Mobil / Desktop**, **Mørk / Lys**, and **Onboarding** (restart flow).

```bash
npm run build
npm start          # serves dist/ + proxies Politiloggen API
# or: npm run preview
```

## Live Politiloggen API

- **Official docs / OpenAPI:** [https://api.politiloggen.politiet.no](https://api.politiloggen.politiet.no)
- **Linked from Politiet.no:** [RSS og API](https://www.politiet.no/siste-nytt/rss)
- **Primary endpoint used:** `GET /messagethreads` (also `/categories`, `/districts`, `/districts/extended`)
- **Auth:** none (fair use). Response header `x-requestlimitperhour: 120` observed.
- **License:** NLOD 2.0 — attribute **Politiet** and link [www.politiet.no/politiloggen](https://www.politiet.no/politiloggen)

Browser calls use same-origin `/politiloggen-api/*` because the official API does **not** send `Access-Control-Allow-Origin`. Vite (dev/preview) and `server.mjs` (production) proxy to `https://api.politiloggen.politiet.no`.

## Map / geo

Existing MapLibre + OpenFreeMap basemap with Geonorge district/kommune overlays under `public/data/`. Wired into onboarding **Se kart**.

## Project layout

| Path | Purpose |
|------|---------|
| `src/app.js` | Screen flow, feeds, prefs |
| `src/api.js` | Politiloggen API client |
| `src/map-selection.js` | MapLibre district/kommune picker |
| `src/onboarding-layers.js` | Overlay layers |
| `styles/*.json` | Light/Dark basemap styles |
| `server.mjs` | Static host + API proxy |
| `public/assets/` | Icons + onboarding illustrations |

## Design sources

- Figma WoopWoop frames (`472:9217`, `472:9636`, `473:9761`, …) — frames win over Code Layer
- Collage refs for screens not redesigned in Figma (welcome, tema, notifications, feed chrome)

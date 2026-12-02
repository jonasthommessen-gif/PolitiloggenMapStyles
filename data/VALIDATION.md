# Kommune ↔ politidistrikt validation

Generated: 2026-12-02 (UTC date)

- Districts: **13**
- Municipalities: **357**
- Assigned: **357**
- Unassigned: **0**
- Ambiguous borders: **0**
- Other anomalies: **0**

## Counts by district

- `201` Oslo politidistrikt: 3 kommuner
- `202` Øst politidistrikt: 29 kommuner
- `203` Innlandet politidistrikt: 47 kommuner
- `204` Sør-Øst politidistrikt: 42 kommuner
- `205` Agder politidistrikt: 24 kommuner
- `206` Sør-Vest politidistrikt: 29 kommuner
- `207` Vest politidistrikt: 38 kommuner
- `208` Møre og Romsdal politidistrikt: 27 kommuner
- `209` Trøndelag politidistrikt: 39 kommuner
- `210` Nordland politidistrikt: 41 kommuner
- `211` Troms politidistrikt: 20 kommuner
- `212` Finnmark politidistrikt: 18 kommuner
- `62` Sysselmesteren på Svalbard: 0 kommuner

## Unassigned

_None_

## Ambiguous (flagged; assigned to largest intersection)

_None_

## Other anomalies

_None_

## Cross-check (SSB Klass correspondence 1783 — Police district 2016 ↔ Municipalities 2024)

Geometry assignment matches SSB counts for all 12 mainland districts (357 kommuner). Notable reconciliations:

| District | Our count | SSB 2024 | Politiet.no (approx.) | Notes |
|---|---:|---:|---|---|
| Oslo (201) | 3 | 3 | 3 | Oslo, Asker, Bærum |
| Øst (202) | 29 | 29 | ~29 | Matches |
| Innlandet (203) | 47 | 47 | 46+Lunner | Includes Lunner (3234) |
| Sør-Øst (204) | 42 | 42 | — | Includes Jevnaker (3236) |
| Agder (205) | 24 | 24 | claims 25 | Sirdal (4228) is Sør-Vest per SSB/geometry; Politiet.no count appears stale |
| Sør-Vest (206) | 29 | 29 | — | Includes Sirdal + Etne/Sveio/Bømlo/Stord/Fitjar |
| Vest (207) | 38 | 38 | 38 | Excludes Sunnhordland municipalities above |
| Møre og Romsdal (208) | 27 | 27 | lists 26 | Includes Haram (1580), re-established 2024; Politiet list incomplete |
| Trøndelag (209) | 39 | 39 | — | Includes Bindal (1811) |
| Nordland (210) | 41 | 41 | — | Includes Gratangen (5516) |
| Troms (211) | 20 | 20 | — | |
| Finnmark (212) | 18 | 18 | — | |
| Sysselmesteren (62) | 0 | n/a | n/a | Present in Geonorge Politidistrikt; no Kartverket kommune polygons on Svalbard |

**Unverified:** No machine-readable Politiet.no kommune list was fetched for every district; cross-check uses SSB Klass 1783 table and spot-checks against Politiet district pages (Oslo, Øst, Innlandet, Vest, Agder, Møre og Romsdal).

**Border anomalies:** None above thresholds (no unassigned; no ambiguous ≥15% second-best). Tiny geometric slivers ignored below 2% of kommune area.

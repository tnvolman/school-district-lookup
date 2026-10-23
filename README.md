# School District by Address (Cursor / Agent plugin v0.1)

Look up **US public school district** boundaries (unified, elementary, and secondary layers) for a street address or a latitude/longitude. This plugin answers which district geography contains a point—not which **school** a student attends.

Every tool response includes:

> **district, not attendance zone; confirm with the district**

plus a `source` object naming the federal API used.

## What it does

| MCP tool | Purpose |
| --- | --- |
| `district_for_address` | Geocode a one-line US address, then return district geographies from the Census Geocoder. |
| `district_for_point` | Return district geographies for decimal WGS84 coordinates. |
| `district_info` | Look up district attributes in Census TIGERweb by 7-digit NCES LEA ID (same value as Census school district `GEOID`). |

Returned district fields are limited to attributes present in Census responses (for example `GEOID`, `NAME`, `LOGRADE`, `HIGRADE`, `SDUNI` / `SDELM` / `SDSEC`, `FUNCSTAT`). The plugin does not add enrollment, websites, or phone numbers.

## Install (local plugin)

1. Clone or copy this repository.
2. In Cursor, add the folder as a **plugin** (or symlink it into your plugins path).
3. Enable the `school-district` MCP server from `mcp.json` (Node.js 18+ required).

The MCP server is started as:

```bash
node server/mcp-server.js
```

## Data sources and terms

| Source | Use | Terms / notes |
| --- | --- | --- |
| [U.S. Census Geocoding Services API](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html) | Address geocoding and point-in-polygon district lookup (`benchmark=Public_AR_Current`, `vintage=Current_Current`, school district layers). | Free, keyless HTTPS API. Covers the United States, Puerto Rico, and Island Areas. Requires a **structure street number** for address geocoding. |
| [Census TIGERweb MapServer (Current)](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer) | `district_info` attribute lookup by `GEOID`. | Free federal map service; no API key. |
| [NCES EDGE district boundaries](https://nces.ed.gov/programs/edge/Geographic/DistrictBoundaries) | Background on how district boundaries are maintained (not called directly in v0.1). | Federal education statistics program; v0.1 uses Census TIGER/Geocoder identifiers (`GEOID` = 7-digit NCES LEA district ID). |

We did not rely on a separate license statement for Census or NCES data in this release; treat it as U.S. government open data and verify terms for your use case.

## Limits and caveats

- **District vs attendance zone:** Boundaries are school **districts** (LEA geography), not school-assignment or attendance zones. Home buyers and registrars need confirmation from the district.
- **Geocoder accuracy:** Coordinates are interpolated along address ranges; edge cases exist near boundaries and for unusual addressing.
- **Layer mix:** Many areas return only a **unified** district; some return separate **elementary** and **secondary** districts; Vermont and other states can expose multiple district types.
- **Coverage quirks:** NYC, Hawaii, and Puerto Rico are modeled as unified districts in federal data; empty layer arrays mean no polygon was returned for that layer at the point.
- **No `district_info` without network:** `district_info` queries TIGERweb live unless fixture mode is enabled for tests.
- **Rate and availability:** Subject to Census service uptime; no retry backoff in v0.1.

## Self-test

```bash
node scripts/prove.js
```

- Unit tests read recorded fixtures under `test/fixtures/`.
- MCP stdio round-trip (initialize → `tools/list` → `tools/call`) runs with `CENSUS_FIXTURE_ROOT=test/fixtures` so CI needs no network.
- Optional live call:

```bash
LIVE=1 node scripts/prove.js
```

## Layout

```
plugin.json          # Cursor plugin manifest
mcp.json             # stdio MCP server entry
skills/              # Agent skill
server/              # Zero-dependency Node MCP server
test/fixtures/       # Recorded Census JSON
scripts/prove.js     # Self-test runner
PRIVACY.md
```

## Privacy

See [PRIVACY.md](./PRIVACY.md).

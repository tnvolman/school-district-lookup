# Privacy

## What this plugin does

The School District by Address plugin runs a local Node.js MCP server on your machine. When you call a tool, that server may send your query to U.S. federal services over HTTPS.

## Data sent externally

| Tool | Remote endpoint | Query contents |
| --- | --- | --- |
| `district_for_address` | `geocoding.geo.census.gov` | The address string you provide |
| `district_for_point` | `geocoding.geo.census.gov` | Latitude and longitude you provide |
| `district_info` | `tigerweb.geo.census.gov` | The 7-digit LEA / GEOID you provide |

No API keys, accounts, or telemetry endpoints are used by this plugin. The server does not persist requests or responses to disk unless you run the bundled self-test with fixture mode (tests only).

## What stays local

- MCP JSON-RPC traffic between Cursor and the stdio server stays on your computer.
- Recorded JSON fixtures under `test/fixtures/` are used only when `CENSUS_FIXTURE_ROOT` is set (the `scripts/prove.js` self-test).

## Your responsibilities

Addresses and coordinates may identify people or households. Do not submit sensitive personal data unless you accept that the Census Bureau receives it as part of a public geocoding request.

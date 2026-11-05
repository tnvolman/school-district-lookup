# School District by Address

Look up which U.S. public school district contains a street address or a latitude/longitude.

## Install in Cursor

This repository is an Agent Plugin. Root [`plugin.json`](./plugin.json) points `skills` at `./skills/` and `mcpServers` at [`./mcp.json`](./mcp.json). The server is zero-dependency Node.js: it uses only the standard library (`https`, `fs`, `path`, `readline`), there is no `package.json`, and there is nothing to `npm install`. It speaks MCP as a local stdio process (one JSON-RPC message per line on stdin and stdout). Checked with Node.js v22.23.4.

1. Install Node.js so `node` is on your `PATH`.
2. Clone this repository.
3. Copy the clone to `~/.cursor/plugins/local/school-district-lookup`, including the root `plugin.json` and `mcp.json`. Cursor loads local plugins from that folder after a reload when local plugin imports are allowed. A symlink is loaded only when its target is also inside `~/.cursor/plugins/local`. A symlink to a checkout anywhere else is skipped.
4. Run **Developer: Reload Window**. Open **Customize** and enable the `school-district` MCP server. On Enterprise, local imports stay off until an admin turns on **Allow Local Plugin Imports** under Dashboard → Settings → Security & Identity → Marketplace and Plugins.

`mcp.json` starts the server like this. Cursor expands `${CURSOR_PLUGIN_ROOT}` to the plugin install directory in `args` and `cwd`:

```json
{
  "mcpServers": {
    "school-district": {
      "command": "node",
      "args": ["${CURSOR_PLUGIN_ROOT}/server/mcp-server.js"],
      "cwd": "${CURSOR_PLUGIN_ROOT}"
    }
  }
}
```

| Tool | What you pass | What it calls |
| --- | --- | --- |
| `district_for_address` | One-line U.S. address with a structure number | Census Geocoder `geographies/onelineaddress` |
| `district_for_point` | `lat` and `lon` (WGS84 decimal degrees) | Census Geocoder `geographies/coordinates` |
| `district_info` | 7-digit Census school-district GEOID | TIGERweb MapServer layers 14 (unified), 16 (secondary), and 18 (elementary) |

## Examples

Both calls were made on 23 October 2026 with `CENSUS_FIXTURE_ROOT` unset. The arguments are the `tools/call` `arguments` object. The output is the JSON text the tool returned (`isError` was false).

### `district_for_address`

Arguments:

```json
{
  "address": "1600 Pennsylvania Ave NW, Washington, DC 20500"
}
```

Output:

```json
{
  "disclaimer": "district, not attendance zone; confirm with the district",
  "source": {
    "provider": "U.S. Census Bureau Geocoding Services API",
    "documentation": "https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html",
    "benchmark": "Public_AR_Current",
    "vintage": "Current_Current",
    "layers": [
      "Unified School Districts",
      "Elementary School Districts",
      "Secondary School Districts"
    ]
  },
  "matched": true,
  "matches": [
    {
      "matched_address": "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500",
      "coordinates": {
        "lon": -77.035189204737,
        "lat": 38.898702605245
      },
      "districts": {
        "unified": [
          {
            "layer": "unified",
            "leaid": "1100030",
            "geoid": "1100030",
            "state_fips": "11",
            "name": "District of Columbia Public Schools",
            "basename": "District of Columbia Public Schools",
            "low_grade": "PK",
            "high_grade": "12",
            "district_type_code": "",
            "functional_status": "E",
            "lsadc": "00",
            "mtfcc": "G5420",
            "district_code": "00030"
          }
        ],
        "elementary": [],
        "secondary": []
      }
    }
  ]
}
```

That match is the unified district **District of Columbia Public Schools**, GEOID `1100030`, low grade `PK`, high grade `12`. The elementary and secondary lists were empty.

### `district_info`

Arguments:

```json
{
  "leaid": "0634410"
}
```

Output:

```json
{
  "disclaimer": "district, not attendance zone; confirm with the district",
  "source": {
    "provider": "U.S. Census Bureau TIGERweb MapServer (Current)",
    "documentation": "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer",
    "layers": {
      "unified": 14,
      "secondary": 16,
      "elementary": 18
    }
  },
  "leaid": "0634410",
  "found": true,
  "districts": [
    {
      "layer": "unified",
      "leaid": "0634410",
      "geoid": "0634410",
      "state_fips": "06",
      "name": "San Francisco Unified School District",
      "basename": "San Francisco Unified School District",
      "low_grade": "KG",
      "high_grade": "12",
      "district_type_code": null,
      "functional_status": "E",
      "lsadc": "00",
      "mtfcc": "G5420",
      "district_code": "34410"
    }
  ]
}
```

That GEOID is **San Francisco Unified School District**, low grade `KG`, high grade `12`. Layers 16 and 18 returned no feature for this id, so the list has only the unified district.

## Limits

The tool returns the **school district**. It does not return the attendance zone or the assigned school. Confirm enrollment with the district. Every success and error payload includes `disclaimer`: `district, not attendance zone; confirm with the district`.

- Fields are Census attributes only (`GEOID`, name, grade span, functional status, and related codes). The plugin does not add enrollment, websites, phone numbers, or school names.
- The Geocoder requires a structure street number. Coordinates are interpolated along an address range, so points near a boundary can fall in the wrong polygon. A miss comes back as `matched: false`.
- Documented Geocoder coverage is the United States, Puerto Rico, and the U.S. Island Areas.
- Only unified, elementary, and secondary layers are queried. TIGERweb also publishes layer 84, School District Administrative Areas; this plugin does not query it. NCES documents supervisory districts in Vermont on that administrative geography.
- An empty layer array means that layer returned no polygon at the point. Many places return only a unified district. Some return separate elementary and secondary districts.
- NCES EDGE user notes say New York City, Hawaii, and Puerto Rico are reported as single school districts. This plugin does not call NCES.
- NCES composite-boundary documentation says the Census GEOID matches the NCES LEAID except for pseudo-districts. `district_info` still copies the Census GEOID into `leaid` after checking that it is seven digits.
- TIGER boundaries are for statistical collection and tabulation. They are not legal land descriptions.
- Live calls depend on Census uptime. The client times out at 30 seconds and does not retry. No numeric Geocoder quota is stated on the Geocoder documentation page.
- Set `CENSUS_FIXTURE_ROOT` only for the bundled self-test. When it is set, the server returns the recorded JSON files under that directory instead of calling Census.

```bash
node scripts/prove.js
```

`scripts/prove.js` runs the unit fixtures and an MCP stdio round trip with no network. `LIVE=1 node scripts/prove.js` also calls the Geocoder and TIGERweb.

## Data sources and terms

Checked 23 October 2026. Items marked **unverified** were not established from the page cited.

| Source | How this plugin uses it | License or terms |
| --- | --- | --- |
| [Census Geocoding Services API](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html) (page last updated 02/2026) | `district_for_address` and `district_for_point`, benchmark `Public_AR_Current`, vintage `Current_Current`, school-district layers | The documentation describes a public service and does not include a license or terms section. No API key appears in the documented parameters. **Unverified:** whether the separate [Census Bureau Data API Terms of Service](https://www.census.gov/data/developers/about/terms-of-service.html) governs `geocoding.geo.census.gov`. That agreement covers "the API" described on that page, requires prominent attribution ("This product uses the Census Bureau Data API but is not endorsed or certified by the Census Bureau."), forbids using Census data to identify survey respondents, and disclaims warranties. It does not name the Geocoder host. It also incorporates [census.gov website policies](https://www.census.gov/about/policies.html) and the [Data Protection and Privacy Policy](https://www.census.gov/about/policies/privacy.html) by reference; those two pages were not reviewed for this README. |
| [TIGERweb `tigerWMS_Current` MapServer](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer) | `district_info` queries layers 14, 16, and 18. A live read of the service on 23 October 2026 reported those IDs as Unified, Secondary, and Elementary School Districts, copyright text `Source: U.S. Census Bureau`, and the description "Census Current (2026) WMS Legal and Statistical Entities Web Map Service; January 1, 2026 vintage." | No separate TIGERweb terms page was found (**unverified** whether one exists). The [TIGER/Line Shapefiles Technical Documentation (2026), Chapter 1](https://www2.census.gov/geo/pdfs/maps-data/data/tiger/tgrshp2026/TGRSHP2026_TechDoc_Ch1.pdf) states that copyright protection is not available for a work of the United States Government under 17 U.S.C. § 105, asks users to cite the Census Bureau, disclaims positional and attribute accuracy, and says the boundaries are for statistical data collection and tabulation, not jurisdictional authority or legal land descriptions. TIGER/Line® is a Census Bureau trademark and may not be used in a proprietary product name. |
| [NCES EDGE School District Boundaries](https://nces.ed.gov/programs/edge/Geographic/DistrictBoundaries) and the [data.gov dataset](https://catalog.data.gov/dataset/school-district-boundaries-current) | Not called. Background for the GEOID / LEAID relationship and for places reported as a single district. | The data.gov description says: "All information contained in this file is in the public domain." The same sentence is on the NCES ArcGIS school-district layer description. The catalog `license` field is [https://resources.data.gov/open-licenses/](https://resources.data.gov/open-licenses/), a federal open-license guidance page. That page says U.S. government works are in the U.S. public domain under 17 U.S.C. § 105. It is not a dataset-specific license instrument. The EDGE HTML page linked above does not itself state a license. |

The plugin source is [MIT](./LICENSE), Copyright (c) 2026 Michael McClanahan.

## Privacy

See [PRIVACY.md](./PRIVACY.md). Addresses and coordinates you submit are sent to the Census Bureau. The server does not add an API key or a telemetry endpoint.

Built by Michael McClanahan (@tnvolman)

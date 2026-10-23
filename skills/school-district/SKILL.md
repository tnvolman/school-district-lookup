---
name: school-district
description: Look up US public school districts by address or map coordinates using the school-district MCP server (Census Geocoder and TIGERweb).
---

# School district lookup

Use the `school-district` MCP tools when the user needs which **public school district** covers a US address or point.

| Need | Tool |
| --- | --- |
| Street address (must include a structure number) | `district_for_address` |
| Latitude / longitude | `district_for_point` |
| Details for a known NCES LEA ID (7-digit Census GEOID) | `district_info` |

## Rules

1. Prefer `district_for_address` when the user gives a mailing or street address; use `district_for_point` only when coordinates are already known.
2. Every user-facing answer must include the tool response `disclaimer` and cite the `source` block (Census Geocoder or TIGERweb).
3. Do not infer **school attendance zones** or individual school assignments from district boundaries; the data is district-level only.
4. If the Geocoder returns no `addressMatches`, say the address could not be coded and suggest verifying the street number and formatting per [Census Geocoder rules](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html).

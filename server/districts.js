'use strict';

const LAYER_UNIFIED = 'Unified School Districts';
const LAYER_ELEMENTARY = 'Elementary School Districts';
const LAYER_SECONDARY = 'Secondary School Districts';

const DISTRICT_LAYERS = [LAYER_UNIFIED, LAYER_ELEMENTARY, LAYER_SECONDARY];

const DISCLAIMER =
  'district, not attendance zone; confirm with the district';

const GEOCODER_SOURCE = {
  provider: 'U.S. Census Bureau Geocoding Services API',
  documentation:
    'https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html',
  benchmark: 'Public_AR_Current',
  vintage: 'Current_Current',
  layers: DISTRICT_LAYERS,
};

const TIGERWEB_SOURCE = {
  provider: 'U.S. Census Bureau TIGERweb MapServer (Current)',
  documentation:
    'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer',
  layers: {
    unified: 14,
    secondary: 16,
    elementary: 18,
  },
};

/**
 * Census school-district GEOID is the 7-digit NCES LEA district ID for that geography.
 */
function layerKind(layerName) {
  if (layerName === LAYER_UNIFIED) return 'unified';
  if (layerName === LAYER_ELEMENTARY) return 'elementary';
  if (layerName === LAYER_SECONDARY) return 'secondary';
  return 'unknown';
}

function normalizeDistrictRecord(layerName, raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = layerKind(layerName);
  const out = {
    layer: kind,
    leaid: raw.GEOID ?? null,
    geoid: raw.GEOID ?? null,
    state_fips: raw.STATE ?? null,
    name: raw.NAME ?? null,
    basename: raw.BASENAME ?? null,
    low_grade: raw.LOGRADE ?? null,
    high_grade: raw.HIGRADE ?? null,
    district_type_code: raw.SDTYP ?? null,
    functional_status: raw.FUNCSTAT ?? null,
    lsadc: raw.LSADC ?? null,
    mtfcc: raw.MTFCC ?? null,
  };
  if (kind === 'unified' && raw.SDUNI != null) out.district_code = raw.SDUNI;
  if (kind === 'elementary' && raw.SDELM != null) out.district_code = raw.SDELM;
  if (kind === 'secondary' && raw.SDSEC != null) out.district_code = raw.SDSEC;
  return out;
}

function districtsFromGeographies(geographies) {
  const unified = [];
  const elementary = [];
  const secondary = [];
  if (!geographies || typeof geographies !== 'object') {
    return { unified, elementary, secondary };
  }
  for (const layer of DISTRICT_LAYERS) {
    const rows = geographies[layer];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const norm = normalizeDistrictRecord(layer, row);
      if (!norm) continue;
      if (layer === LAYER_UNIFIED) unified.push(norm);
      else if (layer === LAYER_ELEMENTARY) elementary.push(norm);
      else if (layer === LAYER_SECONDARY) secondary.push(norm);
    }
  }
  return { unified, elementary, secondary };
}

function wrapDistrictPayload(body, source) {
  return {
    disclaimer: DISCLAIMER,
    source,
    ...body,
  };
}

function parsePointGeocoderResult(result) {
  const geographies = result?.geographies ?? {};
  const input = result?.input ?? {};
  const location = input.location ?? {};
  return wrapDistrictPayload(
    {
      coordinates: {
        lon: location.x ?? null,
        lat: location.y ?? null,
      },
      benchmark: input.benchmark?.benchmarkName ?? GEOCODER_SOURCE.benchmark,
      vintage: input.vintage?.vintageName ?? GEOCODER_SOURCE.vintage,
      districts: districtsFromGeographies(geographies),
    },
    GEOCODER_SOURCE,
  );
}

function parseAddressGeocoderResult(result) {
  const matches = result?.addressMatches ?? [];
  if (matches.length === 0) {
    return wrapDistrictPayload(
      {
        matched: false,
        matches: [],
      },
      GEOCODER_SOURCE,
    );
  }
  const formatted = matches.map((m) => ({
    matched_address: m.matchedAddress ?? null,
    coordinates: m.coordinates
      ? { lon: m.coordinates.x, lat: m.coordinates.y }
      : null,
    districts: districtsFromGeographies(m.geographies ?? {}),
  }));
  return wrapDistrictPayload(
    {
      matched: true,
      matches: formatted,
    },
    GEOCODER_SOURCE,
  );
}

function normalizeLeaid(leaid) {
  const s = String(leaid ?? '').trim();
  if (!/^\d{7}$/.test(s)) {
    throw new Error('leaid must be a 7-digit NCES LEA ID (Census school district GEOID)');
  }
  return s;
}

function parseTigerDistrict(layerName, attrs) {
  if (!attrs) return null;
  const raw = { ...attrs };
  if (layerName === 'unified' && raw.SDUNI == null && raw.GEOID) {
    raw.SDUNI = String(raw.GEOID).slice(2);
  }
  const censusLayer =
    layerName === 'unified'
      ? LAYER_UNIFIED
      : layerName === 'elementary'
        ? LAYER_ELEMENTARY
        : LAYER_SECONDARY;
  return normalizeDistrictRecord(censusLayer, raw);
}

module.exports = {
  DISCLAIMER,
  GEOCODER_SOURCE,
  TIGERWEB_SOURCE,
  DISTRICT_LAYERS,
  layerKind,
  normalizeDistrictRecord,
  districtsFromGeographies,
  wrapDistrictPayload,
  parsePointGeocoderResult,
  parseAddressGeocoderResult,
  normalizeLeaid,
  parseTigerDistrict,
};

'use strict';

const https = require('https');
const { readFileSync, existsSync } = require('fs');
const { join } = require('path');
const {
  DISTRICT_LAYERS,
  GEOCODER_SOURCE,
  TIGERWEB_SOURCE,
  DISCLAIMER,
  parsePointGeocoderResult,
  parseAddressGeocoderResult,
  normalizeLeaid,
  parseTigerDistrict,
  wrapDistrictPayload,
} = require('./districts');

const GEOCODER_HOST = 'geocoding.geo.census.gov';
const TIGERWEB_HOST = 'tigerweb.geo.census.gov';

function readFixture(filename) {
  const root = process.env.CENSUS_FIXTURE_ROOT;
  if (!root) return null;
  const file = join(root, filename);
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, 'utf8'));
}

function httpsGetJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { Accept: 'application/json' } }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        if (res.statusCode && res.statusCode >= 400) {
          reject(new Error(`HTTP ${res.statusCode} from ${url}`));
          return;
        }
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(30000, () => {
      req.destroy(new Error('request timeout'));
    });
  });
}

function geocoderUrl(pathAndQuery) {
  return `https://${GEOCODER_HOST}/geocoder/${pathAndQuery}`;
}

async function geographiesForPoint(lat, lon) {
  const latNum = Number(lat);
  const lonNum = Number(lon);
  if (!Number.isFinite(latNum) || !Number.isFinite(lonNum)) {
    throw new Error('lat and lon must be finite numbers');
  }
  if (latNum < -90 || latNum > 90) throw new Error('lat must be between -90 and 90');
  if (lonNum < -180 || lonNum > 180) throw new Error('lon must be between -180 and 180');

  const raw = readFixture('geocoder-coordinates-sj.json');
  if (raw) {
    return parsePointGeocoderResult(raw.result);
  }

  const q = new URLSearchParams({
    x: String(lonNum),
    y: String(latNum),
    benchmark: GEOCODER_SOURCE.benchmark,
    vintage: GEOCODER_SOURCE.vintage,
    layers: DISTRICT_LAYERS.join(','),
    format: 'json',
  });
  const url = geocoderUrl(`geographies/coordinates?${q}`);
  const data = await httpsGetJson(url);
  return parsePointGeocoderResult(data.result);
}

async function geographiesForAddress(address) {
  const trimmed = String(address ?? '').trim();
  if (!trimmed) {
    throw new Error('address is required');
  }

  const raw = readFixture('geocoder-address-dc.json');
  if (raw) {
    return parseAddressGeocoderResult(raw.result);
  }

  const q = new URLSearchParams({
    address: trimmed,
    benchmark: GEOCODER_SOURCE.benchmark,
    vintage: GEOCODER_SOURCE.vintage,
    layers: DISTRICT_LAYERS.join(','),
    format: 'json',
  });
  const url = geocoderUrl(`geographies/onelineaddress?${q}`);
  const data = await httpsGetJson(url);
  return parseAddressGeocoderResult(data.result);
}

// Each TIGERweb school-district layer publishes only its own code
// (SDUNI, SDSEC, or SDELM). Requesting a code from another layer makes
// the service reject the query with "Failed to execute query."
const TIGER_OUT_FIELDS = {
  unified: 'GEOID,STATE,NAME,BASENAME,LOGRADE,HIGRADE,SDUNI,SDTYP,FUNCSTAT,LSADC,MTFCC',
  secondary: 'GEOID,STATE,NAME,BASENAME,LOGRADE,HIGRADE,SDSEC,SDTYP,FUNCSTAT,LSADC,MTFCC',
  elementary: 'GEOID,STATE,NAME,BASENAME,LOGRADE,HIGRADE,SDELM,SDTYP,FUNCSTAT,LSADC,MTFCC',
};

function outFieldsForLayer(layerKey) {
  const fields = TIGER_OUT_FIELDS[layerKey];
  if (!fields) throw new Error(`unknown TIGERweb layer: ${layerKey}`);
  return fields;
}

function featuresFromTigerQuery(layerKey, data) {
  if (!data || typeof data !== 'object') {
    throw new Error(`TIGERweb ${layerKey} query returned no JSON`);
  }
  if (data.error) {
    const message = data.error.message || 'Failed to execute query.';
    throw new Error(`TIGERweb ${layerKey} query failed: ${message}`);
  }
  if (!Array.isArray(data.features)) {
    throw new Error(`TIGERweb ${layerKey} query returned no features array`);
  }
  return data.features;
}

async function queryTigerLayer(layerId, geoid, layerKey) {
  const q = new URLSearchParams({
    where: `GEOID='${geoid}'`,
    outFields: outFieldsForLayer(layerKey),
    returnGeometry: 'false',
    f: 'json',
  });
  const url = `https://${TIGERWEB_HOST}/arcgis/rest/services/TIGERweb/tigerWMS_Current/MapServer/${layerId}/query?${q}`;
  return httpsGetJson(url);
}

async function districtInfo(leaid) {
  const geoid = normalizeLeaid(leaid);

  const canned = readFixture('district-info-sf.json');
  if (canned) {
    return canned;
  }

  const layers = [
    { key: 'unified', id: TIGERWEB_SOURCE.layers.unified },
    { key: 'secondary', id: TIGERWEB_SOURCE.layers.secondary },
    { key: 'elementary', id: TIGERWEB_SOURCE.layers.elementary },
  ];

  const found = [];
  for (const { key, id } of layers) {
    const data = await queryTigerLayer(id, geoid, key);
    const features = featuresFromTigerQuery(key, data);
    for (const f of features) {
      const parsed = parseTigerDistrict(key, f.attributes);
      if (parsed) found.push(parsed);
    }
  }

  return wrapDistrictPayload(
    {
      leaid: geoid,
      found: found.length > 0,
      districts: found,
    },
    TIGERWEB_SOURCE,
  );
}

module.exports = {
  geographiesForPoint,
  geographiesForAddress,
  districtInfo,
  httpsGetJson,
  readFixture,
  outFieldsForLayer,
  featuresFromTigerQuery,
  TIGER_OUT_FIELDS,
};

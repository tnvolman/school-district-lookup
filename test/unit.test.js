'use strict';

const assert = require('assert');
const { readFileSync } = require('fs');
const { join } = require('path');
const {
  parsePointGeocoderResult,
  parseAddressGeocoderResult,
  normalizeDistrictRecord,
  normalizeLeaid,
  parseTigerDistrict,
  DISCLAIMER,
} = require('../server/districts');
const { outFieldsForLayer, featuresFromTigerQuery } = require('../server/census');

const FIXTURES = join(__dirname, 'fixtures');

function load(name) {
  return JSON.parse(readFileSync(join(FIXTURES, name), 'utf8'));
}

function test(name, fn) {
  try {
    fn();
    console.log(`ok - ${name}`);
    return true;
  } catch (err) {
    console.error(`not ok - ${name}`);
    console.error(err);
    return false;
  }
}

let passed = 0;
let failed = 0;

function run(name, fn) {
  if (test(name, fn)) passed += 1;
  else failed += 1;
}

run('point fixture exposes elementary and secondary GEOIDs', () => {
  const raw = load('geocoder-coordinates-sj.json');
  const out = parsePointGeocoderResult(raw.result);
  assert.strictEqual(out.disclaimer, DISCLAIMER);
  assert.ok(out.source.documentation.includes('geocoding.geo.census.gov'));
  assert.strictEqual(out.districts.unified.length, 0);
  assert.strictEqual(out.districts.elementary.length, 1);
  assert.strictEqual(out.districts.secondary.length, 1);
  assert.strictEqual(out.districts.elementary[0].leaid, '0632130');
  assert.strictEqual(out.districts.elementary[0].district_code, '32130');
  assert.strictEqual(out.districts.secondary[0].leaid, '0636390');
  assert.strictEqual(out.districts.secondary[0].district_code, '36390');
});

run('address fixture matches DC public schools unified district', () => {
  const raw = load('geocoder-address-dc.json');
  const out = parseAddressGeocoderResult(raw.result);
  assert.strictEqual(out.matched, true);
  assert.strictEqual(out.matches.length, 1);
  const d = out.matches[0].districts.unified[0];
  assert.strictEqual(d.leaid, '1100030');
  assert.strictEqual(d.name, 'District of Columbia Public Schools');
  assert.strictEqual(d.low_grade, 'PK');
  assert.strictEqual(d.high_grade, '12');
});

run('normalizeDistrictRecord only maps observed Census fields', () => {
  const raw = {
    GEOID: '0634410',
    STATE: '06',
    NAME: 'San Francisco Unified School District',
    BASENAME: 'San Francisco Unified School District',
    LOGRADE: 'KG',
    HIGRADE: '12',
    SDUNI: '34410',
    SDTYP: '',
    FUNCSTAT: 'E',
    LSADC: '00',
    MTFCC: 'G5420',
  };
  const norm = normalizeDistrictRecord('Unified School Districts', raw);
  assert.deepStrictEqual(norm, {
    layer: 'unified',
    leaid: '0634410',
    geoid: '0634410',
    state_fips: '06',
    name: 'San Francisco Unified School District',
    basename: 'San Francisco Unified School District',
    low_grade: 'KG',
    high_grade: '12',
    district_type_code: '',
    functional_status: 'E',
    lsadc: '00',
    mtfcc: 'G5420',
    district_code: '34410',
  });
});

run('normalizeLeaid validates seven digits', () => {
  assert.strictEqual(normalizeLeaid('0634410'), '0634410');
  assert.throws(() => normalizeLeaid('634410'));
});

run('README shows real tool arguments and captured output', () => {
  const readme = readFileSync(join(__dirname, '..', 'README.md'), 'utf8');
  assert.ok(readme.includes('"address": "1600 Pennsylvania Ave NW, Washington, DC 20500"'));
  assert.ok(
    readme.includes('"matched_address": "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500"'),
  );
  assert.ok(readme.includes('"name": "District of Columbia Public Schools"'));
  assert.ok(readme.includes('"leaid": "0634410"'));
  assert.ok(readme.includes('"name": "San Francisco Unified School District"'));
  assert.ok(readme.includes('"district_code": "34410"'));
});

run('plugin source is MIT and authored by Michael McClanahan', () => {
  const license = readFileSync(join(__dirname, '..', 'LICENSE'), 'utf8');
  assert.ok(license.startsWith('MIT License'));
  assert.ok(license.includes('Copyright (c) 2026 Michael McClanahan'));
  const plugin = JSON.parse(readFileSync(join(__dirname, '..', 'plugin.json'), 'utf8'));
  assert.deepStrictEqual(plugin.author, { name: 'Michael McClanahan (@tnvolman)' });
  const readme = readFileSync(join(__dirname, '..', 'README.md'), 'utf8');
  assert.ok(readme.includes('Built by Michael McClanahan (@tnvolman)'));
  assert.strictEqual(plugin.license, 'MIT');
});

run('mcp.json paths and cwd use CURSOR_PLUGIN_ROOT', () => {
  const mcp = JSON.parse(readFileSync(join(__dirname, '..', 'mcp.json'), 'utf8'));
  const server = mcp.mcpServers['school-district'];
  assert.strictEqual(server.command, 'node');
  assert.deepStrictEqual(server.args, ['${CURSOR_PLUGIN_ROOT}/server/mcp-server.js']);
  assert.strictEqual(server.cwd, '${CURSOR_PLUGIN_ROOT}');
});

run('district_info outFields request only the code field that layer publishes', () => {
  const rejectedTogether = ['SDUNI', 'SDELM', 'SDSEC'];
  const expectedCode = {
    unified: 'SDUNI',
    elementary: 'SDELM',
    secondary: 'SDSEC',
  };
  for (const [layer, code] of Object.entries(expectedCode)) {
    const fields = outFieldsForLayer(layer).split(',');
    assert.ok(fields.includes(code), `${layer} must request ${code}`);
    for (const other of rejectedTogether) {
      if (other === code) continue;
      assert.ok(!fields.includes(other), `${layer} must not request ${other}`);
    }
    assert.ok(fields.includes('GEOID'));
    assert.ok(fields.includes('NAME'));
  }
});

run('a rejected TIGERweb outFields response is not treated as no district', () => {
  assert.throws(
    () =>
      featuresFromTigerQuery('unified', {
        error: { code: 400, message: 'Failed to execute query.', details: [] },
      }),
    /TIGERweb unified query failed: Failed to execute query\./,
  );
});

run('parseTigerDistrict maps unified SDUNI from GEOID suffix when absent', () => {
  const attrs = {
    GEOID: '0634410',
    STATE: '06',
    NAME: 'San Francisco Unified School District',
    BASENAME: 'San Francisco Unified School District',
    LOGRADE: 'KG',
    HIGRADE: '12',
    FUNCSTAT: 'E',
    LSADC: '00',
  };
  const d = parseTigerDistrict('unified', attrs);
  assert.strictEqual(d.district_code, '34410');
});

function runUnitTests() {
  return { passed, failed };
}

if (require.main === module) {
  console.log(`\nunit: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

module.exports = { runUnitTests };

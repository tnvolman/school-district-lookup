'use strict';

const { spawn } = require('child_process');
const { join } = require('path');
const assert = require('assert');

const ROOT = join(__dirname, '..');
const FIXTURES = join(ROOT, 'test', 'fixtures');

let passed = 0;
let failed = 0;

function pass(label) {
  passed += 1;
  console.log(`ok - ${label}`);
}

function fail(label, err) {
  failed += 1;
  console.error(`not ok - ${label}`);
  console.error(err);
}

function runUnitTests() {
  const { runUnitTests: run } = require(join(ROOT, 'test', 'unit.test.js'));
  const { passed: unitPassed, failed: unitFailed } = run();
  console.log(`\nunit: ${unitPassed} passed, ${unitFailed} failed`);
  return unitFailed === 0 ? unitPassed : 0;
}

function encodeMessage(obj) {
  return `${JSON.stringify(obj)}\n`;
}

function createMcpClient(env) {
  const child = spawn(process.execPath, [join(ROOT, 'server', 'mcp-server.js')], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buffer = '';
  const pending = new Map();

  function flush() {
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) {
      if (!line.trim()) continue;
      if (/Content-Length/i.test(line)) {
        throw new Error(`unexpected Content-Length frame: ${line}`);
      }
      const msg = JSON.parse(line);
      if (msg.id === undefined) continue;
      const resolve = pending.get(msg.id);
      if (resolve) {
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  }

  child.stdout.on('data', (chunk) => {
    buffer += chunk.toString('utf8');
    flush();
  });

  function request(msg) {
    return new Promise((resolve, reject) => {
      if (msg.id === undefined) {
        child.stdin.write(encodeMessage(msg));
        resolve();
        return;
      }
      pending.set(msg.id, resolve);
      child.stdin.write(encodeMessage(msg));
      setTimeout(() => {
        if (pending.has(msg.id)) {
          pending.delete(msg.id);
          reject(new Error(`MCP request timeout for id ${msg.id}`));
        }
      }, 15000).unref();
    });
  }

  function close() {
    child.stdin.end();
    child.kill();
  }

  return { request, close, child };
}

async function runInitializeAndToolsList() {
  const client = createMcpClient({});
  try {
    const init = await client.request({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'prove', version: '0.1.0' },
      },
    });
    assert.strictEqual(init.jsonrpc, '2.0');
    assert.strictEqual(init.id, 1);
    assert.ok(init.result, 'initialize reply must include result');
    assert.strictEqual(init.result.protocolVersion, '2024-11-05');
    assert.deepStrictEqual(init.result.capabilities, { tools: {} });
    assert.strictEqual(init.result.serverInfo.name, 'school-district-lookup');
    assert.strictEqual(init.result.serverInfo.version, '0.1.0');

    const tools = await client.request({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    assert.strictEqual(tools.jsonrpc, '2.0');
    assert.strictEqual(tools.id, 2);
    const names = tools.result.tools.map((t) => t.name).sort();
    assert.deepStrictEqual(names, [
      'district_for_address',
      'district_for_point',
      'district_info',
    ]);
    pass('spawned MCP initialize then tools/list');
  } catch (err) {
    fail('spawned MCP initialize then tools/list', err);
  } finally {
    client.close();
  }
}

async function runMcpRoundTrip() {
  const client = createMcpClient({ CENSUS_FIXTURE_ROOT: FIXTURES });
  try {
    const init = await client.request({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2024-11-05',
        capabilities: {},
        clientInfo: { name: 'prove', version: '0.1.0' },
      },
    });
    assert.strictEqual(init.result.serverInfo.name, 'school-district-lookup');

    await client.request({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
      params: {},
    });

    const tools = await client.request({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/list',
      params: {},
    });
    const names = tools.result.tools.map((t) => t.name).sort();
    assert.deepStrictEqual(names, [
      'district_for_address',
      'district_for_point',
      'district_info',
    ]);

    const point = await client.request({
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: {
        name: 'district_for_point',
        arguments: { lat: 37.5, lon: -122.2 },
      },
    });
    const pointBody = JSON.parse(point.result.content[0].text);
    assert.ok(pointBody.disclaimer.includes('attendance zone'));
    assert.strictEqual(pointBody.districts.elementary[0].leaid, '0632130');

    console.log('--- MCP round-trip excerpt ---');
    console.log(JSON.stringify({ initialize: init, tools_list: tools, tools_call: point }, null, 2));
    console.log('--- end excerpt ---');

    pass('MCP newline stdio round-trip (initialize, tools/list, tools/call)');
  } catch (err) {
    fail('MCP stdio round-trip', err);
  } finally {
    client.close();
  }
}

async function runLiveTest() {
  if (process.env.LIVE !== '1') {
    pass('live Census tests skipped (set LIVE=1 to run)');
    return;
  }
  const savedFixtureRoot = process.env.CENSUS_FIXTURE_ROOT;
  delete process.env.CENSUS_FIXTURE_ROOT;
  const { geographiesForPoint, districtInfo } = require(join(ROOT, 'server', 'census'));
  try {
    const out = await geographiesForPoint(38.8987, -77.0352);
    assert.ok(out.districts.unified.length >= 1);
    assert.ok(out.disclaimer);
    pass('live district_for_point against Census Geocoder');
  } catch (err) {
    fail('live district_for_point', err);
  }
  try {
    const info = await districtInfo('0634410');
    assert.strictEqual(info.found, true);
    assert.ok(info.districts.some((d) => d.layer === 'unified'));
    const unified = info.districts.find((d) => d.layer === 'unified');
    assert.strictEqual(unified.leaid, '0634410');
    assert.strictEqual(unified.name, 'San Francisco Unified School District');
    assert.strictEqual(unified.district_code, '34410');
    assert.strictEqual(unified.low_grade, 'KG');
    assert.strictEqual(unified.high_grade, '12');
    pass('live district_info against TIGERweb');
  } catch (err) {
    fail('live district_info', err);
  } finally {
    if (savedFixtureRoot === undefined) delete process.env.CENSUS_FIXTURE_ROOT;
    else process.env.CENSUS_FIXTURE_ROOT = savedFixtureRoot;
  }
}

async function main() {
  const unitPassed = runUnitTests();
  if (unitPassed > 0) {
    passed += unitPassed;
  } else {
    fail('unit fixture suite', new Error('unit tests failed'));
  }

  const framing = await require(join(ROOT, 'test', 'newline-framing.test.js')).runNewlineFramingTest();
  passed += framing.passed;
  failed += framing.failed;

  const notifications = await require(join(ROOT, 'test', 'notifications.test.js')).runCancelledNotificationTest();
  passed += notifications.passed;
  failed += notifications.failed;

  await runInitializeAndToolsList();
  await runMcpRoundTrip();
  await runLiveTest();

  const total = passed + failed;
  console.log(`\nprove: ${passed}/${total} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

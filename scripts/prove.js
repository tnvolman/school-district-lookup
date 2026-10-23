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
  const json = JSON.stringify(obj);
  return `Content-Length: ${Buffer.byteLength(json, 'utf8')}\r\n\r\n${json}`;
}

function createMcpClient(env) {
  const child = spawn(process.execPath, [join(ROOT, 'server', 'mcp-server.js')], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });

  let buffer = Buffer.alloc(0);
  const pending = new Map();

  function flush() {
    while (true) {
      const headerEnd = buffer.indexOf('\r\n\r\n');
      if (headerEnd === -1) return;
      const headerText = buffer.slice(0, headerEnd).toString('utf8');
      const match = /Content-Length:\s*(\d+)/i.exec(headerText);
      if (!match) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const length = parseInt(match[1], 10);
      const bodyStart = headerEnd + 4;
      if (buffer.length < bodyStart + length) return;
      const body = buffer.slice(bodyStart, bodyStart + length).toString('utf8');
      buffer = buffer.slice(bodyStart + length);
      const msg = JSON.parse(body);
      if (msg.id === undefined) continue;
      const resolve = pending.get(msg.id);
      if (resolve) {
        pending.delete(msg.id);
        resolve(msg);
      }
    }
  }

  child.stdout.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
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

    pass('MCP stdio round-trip (initialize, tools/list, tools/call)');
  } catch (err) {
    fail('MCP stdio round-trip', err);
  } finally {
    client.close();
  }
}

async function runLiveTest() {
  if (process.env.LIVE !== '1') {
    pass('live Census test skipped (set LIVE=1 to run)');
    return;
  }
  const { geographiesForPoint } = require(join(ROOT, 'server', 'census'));
  try {
    const out = await geographiesForPoint(38.8987, -77.0352);
    assert.ok(out.districts.unified.length >= 1);
    assert.ok(out.disclaimer);
    pass('live district_for_point against Census Geocoder');
  } catch (err) {
    fail('live district_for_point', err);
  }
}

async function main() {
  const unitPassed = runUnitTests();
  if (unitPassed > 0) {
    passed += unitPassed;
  } else {
    fail('unit fixture suite', new Error('unit tests failed'));
  }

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

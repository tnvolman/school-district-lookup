'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const { join } = require('path');

const ROOT = join(__dirname, '..');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnServer(env) {
  return spawn(process.execPath, [join(ROOT, 'server', 'mcp-server.js')], {
    env: { ...process.env, ...env },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
}

function readUntilNewline(child, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buf = '';
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('timeout waiting for a newline-delimited JSON-RPC message'));
    }, timeoutMs);
    function onData(chunk) {
      buf += chunk.toString('utf8');
      const idx = buf.indexOf('\n');
      if (idx === -1) return;
      cleanup();
      resolve(buf.slice(0, idx));
    }
    function cleanup() {
      clearTimeout(timer);
      child.stdout.off('data', onData);
    }
    child.stdout.on('data', onData);
  });
}

async function assertSilentThenPing(label, message, env) {
  const child = spawnServer(env);
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  let stdout = '';
  const onStdout = (chunk) => {
    stdout += chunk.toString('utf8');
  };
  child.stdout.on('data', onStdout);

  try {
    child.stdin.write(`${JSON.stringify(message)}\n`);
    await delay(300);
    assert.strictEqual(stdout, '', `${label} must produce no output, got ${stdout}`);

    child.stdout.off('data', onStdout);
    const reply = readUntilNewline(child, 5000);
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 4,
        method: 'ping',
      })}\n`,
    );
    const line = await reply;
    const msg = JSON.parse(line);
    assert.strictEqual(msg.jsonrpc, '2.0');
    assert.strictEqual(msg.id, 4);
    assert.deepStrictEqual(msg.result, {});
    assert.strictEqual(msg.error, undefined);
    console.log(`ok - ${label}`);
    return true;
  } catch (err) {
    console.error(`not ok - ${label}`);
    console.error(err);
    if (stderr) console.error(stderr);
    return false;
  } finally {
    child.stdin.end();
    child.kill();
  }
}

const FIXTURES = join(ROOT, 'test', 'fixtures');

const CASES = [
  {
    label: 'notifications/cancelled is silent and ping is answered',
    message: {
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 1, reason: 'client cancelled' },
    },
  },
  {
    label: 'id-less tools/list produces no output',
    message: { jsonrpc: '2.0', method: 'tools/list', params: {} },
  },
  {
    label: 'id-less ping produces no output',
    message: { jsonrpc: '2.0', method: 'ping' },
  },
  {
    label: 'id-less tools/call produces no output',
    message: {
      jsonrpc: '2.0',
      method: 'tools/call',
      params: { name: 'district_for_point', arguments: { lat: 37.5, lon: -122.2 } },
    },
    env: { CENSUS_FIXTURE_ROOT: FIXTURES },
  },
];

async function runCancelledNotificationTest() {
  let passed = 0;
  let failed = 0;
  for (const testCase of CASES) {
    const ok = await assertSilentThenPing(testCase.label, testCase.message, testCase.env);
    if (ok) passed += 1;
    else failed += 1;
  }
  return { passed, failed };
}

if (require.main === module) {
  runCancelledNotificationTest().then(({ passed, failed }) => {
    console.log(`notifications: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
}

module.exports = { runCancelledNotificationTest };

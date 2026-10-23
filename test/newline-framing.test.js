'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const { join } = require('path');
const readline = require('readline');

const ROOT = join(__dirname, '..');

function spawnServer() {
  const child = spawn(process.execPath, [join(ROOT, 'server', 'mcp-server.js')], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const rl = readline.createInterface({ input: child.stdout, terminal: false });
  return { child, rl };
}

function nextLine(rl, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('timeout waiting for a newline-delimited JSON-RPC message'));
    }, timeoutMs);
    rl.once('line', (line) => {
      clearTimeout(timer);
      resolve(line);
    });
  });
}

async function runNewlineFramingTest() {
  const { child, rl } = spawnServer();
  let stderr = '';
  child.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });
  try {
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'newline-framing', version: '0.1.0' },
        },
      })}\n`,
    );
    const line = await nextLine(rl, 5000);
    assert.ok(!/Content-Length/i.test(line), 'stdio reply must not use Content-Length framing');
    const msg = JSON.parse(line);
    assert.strictEqual(msg.jsonrpc, '2.0');
    assert.strictEqual(msg.id, 1);
    assert.ok(msg.result, 'initialize reply must include result');
    assert.strictEqual(msg.result.protocolVersion, '2024-11-05');
    assert.strictEqual(msg.result.serverInfo.name, 'school-district-lookup');
    assert.ok(msg.result.serverInfo.version);
    assert.ok(msg.result.capabilities && typeof msg.result.capabilities === 'object');
    console.log('ok - newline JSON-RPC initialize has no Content-Length header');
    return { passed: 1, failed: 0 };
  } catch (err) {
    console.error('not ok - newline JSON-RPC initialize');
    console.error(err);
    if (stderr) console.error(stderr);
    return { passed: 0, failed: 1 };
  } finally {
    rl.close();
    child.stdin.end();
    child.kill();
  }
}

if (require.main === module) {
  runNewlineFramingTest().then(({ passed, failed }) => {
    console.log(`newline-framing: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
}

module.exports = { runNewlineFramingTest };

'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const { join } = require('path');

const ROOT = join(__dirname, '..');

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnServer() {
  return spawn(process.execPath, [join(ROOT, 'server', 'mcp-server.js')], {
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

async function runCancelledNotificationTest() {
  const child = spawnServer();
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
    child.stdin.write(
      `${JSON.stringify({
        jsonrpc: '2.0',
        method: 'notifications/cancelled',
        params: { requestId: 1, reason: 'client cancelled' },
      })}\n`,
    );
    await delay(300);
    assert.strictEqual(
      stdout,
      '',
      `notifications/cancelled must produce no output, got ${stdout}`,
    );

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
    console.log('ok - notifications/cancelled is silent and ping is answered');
    return { passed: 1, failed: 0 };
  } catch (err) {
    console.error('not ok - notifications/cancelled is silent and ping is answered');
    console.error(err);
    if (stderr) console.error(stderr);
    return { passed: 0, failed: 1 };
  } finally {
    child.stdin.end();
    child.kill();
  }
}

if (require.main === module) {
  runCancelledNotificationTest().then(({ passed, failed }) => {
    console.log(`notifications: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
  });
}

module.exports = { runCancelledNotificationTest };

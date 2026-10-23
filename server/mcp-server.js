'use strict';

const readline = require('readline');
const {
  geographiesForPoint,
  geographiesForAddress,
  districtInfo,
} = require('./census');

const SERVER_NAME = 'school-district-lookup';
const SERVER_VERSION = '0.1.0';
const PROTOCOL_VERSION = '2024-11-05';

const TOOLS = [
  {
    name: 'district_for_address',
    description:
      'Look up unified, elementary, and secondary public school districts for a US street address using the Census Geocoder. Returns district boundaries metadata, not school attendance zones.',
    inputSchema: {
      type: 'object',
      properties: {
        address: {
          type: 'string',
          description:
            'Full US address on one line; must include a structure street number per Census Geocoder rules.',
        },
      },
      required: ['address'],
    },
  },
  {
    name: 'district_for_point',
    description:
      'Look up unified, elementary, and secondary public school districts for a latitude/longitude in the US using Census geographies lookup.',
    inputSchema: {
      type: 'object',
      properties: {
        lat: { type: 'number', description: 'Latitude (WGS84, decimal degrees)' },
        lon: { type: 'number', description: 'Longitude (WGS84, decimal degrees)' },
      },
      required: ['lat', 'lon'],
    },
  },
  {
    name: 'district_info',
    description:
      'Return Census TIGER school district attributes for a 7-digit NCES LEA ID (same value as Census school district GEOID).',
    inputSchema: {
      type: 'object',
      properties: {
        leaid: {
          type: 'string',
          description: 'Seven-digit NCES LEA district ID (Census GEOID).',
        },
      },
      required: ['leaid'],
    },
  },
];

function sendMessage(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function handleRequest(req) {
  const { id, method, params } = req;

  if (method === 'initialize') {
    sendMessage({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: { name: SERVER_NAME, version: SERVER_VERSION },
      },
    });
    return;
  }

  if (method === 'notifications/initialized') {
    return;
  }

  if (method === 'ping') {
    sendMessage({ jsonrpc: '2.0', id, result: {} });
    return;
  }

  if (method === 'tools/list') {
    sendMessage({
      jsonrpc: '2.0',
      id,
      result: { tools: TOOLS },
    });
    return;
  }

  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments ?? {};
    return handleToolCall(id, name, args);
  }

  // JSON-RPC notifications omit id and must not be answered.
  if (id === undefined) return;

  sendMessage({
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  });
}

async function handleToolCall(id, name, args) {
  try {
    let result;
    if (name === 'district_for_address') {
      result = await geographiesForAddress(args.address);
    } else if (name === 'district_for_point') {
      result = await geographiesForPoint(args.lat, args.lon);
    } else if (name === 'district_info') {
      result = await districtInfo(args.leaid);
    } else {
      sendMessage({
        jsonrpc: '2.0',
        id,
        error: { code: -32602, message: `Unknown tool: ${name}` },
      });
      return;
    }
    sendMessage({
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        isError: false,
      },
    });
  } catch (err) {
    sendMessage({
      jsonrpc: '2.0',
      id,
      result: {
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              error: err.message || String(err),
              disclaimer: require('./districts').DISCLAIMER,
            }),
          },
        ],
        isError: true,
      },
    });
  }
}

function main() {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });
  rl.on('line', (line) => {
    if (!line.trim()) return;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (!msg.method) return;
    Promise.resolve(handleRequest(msg)).catch((err) => {
      if (msg.id !== undefined) {
        sendMessage({
          jsonrpc: '2.0',
          id: msg.id,
          error: { code: -32603, message: err.message || String(err) },
        });
      }
    });
  });
}

main();

import { request } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {
  JSONRPC_PARSE_ERROR,
  MAX_BODY_BYTES,
  MCP_ENDPOINT,
  SESSION_ID_HEADER,
} from '@config/constants.js';
import { startHttpTransport } from '../http.js';
import type { RunningHttpTransport } from '../types.js';

const HOST = '127.0.0.1';
const ALLOWED_HOSTS = ['localhost', '127.0.0.1', '[::1]'];

interface RawResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

// node:http (no fetch) para poder mandar Host/Origin arbitrarios.
function rawRequest(
  port: number,
  options: {
    method: string;
    path?: string;
    headers?: Record<string, string>;
    body?: string;
  },
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: HOST,
        port,
        method: options.method,
        path: options.path ?? MCP_ENDPOINT,
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...options.headers,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString(),
          }),
        );
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}

const INITIALIZE_BODY = JSON.stringify({
  jsonrpc: '2.0',
  id: 1,
  method: 'initialize',
  params: {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'raw', version: '1' },
  },
});

async function connectClient(port: number): Promise<{
  client: Client;
  transport: StreamableHTTPClientTransport;
}> {
  const transport = new StreamableHTTPClientTransport(
    new URL(`http://${HOST}:${port}${MCP_ENDPOINT}`),
  );
  const client = new Client({ name: 'test-client', version: '0.0.1' });
  await client.connect(transport);
  return { client, transport };
}

describe('HTTP transport', () => {
  let server: RunningHttpTransport;

  beforeEach(async () => {
    server = await startHttpTransport({
      host: HOST,
      port: 0,
      allowedHosts: ALLOWED_HOSTS,
    });
  });

  afterEach(async () => {
    await server.close();
  });

  it('serves several clients at once, each with its own session', async () => {
    const first = await connectClient(server.port);
    const second = await connectClient(server.port);

    expect(first.transport.sessionId).toBeDefined();
    expect(second.transport.sessionId).toBeDefined();
    expect(first.transport.sessionId).not.toBe(second.transport.sessionId);
    expect(server.activeSessions()).toBe(2);

    const [a, b] = await Promise.all([
      first.client.callTool({ name: 'greet', arguments: { name: 'Ana' } }),
      second.client.callTool({ name: 'greet', arguments: { name: 'Bea' } }),
    ]);
    const textOf = (result: typeof a) =>
      (result.content as Array<{ text: string }>)[0]?.text;
    expect(textOf(a)).toContain('Ana');
    expect(textOf(b)).toContain('Bea');

    await first.client.close();
    await second.client.close();
  });

  it('answers malformed JSON with a parse error and keeps running', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      body: '{roto',
    });
    expect(res.status).toBe(400);
    expect(JSON.parse(res.body).error.code).toBe(JSONRPC_PARSE_ERROR);

    const { client } = await connectClient(server.port);
    const { tools } = await client.listTools();
    expect(tools.length).toBeGreaterThan(0);
    await client.close();
  });

  it('rejects bodies larger than the limit', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      body: 'x'.repeat(MAX_BODY_BYTES + 1),
    });
    expect(res.status).toBe(413);
  });

  it('rejects non-initialize requests without a session', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(400);
  });

  it('returns 404 for an unknown session', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      headers: { [SESSION_ID_HEADER]: 'no-existe' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
    expect(res.status).toBe(404);
  });

  it('blocks a foreign Host header (DNS rebinding)', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      headers: { Host: 'evil.example.com' },
      body: INITIALIZE_BODY,
    });
    expect(res.status).toBe(403);
    expect(server.activeSessions()).toBe(0);
  });

  it('blocks a foreign Origin header', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      headers: { Origin: 'http://evil.example.com' },
      body: INITIALIZE_BODY,
    });
    expect(res.status).toBe(403);
  });

  it('allows a localhost Origin', async () => {
    const res = await rawRequest(server.port, {
      method: 'POST',
      headers: { Origin: 'http://localhost:5173' },
      body: INITIALIZE_BODY,
    });
    expect(res.status).toBe(200);
    expect(res.headers[SESSION_ID_HEADER]).toBeDefined();
  });

  it('returns 404 outside the MCP endpoint and 405 for other methods', async () => {
    const outside = await rawRequest(server.port, { method: 'GET', path: '/' });
    expect(outside.status).toBe(404);

    const put = await rawRequest(server.port, { method: 'PUT', body: '{}' });
    expect(put.status).toBe(405);
    expect(put.headers.allow).toBe('GET, POST, DELETE');
  });

  it('terminates a session with DELETE', async () => {
    const { client, transport } = await connectClient(server.port);
    const sessionId = transport.sessionId!;
    expect(server.activeSessions()).toBe(1);

    await transport.terminateSession();
    expect(server.activeSessions()).toBe(0);

    const res = await rawRequest(server.port, {
      method: 'POST',
      headers: { [SESSION_ID_HEADER]: sessionId },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' }),
    });
    expect(res.status).toBe(404);
    await client.close();
  });
});

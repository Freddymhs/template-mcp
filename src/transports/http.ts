import { randomUUID } from 'node:crypto';
import {
  createServer as createNodeServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import type { AddressInfo } from 'node:net';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import {
  JSONRPC_INTERNAL_ERROR,
  JSONRPC_INVALID_REQUEST,
  JSONRPC_PARSE_ERROR,
  JSONRPC_SERVER_ERROR,
  MAX_BODY_BYTES,
  MCP_ENDPOINT,
  SESSION_ID_HEADER,
} from '@config/constants.js';
import { logger } from '@common/logger.js';
import { createServer } from '../server.js';
import { isAllowedHost, isAllowedOrigin } from './host-validation.js';
import type { HttpTransportOptions, RunningHttpTransport } from './types.js';

const HTTP_BAD_REQUEST = 400;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;
const HTTP_METHOD_NOT_ALLOWED = 405;
const HTTP_PAYLOAD_TOO_LARGE = 413;
const HTTP_INTERNAL_ERROR = 500;
const ALLOWED_METHODS = 'GET, POST, DELETE';

type BodyResult =
  | { ok: true; value: unknown }
  | { ok: false; status: number; code: number; message: string };

function sendRpcError(
  res: ServerResponse,
  status: number,
  code: number,
  message: string,
): void {
  res
    .writeHead(status, { 'Content-Type': 'application/json' })
    .end(
      JSON.stringify({ jsonrpc: '2.0', error: { code, message }, id: null }),
    );
}

// Lee el body con tope de tamaño y parsea JSON. Un body inválido se responde
// como error JSON-RPC: nunca debe tumbar el proceso.
async function readJsonBody(req: IncomingMessage): Promise<BodyResult> {
  const chunks: Buffer[] = [];
  const state = { size: 0 };

  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    state.size += buffer.length;
    if (state.size > MAX_BODY_BYTES) {
      return {
        ok: false,
        status: HTTP_PAYLOAD_TOO_LARGE,
        code: JSONRPC_INVALID_REQUEST,
        message: `Body exceeds ${MAX_BODY_BYTES} bytes`,
      };
    }
    chunks.push(buffer);
  }

  try {
    return { ok: true, value: JSON.parse(Buffer.concat(chunks).toString()) };
  } catch {
    return {
      ok: false,
      status: HTTP_BAD_REQUEST,
      code: JSONRPC_PARSE_ERROR,
      message: 'Parse error: invalid JSON',
    };
  }
}

function sessionIdOf(req: IncomingMessage): string | undefined {
  const header = req.headers[SESSION_ID_HEADER];
  return typeof header === 'string' ? header : undefined;
}

// Modo stateful: cada cliente que manda `initialize` recibe su propio
// transporte + McpServer, indexados por session id. Así varios clientes
// conviven y cada sesión se cierra por separado (DELETE o close()).
export async function startHttpTransport(
  options: HttpTransportOptions,
): Promise<RunningHttpTransport> {
  const sessions = new Map<string, StreamableHTTPServerTransport>();

  async function openSession(
    req: IncomingMessage,
    res: ServerResponse,
    body: unknown,
  ): Promise<void> {
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sessionId) => {
        sessions.set(sessionId, transport);
        logger.debug({ sessionId }, 'MCP session opened');
      },
    });
    transport.onclose = () => {
      if (transport.sessionId) {
        sessions.delete(transport.sessionId);
        logger.debug({ sessionId: transport.sessionId }, 'MCP session closed');
      }
    };

    await createServer().connect(transport);
    await transport.handleRequest(req, res, body);
  }

  async function handlePost(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const body = await readJsonBody(req);
    if (!body.ok) {
      sendRpcError(res, body.status, body.code, body.message);
      return;
    }

    const sessionId = sessionIdOf(req);
    if (sessionId) {
      const transport = sessions.get(sessionId);
      if (!transport) {
        sendRpcError(
          res,
          HTTP_NOT_FOUND,
          JSONRPC_SERVER_ERROR,
          'Session not found',
        );
        return;
      }
      await transport.handleRequest(req, res, body.value);
      return;
    }

    if (!isInitializeRequest(body.value)) {
      sendRpcError(
        res,
        HTTP_BAD_REQUEST,
        JSONRPC_SERVER_ERROR,
        'Bad Request: no valid session ID provided',
      );
      return;
    }
    await openSession(req, res, body.value);
  }

  // GET abre el stream SSE de la sesión; DELETE la termina.
  async function handleSessionRequest(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const sessionId = sessionIdOf(req);
    const transport = sessionId ? sessions.get(sessionId) : undefined;
    if (!transport) {
      const status = sessionId ? HTTP_NOT_FOUND : HTTP_BAD_REQUEST;
      sendRpcError(
        res,
        status,
        JSONRPC_SERVER_ERROR,
        'Invalid or missing session ID',
      );
      return;
    }
    await transport.handleRequest(req, res);
  }

  async function route(
    req: IncomingMessage,
    res: ServerResponse,
  ): Promise<void> {
    const { pathname } = new URL(req.url ?? '/', 'http://placeholder');
    if (pathname !== MCP_ENDPOINT) {
      res.writeHead(HTTP_NOT_FOUND).end();
      return;
    }

    const isTrustedRequest =
      isAllowedHost(req.headers.host, options.allowedHosts) &&
      isAllowedOrigin(req.headers.origin, options.allowedHosts);
    if (!isTrustedRequest) {
      sendRpcError(
        res,
        HTTP_FORBIDDEN,
        JSONRPC_SERVER_ERROR,
        'Forbidden host or origin',
      );
      return;
    }

    switch (req.method) {
      case 'POST':
        await handlePost(req, res);
        return;
      case 'GET':
      case 'DELETE':
        await handleSessionRequest(req, res);
        return;
      default:
        res
          .writeHead(HTTP_METHOD_NOT_ALLOWED, { Allow: ALLOWED_METHODS })
          .end();
    }
  }

  const httpServer = createNodeServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      logger.error(error, 'Unhandled error in MCP HTTP handler');
      if (!res.headersSent) {
        sendRpcError(
          res,
          HTTP_INTERNAL_ERROR,
          JSONRPC_INTERNAL_ERROR,
          'Internal error',
        );
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject);
    httpServer.listen(options.port, options.host, () => {
      httpServer.off('error', reject);
      resolve();
    });
  });

  const { port } = httpServer.address() as AddressInfo;
  logger.info(
    `MCP server (HTTP) listening on http://${options.host}:${port}${MCP_ENDPOINT}`,
  );

  return {
    port,
    activeSessions: () => sessions.size,
    close: async () => {
      await Promise.all(
        [...sessions.values()].map((transport) => transport.close()),
      );
      sessions.clear();
      // Los streams SSE mantienen conexiones abiertas: sin esto close() no termina.
      httpServer.closeAllConnections();
      await new Promise<void>((resolve, reject) => {
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

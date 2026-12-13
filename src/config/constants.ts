export const SERVER_NAME = 'template-mcp';
export const SERVER_VERSION = '1.0.0';

export const ENV_KEYS = {
  NODE_ENV: 'NODE_ENV',
  MCP_TRANSPORT: 'MCP_TRANSPORT',
  MCP_HOST: 'MCP_HOST',
  MCP_ALLOWED_HOSTS: 'MCP_ALLOWED_HOSTS',
  PORT: 'PORT',
  LOG_LEVEL: 'LOG_LEVEL',
} as const;

export type EnvKey = (typeof ENV_KEYS)[keyof typeof ENV_KEYS];

export const TRANSPORT_STDIO = 'stdio' as const;
export const TRANSPORT_HTTP = 'http' as const;

// HTTP transport
export const MCP_ENDPOINT = '/mcp';
export const SESSION_ID_HEADER = 'mcp-session-id';
export const DEFAULT_HTTP_HOST = '127.0.0.1';
// Hostnames aceptados en Host/Origin (protección DNS rebinding). En Docker o
// detrás de un proxy, agregar el hostname público vía MCP_ALLOWED_HOSTS.
export const DEFAULT_ALLOWED_HOSTS = 'localhost,127.0.0.1,[::1]';
export const MAX_BODY_BYTES = 1024 * 1024;
export const SHUTDOWN_TIMEOUT_MS = 10_000;

// Códigos JSON-RPC 2.0
export const JSONRPC_PARSE_ERROR = -32700;
export const JSONRPC_INVALID_REQUEST = -32600;
export const JSONRPC_INTERNAL_ERROR = -32603;
// Rango -32000..-32099 reservado para errores del servidor
export const JSONRPC_SERVER_ERROR = -32000;

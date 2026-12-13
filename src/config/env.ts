import Joi from 'joi';
import {
  DEFAULT_ALLOWED_HOSTS,
  DEFAULT_HTTP_HOST,
  ENV_KEYS,
  TRANSPORT_HTTP,
  TRANSPORT_STDIO,
} from './constants.js';

const MIN_PORT = 0;
const MAX_PORT = 65535;
const DEFAULT_PORT = 3000;

const schema = Joi.object({
  [ENV_KEYS.NODE_ENV]: Joi.string()
    .valid('development', 'production', 'test')
    .default('development'),
  [ENV_KEYS.MCP_TRANSPORT]: Joi.string()
    .valid(TRANSPORT_STDIO, TRANSPORT_HTTP)
    .default(TRANSPORT_STDIO),
  [ENV_KEYS.MCP_HOST]: Joi.string().default(DEFAULT_HTTP_HOST),
  [ENV_KEYS.MCP_ALLOWED_HOSTS]: Joi.string().default(DEFAULT_ALLOWED_HOSTS),
  [ENV_KEYS.PORT]: Joi.number()
    .integer()
    .min(MIN_PORT)
    .max(MAX_PORT)
    .default(DEFAULT_PORT),
  [ENV_KEYS.LOG_LEVEL]: Joi.string()
    .valid('trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent')
    .default('info'),
}).options({ abortEarly: false, allowUnknown: true });

const { error, value } = schema.validate(process.env);

if (error) {
  // stderr is safe — stdout is reserved for MCP protocol in stdio mode
  console.error('Config validation error:', error.message);
  process.exit(1);
}

export function parseAllowedHosts(raw: string): string[] {
  return raw
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter((host) => host.length > 0);
}

export const env = {
  nodeEnv: value[ENV_KEYS.NODE_ENV] as 'development' | 'production' | 'test',
  transport: value[ENV_KEYS.MCP_TRANSPORT] as
    | typeof TRANSPORT_STDIO
    | typeof TRANSPORT_HTTP,
  host: value[ENV_KEYS.MCP_HOST] as string,
  allowedHosts: parseAllowedHosts(value[ENV_KEYS.MCP_ALLOWED_HOSTS] as string),
  port: value[ENV_KEYS.PORT] as number,
  logLevel: value[ENV_KEYS.LOG_LEVEL] as string,
} as const;

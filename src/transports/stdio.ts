import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { logger } from '@common/logger.js';
import { createServer } from '../server.js';
import type { RunningTransport } from './types.js';

export async function startStdioTransport(): Promise<RunningTransport> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  logger.info('MCP server running via stdio');

  return {
    close: () => server.close(),
  };
}

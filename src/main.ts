import { env, SHUTDOWN_TIMEOUT_MS, TRANSPORT_HTTP } from '@config/index.js';
import { logger } from '@common/logger.js';
import {
  startHttpTransport,
  startStdioTransport,
  type RunningTransport,
} from './transports/index.js';

const SHUTDOWN_SIGNALS = ['SIGINT', 'SIGTERM'] as const;

function startTransport(): Promise<RunningTransport> {
  if (env.transport === TRANSPORT_HTTP) {
    return startHttpTransport({
      host: env.host,
      port: env.port,
      allowedHosts: env.allowedHosts,
    });
  }
  return startStdioTransport();
}

// Cierra sesiones y conexiones abiertas; si tarda más que el timeout, sale igual.
function registerShutdown(running: RunningTransport): void {
  const shutdown = (signal: string): void => {
    logger.info({ signal }, 'Shutting down MCP server');
    const forceExit = setTimeout(() => {
      logger.error('Shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    running
      .close()
      .then(() => process.exit(0))
      .catch((error: unknown) => {
        logger.error(error, 'Error during shutdown');
        process.exit(1);
      });
  };

  for (const signal of SHUTDOWN_SIGNALS) {
    process.once(signal, () => shutdown(signal));
  }
}

async function main(): Promise<void> {
  const running = await startTransport();
  registerShutdown(running);
}

main().catch((error: unknown) => {
  logger.fatal(error, 'Failed to start MCP server');
  process.exit(1);
});

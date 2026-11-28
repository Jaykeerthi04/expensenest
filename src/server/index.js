import { config } from 'dotenv';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import {
  JwtSecretConfigurationError,
  ProxyTrustConfigurationError,
  parseTrustedProxyAddresses,
  validateJwtSecret
} from './env.js';

config();

const validateServerEnvironment = environment => {
  validateJwtSecret(environment.JWT_SECRET, environment.NODE_ENV);

  if (!environment.MONGODB_URI) {
    throw new Error('MONGODB_URI must be configured');
  }

  const configuredFrontendOrigin = environment.FRONTEND_URL?.trim();
  const isProduction = environment.NODE_ENV === 'production';
  if (isProduction && !configuredFrontendOrigin) {
    throw new Error('FRONTEND_URL must be configured for production deployments');
  }

  const frontendOrigin = configuredFrontendOrigin || 'http://localhost:5173';
  if (frontendOrigin === '*') {
    throw new Error('FRONTEND_URL must be a specific frontend origin; wildcard CORS is not allowed');
  }

  return {
    mongoUri: environment.MONGODB_URI,
    frontendOrigin,
    trustedProxyAddresses: parseTrustedProxyAddresses(environment.TRUST_PROXY, environment.NODE_ENV),
    databaseName: environment.MONGODB_DB_NAME || 'expensenest',
    port: environment.PORT || 5000
  };
};

const closeHttpServer = server => new Promise((resolve, reject) => {
  if (!server?.listening) {
    resolve();
    return;
  }
  server.close(error => error ? reject(error) : resolve());
});

const withTimeout = (operation, timeoutMs, timeoutMessage) => {
  let timeoutId;
  return Promise.race([
    Promise.resolve().then(operation),
    new Promise((_, reject) => {
      timeoutId = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
    })
  ]).finally(() => {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  });
};

const startServer = async ({
  environment = process.env,
  mongooseClient = mongoose,
  createAppFactory,
  processObject = process,
  logger = console,
  shutdownTimeoutMs = 10_000
} = {}) => {
  let server;
  let connectionAttempted = false;
  let shutdownPromise;
  let shutdownTimedOut = false;

  try {
    const settings = validateServerEnvironment(environment);
    const appFactory = createAppFactory ?? (await import('./app.js')).createApp;
    const app = appFactory(settings.frontendOrigin, settings.trustedProxyAddresses);

    connectionAttempted = true;
    const connection = await mongooseClient.connect(settings.mongoUri, {
      dbName: settings.databaseName
    });

    logger.log(`MongoDB Connected: ${connection.connection.host}`);
    server = app.listen(settings.port);
    await new Promise((resolve, reject) => {
      const handleListenError = error => reject(error);
      server.once('error', handleListenError);
      server.once('listening', () => {
        server.removeListener('error', handleListenError);
        resolve();
      });
    });
    logger.log(`Server running on port ${settings.port}`);

    const shutdown = () => {
      if (shutdownPromise) return shutdownPromise;

      shutdownPromise = (async () => {
        try {
          await withTimeout(
            () => closeHttpServer(server),
            shutdownTimeoutMs,
            'HTTP shutdown timed out'
          );
        } catch {
          shutdownTimedOut = true;
          processObject.exitCode = 1;
          server.closeAllConnections?.();
          logger.error('Failed to drain HTTP connections before shutdown deadline; forced connections closed.');
        }

        try {
          await withTimeout(
            () => mongooseClient.disconnect(),
            shutdownTimeoutMs,
            'MongoDB shutdown timed out'
          );
        } catch {
          shutdownTimedOut = true;
          processObject.exitCode = 1;
          logger.error('Failed to disconnect from MongoDB before shutdown deadline.');
        }

        if (shutdownTimedOut) logger.error('Server shutdown did not complete successfully.');
      })();

      return shutdownPromise;
    };

    processObject.on('SIGTERM', shutdown);
    processObject.on('SIGINT', shutdown);
    return { server, shutdown };
  } catch (error) {
    logger.error(
      error instanceof JwtSecretConfigurationError || error instanceof ProxyTrustConfigurationError
        ? error.message
        : error instanceof Error && error.message === 'MONGODB_URI must be configured'
          ? error.message
          : 'Failed to start server. Verify configuration and service availability.'
    );
    processObject.exitCode = 1;

    try {
      await closeHttpServer(server);
    } catch {
      logger.error('Failed to close the HTTP server after startup failure.');
    }

    if (connectionAttempted) {
      try {
        await mongooseClient.disconnect();
      } catch {
        logger.error('Failed to disconnect from MongoDB after startup failure.');
      }
    }
    return null;
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await startServer();
}

export { startServer, validateServerEnvironment };

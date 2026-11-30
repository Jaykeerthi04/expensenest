import { config } from 'dotenv';
import mongoose from 'mongoose';
import { pathToFileURL } from 'node:url';
import {
  JwtSecretConfigurationError,
  ProxyTrustConfigurationError,
  parseTrustedProxyConfiguration,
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

  const mongoAppUsername = environment.MONGO_APP_USERNAME;
  const mongoAppPassword = environment.MONGO_APP_PASSWORD;
  const hasMongoAppUsername = typeof mongoAppUsername === 'string' && mongoAppUsername.trim().length > 0;
  const hasMongoAppPassword = typeof mongoAppPassword === 'string' && mongoAppPassword.length > 0;
  if (hasMongoAppUsername !== hasMongoAppPassword) {
    throw new Error('MONGO_APP_USERNAME and MONGO_APP_PASSWORD must be configured together.');
  }

  const configuredPort = environment.PORT;
  const port = configuredPort === undefined
    ? 5000
    : typeof configuredPort === 'number'
      ? configuredPort
      : typeof configuredPort === 'string' && /^\d+$/.test(configuredPort)
        ? Number(configuredPort)
        : NaN;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const databaseName = environment.MONGODB_DB_NAME || 'expensenest';
  return {
    mongoUri: environment.MONGODB_URI,
    mongoOptions: {
      dbName: databaseName,
      ...(hasMongoAppUsername && hasMongoAppPassword
        ? { user: mongoAppUsername, pass: mongoAppPassword, authSource: databaseName }
        : {})
    },
    frontendOrigin,
    trustedProxyConfiguration: parseTrustedProxyConfiguration(
      environment.TRUST_PROXY,
      environment.TRUST_PROXY_HOPS,
      environment.RENDER,
      environment.NODE_ENV
    ),
    port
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
    const app = appFactory(settings.frontendOrigin, settings.trustedProxyConfiguration);

    connectionAttempted = true;
    const connection = await mongooseClient.connect(settings.mongoUri, settings.mongoOptions);

    logger.log(`MongoDB Connected: ${connection.connection.host}`);
    server = app.listen(settings.port, '0.0.0.0');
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

import { config } from 'dotenv';
import mongoose from 'mongoose';
import {
  JwtSecretConfigurationError,
  ProxyTrustConfigurationError,
  parseTrustedProxyAddresses,
  validateJwtSecret
} from './env.js';

config();

const startServer = async () => {
  validateJwtSecret(process.env.JWT_SECRET, process.env.NODE_ENV);

  const { createApp } = await import('./app.js');
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI must be configured');
  }

  const configuredFrontendOrigin = process.env.FRONTEND_URL?.trim();
  const isProduction = process.env.NODE_ENV === 'production';
  if (isProduction && !configuredFrontendOrigin) {
    throw new Error('FRONTEND_URL must be configured for production deployments');
  }

  const frontendOrigin = configuredFrontendOrigin || 'http://localhost:5173';
  if (frontendOrigin === '*') {
    throw new Error('FRONTEND_URL must be a specific frontend origin; wildcard CORS is not allowed');
  }

  const trustedProxyAddresses = parseTrustedProxyAddresses(process.env.TRUST_PROXY, process.env.NODE_ENV);
  const app = createApp(frontendOrigin, trustedProxyAddresses);
  const databaseName = process.env.MONGODB_DB_NAME || 'expensenest';
  const connection = await mongoose.connect(mongoUri, { dbName: databaseName });
  const port = process.env.PORT || 5000;

  console.log(`MongoDB Connected: ${connection.connection.host}`);
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

startServer().catch(error => {
  if (error instanceof JwtSecretConfigurationError) {
    console.error(error.message);
  } else if (error instanceof ProxyTrustConfigurationError) {
    console.error(error.message);
  } else {
    console.error('Failed to start server. Verify database configuration and availability.');
  }
  process.exitCode = 1;
});

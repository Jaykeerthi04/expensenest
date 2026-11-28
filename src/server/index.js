import { config } from 'dotenv';
import mongoose from 'mongoose';

config();

const startServer = async () => {
  const { createApp } = await import('./app.js');
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    throw new Error('MONGODB_URI must be configured');
  }

  const databaseName = process.env.MONGODB_DB_NAME || 'expensenest';
  const connection = await mongoose.connect(mongoUri, { dbName: databaseName });
  const port = process.env.PORT || 5000;
  const frontendOrigin = process.env.FRONTEND_URL || 'http://localhost:5173';
  const app = createApp(frontendOrigin);

  console.log(`MongoDB Connected: ${connection.connection.host}`);
  app.listen(port, () => {
    console.log(`Server running on port ${port}`);
  });
};

startServer().catch(() => {
  console.error('Failed to start server. Verify database configuration and availability.');
  process.exitCode = 1;
});

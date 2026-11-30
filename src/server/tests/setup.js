const testMongoUri = process.env.TEST_MONGODB_URI;
const isolationConfirmed = process.env.TEST_MONGODB_ISOLATION_CONFIRMED;

if (!testMongoUri) {
  throw new Error(
    'Backend integration tests require TEST_MONGODB_URI. Set it to a dedicated test MongoDB instance; MONGODB_URI is never used.'
  );
}

if (isolationConfirmed !== 'true') {
  throw new Error(
    'Backend integration tests require TEST_MONGODB_ISOLATION_CONFIRMED=true after independently verifying the MongoDB server is dedicated to testing.'
  );
}

if (process.env.MONGODB_URI && testMongoUri === process.env.MONGODB_URI) {
  throw new Error('TEST_MONGODB_URI must not be the same as MONGODB_URI.');
}

if (!/^mongodb(?:\+srv)?:\/\//.test(testMongoUri)) {
  throw new Error('TEST_MONGODB_URI must use the mongodb:// or mongodb+srv:// scheme.');
}

process.env.JWT_SECRET = 'expensenest-backend-test-only-secret';

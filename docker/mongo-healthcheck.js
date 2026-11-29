const databaseName = process.env.MONGO_INITDB_DATABASE;
const username = process.env.MONGO_APP_USERNAME;
const password = process.env.MONGO_APP_PASSWORD;

if (!databaseName || !username || !password) {
  throw new Error('MongoDB application credentials are not configured');
}

const database = db.getSiblingDB(databaseName);
if (database.auth(username, password) !== 1) {
  throw new Error('MongoDB application authentication failed');
}

if (database.adminCommand('ping').ok !== 1) {
  throw new Error('MongoDB ping failed');
}

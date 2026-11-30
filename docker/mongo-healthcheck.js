async function checkMongoHealth() {
  const databaseName = process.env.MONGO_INITDB_DATABASE;
  const username = process.env.MONGO_APP_USERNAME;
  const password = process.env.MONGO_APP_PASSWORD;

  if (!databaseName || !username || !password) {
    throw new Error('MongoDB application credentials are not configured');
  }

  const database = db.getSiblingDB(databaseName);
  const authentication = await database.auth(username, password);
  if (authentication.ok !== 1) {
    throw new Error('MongoDB application authentication failed');
  }

  const ping = await database.adminCommand('ping');
  if (ping.ok !== 1) {
    throw new Error('MongoDB ping failed');
  }
}

checkMongoHealth().then(
  () => quit(0),
  () => {
    print('MongoDB healthcheck failed.');
    quit(1);
  }
);

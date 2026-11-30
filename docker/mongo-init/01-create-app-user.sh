#!/bin/bash
set -Eeuo pipefail

: "${MONGO_APP_USERNAME:?MONGO_APP_USERNAME must be configured}"
: "${MONGO_APP_PASSWORD:?MONGO_APP_PASSWORD must be configured}"
: "${MONGO_INITDB_ROOT_USERNAME:?MONGO_INITDB_ROOT_USERNAME must be configured}"
: "${MONGO_INITDB_ROOT_PASSWORD:?MONGO_INITDB_ROOT_PASSWORD must be configured}"
: "${MONGO_INITDB_DATABASE:?MONGO_INITDB_DATABASE must be configured}"

mongosh \
  --quiet \
  --host 127.0.0.1 \
  "$MONGO_INITDB_DATABASE" \
  --eval '
    async function initializeMongo() {
      const admin = db.getSiblingDB("admin");
      const rootAuth = await admin.auth(
        process.env.MONGO_INITDB_ROOT_USERNAME,
        process.env.MONGO_INITDB_ROOT_PASSWORD
      );
      if (rootAuth.ok !== 1) {
        throw new Error("MongoDB initialization authentication failed");
      }

      const databaseName = process.env.MONGO_INITDB_DATABASE;
      const username = process.env.MONGO_APP_USERNAME;
      const database = db.getSiblingDB(databaseName);

      if (!(await database.getUser(username))) {
        await database.createUser({
          user: username,
          pwd: process.env.MONGO_APP_PASSWORD,
          roles: [{ role: "readWrite", db: databaseName }]
        });
      }
    }

    initializeMongo().then(
      () => quit(0),
      () => {
        print("MongoDB initialization failed.");
        quit(1);
      }
    );
  '

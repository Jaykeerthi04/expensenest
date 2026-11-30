# Backend integration tests

The backend integration suite uses the explicitly configured
`TEST_MONGODB_URI` and always selects the `expensenest_test` database. It never
loads dotenv files and never uses `MONGODB_URI` as a fallback.

The database name does **not** prove that the MongoDB server is isolated. The
test runner performs destructive cleanup of the `User` and `Expense`
collections in `expensenest_test` before and after the suite. Before setting
`TEST_MONGODB_ISOLATION_CONFIRMED=true`, independently verify that the URI
connects to a dedicated test MongoDB server or cluster that is not used by
development or production, and that its credentials are scoped to that test
environment. Do not set the confirmation variable merely because the database
name contains `_test`.

Configure both variables only after verification, then run:

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27018/expensenest_test'
$env:TEST_MONGODB_ISOLATION_CONFIRMED = 'true'
npx vitest run --config vitest.backend.config.js
```

For authenticated MongoDB, provide test-only credentials in the URI locally;
do not commit or share the URI. Backend tests replace `JWT_SECRET` with a
test-only value.

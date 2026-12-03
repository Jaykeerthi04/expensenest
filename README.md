# ExpenseNest - Personal Finance Management Application

![CI](https://github.com/Jaykeerthi04/expensenest/actions/workflows/ci.yml/badge.svg?branch=main)

ExpenseNest is a full-stack personal finance application for recording and reviewing expenses. It combines a React and TypeScript frontend with an Express API and MongoDB-backed, user-scoped data.

## Live Demo

[Open the deployed production application](https://expensenest.pages.dev)
> The backend runs on Render's free tier, so the first load may take up to a minute while it wakes.

## Architecture

![ExpenseNest architecture: React on Cloudflare Pages, Express API on Render, MongoDB Atlas, GitHub Actions CI](assets/expensenest-architecture.png)

## Features

- Register and sign in, manage a profile, and keep expense data scoped to the signed-in user.
- Create, edit, and delete expenses.
- Search expenses by notes; filter by category and date range; sort by date, amount, or notes.
- Review financial reports and analytics.
- Export all or filtered expenses as CSV.
- Import expenses from a JSON file without replacing existing expenses.
- Use a responsive interface for desktop and mobile layouts.


## Testing

The project uses Vitest and React Testing Library. Run the MongoDB-free frontend and unit test suite with:

```bash
npm test -- --run
```

Backend API integration tests use a separate Vitest configuration and require an isolated MongoDB test server. Read [src/server/tests/README.md](./src/server/tests/README.md) before configuring `TEST_MONGODB_URI`. The test setup clears collections in the `expensenest_test` database; do not point it at development or production data.

Run the backend suite only after confirming the MongoDB server is dedicated to testing and setting both required environment variables:

```powershell
$env:TEST_MONGODB_URI = 'mongodb://127.0.0.1:27018/expensenest_test'
$env:TEST_MONGODB_ISOLATION_CONFIRMED = 'true'
npx vitest run --config vitest.backend.config.js
```

Other project checks:

```bash
npm run typecheck
npm run lint
npm run build
```

## Tech Stack

### Frontend

- React 18
- TypeScript
- Vite
- Tailwind CSS
- Framer Motion
- React Router DOM
- Axios

### Backend

- Node.js
- Express
- Mongoose
- Zod
- JSON Web Tokens (JWT)
- bcryptjs
- CORS and express-rate-limit

### Database

- MongoDB, including MongoDB Atlas for the deployed application

### Testing

- Vitest
- React Testing Library and jsdom
- MongoDB-backed API integration tests

### DevOps

- GitHub Actions
- Docker and Docker Compose
- Nginx

### Deployment

- Cloudflare Pages (frontend)
- Render Web Service using Docker (backend)
- MongoDB Atlas M0 (database)

## Security

- JWTs authenticate API requests and expire after seven days.
- Passwords are hashed with bcryptjs before storage.
- Expense reads are scoped to the authenticated user; update and delete operations verify record ownership.
- Zod validates authentication, profile, and expense request data on the server.
- CORS allows the configured `FRONTEND_URL` origin and credentialed requests.
- Login attempts are limited to 10 per 15 minutes, and registrations to 5 per hour.
- In production, configure trusted proxies explicitly. Use `TRUST_PROXY` with trusted IP addresses/CIDRs for deployments that need address-based proxy trust; Render uses `RENDER=true` and `TRUST_PROXY_HOPS=1`. Do not configure both proxy settings.

## CI/CD

GitHub Actions runs the CI workflow on pushes to `main` and `feature/production-upgrade`, and on pull requests targeting `main`. It installs from the committed lockfile with `npm ci`, then runs the production build, TypeScript check, lint, MongoDB-free test suite, and backend API integration suite against a dedicated MongoDB service. A separate Docker runtime workflow builds the images, starts the Compose stack with MongoDB, and checks container health, backend readiness, API proxying, and frontend route fallback. It runs on pushes to `main` and `feature/production-upgrade`, pull requests to `main`, and manual dispatch.

## Getting Started

### Prerequisites
- Node.js 24 LTS for local development
- MongoDB Atlas account or Docker Engine with Docker Compose v2
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone https://github.com/Jaykeerthi04/expensenest.git
cd expensenest
```

2. Install dependencies:
```bash
npm install
```

3. Create a `.env` file in the root directory with the following variables:
```env
NODE_ENV=development
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret_key
PORT=5000
FRONTEND_URL=http://localhost:8080
VITE_API_URL=http://localhost:5000
```

For host-based local development, leave `TRUST_PROXY` unset. `FRONTEND_URL` must match the browser origin; Vite is configured to serve on port 8080. `VITE_API_URL` is the frontend's API base URL. Docker Compose separately uses the frontend origin on port 8080 and builds with the same-origin API base `/`.

4. Start the development servers:

In one terminal (for backend):
```bash
npm run server
```

In another terminal (for frontend):
```bash
npm run dev
```

5. Open http://localhost:8080 in your browser

### Backend Operations

- `GET /api/test` is a liveness check. It confirms the HTTP application is responding but does not check MongoDB.
- `GET /api/health/ready` is a readiness check. It returns `200` with `{"status":"ready"}` only when Mongoose is connected; while MongoDB is disconnected or connecting it returns `503` with `{"status":"not_ready"}`. Responses do not include database details.
- Configure the hosting platform's deployment health check to use `/api/health/ready`, so traffic is sent only after the backend is ready to serve database-dependent requests.
- On `SIGTERM` or `SIGINT`, the backend stops accepting new connections, allows active requests to finish, then disconnects from MongoDB. HTTP draining and MongoDB disconnection each have a bounded timeout. If HTTP draining times out, remaining connections are force-closed before MongoDB cleanup; if either phase fails or times out, the process records a nonzero exit status and does not report a successful shutdown.

Backend environment variables:

- Required: `MONGODB_URI`, `JWT_SECRET` (at least 32 non-whitespace characters in production), and `FRONTEND_URL` (required in production). Production proxy trust must use either explicit `TRUST_PROXY` IPs/CIDRs or the Render-only `TRUST_PROXY_HOPS=1` setting with `RENDER=true`.
- `NODE_ENV=production` selects production validation and must be set in production.
- Optional: `PORT` (defaults to `5000` when not supplied) and `MONGODB_DB_NAME` (defaults to `expensenest`).

## Docker Deployment

The Docker setup builds the Vite frontend and runs Express using Node.js 24 on Debian Bookworm. The backend runs as a non-root user. Nginx serves the frontend and proxies `/api/` requests to the backend over a private Docker network. Browser requests use the same origin; the backend container hostname is not exposed to browser JavaScript.

The Docker runtime GitHub Actions workflow builds the frontend and backend images, starts the local MongoDB Compose stack, and checks service health, backend readiness, API proxying, and frontend route fallback. It also validates the Atlas-mode Compose configuration. These automated checks do not replace production monitoring, backups, or deployment-specific verification.

### Environment and secrets

Copy `.env.example` to `.env` only if you do not already have a `.env` file, then replace every placeholder before starting containers. Do not overwrite or expose an existing `.env`. The example contains placeholders only.

- `VITE_API_URL` is a frontend **build-time** setting. Compose explicitly builds with `/`; it is embedded in the built assets and is not changed by setting a runtime container variable.
- `NODE_ENV`, `PORT`, `MONGODB_URI`, `MONGODB_DB_NAME`, `JWT_SECRET`, `FRONTEND_URL`, and `MONGO_APP_USERNAME` / `MONGO_APP_PASSWORD` are backend **runtime** settings. The local Compose overlay supplies the local MongoDB URI and app credentials.
- `FRONTEND_URL` must match the browser-facing origin. With defaults, use `http://localhost:8080`.
- Compose fixes `TRUST_PROXY` to Nginx's exact address, `172.30.0.2`, and Nginx overwrites `X-Forwarded-For` with the connecting client's address. Do not broaden this trust setting. If the `172.30.0.0/29` subnet conflicts with a host or VPN route, change the subnet and Nginx static IP together with the backend `TRUST_PROXY` value, preserving exact-IP trust.
- For Compose `.env` values containing `$`, use the documented Compose escaping or single-quoted literal syntax. Local MongoDB app credentials are passed separately to Mongoose as connection options, not interpolated into a URI, so URI-reserved password characters do not corrupt the connection string.
- Never commit real secrets or bake them into images. `.env` is excluded from Docker build contexts. Use your deployment platform's secret management for shared or production deployments; local `.env` values are not an encrypted secret store.

### Local MongoDB Compose mode

1. Replace the local root and application credential placeholders in `.env` with strong, unique values. The backend connects as the database-scoped app user, not as the MongoDB root user.
2. Build and start the application and MongoDB:

   ```powershell
   docker compose --env-file .env -f compose.yaml -f compose.local.yaml up --build
   ```

3. Open `http://localhost:8080`. The MongoDB port is not published to the host. The backend waits for MongoDB's health check before starting, and Nginx waits for backend readiness.

The MongoDB initialization script creates the app user with `readWrite` access to the configured application database. The MongoDB health check authenticates using that app account, so the backend waits until user initialization is complete. The official MongoDB image runs initialization scripts only when it initializes a **fresh data volume**. Editing the script, credentials, or database variables does not re-run initialization against an existing volume; update users deliberately using MongoDB administration procedures. The named volume `${COMPOSE_PROJECT_NAME:-expensenest}_mongodb_data` persists data across ordinary container recreation.

Stop containers without deleting the database volume:

```powershell
docker compose --env-file .env -f compose.yaml -f compose.local.yaml down
```

Do not use `down -v` as routine cleanup. A named volume is persistence, not a backup. Back up MongoDB using MongoDB Database Tools (`mongodump`/`mongorestore`) or an equivalent verified process, protect backups as sensitive data, and regularly test restoration. Keep backup credentials out of command history and logs.

### MongoDB Atlas Compose mode

1. Set `MONGODB_URI` in `.env` to the Atlas connection string and set `MONGODB_DB_NAME` as needed. Use an Atlas database user with only the permissions the app requires. URL-encode reserved characters in credentials embedded in an Atlas URI.
2. Configure Atlas Network Access to allow the backend host's actual outbound IP. Do not use an unrestricted allow-all rule as a workaround.
3. Start only the base Compose stack:

   ```powershell
   docker compose --env-file .env -f compose.yaml up --build
   ```

This mode does not start the local MongoDB service or create/use its volume. The backend has outbound connectivity for Atlas; the database-only network in local mode is isolated and MongoDB is not published.

### Health checks, security, and troubleshooting

- Nginx `GET /healthz` is its local serving health endpoint. `GET /api/test` is backend liveness; `GET /api/health/ready` returns 200 only when Mongoose is connected and 503 otherwise. Compose uses readiness to order frontend startup after the backend.
- Compose health checks help detect startup and local service health problems; they do not replace monitoring, alerting, or backups.
- Backend shutdown has a 25-second container grace period, allowing both configured 10-second HTTP-drain and database-disconnect deadlines to complete before Docker force-stops the process.
- Only the Nginx port (8080 by default) is published. The backend has no host-published port; MongoDB has no host-published port. MongoDB is isolated on a private database network in local mode.
- The Compose Nginx listener is plain HTTP for local use. Public deployments need an intentional TLS and external-proxy configuration; do not extend proxy trust to arbitrary forwarded headers. Ensure any additional proxy chain has explicit trusted addresses and that Nginx continues to sanitize forwarded client IP headers.
- Validate Compose files without printing resolved environment values with:

  ```powershell
  docker compose --env-file .env -f compose.yaml config --quiet
  docker compose --env-file .env -f compose.yaml -f compose.local.yaml config --quiet
  ```

- If the backend does not become healthy, check that `MONGODB_URI` points to the selected database, local credentials match those initialized in the fresh volume, `JWT_SECRET` meets production requirements, and `TRUST_PROXY` still matches Nginx's exact address. For Atlas, verify DNS, TLS, credentials, and network allowlisting. Avoid printing `docker compose config` output because it can contain resolved secrets.

## Deployment

ExpenseNest is deployed with Cloudflare Pages for the frontend, a Docker-based Render Web Service for the backend, and MongoDB Atlas M0 for the database. The production deployment branch is `main`.

### Frontend: Cloudflare Pages

Connect the GitHub repository to Cloudflare Pages and configure:

- Production branch: `main`
- Build command: `npm run build`
- Build output directory: `dist`
- Build-time environment variable: `VITE_API_URL=https://expensenest-api.onrender.com`

Set `VITE_API_URL` to the backend origin exactly as shown, without an `/api` suffix. The deployed frontend is https://expensenest.pages.dev.

### Backend: Render Docker Web Service

Connect the GitHub repository to a Render Web Service and configure:

- Deployment branch: `main`
- Runtime: Docker
- Dockerfile path: `src/server/Dockerfile`
- Docker build context: `.`
- Health check path: `/api/health/ready`

Configure these environment variables in Render:

- `NODE_ENV=production`
- `MONGODB_URI`: MongoDB Atlas connection string for the ExpenseNest database
- `MONGODB_DB_NAME=expensenest` (optional; this is the application default)
- `JWT_SECRET`: securely generated production secret of at least 32 non-whitespace characters
- `FRONTEND_URL=https://expensenest.pages.dev`
- `TRUST_PROXY_HOPS=1`

Render supplies `PORT` and `RENDER=true`. Keep `TRUST_PROXY` unset; the backend requires the Render marker and the explicit one-hop `TRUST_PROXY_HOPS=1` setting. The deployed backend is https://expensenest-api.onrender.com.

### Database: MongoDB Atlas M0

Use the Atlas connection string in `MONGODB_URI`. Create a dedicated ExpenseNest application database user with only the permissions needed by the application on the `expensenest` database. Do not use an Atlas administrative account or reuse development credentials. Store the URI and credentials only in Render's environment settings, and configure Atlas network access for the deployed backend as appropriate.

Render's free service may sleep when idle, so cold starts are expected when it wakes. Free-service availability is subject to Render's current plan and policies; permanent free availability is not guaranteed.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is licensed under the MIT License - see the LICENSE file for details.

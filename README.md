                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             [![build passing](https://github.com/Jaykeerthi04/expensenest/actions/workflows/ci.yml/badge.svg)](https://github.com/Jaykeerthi04/expensenest/actions/workflows/ci.yml)

                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             # ExpenseNest - Personal Finance Management Application

ExpenseNest is a modern, user-friendly expense tracking application built with React, TypeScript, and Node.js. It helps users manage their personal finances with an intuitive interface and powerful features.

## Features

- 🔐 Secure user authentication
- 👤 Customizable user profiles
- 💰 Expense tracking and management
- ☁️ Server-side expense persistence in MongoDB, scoped per user
- ✅ Server-side input validation with Zod on authentication and expense routes
- 📊 Financial reports and analytics
- 📄 CSV export of filtered expense reports
- 🎨 Modern and responsive UI with Tailwind CSS
- ⚡ Fast and reliable performance with Vite

## Testing

The project uses Vitest and React Testing Library. Run the MongoDB-free suite with:

```powershell
npx vitest run --exclude src/server/tests/api.test.js
```

The backend API integration suite requires a dedicated MongoDB test instance and explicit isolation confirmation. Read [src/server/tests/README.md](./src/server/tests/README.md) before configuring `TEST_MONGODB_URI`; do not run that suite against development or production data.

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
- MongoDB
- JWT Authentication
- bcryptjs
- CORS

## Security

- JWT-based authentication protects user sessions and API requests.
- Passwords are hashed with bcryptjs before they are stored.
- Data-level isolation ensures users can only access their own expenses, with ownership checks on update and delete operations.
- CORS is restricted to the configured frontend origin through `FRONTEND_URL`.
- Server-side request validation is enforced with Zod on authentication and expense routes.

## CI/CD

GitHub Actions automatically runs the build, lint, and test checks on pushes to `main` and pull requests targeting `main`. The [build passing badge](https://github.com/Jaykeerthi04/expensenest/actions/workflows/ci.yml) at the top of this README links to the workflow status.

## Getting Started

### Prerequisites
- Node.js (v14 or higher)
- MongoDB Atlas account
- npm or yarn

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/expensenest.git
cd expensenest
```

2. Install dependencies:
```bash
npm install
```

3. Create a `.env` file in the root directory with the following variables:
```env
MONGODB_URI=your_mongodb_connection_string
JWT_SECRET=your_jwt_secret_key
PORT=5000
```

4. Start the development servers:

In one terminal (for backend):
```bash
npm run server
```

In another terminal (for frontend):
```bash
npm run dev
```

5. Open http://localhost:5173 in your browser

### Backend Operations

- `GET /api/test` is a liveness check. It confirms the HTTP application is responding but does not check MongoDB.
- `GET /api/health/ready` is a readiness check. It returns `200` with `{"status":"ready"}` only when Mongoose is connected; while MongoDB is disconnected or connecting it returns `503` with `{"status":"not_ready"}`. Responses do not include database details.
- Configure the hosting platform's deployment health check to use `/api/health/ready`, so traffic is sent only after the backend is ready to serve database-dependent requests.
- On `SIGTERM` or `SIGINT`, the backend stops accepting new connections, allows active requests to finish, then disconnects from MongoDB. HTTP draining and MongoDB disconnection each have a bounded timeout. If HTTP draining times out, remaining connections are force-closed before MongoDB cleanup; if either phase fails or times out, the process records a nonzero exit status and does not report a successful shutdown.

Backend environment variables:

- Required: `MONGODB_URI`, `JWT_SECRET` (at least 32 non-whitespace characters in production), `FRONTEND_URL` (required in production), and `TRUST_PROXY` (required in production; explicit trusted proxy IPs/CIDRs only).
- `NODE_ENV=production` selects production validation and must be set in production.
- Optional: `PORT` (defaults to `5000` when not supplied) and `MONGODB_DB_NAME` (defaults to `expensenest`).

## Deployment

### Frontend Deployment (Vercel)

1. Create a Vercel account at vercel.com
2. Install Vercel CLI:
```bash
npm install -g vercel
```
3. Deploy:
```bash
vercel
```
4. Set environment variables in Vercel:
   - `VITE_API_URL` (required): The deployed backend API origin/base URL used by the frontend. The frontend appends its existing `/api/...` routes, so configure the backend base URL, not a specific endpoint. Do not include a trailing slash.

### Backend Deployment (Render)

1. Create a Render account at render.com
2. Create a new Web Service
3. Connect your GitHub repository
4. Configure the service:
   - Build Command: `npm install`
   - Start Command: `node src/server/index.js`
5. Add environment variables:
   - `NODE_ENV` (required): `production`
   - `MONGODB_URI` (required): The MongoDB connection string for the deployed application
   - `JWT_SECRET` (required): A securely generated secret; never commit or share its value
   - `FRONTEND_URL` (required): The deployed frontend origin, without a path. CORS allows this configured origin only; wildcard origins are not supported.
   - `TRUST_PROXY` (required in production): Comma-separated IP addresses or CIDR ranges for the reverse proxies that connect directly to the service. Obtain and verify these from the hosting/network configuration. Do not use `true`, `*`, or broad catch-all ranges. Configure the proxy to overwrite or sanitize `X-Forwarded-For`; requests from untrusted peers are not trusted for client IP identification. Local development leaves this unset.
   - `MONGODB_DB_NAME` (optional): The database name; defaults to `expensenest`

   Render supplies `PORT` to the service automatically. The server retains its local-development port fallback when `PORT` is not set.

   If the hosting platform does not provide stable, verifiable proxy source addresses, do not broaden `TRUST_PROXY` to compensate. Use a deployment/network configuration with explicit trusted proxy ranges or enforce equivalent rate limits at the platform edge.

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

## License

This project is licensed under the MIT License - see the LICENSE file for details. 
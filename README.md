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

The project uses Vitest and React Testing Library. The test suite contains 14 tests covering the authentication flow, expense CRUD operations, and API and network error handling.

Run the tests with:
```bash
npm test -- --run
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
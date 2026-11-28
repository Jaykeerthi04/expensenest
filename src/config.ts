const configuredApiUrl = import.meta.env.VITE_API_URL?.trim();

if (import.meta.env.PROD && !configuredApiUrl) {
  throw new Error('VITE_API_URL must be configured for production builds.');
}

const config = {
  API_URL: (configuredApiUrl || 'http://localhost:5000').replace(/\/+$/, ''),
};

export default config;
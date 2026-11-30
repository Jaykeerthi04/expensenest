import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('API URL configuration', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('fails clearly when a production API URL is missing', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_API_URL', '   ');

    await expect(import('./config')).rejects.toThrow(
      'VITE_API_URL must be configured for production builds.'
    );
  });

  it('uses the configured Vite API URL in production', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_API_URL', 'https://backend.example.test/base/');

    const { default: config } = await import('./config');

    expect(config.API_URL).toBe('https://backend.example.test/base');
  });

  it('trims whitespace around the production API URL', async () => {
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_API_URL', '  https://backend.example.test/base  ');

    const { default: config } = await import('./config');

    expect(config.API_URL).toBe('https://backend.example.test/base');
  });

  it('keeps the localhost fallback in development when no URL is configured', async () => {
    vi.stubEnv('PROD', false);
    vi.stubEnv('VITE_API_URL', '');

    const { default: config } = await import('./config');

    expect(config.API_URL).toBe('http://localhost:5000');
  });
});

import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appModulePath = './app.js';
const jwtSecret = 'phase-9-4-test-secret-that-is-long-enough';
let server: Server;
let originalJwtSecret: string | undefined;

const createExpiredToken = () => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ userId: 'user-id', exp: 1 })).toString('base64url');
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac('sha256', jwtSecret).update(unsignedToken).digest('base64url');
  return `${unsignedToken}.${signature}`;
};

const send = (
  path: string,
  options: {
    method?: string;
    body?: Record<string, string>;
    headers?: Record<string, string>;
  } = {}
): Promise<{ status: number; headers: IncomingHttpHeaders; body: { message?: string } }> => {
  const address = server.address() as AddressInfo;

  return new Promise((resolve, reject) => {
    const outgoingRequest = request({
      hostname: '127.0.0.1',
      port: address.port,
      path,
      method: options.method ?? 'GET',
      headers: {
        ...(options.body && { 'Content-Type': 'application/json' }),
        ...options.headers
      }
    }, response => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { responseBody += chunk; });
      response.on('end', () => {
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: responseBody ? JSON.parse(responseBody) : {}
        });
      });
    });

    outgoingRequest.on('error', reject);
    if (options.body) outgoingRequest.end(JSON.stringify(options.body));
    else outgoingRequest.end();
  });
};

const startApp = async () => {
  const appModule = await import(appModulePath);
  server = appModule.createApp().listen(0);
};

describe('authentication rate limiting and JWT validation', () => {
  beforeEach(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = jwtSecret;
    await startApp();
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (originalJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = originalJwtSecret;
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('limits login attempts per client IP and returns standard headers', async () => {
    const userModel = await import(appModulePath).then(module => module.User);
    vi.spyOn(userModel, 'findOne').mockResolvedValue(null);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await send('/api/auth/login', {
        method: 'POST',
        body: { email: `user-${attempt}@example.test`, password: 'valid-password' }
      });
      expect(response.status).toBe(401);
    }

    const limited = await send('/api/auth/login', {
      method: 'POST',
      body: { email: 'another-user@example.test', password: 'valid-password' }
    });

    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ message: 'Too many authentication attempts. Please try again later.' });
    expect(limited.headers['ratelimit-limit']).toBe('10');
    expect(limited.headers['ratelimit-policy']).toContain('10');
  });

  it('limits registration attempts independently and does not limit unrelated routes', async () => {
    const userModel = await import(appModulePath).then(module => module.User);
    vi.spyOn(userModel, 'findOne').mockResolvedValue({} as never);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await send('/api/auth/register', {
        method: 'POST',
        body: {
          username: 'Test User',
          email: `existing-${attempt}@example.test`,
          password: 'valid-password'
        }
      });
      expect(response.status).toBe(400);
    }

    const limited = await send('/api/auth/register', {
      method: 'POST',
      body: { username: 'Test User', email: 'another@example.test', password: 'valid-password' }
    });
    const unrelated = await send('/api/test');

    expect(limited.status).toBe(429);
    expect(limited.body).toEqual({ message: 'Too many authentication attempts. Please try again later.' });
    expect(limited.headers['ratelimit-limit']).toBe('5');
    expect(unrelated.status).toBe(200);
  });

  it('does not trust spoofed forwarded IP headers when proxy trust is not configured', async () => {
    const userModel = await import(appModulePath).then(module => module.User);
    vi.spyOn(userModel, 'findOne').mockResolvedValue(null);

    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await send('/api/auth/login', {
        method: 'POST',
        body: { email: `user-${attempt}@example.test`, password: 'valid-password' },
        headers: { 'X-Forwarded-For': `198.51.100.${attempt + 1}` }
      });
      expect(response.status).toBe(401);
    }

    const limited = await send('/api/auth/login', {
      method: 'POST',
      body: { email: 'last-user@example.test', password: 'valid-password' },
      headers: { 'X-Forwarded-For': '203.0.113.1' }
    });
    expect(limited.status).toBe(429);
  });

  it.each([
    ['invalid', 'not-a-valid-jwt'],
    ['expired', createExpiredToken()]
  ])('returns the same 401 response for %s JWTs', async (_kind, token) => {
    const response = await send('/api/user/profile', {
      headers: { Authorization: `Bearer ${token}` }
    });

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ message: 'Please authenticate' });
  });
});

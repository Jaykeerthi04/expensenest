import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let server: Server;
let originalJwtSecret: string | undefined;
const appModulePath = './app.js';

const sendJson = (path: string, method: string, body: string, headers: Record<string, string> = {}): Promise<{
  status: number;
  headers: IncomingHttpHeaders;
  body: { message?: string; profilePic?: string };
}> => {
  const address = server.address() as AddressInfo;

  return new Promise((resolve, reject) => {
    const outgoingRequest = request({
      hostname: '127.0.0.1',
      port: address.port,
      path,
      method,
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        ...headers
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
    outgoingRequest.end(body);
  });
};

const createToken = (secret: string) => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ userId: '507f1f77bcf86cd799439011' })).toString('base64url');
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac('sha256', secret).update(unsignedToken).digest('base64url');
  return `${unsignedToken}.${signature}`;
};

describe('JSON request body limit', () => {
  beforeEach(async () => {
    originalJwtSecret = process.env.JWT_SECRET;
    const { createApp } = await import(appModulePath);
    server = createApp().listen(0);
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

  it('keeps the existing 100 KB limit for unrelated JSON requests', async () => {
    const response = await sendJson('/api/test', 'POST', `"${'a'.repeat(100 * 1024)}"`);

    expect(response.status).toBe(413);
    expect(response.body).toEqual({ message: 'Request body is too large.' });
  });

  it('accepts a maximum-size profile image within the profile-specific body limit', async () => {
    const { User } = await import(appModulePath);
    const secret = 'profile-body-limit-test-secret';
    process.env.JWT_SECRET = secret;
    const user = {
      _id: '507f1f77bcf86cd799439011',
      username: 'Test User',
      email: 'user@example.test',
      profilePic: undefined as string | undefined,
      createdAt: new Date(),
      save: vi.fn().mockResolvedValue(undefined)
    };
    vi.spyOn(User, 'findById')
      .mockResolvedValueOnce(user as never)
      .mockResolvedValueOnce(user as never);

    const imageBytes = Buffer.alloc(2 * 1024 * 1024, 0x01);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(imageBytes);
    const profilePic = `data:image/png;base64,${imageBytes.toString('base64')}`;
    const response = await sendJson('/api/user/profile', 'PUT', JSON.stringify({
      username: 'Test User',
      profilePic
    }), {
      Authorization: `Bearer ${createToken(secret)}`
    });

    expect(response.status).toBe(200);
    expect(response.body.profilePic).toBe(profilePic);
  });
});

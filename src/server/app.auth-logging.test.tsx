import { request, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const appModulePath = './app.js';
const sensitiveValues = [
  'private.user@example.test',
  'private-password-123',
  'private.jwt.token',
  'sensitive backend failure'
];
let server: Server;

const postJson = (path: string, body: Record<string, string>) => {
  const address = server.address() as AddressInfo;

  return new Promise<number>((resolve, reject) => {
    const outgoingRequest = request({
      hostname: '127.0.0.1',
      port: address.port,
      path,
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    }, response => {
      response.resume();
      response.on('end', () => resolve(response.statusCode ?? 0));
    });

    outgoingRequest.on('error', reject);
    outgoingRequest.end(JSON.stringify(body));
  });
};

describe('backend authentication logging', () => {
  beforeEach(async () => {
    const { createApp } = await import(appModulePath);
    server = createApp().listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it.each([
    ['/api/auth/login', 'Login failed', { email: sensitiveValues[0], password: sensitiveValues[1] }],
    ['/api/auth/register', 'Registration failed', {
      username: 'Private User',
      email: sensitiveValues[0],
      password: sensitiveValues[1]
    }]
  ])('does not log sensitive data when %s fails', async (path, safeMessage, body) => {
    const { User } = await import(appModulePath);
    vi.spyOn(User, 'findOne').mockRejectedValue(new Error(sensitiveValues[3]));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const statusCode = await postJson(path, body);

    expect(statusCode).toBe(500);
    expect(errorSpy).toHaveBeenCalledWith(safeMessage);
    const capturedLogs = JSON.stringify(errorSpy.mock.calls);
    for (const value of sensitiveValues) {
      expect(capturedLogs).not.toContain(value);
    }
  });
});

import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';

const appModulePath = './app.js';
let server: Server;

const send = (
  path: string,
  method = 'GET',
  body?: string
): Promise<{ status: number; headers: IncomingHttpHeaders; body: Record<string, unknown> }> => {
  const address = server.address() as AddressInfo;

  return new Promise((resolve, reject) => {
    const outgoingRequest = request({
      hostname: '127.0.0.1',
      port: address.port,
      path,
      method,
      headers: {
        Connection: 'close',
        ...(body && {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        })
      }
    }, response => {
      let responseBody = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { responseBody += chunk; });
      response.on('end', () => resolve({
        status: response.statusCode ?? 0,
        headers: response.headers,
        body: responseBody ? JSON.parse(responseBody) : {}
      }));
    });

    outgoingRequest.on('error', reject);
    outgoingRequest.end(body);
  });
};

const startApp = async (isDatabaseReady: () => boolean) => {
  const { createApp } = await import(appModulePath);
  server = createApp('http://localhost:5173', [], isDatabaseReady).listen(0);
  await new Promise<void>((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
};

describe('backend operational endpoints and errors', () => {
  afterEach(async () => {
    vi.restoreAllMocks();
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('keeps the existing test endpoint as a lightweight liveness check', async () => {
    await startApp(() => false);

    const response = await send('/api/test');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ message: 'Server is running!' });
  }, 15_000);

  it('returns ready only when the MongoDB readiness check succeeds', async () => {
    const readiness = vi.fn(() => true);
    await startApp(readiness);

    const response = await send('/api/health/ready');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ready' });
    expect(readiness).toHaveBeenCalledOnce();
  });

  it('returns a minimal 503 response when MongoDB is not ready', async () => {
    await startApp(() => false);

    const response = await send('/api/health/ready');

    expect(response.status).toBe(503);
    expect(response.body).toEqual({ status: 'not_ready' });
  });

  it('returns a safe consistent 500 response for unexpected parser errors', async () => {
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {});
    await startApp(() => true);

    const response = await send('/api/auth/login', 'POST', '{malformed-json');

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: 'Server error' });
    expect(JSON.stringify(response.body)).not.toContain('Unexpected');
    expect(logger).toHaveBeenCalledWith('Unhandled request error');
  });
});

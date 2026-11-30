import { request, type IncomingHttpHeaders, type Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const appModulePath = './app.js';
const configuredFrontendOrigin = 'https://frontend.example.test';
let server: Server;

const getResponseHeaders = (
  origin: string,
  method = 'GET',
  requestedMethod?: string
): Promise<IncomingHttpHeaders> => {
  const address = server.address() as AddressInfo;

  return new Promise((resolve, reject) => {
    const outgoingRequest = request({
      hostname: '127.0.0.1',
      port: address.port,
      path: '/api/test',
      method,
      headers: {
        Origin: origin,
        ...(requestedMethod && { 'Access-Control-Request-Method': requestedMethod })
      }
    }, response => {
      response.resume();
      response.on('end', () => resolve(response.headers));
    });

    outgoingRequest.on('error', reject);
    outgoingRequest.end();
  });
};

describe('API CORS configuration', () => {
  beforeEach(async () => {
    const { createApp } = await import(appModulePath);
    server = createApp(configuredFrontendOrigin).listen(0);
    await new Promise<void>((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  });

  afterEach(async () => {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
      });
    }
  });

  it('allows the configured frontend origin', async () => {
    const headers = await getResponseHeaders(configuredFrontendOrigin);

    expect(headers['access-control-allow-origin']).toBe(configuredFrontendOrigin);
  });

  it('allows the configured frontend origin and requested method on preflight', async () => {
    const headers = await getResponseHeaders(configuredFrontendOrigin, 'OPTIONS', 'POST');
    const allowedMethods = headers['access-control-allow-methods'];

    expect(headers['access-control-allow-origin']).toBe(configuredFrontendOrigin);
    expect(allowedMethods?.split(',').map(method => method.trim())).toContain('POST');
  });

  it('does not allow an unrelated origin', async () => {
    const headers = await getResponseHeaders('https://unrelated.example.test');

    expect(headers['access-control-allow-origin']).toBeUndefined();
  });
});

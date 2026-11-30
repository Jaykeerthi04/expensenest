import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

const serverModulePath = './index.js';
const validEnvironment = {
  NODE_ENV: 'test',
  JWT_SECRET: 'test-only-secret',
  MONGODB_URI: 'mongodb://127.0.0.1:27018/test',
  FRONTEND_URL: 'http://localhost:5173'
};

class FakeProcess extends EventEmitter {
  exitCode?: number;
}

class FakeServer extends EventEmitter {
  listening = false;
  closeAllConnections = vi.fn(() => {
    this.listening = false;
  });

  constructor(
    private readonly closeBehavior: 'complete' | 'hang' = 'complete',
    private readonly calls: string[] = []
  ) {
    super();
  }

  close(callback: (error?: Error) => void) {
    this.calls.push('http.close');
    if (this.closeBehavior === 'complete') {
      this.listening = false;
      queueMicrotask(() => callback());
    }
    return this;
  }
}

const createDependencies = (options: {
  connect?: () => Promise<{ connection: { host: string } }>;
  disconnect?: () => Promise<void>;
  server?: FakeServer;
  calls?: string[];
} = {}) => {
  const calls = options.calls ?? [];
  const server = options.server ?? new FakeServer('complete', calls);
  const app = {
    listen: vi.fn(() => {
      queueMicrotask(() => {
        server.listening = true;
        server.emit('listening');
      });
      return server;
    })
  };
  const mongooseClient = {
    connect: vi.fn(options.connect ?? (async () => {
      calls.push('mongo.connect');
      return { connection: { host: 'database-host' } };
    })),
    disconnect: vi.fn(options.disconnect ?? (async () => {
      calls.push('mongo.disconnect');
    }))
  };
  const processObject = new FakeProcess();
  const logger = { log: vi.fn(), error: vi.fn() };

  return { app, calls, logger, mongooseClient, processObject, server };
};

describe('backend startup and shutdown lifecycle', () => {
  it('closes HTTP before MongoDB and makes shutdown idempotent', async () => {
    const { startServer } = await import(serverModulePath);
    const calls: string[] = [];
    const dependencies = createDependencies({ calls });
    const running = await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(running).not.toBeNull();
    expect(dependencies.app.listen).toHaveBeenCalledWith(5000, '0.0.0.0');
    const shutdownOne = running!.shutdown();
    const shutdownTwo = running!.shutdown();
    await Promise.all([shutdownOne, shutdownTwo]);

    expect(calls).toEqual(['mongo.connect', 'http.close', 'mongo.disconnect']);
    expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce();
  });

  it('handles repeated termination signals using the same cleanup path', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();
    await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    dependencies.processObject.emit('SIGTERM');
    dependencies.processObject.emit('SIGINT');
    await vi.waitFor(() => expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce());

    expect(dependencies.server.closeAllConnections).not.toHaveBeenCalled();
  });

  it('forces connections closed and sets failure status when shutdown times out', async () => {
    const { startServer } = await import(serverModulePath);
    const server = new FakeServer('hang');
    const dependencies = createDependencies({ server });
    const running = await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger,
      shutdownTimeoutMs: 10
    });

    await running!.shutdown();

    expect(server.closeAllConnections).toHaveBeenCalledOnce();
    expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce();
    expect(dependencies.processObject.exitCode).toBe(1);
    expect(dependencies.logger.error).toHaveBeenCalledWith('Server shutdown did not complete successfully.');
  });

  it('bounds a hanging MongoDB disconnect after HTTP closure and keeps repeated shutdown idempotent', async () => {
    const { startServer } = await import(serverModulePath);
    const calls: string[] = [];
    const dependencies = createDependencies({
      calls,
      disconnect: () => {
        calls.push('mongo.disconnect');
        return new Promise(() => {});
      }
    });
    const running = await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger,
      shutdownTimeoutMs: 10
    });

    const shutdownOne = running!.shutdown();
    const shutdownTwo = running!.shutdown();
    expect(shutdownTwo).toBe(shutdownOne);
    await shutdownOne;

    expect(calls).toEqual(['mongo.connect', 'http.close', 'mongo.disconnect']);
    expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce();
    expect(dependencies.processObject.exitCode).toBe(1);
    expect(dependencies.logger.error).toHaveBeenCalledWith(
      'Failed to disconnect from MongoDB before shutdown deadline.'
    );
    expect(dependencies.logger.error).toHaveBeenCalledWith(
      'Server shutdown did not complete successfully.'
    );
  });

  it('disconnects MongoDB and reports a safe startup error when connection fails', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies({
      connect: async () => {
        throw new Error('connection string must not appear in logs');
      }
    });

    const running = await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(running).toBeNull();
    expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce();
    expect(dependencies.logger.error).toHaveBeenCalledWith(
      'Failed to start server. Verify configuration and service availability.'
    );
    expect(JSON.stringify(dependencies.logger.error.mock.calls)).not.toContain('connection string');
    expect(dependencies.app.listen).not.toHaveBeenCalled();
    expect(dependencies.processObject.exitCode).toBe(1);
  });

  it('disconnects MongoDB after an HTTP listen error', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();
    dependencies.app.listen.mockImplementation(() => {
      queueMicrotask(() => dependencies.server.emit('error', new Error('port conflict')));
      return dependencies.server;
    });

    const running = await startServer({
      environment: validEnvironment,
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(running).toBeNull();
    expect(dependencies.mongooseClient.disconnect).toHaveBeenCalledOnce();
    expect(dependencies.logger.error).toHaveBeenCalledWith(
      'Failed to start server. Verify configuration and service availability.'
    );
    expect(dependencies.processObject.exitCode).toBe(1);
  });

  it('validates required environment before connecting to MongoDB', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();

    const running = await startServer({
      environment: { ...validEnvironment, JWT_SECRET: '' },
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(running).toBeNull();
    expect(dependencies.mongooseClient.connect).not.toHaveBeenCalled();
    expect(dependencies.mongooseClient.disconnect).not.toHaveBeenCalled();
    expect(dependencies.processObject.exitCode).toBe(1);
  });

  it('uses a configured numeric TCP port', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();

    await startServer({
      environment: { ...validEnvironment, PORT: '43123' },
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });
    expect(dependencies.app.listen).toHaveBeenCalledWith(43123, '0.0.0.0');
  });

  it.each(['', 'abc', '1.5', '-1', '0', '65536', '1e3'])(
    'rejects invalid PORT value %j before connecting or listening',
    async PORT => {
      const { startServer } = await import(serverModulePath);
      const dependencies = createDependencies();

      const running = await startServer({
        environment: { ...validEnvironment, PORT },
        mongooseClient: dependencies.mongooseClient,
        createAppFactory: () => dependencies.app,
        processObject: dependencies.processObject,
        logger: dependencies.logger
      });

      expect(running).toBeNull();
      expect(dependencies.mongooseClient.connect).not.toHaveBeenCalled();
      expect(dependencies.app.listen).not.toHaveBeenCalled();
      expect(dependencies.processObject.exitCode).toBe(1);
      expect(dependencies.logger.error).toHaveBeenCalledWith(
        'Failed to start server. Verify configuration and service availability.'
      );
    }
  );

  it('passes local MongoDB credentials separately from the URI', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();
    const password = 'pass@:/?#[]!$&()*+,;=%';

    await startServer({
      environment: {
        ...validEnvironment,
        MONGODB_URI: 'mongodb://mongodb:27017/expensenest',
        MONGO_APP_USERNAME: 'expense-app',
        MONGO_APP_PASSWORD: password
      },
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(dependencies.mongooseClient.connect).toHaveBeenCalledWith(
      'mongodb://mongodb:27017/expensenest',
      {
        dbName: 'expensenest',
        user: 'expense-app',
        pass: password,
        authSource: 'expensenest'
      }
    );
    expect(JSON.stringify(dependencies.logger.log.mock.calls)).not.toContain(password);
  });

  it('rejects incomplete local MongoDB credentials before connecting', async () => {
    const { startServer } = await import(serverModulePath);
    const dependencies = createDependencies();

    await startServer({
      environment: { ...validEnvironment, MONGO_APP_USERNAME: 'expense-app' },
      mongooseClient: dependencies.mongooseClient,
      createAppFactory: () => dependencies.app,
      processObject: dependencies.processObject,
      logger: dependencies.logger
    });

    expect(dependencies.mongooseClient.connect).not.toHaveBeenCalled();
    expect(JSON.stringify(dependencies.logger.error.mock.calls)).not.toContain('expense-app');
    expect(dependencies.processObject.exitCode).toBe(1);
  });
});

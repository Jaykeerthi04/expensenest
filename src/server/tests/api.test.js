import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp, User } from '../app.js';
import Expense from '../models/Expense.js';

const testDatabaseName = 'expensenest_test';
let server;
let baseUrl;

const closeTestServer = async () => {
  if (!server) return;
  const activeServer = server;
  server = undefined;
  if (!activeServer.listening) return;
  await new Promise((resolve, reject) => {
    activeServer.close(error => error ? reject(error) : resolve());
  });
};

const send = (path, { method = 'GET', token, body } = {}) => fetch(`${baseUrl}${path}`, {
  method,
  headers: {
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(body ? { 'Content-Type': 'application/json' } : {})
  },
  ...(body ? { body: JSON.stringify(body) } : {})
});

const register = async (email, username = 'Test User') => {
  const response = await send('/api/auth/register', {
    method: 'POST',
    body: { username, email, password: 'secure-password-123' }
  });
  return { response, data: await response.json() };
};

const createExpense = async (token, overrides = {}) => send('/api/expenses', {
  method: 'POST',
  token,
  body: {
    amount: 25.5,
    category: 'Food',
    date: '2026-01-15',
    notes: 'Test expense',
    ...overrides
  }
});

beforeAll(async () => {
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName: testDatabaseName });
  if (mongoose.connection.name !== testDatabaseName) {
    throw new Error(`Backend tests must connect only to ${testDatabaseName}.`);
  }
});

beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Expense.deleteMany({})]);

  const app = createApp('http://backend-test.local');
  server = app.listen(0);
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') {
    throw new Error('Could not determine backend test server address.');
  }
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(closeTestServer);

afterAll(async () => {
  try {
    await closeTestServer();
  } finally {
    try {
      if (mongoose.connection.readyState === 1) {
        await Promise.all([User.deleteMany({}), Expense.deleteMany({})]);
      }
    } finally {
      await mongoose.disconnect();
    }
  }
});

describe('authentication', () => {
  it('keeps rate-limit traffic isolated to the current integration test', async () => {
    const responses = [];
    for (let attempt = 0; attempt < 6; attempt += 1) {
      responses.push(await register(`rate-limit-${attempt}@example.test`));
    }

    expect(responses.map(({ response }) => response.status)).toEqual([201, 201, 201, 201, 201, 429]);
  });

  it('allows registration after a prior integration test reaches its rate limit', async () => {
    const { response } = await register('after-rate-limit@example.test');
    expect(response.status).toBe(201);
  });

  it('registers users with a hashed password and a seven-day JWT', async () => {
    const { response, data } = await register('first@example.test');
    expect(response.status).toBe(201);
    expect(data.user).toMatchObject({ email: 'first@example.test', username: 'Test User' });
    expect(data.user).not.toHaveProperty('password');
    expect(jwt.verify(data.token, process.env.JWT_SECRET)).toMatchObject({ userId: data.user.id });

    const user = await User.findOne({ email: 'first@example.test' });
    expect(user.password).not.toBe('secure-password-123');
    expect(await bcrypt.compare('secure-password-123', user.password)).toBe(true);

    const tokenPayload = jwt.decode(data.token);
    expect(tokenPayload.exp - tokenPayload.iat).toBe(7 * 24 * 60 * 60);
  });

  it('rejects duplicate email registration', async () => {
    await register('duplicate@example.test');
    const { response, data } = await register('duplicate@example.test');
    expect(response.status).toBe(400);
    expect(data).toEqual({ message: 'User already exists' });
  });

  it('returns the normal duplicate-email response when MongoDB reports a duplicate key', async () => {
    const duplicateKeyError = Object.assign(new Error('Duplicate key'), {
      code: 11000,
      keyPattern: { email: 1 }
    });
    const saveSpy = vi.spyOn(User.prototype, 'save').mockRejectedValueOnce(duplicateKeyError);

    try {
      const { response, data } = await register('duplicate-race@example.test');
      expect(response.status).toBe(400);
      expect(data).toEqual({ message: 'User already exists' });
    } finally {
      saveSpy.mockRestore();
    }
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    await register('login@example.test');

    const validResponse = await send('/api/auth/login', {
      method: 'POST',
      body: { email: 'login@example.test', password: 'secure-password-123' }
    });
    expect(validResponse.status).toBe(200);
    expect((await validResponse.json()).token).toEqual(expect.any(String));

    const invalidResponse = await send('/api/auth/login', {
      method: 'POST',
      body: { email: 'login@example.test', password: 'wrong-password' }
    });
    expect(invalidResponse.status).toBe(401);
    expect(await invalidResponse.json()).toEqual({ message: 'Invalid email or password' });
  });

  it('rejects invalid registration and login inputs', async () => {
    const registration = await send('/api/auth/register', {
      method: 'POST',
      body: { username: '', email: 'not-an-email', password: 'short' }
    });
    expect(registration.status).toBe(400);
    expect(await registration.json()).toMatchObject({
      message: 'Validation failed',
      errors: {
        username: expect.any(Array),
        email: expect.any(Array),
        password: expect.any(Array)
      }
    });

    const login = await send('/api/auth/login', {
      method: 'POST',
      body: { email: 'not-an-email', password: '' }
    });
    expect(login.status).toBe(400);
    expect(await login.json()).toMatchObject({
      message: 'Validation failed',
      errors: {
        email: expect.any(Array),
        password: expect.any(Array)
      }
    });
  });

  it.each([
    ['missing', undefined],
    ['malformed', 'not-a-bearer-token'],
    ['invalid', 'Bearer invalid.jwt.token']
  ])('rejects %s tokens on protected routes', async (_label, authorization) => {
    const response = await fetch(`${baseUrl}/api/expenses`, {
      headers: authorization ? { Authorization: authorization } : {}
    });
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ message: 'Please authenticate' });
  });

  it('rejects expired JWTs', async () => {
    const { data } = await register('expired@example.test');
    const expiredToken = jwt.sign(
      { userId: data.user.id },
      process.env.JWT_SECRET,
      { expiresIn: '-1s' }
    );
    const response = await send('/api/expenses', { token: expiredToken });
    expect(response.status).toBe(401);
  });
});

describe('expense API and ownership', () => {
  it('creates, lists, updates, and deletes an expense', async () => {
    const { data: registration } = await register('owner@example.test');
    const createdResponse = await createExpense(registration.token);
    expect(createdResponse.status).toBe(201);
    const created = await createdResponse.json();
    expect(created).toMatchObject({
      amount: 25.5,
      category: 'Food',
      notes: 'Test expense'
    });
    expect(created._id).toBeDefined();

    const listResponse = await send('/api/expenses', { token: registration.token });
    expect(listResponse.status).toBe(200);
    expect(await listResponse.json()).toHaveLength(1);

    const updateResponse = await send(`/api/expenses/${created._id}`, {
      method: 'PUT',
      token: registration.token,
      body: { amount: 40, category: 'Travel', date: '2026-01-16', notes: 'Updated' }
    });
    expect(updateResponse.status).toBe(200);
    expect(await updateResponse.json()).toMatchObject({ amount: 40, category: 'Travel', notes: 'Updated' });

    const deleteResponse = await send(`/api/expenses/${created._id}`, {
      method: 'DELETE',
      token: registration.token
    });
    expect(deleteResponse.status).toBe(200);
    expect(await deleteResponse.json()).toEqual({ message: 'Expense deleted' });
  });

  it('rejects unauthenticated access to expense and profile routes', async () => {
    for (const [path, method, body] of [
      ['/api/expenses', 'GET'],
      ['/api/expenses', 'POST', { amount: 10, category: 'Food', date: '2026-01-15' }],
      ['/api/expenses/000000000000000000000001', 'PUT', { amount: 10, category: 'Food', date: '2026-01-15' }],
      ['/api/expenses/000000000000000000000001', 'DELETE'],
      ['/api/user/profile', 'GET'],
      ['/api/user/profile', 'PUT', { username: 'Updated' }]
    ]) {
      const response = await send(path, { method, body });
      expect(response.status).toBe(401);
    }
  });

  it('validates required and invalid expense fields', async () => {
    const { data } = await register('validation@example.test');
    const missingFields = await createExpense(data.token, { amount: undefined });
    expect(missingFields.status).toBe(400);
    expect(await missingFields.json()).toMatchObject({
      message: 'Validation failed',
      errors: { amount: expect.any(Array) }
    });

    const invalidAmount = await createExpense(data.token, { amount: -1 });
    expect(invalidAmount.status).toBe(400);

    const invalidDate = await createExpense(data.token, { date: 'not-a-date' });
    expect(invalidDate.status).toBe(400);
  });

  it('returns client and not-found errors for invalid or missing expense IDs', async () => {
    const { data } = await register('ids@example.test');
    const invalidUpdate = await send('/api/expenses/not-an-id', {
      method: 'PUT',
      token: data.token,
      body: { amount: 10, category: 'Food', date: '2026-01-15' }
    });
    expect(invalidUpdate.status).toBe(400);
    expect(await invalidUpdate.json()).toEqual({ message: 'Invalid expense ID' });

    const invalidDelete = await send('/api/expenses/not-an-id', {
      method: 'DELETE',
      token: data.token
    });
    expect(invalidDelete.status).toBe(400);

    const missingId = new mongoose.Types.ObjectId().toString();
    const notFound = await send(`/api/expenses/${missingId}`, {
      method: 'DELETE',
      token: data.token
    });
    expect(notFound.status).toBe(404);
    expect(await notFound.json()).toEqual({ message: 'Expense not found' });
  });

  it('isolates expense listing and rejects cross-user read, update, and delete by ID', async () => {
    const { data: owner } = await register('owner-isolation@example.test');
    const { data: otherUser } = await register('other-isolation@example.test');
    const createdResponse = await createExpense(owner.token);
    const expense = await createdResponse.json();

    const otherUsersExpenses = await send('/api/expenses', { token: otherUser.token });
    expect(otherUsersExpenses.status).toBe(200);
    expect(await otherUsersExpenses.json()).toEqual([]);

    const update = await send(`/api/expenses/${expense._id}`, {
      method: 'PUT',
      token: otherUser.token,
      body: { amount: 999, category: 'Food', date: '2026-01-15', notes: 'Unauthorized' }
    });
    expect(update.status).toBe(403);

    const deletion = await send(`/api/expenses/${expense._id}`, {
      method: 'DELETE',
      token: otherUser.token
    });
    expect(deletion.status).toBe(403);

    const ownerList = await send('/api/expenses', { token: owner.token });
    expect(await ownerList.json()).toHaveLength(1);
  });

  it('validates profile updates and preserves the profile on invalid input', async () => {
    const { data } = await register('profile@example.test');
    const invalidUpdate = await send('/api/user/profile', {
      method: 'PUT',
      token: data.token,
      body: { username: '   ' }
    });
    expect(invalidUpdate.status).toBe(400);
    expect(await invalidUpdate.json()).toMatchObject({
      message: 'Validation failed',
      errors: { username: expect.any(Array) }
    });

    const profile = await send('/api/user/profile', { token: data.token });
    expect(await profile.json()).toMatchObject({ username: 'Test User' });
  });

  it('updates profile fields and clears profilePic when sent as an empty string', async () => {
    const { data } = await register('profile-update@example.test');
    const updateResponse = await send('/api/user/profile', {
      method: 'PUT',
      token: data.token,
      body: { username: 'Updated User', profilePic: 'https://example.test/avatar.png' }
    });
    expect(updateResponse.status).toBe(200);
    const updatedProfile = await updateResponse.json();
    expect(updatedProfile).toMatchObject({
      id: data.user.id,
      username: 'Updated User',
      email: 'profile-update@example.test',
      profilePic: 'https://example.test/avatar.png'
    });
    expect(updatedProfile).not.toHaveProperty('password');

    const persistedProfileResponse = await send('/api/user/profile', { token: data.token });
    expect(persistedProfileResponse.status).toBe(200);
    expect(await persistedProfileResponse.json()).toMatchObject({
      username: 'Updated User',
      profilePic: 'https://example.test/avatar.png'
    });

    const clearResponse = await send('/api/user/profile', {
      method: 'PUT',
      token: data.token,
      body: { profilePic: '' }
    });
    expect(clearResponse.status).toBe(200);
    const clearedProfile = await clearResponse.json();
    expect(clearedProfile).toMatchObject({
      id: data.user.id,
      username: 'Updated User',
      profilePic: ''
    });

    const persistedClearedProfileResponse = await send('/api/user/profile', { token: data.token });
    expect(persistedClearedProfileResponse.status).toBe(200);
    expect(await persistedClearedProfileResponse.json()).toMatchObject({
      username: 'Updated User',
      profilePic: ''
    });
  });
});

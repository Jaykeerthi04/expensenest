import { describe, expect, it } from 'vitest';

const envModulePath = './env.js';

describe('JWT environment validation', () => {
  it('rejects a missing or blank JWT_SECRET without including its value', async () => {
    const { validateJwtSecret } = await import(envModulePath);

    for (const secret of [undefined, '', '   ']) {
      expect(() => validateJwtSecret(secret, 'development')).toThrow(
        'JWT_SECRET must be configured and non-blank.'
      );
    }
  });

  it('requires at least 32 non-whitespace characters in production', async () => {
    const { validateJwtSecret } = await import(envModulePath);

    expect(() => validateJwtSecret('short-development-secret', 'production')).toThrow(
      'JWT_SECRET must be at least 32 characters in production.'
    );
    expect(() => validateJwtSecret('x'.repeat(32), 'production')).not.toThrow();
  });

  it('does not count embedded whitespace toward the production minimum', async () => {
    const { validateJwtSecret } = await import(envModulePath);
    const secretWithWhitespace = `s h o r t${' \t\n'.repeat(12)}`;

    expect(() => validateJwtSecret(secretWithWhitespace, 'production')).toThrow(
      'JWT_SECRET must be at least 32 characters in production.'
    );
  });

  it('allows a configured shorter secret outside production', async () => {
    const { validateJwtSecret } = await import(envModulePath);

    expect(() => validateJwtSecret('local-dev-secret', 'development')).not.toThrow();
  });

  it('does not disclose the provided secret in validation errors', async () => {
    const { validateJwtSecret } = await import(envModulePath);
    const secret = 'short-production-secret';

    expect(() => validateJwtSecret(secret, 'production')).toThrowError(
      expect.objectContaining({ message: expect.not.stringContaining(secret) })
    );
  });
});

describe('trusted proxy configuration', () => {
  it('requires explicit proxy addresses in production', async () => {
    const { parseTrustedProxyAddresses } = await import(envModulePath);

    expect(() => parseTrustedProxyAddresses(undefined, 'production')).toThrow(
      'TRUST_PROXY must list trusted proxy IP addresses or CIDR ranges in production.'
    );
  });

  it('keeps proxy trust disabled by default outside production', async () => {
    const { parseTrustedProxyAddresses } = await import(envModulePath);

    expect(parseTrustedProxyAddresses(undefined, 'development')).toEqual([]);
  });

  it('accepts individual IP addresses and narrowly scoped CIDR ranges', async () => {
    const { parseTrustedProxyAddresses } = await import(envModulePath);

    expect(parseTrustedProxyAddresses('10.0.0.1, 10.0.1.0/24, 2001:db8::1, 2001:db8:1::/64', 'production'))
      .toEqual(['10.0.0.1', '10.0.1.0/24', '2001:db8::1', '2001:db8:1::/64']);
  });

  it.each([
    '*',
    'true',
    'loopback',
    '0.0.0.0/0',
    '10.0.0.0/1',
    '10.0.0.0/23',
    '::/0',
    '2001:db8::/1',
    '2001:db8::/63',
    '10.0.0.0/33',
    '2001:db8::/129',
    'invalid'
  ])(
    'rejects unsafe or invalid proxy configuration %s',
    async value => {
      const { parseTrustedProxyAddresses } = await import(envModulePath);

      expect(() => parseTrustedProxyAddresses(value, 'production')).toThrow(
        'TRUST_PROXY must contain only explicit IP addresses or valid CIDR ranges.'
      );
    }
  );
});

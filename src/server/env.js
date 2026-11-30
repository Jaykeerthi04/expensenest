import { isIP } from 'node:net';

class JwtSecretConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JwtSecretConfigurationError';
  }
}

class ProxyTrustConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ProxyTrustConfigurationError';
  }
}

const validateJwtSecret = (jwtSecret, nodeEnv) => {
  if (typeof jwtSecret !== 'string' || !jwtSecret.trim()) {
    throw new JwtSecretConfigurationError('JWT_SECRET must be configured and non-blank.');
  }

  if (nodeEnv === 'production' && jwtSecret.replace(/\s/g, '').length < 32) {
    throw new JwtSecretConfigurationError('JWT_SECRET must be at least 32 characters in production.');
  }
};

const parseTrustedProxyAddresses = (value, nodeEnv) => {
  const configuredAddresses = typeof value === 'string' ? value.trim() : '';

  if (!configuredAddresses) {
    if (nodeEnv === 'production') {
      throw new ProxyTrustConfigurationError(
        'TRUST_PROXY must list trusted proxy IP addresses or CIDR ranges in production.'
      );
    }
    return [];
  }

  const addresses = configuredAddresses.split(',').map(address => address.trim());
  const hasInvalidAddress = addresses.some(address => {
    if (!address || address === '*' || address.toLowerCase() === 'true') return true;

    const [ipAddress, prefix, ...extra] = address.split('/');
    const ipVersion = isIP(ipAddress);
    if (!ipVersion || extra.length > 0) return true;
    if (prefix === undefined) return false;
    if (!/^\d+$/.test(prefix)) return true;

    const prefixLength = Number(prefix);
    const minimumPrefixLength = ipVersion === 4 ? 24 : 64;
    const maximumPrefixLength = ipVersion === 4 ? 32 : 128;
    return prefixLength < minimumPrefixLength || prefixLength > maximumPrefixLength;
  });

  if (hasInvalidAddress) {
    throw new ProxyTrustConfigurationError(
      'TRUST_PROXY must contain only explicit IP addresses or valid CIDR ranges.'
    );
  }

  return addresses;
};

const parseTrustedProxyConfiguration = (addressesValue, hopsValue, renderValue, nodeEnv) => {
  const configuredHops = typeof hopsValue === 'string' ? hopsValue.trim() : '';
  if (!configuredHops) return parseTrustedProxyAddresses(addressesValue, nodeEnv);

  if (renderValue !== 'true') {
    throw new ProxyTrustConfigurationError(
      'TRUST_PROXY_HOPS requires RENDER=true.'
    );
  }

  const configuredAddresses = typeof addressesValue === 'string' ? addressesValue.trim() : '';
  if (configuredAddresses) {
    throw new ProxyTrustConfigurationError(
      'Configure either TRUST_PROXY addresses or TRUST_PROXY_HOPS, not both.'
    );
  }
  if (configuredHops !== '1') {
    throw new ProxyTrustConfigurationError(
      'TRUST_PROXY_HOPS must be exactly 1 for the Render proxy configuration.'
    );
  }

  return 1;
};

export {
  JwtSecretConfigurationError,
  ProxyTrustConfigurationError,
  validateJwtSecret,
  parseTrustedProxyAddresses,
  parseTrustedProxyConfiguration
};

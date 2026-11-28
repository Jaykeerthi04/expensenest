class JwtSecretConfigurationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'JwtSecretConfigurationError';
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

export { JwtSecretConfigurationError, validateJwtSecret };

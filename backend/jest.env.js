// Tests delete data, so they must never reach a hosted database.
// Variables set here take precedence over backend/.env.
const DEFAULT_URL = 'postgresql://test:test@localhost:5433/bucketlist_test';

const url = process.env.TEST_DATABASE_URL || DEFAULT_URL;
const { hostname } = new URL(url);

if (!['localhost', '127.0.0.1'].includes(hostname)) {
  throw new Error(`Refusing to run tests against non-local database host "${hostname}"`);
}

Object.assign(process.env, {
  DATABASE_URL: url,
  JWT_SECRET: 'test-jwt-secret',
  GOOGLE_CLIENT_ID: 'test-client-id',
  GOOGLE_CLIENT_SECRET: 'test-client-secret',
  // Blank, so image storage counts as not configured and real photos are safe
  R2_ENDPOINT: '',
  R2_ACCESS_KEY_ID: '',
  R2_SECRET_ACCESS_KEY: '',
  R2_BUCKET_NAME: '',
  WRAPPED_NOW: '',
  WRAPPED_DISABLED: '',
});

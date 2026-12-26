import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30000,
    hookTimeout: 240000,
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-key-minimum-32-characters-long-for-vitest',
      JWT_EXPIRES_IN: '1h',
      JWT_COOKIE_NAME: 'qp_test_token',
      CLIENT_URL: 'http://localhost:5173',
    },
  },
});

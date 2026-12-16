module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/__tests__/setup.js'],
  moduleNameMapper: { '^@hostelhub/shared/(.*)$': '<rootDir>/../packages/shared/src/$1' },
  modulePaths: ['<rootDir>/node_modules'],
  testMatch: ['<rootDir>/__tests__/**/*.test.{ts,tsx}'],
};

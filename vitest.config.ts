import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    {
      name: 'sql-text',
      transform: (code, id) => (id.endsWith('.sql') ? `export default ${JSON.stringify(code)}` : null),
    },
  ],
  test: { include: ['tests/**/*.test.ts'], testTimeout: 30000, hookTimeout: 60000 },
});

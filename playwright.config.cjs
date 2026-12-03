const { defineConfig } = require('@playwright/test')

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a disposable PostgreSQL database.')

module.exports = defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://127.0.0.1:5173' },
  webServer: [
    {
      command: 'npm run server',
      port: 5001,
      env: { DATABASE_URL: process.env.TEST_DATABASE_URL, PORT: '5001' }
    },
    {
      command: 'npm run dev -- --host 127.0.0.1 --port 5173 --strictPort',
      url: 'http://127.0.0.1:5173'
    }
  ]
})

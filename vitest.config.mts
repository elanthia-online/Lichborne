import { defineConfig } from 'vitest/config'
import path from 'path'
import { fileURLToPath } from 'url'

// Separate from vite.config.mts, whose root is src/renderer (the app bundle).
const root = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
    // Every stub and spy goes back to its original after each test.
    restoreMocks: true,
    unstubGlobals: true,
  },
  resolve: {
    alias: {
      '@shared': path.resolve(root, 'src/shared'),
      // The real module only exists inside a running Electron.
      electron: path.resolve(root, 'test/stubs/electron.ts'),
    },
  },
})

import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  // Los paquetes del monorepo se comparten como TypeScript, así que van dentro del bundle.
  noExternal: [/^@pos\//],
  clean: true,
})

import { defineConfig } from 'vitest/config'

// Arrancar PGlite y aplicar las migraciones tarda más cuando las pruebas corren en paralelo.
export default defineConfig({
  test: { hookTimeout: 60_000 },
})

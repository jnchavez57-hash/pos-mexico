import { defineConfig } from 'drizzle-kit'

// Las migraciones salen con el formato de Supabase para que `supabase db reset` las aplique tal cual.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: '../../supabase/migrations',
  migrations: { prefix: 'supabase' },
})

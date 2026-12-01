import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { config } from './config'

/** Solo para iniciar y cerrar sesión. Los datos siempre pasan por nuestra API (D9). */
export const supabase: SupabaseClient | null =
  config.supabaseUrl && config.supabaseKey
    ? createClient(config.supabaseUrl, config.supabaseKey)
    : null

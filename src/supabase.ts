import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Keep the app renderable when local or deployment configuration is missing.
export const supabase = url && anonKey ? createClient(url, anonKey) : null

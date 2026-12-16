import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Keep the app renderable when local or deployment configuration is missing.
// The app consumes confirmation/recovery callback parameters before HashRouter starts.
export const supabase = url && anonKey ? createClient(url, anonKey, { auth: { detectSessionInUrl: false } }) : null

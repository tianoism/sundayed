import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

// Keep the app renderable when local or deployment configuration is missing.
// The app consumes confirmation/recovery callback parameters before HashRouter starts.
export let supabase = url && anonKey ? createClient(url, anonKey, { auth: { detectSessionInUrl: false } }) : null

// The development-only demo bootstrap replaces this client before React mounts.
export function setSupabaseClient(client: typeof supabase) {
  supabase = client
}

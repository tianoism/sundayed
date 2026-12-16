import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig(({ mode, command }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const demoMode = command === 'serve' && mode === 'development' && env.VITE_DEMO === '1'
  let supabaseConnectSources = "'self'"
  try {
    const supabaseUrl = new URL(env.VITE_SUPABASE_URL)
    const websocketOrigin = supabaseUrl.origin.replace(/^http/, 'ws')
    supabaseConnectSources += ` ${supabaseUrl.origin} ${websocketOrigin}`
  } catch {
    // A missing project URL leaves the app's local setup screen usable.
  }
  if (mode === 'development') supabaseConnectSources += ' ws://localhost:* ws://127.0.0.1:*'

  return {
    base: '/sundayed/',
    define: { __SUNDAYED_DEMO__: JSON.stringify(demoMode) },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY && id.includes('/node_modules/@supabase/')) return 'supabase'
            if (id.includes('/node_modules/react') || id.includes('/node_modules/scheduler/')) return 'react-vendor'
          },
        },
      },
    },
    plugins: [react(), {
      name: 'sundayed-csp',
      transformIndexHtml(html: string) {
        return html.replace('__SUPABASE_CONNECT_SOURCES__', supabaseConnectSources)
      },
    }],
  }
})

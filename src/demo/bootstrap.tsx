import DemoPanel from './DemoPanel'
import { demoSupabase } from './client'
import { setSupabaseClient } from '../supabase'
import './demo.css'

export function activateDemoMode() {
  setSupabaseClient(demoSupabase)
}

export { DemoPanel }

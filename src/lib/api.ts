import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js'
import { supabase } from '../supabase'
import type { AppMembership, MembershipWithChurch } from './types'

function client() {
  if (!supabase) throw new Error('Supabase is not configured. Add the required environment values and restart the app.')
  return supabase
}

export async function getSession(): Promise<Session | null> {
  const { data, error } = await client().auth.getSession()
  if (error) throw error
  return data.session
}

export function onAuthStateChange(callback: (event: AuthChangeEvent, session: Session | null) => void) {
  return client().auth.onAuthStateChange(callback).data.subscription
}

export async function signIn(email: string, password: string) {
  const { data, error } = await client().auth.signInWithPassword({ email, password })
  if (error) throw error
  return data
}

export async function signUp(email: string, password: string) {
  const { data, error } = await client().auth.signUp({ email, password })
  if (error) throw error
  return data
}

export async function signOut() {
  const { error } = await client().auth.signOut()
  if (error) throw error
}

export async function loadMembership(userId: string): Promise<AppMembership | null> {
  const { data, error } = await client()
    .from('memberships')
    .select('user_id, church_id, role, email, churches(id, name)')
    .eq('user_id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const row = data as unknown as MembershipWithChurch
  if (!row.churches) throw new Error('Your membership was found, but its church could not be loaded.')
  return {
    membership: {
      user_id: row.user_id,
      church_id: row.church_id,
      role: row.role,
      email: row.email,
    },
    church: row.churches,
  }
}

export async function createChurch(name: string): Promise<string> {
  const { data, error } = await client().rpc('create_church', { p_name: name })
  if (error) throw error
  if (!data) throw new Error('The church was created, but no church ID was returned.')
  return data as string
}

export async function acceptInvite(token: string): Promise<string> {
  const { data, error } = await client().rpc('accept_invite', { p_token: token })
  if (error) throw error
  if (!data) throw new Error('The invite was accepted, but no church ID was returned.')
  return data as string
}

export function userFromSession(session: Session | null): User | null {
  return session?.user ?? null
}

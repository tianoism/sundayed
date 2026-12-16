import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { getSession, loadMembership, onAuthStateChange, userFromSession } from './api'
import type { AppMembership, AuthContextValue } from './types'

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthContextValue['user']>(null)
  const [membershipData, setMembershipData] = useState<AppMembership | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [membershipLoading, setMembershipLoading] = useState(false)
  const [membershipError, setMembershipError] = useState('')
  const [passwordRecovery, setPasswordRecovery] = useState(false)

  useEffect(() => {
    let active = true
    let subscription: ReturnType<typeof onAuthStateChange> | undefined

    try {
      subscription = onAuthStateChange((event, session) => {
        if (event === 'PASSWORD_RECOVERY') setPasswordRecovery(true)
        setMembershipLoading(Boolean(session?.user))
        setUser(userFromSession(session))
      })
    } catch {
      // The app displays the missing environment setup message outside this context.
    }

    getSession()
      .then((session) => {
        if (active) {
          if (session) window.sessionStorage.removeItem('sundayed:email-confirmed')
          if (window.sessionStorage.getItem('sundayed:password-recovery') === 'true') {
            window.sessionStorage.removeItem('sundayed:password-recovery')
            setPasswordRecovery(true)
          }
          setMembershipLoading(Boolean(session?.user))
          setUser(userFromSession(session))
        }
      })
      .catch((error: unknown) => { if (active) setMembershipError(errorMessage(error)) })
      .finally(() => { if (active) setAuthLoading(false) })

    return () => {
      active = false
      subscription?.unsubscribe()
    }
  }, [])

  const refreshMembership = useCallback(async () => {
    if (!user) return null
    setMembershipLoading(true)
    setMembershipError('')
    try {
      const result = await loadMembership(user.id)
      setMembershipData(result)
      return result
    } catch (error) {
      setMembershipData(null)
      setMembershipError(errorMessage(error))
      throw error
    } finally {
      setMembershipLoading(false)
    }
  }, [user])

  useEffect(() => {
    let active = true
    if (!user) {
      setMembershipData(null)
      setMembershipError('')
      setMembershipLoading(false)
      return
    }

    setMembershipLoading(true)
    setMembershipError('')
    loadMembership(user.id)
      .then((result) => { if (active) setMembershipData(result) })
      .catch((error: unknown) => { if (active) setMembershipError(errorMessage(error)) })
      .finally(() => { if (active) setMembershipLoading(false) })

    return () => { active = false }
  }, [user])

  const value = useMemo<AuthContextValue>(() => ({
    user,
    membership: membershipData?.membership ?? null,
    church: membershipData?.church ?? null,
    role: membershipData?.membership.role ?? null,
    authLoading,
    membershipLoading,
    membershipError,
    passwordRecovery,
    clearPasswordRecovery: () => setPasswordRecovery(false),
    refreshMembership,
  }), [user, membershipData, authLoading, membershipLoading, membershipError, passwordRecovery, refreshMembership])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider.')
  return context
}

export function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Something went wrong. Please try again.'
}

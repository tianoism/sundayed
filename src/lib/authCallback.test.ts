import { describe, expect, it } from 'vitest'
import { parseAuthCallback } from './authCallback'

describe('Supabase auth callback parsing with HashRouter URLs', () => {
  it('keeps the confirmation route when Supabase returns a query code', () => {
    const callback = parseAuthCallback('https://tianoism.github.io/sundayed/?code=example-code#/login?confirmed=1')
    expect(callback).toMatchObject({ code: 'example-code', confirmedReturn: true, destination: '/login?confirmed=1', hasAuthResult: true })
  })

  it('reads implicit-flow tokens and confirmation type from the URL hash', () => {
    const callback = parseAuthCallback('https://tianoism.github.io/sundayed/#access_token=example-access&refresh_token=example-refresh&type=signup')
    expect(callback).toMatchObject({ accessToken: 'example-access', refreshToken: 'example-refresh', confirmedReturn: true, destination: '/login?confirmed=1' })
  })

  it('keeps recovery separate from the confirmation notice', () => {
    const callback = parseAuthCallback('https://tianoism.github.io/sundayed/?code=example-code#/login?recovery=1')
    expect(callback).toMatchObject({ recoveryReturn: true, confirmedReturn: false, destination: '/login?recovery=1' })
  })
})

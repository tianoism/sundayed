export function parseAuthCallback(href: string) {
  const url = new URL(href)
  const hashRoute = url.hash.startsWith('#/') ? url.hash.slice(2) : ''
  const hashParts = hashRoute.split('#', 2)
  const routePart = hashParts[0] ?? ''
  const routeQuery = new URLSearchParams(routePart.includes('?') ? routePart.slice(routePart.indexOf('?') + 1) : '')
  const callbackHash = hashRoute ? hashParts[1] ?? '' : url.hash.slice(1)
  const hashParams = new URLSearchParams(callbackHash)
  const code = url.searchParams.get('code')
  const accessToken = hashParams.get('access_token') ?? routeQuery.get('access_token')
  const refreshToken = hashParams.get('refresh_token') ?? routeQuery.get('refresh_token')
  const type = hashParams.get('type') ?? routeQuery.get('type') ?? url.searchParams.get('type')
  const recoveryReturn = routeQuery.get('recovery') === '1' || url.searchParams.get('recovery') === '1' || type === 'recovery'
  const confirmedReturn = routeQuery.get('confirmed') === '1' || url.searchParams.get('confirmed') === '1' || type === 'signup' || type === 'email'
  const destination = recoveryReturn ? '/login?recovery=1' : confirmedReturn ? '/login?confirmed=1' : '/login'
  return { code, accessToken, refreshToken, recoveryReturn, confirmedReturn, hasAuthResult: Boolean(code || accessToken), destination }
}

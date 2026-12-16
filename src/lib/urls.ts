export function siteBaseUrl() {
  return `${window.location.origin}${import.meta.env.BASE_URL}`
}

export function appHashUrl(route: string) {
  return `${siteBaseUrl()}#${route.startsWith('/') ? route : `/${route}`}`
}

export function inviteUrl(token: string) {
  return appHashUrl(`/join/${token}`)
}

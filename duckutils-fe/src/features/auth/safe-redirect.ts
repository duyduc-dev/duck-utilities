/** Keeps a `?redirect=` value inside this app. */
export function safeRedirect(target: string | undefined): string {
  if (!target || !URL.canParse(target, window.location.origin)) return '/'
  const url = new URL(target, window.location.origin)
  if (url.origin !== window.location.origin) return '/'
  return `${url.pathname}${url.search}${url.hash}`
}

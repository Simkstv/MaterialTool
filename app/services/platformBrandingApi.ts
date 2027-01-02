export type BrandingKind = 'login' | 'favicon'
export interface PlatformBranding {
  hasLoginLogo: boolean
  hasFavicon: boolean
  revision: number
  updatedAt: string | null
}
export const defaultBranding: PlatformBranding = { hasLoginLogo: false, hasFavicon: false, revision: 1, updatedAt: null }
export function brandingImageUrl(data: PlatformBranding | null | undefined, kind: BrandingKind): string | null {
  if (!data || !(kind === 'login' ? data.hasLoginLogo : data.hasFavicon)) return null
  return `/api/public/branding/${kind}?v=${data.revision}`
}
export interface BrandingUpdate {
  changeLogin: boolean
  loginSvg: string | null
  changeFavicon: boolean
  faviconSvg: string | null
  expectedRevision: number
}
export const platformBrandingApi = {
  get(signal?: AbortSignal) {
    return $fetch<PlatformBranding>('/api/platform/content/branding', { cache: 'no-store', retry: 0, signal })
  },
  preview(svg: string) {
    return $fetch<{ svg: string }>('/api/platform/content/branding/preview', { method: 'POST', cache: 'no-store', retry: 0, body: { svg } })
  },
  update(body: BrandingUpdate) {
    return $fetch<PlatformBranding>('/api/platform/content/branding', { method: 'PUT', cache: 'no-store', retry: 0, body })
  },
}

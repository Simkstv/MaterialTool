import { expireAdminNotice, useAdminNoticeState } from '@/composables/useAdminNotice'
import { rejectOrganizationAccess, useOrganizationAccessState } from '@/composables/useOrganizationAccess'
import { useTemporaryAccessCheck } from '@/composables/useTemporaryOrganization'

function ownApiPath(input: RequestInfo | URL): string | null {
  const url = new URL(typeof input === 'object' && 'url' in input ? input.url : input, window.location.href)
  return url.origin === window.location.origin && url.pathname.startsWith('/api/') ? url.pathname : null
}

// Wird der Hinweis geändert oder endet eine Freigabe, während eine Verwaltungsseite offen ist, lehnt
// das Backend jede Anfrage ab. $fetch wird beim Import gebunden und lässt sich nicht zentral
// erweitern; es ruft aber immer window.fetch auf.
export default defineNuxtPlugin(() => {
  const notice = useAdminNoticeState()
  const access = useOrganizationAccessState()
  const checkTemporaryAccess = useTemporaryAccessCheck()
  const send = window.fetch

  window.fetch = async (...args) => {
    const response = await send(...args)
    const path = response.status === 403 ? ownApiPath(args[0]) : null
    if (path) {
      response.clone().json()
        .then((problem) => {
          if (problem?.errorCode === 'ADMIN_NOTICE_REQUIRED') expireAdminNotice(notice)
          if (problem?.errorCode === 'ORGANIZATION_ACCESS_REQUIRED') rejectOrganizationAccess(access)
          checkTemporaryAccess(path, problem?.errorCode)
        })
        .catch(() => {})
    }
    return response
  }
})

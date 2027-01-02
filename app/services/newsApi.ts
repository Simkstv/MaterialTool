import { assertUnsignedBigIntId } from '@/lib/actionPlannerModel'
import type { NewsSource } from '@/lib/news'
import { realtimeClientHeaders } from '@/lib/realtimeEvents'

const options = {
  credentials: 'same-origin',
  cache: 'no-store',
  retry: 0,
  timeout: 30_000,
} as const

function newsPath(organizationId: string): string {
  return `/api/organizations/${assertUnsignedBigIntId(organizationId, 'Organisations-ID')}/news`
}

async function post(organizationId: string, action: string, body?: { ids: string[] }) {
  await $fetch(`${newsPath(organizationId)}/${action}`, {
    ...options,
    method: 'POST',
    headers: realtimeClientHeaders(),
    body,
  })
}

export const newsApi: NewsSource = {
  async load(organizationId, signal) {
    return await $fetch<unknown>(newsPath(organizationId), { ...options, signal })
  },

  markSeen: organizationId => post(organizationId, 'seen'),
  dismiss: (organizationId, ids) => post(organizationId, 'dismiss', { ids }),
  restore: (organizationId, ids) => post(organizationId, 'restore', { ids }),
}

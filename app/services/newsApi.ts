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

export const newsApi: NewsSource = {
  async load(organizationId, signal) {
    return await $fetch<unknown>(newsPath(organizationId), { ...options, signal })
  },

  async markSeen(organizationId, until) {
    await $fetch(`${newsPath(organizationId)}/seen`, {
      ...options,
      method: 'POST',
      query: { until },
      headers: realtimeClientHeaders(),
    })
  },
}

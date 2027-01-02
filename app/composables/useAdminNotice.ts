import { computed, type Ref } from 'vue'
import { FEATURE_STATE_PREFIX } from '@/lib/featureScope'
import { adminNoticeApi, type AdminNotice } from '@/services/adminNoticeApi'

/** Stand laut Backend; leer, solange er unbekannt ist. Der Präfix leert ihn beim Kontowechsel. */
export function useAdminNoticeState() {
  return useState<AdminNotice | null>(`${FEATURE_STATE_PREFIX}admin-notice`, () => null)
}

/** Lässt `AdminNoticeGate` neu nachfragen. Ein schon gezeigter Hinweis bleibt stehen. */
export function expireAdminNotice(notice: Ref<AdminNotice | null>) {
  if (!notice.value?.required) notice.value = null
}

export function useAdminNotice() {
  const { user, frontendOnly } = useCurrentUser()
  const notice = useAdminNoticeState()
  // Die Demo ohne Backend kennt keinen Hinweis.
  const cleared = computed(() => frontendOnly || notice.value?.required === false)
  let ticket = 0

  // Nur die neueste Antwort für das noch angemeldete Konto zählt.
  async function apply(request: () => Promise<AdminNotice>) {
    const current = ++ticket
    const account = user.value.id
    const result = await request()
    if (current === ticket && account === user.value.id) notice.value = result
  }

  const load = () => apply(adminNoticeApi.get)

  async function acknowledge() {
    const shown = notice.value
    if (!shown) return
    await apply(async () => {
      await adminNoticeApi.acknowledge(shown.revision)
      return { ...shown, required: false }
    })
  }

  return { notice, cleared, load, acknowledge }
}

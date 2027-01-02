import { onScopeDispose, ref, watch, type ComputedRef, type Ref } from 'vue'
import {
  getRealtimeClientId,
  isValidRealtimeId,
  parseRealtimeEvent,
  realtimeEventsPath,
  type RealtimeConnectionStatus,
  type RealtimeEventDto,
} from '@/lib/realtimeEvents'

export interface RealtimeSubscriptionTarget {
  organizationId: string
  actionId?: string | null
}

export interface UseRealtimeEventsOptions {
  target: Ref<RealtimeSubscriptionTarget | null> | ComputedRef<RealtimeSubscriptionTarget | null>
  onEvent: (event: RealtimeEventDto) => void
  onReconnect?: () => void
  onDisconnect?: () => void
  ignoreSelf?: boolean
}

interface StreamSubscriber {
  actionId: string | null
  ignoreSelf: boolean
  onEvent: (event: RealtimeEventDto) => void
  onReconnect?: () => void
  onDisconnect?: () => void
  onStatus: (status: RealtimeConnectionStatus) => void
}

interface OrgStreamEntry {
  organizationId: string
  source: EventSource
  status: RealtimeConnectionStatus
  hasConnectedOnce: boolean
  needsReloadOnOpen: boolean
  subscribers: Set<StreamSubscriber>
  visibilityListener: () => void
}

// One shared EventSource per organization prevents exhausting the HTTP/1.1
// per-origin connection limit when multiple views/composables subscribe at once.
const orgStreams = new Map<string, OrgStreamEntry>()

function getOrCreateOrgStream(organizationId: string): OrgStreamEntry {
  const existing = orgStreams.get(organizationId)
  if (existing) return existing

  const url = realtimeEventsPath(organizationId, null)
  const source = new EventSource(url, { withCredentials: true })
  const selfClientId = getRealtimeClientId()

  const entry: OrgStreamEntry = {
    organizationId,
    source,
    status: 'connecting',
    hasConnectedOnce: false,
    needsReloadOnOpen: false,
    subscribers: new Set(),
    visibilityListener: () => {
      if (document.visibilityState !== 'visible') return
      if (entry.status === 'idle' || !entry.hasConnectedOnce) return
      if (!entry.needsReloadOnOpen && entry.source.readyState === EventSource.OPEN) return
      for (const sub of entry.subscribers) {
        sub.onReconnect?.()
      }
    },
  }

  function setStatus(next: RealtimeConnectionStatus) {
    entry.status = next
    for (const sub of entry.subscribers) {
      sub.onStatus(next)
    }
  }

  source.onopen = () => {
    if (orgStreams.get(organizationId) !== entry) return
    setStatus('connected')
    if (entry.hasConnectedOnce && entry.needsReloadOnOpen) {
      entry.needsReloadOnOpen = false
      for (const sub of entry.subscribers) {
        sub.onReconnect?.()
      }
    }
    entry.hasConnectedOnce = true
  }

  source.onmessage = (message) => {
    if (orgStreams.get(organizationId) !== entry || typeof message.data !== 'string') return
    const parsed = parseRealtimeEvent(message.data, organizationId, null)
    if (!parsed) return
    const isSelf = Boolean(parsed.clientId && parsed.clientId === selfClientId)
    for (const sub of entry.subscribers) {
      if (sub.ignoreSelf && isSelf) continue
      if (sub.actionId && parsed.actionId !== sub.actionId) continue
      sub.onEvent(parsed)
    }
  }

  source.onerror = () => {
    if (orgStreams.get(organizationId) !== entry) return
    const firstFailure = !entry.needsReloadOnOpen
    entry.needsReloadOnOpen = true
    setStatus('reconnecting')
    // A suspended organization may never reconnect. Refresh auth on the first failure.
    if (firstFailure) for (const sub of entry.subscribers) sub.onDisconnect?.()
  }

  document.addEventListener('visibilitychange', entry.visibilityListener)
  orgStreams.set(organizationId, entry)
  return entry
}

function releaseOrgStreamSubscriber(organizationId: string, subscriber: StreamSubscriber) {
  const entry = orgStreams.get(organizationId)
  if (!entry) return
  entry.subscribers.delete(subscriber)
  if (entry.subscribers.size === 0) {
    document.removeEventListener('visibilitychange', entry.visibilityListener)
    entry.source.close()
    orgStreams.delete(organizationId)
  }
}

export function useRealtimeEvents(options: UseRealtimeEventsOptions) {
  const status = ref<RealtimeConnectionStatus>('idle')
  const ignoreSelf = options.ignoreSelf ?? true
  const { isUsable } = useTemporaryOrganization()
  // Ein Browser verbindet sich nach einer Ablehnung nicht von selbst neu.
  const allowedTarget = () => {
    const target = options.target.value
    return target && isUsable(target.organizationId) ? target : null
  }
  let paused = false

  let activeOrgId: string | null = null
  let activeKey: string | null = null
  let activeSubscriber: StreamSubscriber | null = null

  function closeStream() {
    if (activeOrgId && activeSubscriber) {
      releaseOrgStreamSubscriber(activeOrgId, activeSubscriber)
    }
    activeOrgId = null
    activeKey = null
    activeSubscriber = null
    status.value = 'idle'
  }

  function openStream(target: RealtimeSubscriptionTarget) {
    if (!import.meta.client) return
    if (!isValidRealtimeId(target.organizationId)) return
    if (target.actionId && !isValidRealtimeId(target.actionId)) return

    const nextKey = `${target.organizationId}:${target.actionId ?? '*'}`
    if (activeSubscriber && activeKey === nextKey) return

    closeStream()
    activeOrgId = target.organizationId
    activeKey = nextKey

    const subscriber: StreamSubscriber = {
      actionId: target.actionId ?? null,
      ignoreSelf,
      onEvent: options.onEvent,
      onReconnect: options.onReconnect,
      onDisconnect: options.onDisconnect,
      onStatus: (next) => {
        if (activeSubscriber === subscriber) {
          status.value = next
        }
      },
    }
    activeSubscriber = subscriber

    const entry = getOrCreateOrgStream(target.organizationId)
    entry.subscribers.add(subscriber)
    status.value = entry.status
  }

  watch(
    () => {
      const target = allowedTarget()
      return target ? `${target.organizationId}:${target.actionId ?? '*'}` : null
    },
    () => {
      const target = allowedTarget()
      if (!target) {
        paused = !!options.target.value
        closeStream()
        return
      }
      openStream(target)
      // Während der Pause können Änderungen und Antworten gefehlt haben.
      if (paused) options.onReconnect?.()
      paused = false
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    closeStream()
  })

  return {
    status,
    close: closeStream,
  }
}

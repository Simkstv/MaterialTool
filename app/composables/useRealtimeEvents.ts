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
  ignoreSelf?: boolean
}

export function useRealtimeEvents(options: UseRealtimeEventsOptions) {
  const status = ref<RealtimeConnectionStatus>('idle')
  let source: EventSource | null = null
  let hasConnectedOnce = false
  let needsReloadOnOpen = false
  let activeKey: string | null = null
  const ignoreSelf = options.ignoreSelf ?? true

  function closeStream() {
    if (source) {
      source.close()
      source = null
    }
    activeKey = null
    hasConnectedOnce = false
    needsReloadOnOpen = false
    status.value = 'idle'
  }

  function openStream(target: RealtimeSubscriptionTarget) {
    if (!import.meta.client) return
    if (!isValidRealtimeId(target.organizationId)) return
    if (target.actionId && !isValidRealtimeId(target.actionId)) return

    const nextKey = `${target.organizationId}:${target.actionId ?? '*'}`
    if (source && activeKey === nextKey) return

    closeStream()
    activeKey = nextKey
    status.value = 'connecting'

    const url = realtimeEventsPath(target.organizationId, target.actionId ?? null)
    const es = new EventSource(url, { withCredentials: true })
    source = es
    const selfClientId = getRealtimeClientId()

    es.onopen = () => {
      if (source !== es) return
      status.value = 'connected'
      if (hasConnectedOnce && needsReloadOnOpen) {
        needsReloadOnOpen = false
        options.onReconnect?.()
      }
      hasConnectedOnce = true
    }

    es.onmessage = (message) => {
      if (source !== es || typeof message.data !== 'string') return
      const parsed = parseRealtimeEvent(message.data, target.organizationId, target.actionId ?? null)
      if (!parsed) return
      if (ignoreSelf && parsed.clientId && parsed.clientId === selfClientId) return
      options.onEvent(parsed)
    }

    es.onerror = () => {
      if (source !== es) return
      needsReloadOnOpen = true
      status.value = 'reconnecting'
    }
  }

  function handleVisibilityChange() {
    if (!import.meta.client || document.visibilityState !== 'visible') return
    if (options.target.value && status.value !== 'idle') {
      options.onReconnect?.()
    }
  }

  if (import.meta.client) {
    document.addEventListener('visibilitychange', handleVisibilityChange)
  }

  watch(
    () => {
      const target = options.target.value
      return target ? `${target.organizationId}:${target.actionId ?? '*'}` : null
    },
    () => {
      const target = options.target.value
      if (!target) {
        closeStream()
        return
      }
      openStream(target)
    },
    { immediate: true },
  )

  onScopeDispose(() => {
    if (import.meta.client) {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
    closeStream()
  })

  return {
    status,
    close: closeStream,
  }
}

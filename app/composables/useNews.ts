import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useDemoInbox } from '@/composables/useDemoInbox'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { createNewsSession, emptyNewsState, type NewsContext } from '@/lib/news'
import { isValidRealtimeId, type RealtimeEventType } from '@/lib/realtimeEvents'
import { newsApi } from '@/services/newsApi'

const REFRESH_EVENTS = new Set<RealtimeEventType>([
  'action.created',
  'action.updated',
  'action.archived',
  'action.workgroup.changed',
  'action.task.changed',
  'action.material.changed',
  'cookbook.recipe.changed',
  'material.changed',
  'damage.changed',
])

/** Neuigkeiten der aktiven Organisation für Glocke, Drawer und die mobile Seite. */
export function useNews() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()

  const context = computed<NewsContext | null>(() => {
    const organizationId = activeOrganization.value?.id
    return user.value.id && organizationId ? { userId: user.value.id, organizationId } : null
  })

  const state = ref(emptyNewsState())
  const session = createNewsSession(
    () => context.value,
    import.meta.dev && frontendOnly ? useDemoInbox().newsSource : newsApi,
    useScopedFeatureState<string[]>('news-seen', () => []),
    (next) => { state.value = next },
  )

  let mounted = false
  watch(
    () => context.value && `${context.value.userId}:${context.value.organizationId}`,
    () => {
      session.invalidate()
      if (mounted) void session.load()
    },
    { flush: 'sync' },
  )

  onMounted(() => {
    mounted = true
    void session.load()
  })

  onScopeDispose(() => {
    mounted = false
    session.invalidate()
  })

  useRealtimeEvents({
    target: computed(() => {
      const organizationId = context.value?.organizationId
      return !frontendOnly && isValidRealtimeId(organizationId) ? { organizationId } : null
    }),
    onEvent(event) {
      if (REFRESH_EVENTS.has(event.type)) void session.load()
    },
    onReconnect() { void session.load() },
  })

  return {
    state,
    reload: session.load,
    open: session.open,
    close: session.close,
  }
}

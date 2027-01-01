import { computed, onMounted, onScopeDispose, ref, shallowRef, watch, type Ref } from 'vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useShoppingLists, type ShoppingListRecord } from '@/composables/useShoppingLists'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import type { ApiShoppingQuickAccessActionDto } from '@/lib/cookbookApiModel'
import { berlinCalendarDate } from '@/lib/format'
import {
  buildOpenShoppingGroups,
  createShoppingQuickAccessSession,
  emptyShoppingQuickAccessState,
  type OpenShoppingGroup,
} from '@/lib/shoppingQuickAccess'

/** Offene Einkaufslisten laufender und direkt bevorstehender Aktionen. */
export function useActiveShoppingAccess(options: { enabled: Ref<boolean> }) {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const { canAccessRoute, hasPermission } = usePermissions()
  const { isNavigationEnabled, isModuleEnabled } = useOrganizationModules()

  const canOpenActions = computed(() =>
    canAccessRoute('/actions') && isNavigationEnabled('/actions'),
  )

  const liveContext = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (
      !options.enabled.value
      || frontendOnly
      || !user.value.id
      || !organizationId
      || !canOpenActions.value
      || !isModuleEnabled('cookbook')
      || !hasPermission('Cookbook.view')
    ) return null
    return { userId: user.value.id, organizationId }
  })

  const liveContextKey = computed(() =>
    liveContext.value ? JSON.stringify(liveContext.value) : null,
  )

  const liveState = ref(emptyShoppingQuickAccessState())
  const session = createShoppingQuickAccessSession(
    () => liveContext.value,
    (organizationId, signal) => cookbookApi.getShoppingQuickAccess(organizationId, signal),
    (next) => { liveState.value = next },
  )

  const mounted = ref(false)
  watch(liveContextKey, () => {
    session.invalidate()
    if (mounted.value && liveContext.value) void session.load()
  }, { flush: 'sync' })

  onMounted(() => {
    mounted.value = true
    if (liveContext.value) void session.load()
  })

  onScopeDispose(() => {
    mounted.value = false
    session.invalidate()
  })

  const realtimeTarget = computed(() =>
    mounted.value && liveContext.value
      ? { organizationId: liveContext.value.organizationId }
      : null,
  )

  useRealtimeEvents({
    target: realtimeTarget,
    ignoreSelf: false,
    onEvent(event) {
      if (
        event.type === 'action.created'
        || event.type === 'action.updated'
        || event.type === 'action.archived'
        || event.type === 'cookbook.shopping.changed'
        || event.type === 'cookbook.recipe.changed'
        || event.type.startsWith('planner.block.')
      ) {
        void session.load({ silent: true })
      }
    },
    onReconnect() {
      if (liveContext.value) void session.load({ silent: true })
    },
  })

  // Nur für den frontendOnly-Entwicklungsmodus ohne Backend
  const demoLists = import.meta.dev && frontendOnly ? useShoppingLists('sommerlager-2027').shoppingLists : null
  const buildDemoActions = shallowRef<((lists: ShoppingListRecord[]) => ApiShoppingQuickAccessActionDto[]) | null>(null)
  if (import.meta.dev && frontendOnly) {
    void import('@/mocks/shoppingQuickAccess').then((mocks) => {
      buildDemoActions.value = mocks.buildDemoShoppingActions
    })
  }

  const openShoppingGroups = computed<OpenShoppingGroup[]>(() => {
    if (!options.enabled.value || !canOpenActions.value) return []
    return buildOpenShoppingGroups(
      demoLists ? (buildDemoActions.value?.(demoLists.value) ?? []) : liveState.value.actions,
      berlinCalendarDate().toISOString().slice(0, 10),
    )
  })

  return { openShoppingGroups }
}

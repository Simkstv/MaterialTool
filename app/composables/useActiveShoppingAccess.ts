import { computed, onMounted, onScopeDispose, ref, watch } from 'vue'
import { CalendarDate, getLocalTimeZone, today } from '@internationalized/date'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useShoppingLists } from '@/composables/useShoppingLists'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import {
  buildShoppingListUrl,
  createShoppingQuickAccessSession,
  emptyShoppingQuickAccessState,
  parseIsoDateParts,
} from '@/lib/shoppingQuickAccess'

export interface ShoppingActionSummary {
  id: string
  title: string
  startDate: CalendarDate
  endDate: CalendarDate
  dateLabel: string
  url: string
  openListsCount: number
}

/** Anzahl Tage vor Aktionsstart, ab denen der Einkaufs-Schnellzugriff sichtbar ist */
export const SHOPPING_LEAD_DAYS = 2

const MONTH_FORMATTER = new Intl.DateTimeFormat('de-DE', { month: 'short' })

function formatActionDateRange(start: CalendarDate, end: CalendarDate): string {
  const tz = getLocalTimeZone()
  const startJs = start.toDate(tz)
  const endJs = end.toDate(tz)
  const startMonth = MONTH_FORMATTER.format(startJs)
  const endMonth = MONTH_FORMATTER.format(endJs)

  if (start.year === end.year && start.month === end.month) {
    if (start.day === end.day) {
      return `${start.day}. ${startMonth} ${start.year}`
    }
    return `${start.day}.–${end.day}. ${endMonth} ${end.year}`
  }

  return `${start.day}. ${startMonth} – ${end.day}. ${endMonth} ${end.year}`
}

/**
 * Prüft, ob ein Referenzdatum im Einkaufszeitfenster einer Aktion liegt
 * (`[startDate - leadDays, endDate]`).
 */
export function isWithinShoppingWindow(
  startDate: CalendarDate,
  endDate: CalendarDate,
  referenceDate: CalendarDate = today(getLocalTimeZone()),
  leadDays: number = SHOPPING_LEAD_DAYS,
): boolean {
  const windowStart = startDate.subtract({ days: leadDays })
  return referenceDate.compare(windowStart) >= 0 && referenceDate.compare(endDate) <= 0
}

export function useActiveShoppingAccess() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const winterLists = import.meta.dev && frontendOnly ? useShoppingLists('winterwochenende').shoppingLists : null
  const summerLists = import.meta.dev && frontendOnly ? useShoppingLists('sommerlager-2027').shoppingLists : null
  const { canAccessRoute, hasPermission } = usePermissions()
  const { isNavigationEnabled, isModuleEnabled } = useOrganizationModules()

  const canOpenActions = computed(() =>
    canAccessRoute('/actions') && isNavigationEnabled('/actions'),
  )

  const liveContext = computed(() => {
    const organizationId = activeOrganization.value?.id
    if (
      frontendOnly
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

  let mounted = false
  watch(liveContextKey, () => {
    session.invalidate()
    if (mounted && liveContext.value) void session.load()
  }, { flush: 'sync' })

  onMounted(() => {
    mounted = true
    if (liveContext.value) void session.load()
  })

  onScopeDispose(() => {
    mounted = false
    session.invalidate()
  })

  const realtimeTarget = computed(() =>
    mounted && liveContext.value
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
      ) {
        void session.load({ silent: true })
      }
    },
    onReconnect() {
      if (liveContext.value) void session.load({ silent: true })
    },
  })

  const allActions = computed<ShoppingActionSummary[]>(() => {
    if (!import.meta.dev || !frontendOnly) {
      if (liveState.value.status !== 'ready') return []
      const mapped: ShoppingActionSummary[] = []
      for (const action of liveState.value.actions) {
        const startParts = parseIsoDateParts(action.startDate)
        const endParts = parseIsoDateParts(action.endDate)
        if (!startParts || !endParts) continue
        const startDate = new CalendarDate(startParts.year, startParts.month, startParts.day)
        const endDate = new CalendarDate(endParts.year, endParts.month, endParts.day)
        mapped.push({
          id: action.id,
          title: action.title,
          startDate,
          endDate,
          dateLabel: formatActionDateRange(startDate, endDate),
          url: buildShoppingListUrl(action.id),
          openListsCount: action.openListsCount,
        })
      }
      return mapped
    }

    const currentDay = today(getLocalTimeZone())
    const exampleStart = currentDay.add({ days: 1 })
    const exampleEnd = currentDay.add({ days: 3 })
    const summerStart = new CalendarDate(2027, 5, 14)
    const summerEnd = new CalendarDate(2027, 5, 27)
    const winterCount = winterLists?.value.filter(list => list.recipeEntryKeys.length > 0).length ?? 0
    const summerCount = summerLists?.value.filter(list => list.recipeEntryKeys.length > 0).length ?? 0

    return [
      {
        id: 'winterwochenende',
        title: 'Winterwochenende',
        startDate: exampleStart,
        endDate: exampleEnd,
        dateLabel: formatActionDateRange(exampleStart, exampleEnd),
        url: '/actions/winterwochenende?tab=shoppinglist',
        openListsCount: winterCount,
      },
      {
        id: 'sommerlager',
        title: 'Sommerlager',
        startDate: summerStart,
        endDate: summerEnd,
        dateLabel: formatActionDateRange(summerStart, summerEnd),
        url: '/actions/sommerlager-2027?tab=shoppinglist',
        openListsCount: summerCount,
      },
    ]
  })

  const activeShoppingActions = computed<ShoppingActionSummary[]>(() => {
    if (!canOpenActions.value) return []
    const currentDay = today(getLocalTimeZone())
    return allActions.value.filter(action =>
      isWithinShoppingWindow(action.startDate, action.endDate, currentDay),
    )
  })

  const hasActiveShoppingActions = computed(() => activeShoppingActions.value.length > 0)

  const totalOpenListsCount = computed(() =>
    activeShoppingActions.value.reduce((sum, action) => sum + action.openListsCount, 0),
  )

  return {
    activeShoppingActions,
    hasActiveShoppingActions,
    totalOpenListsCount,
    loading: computed(() => !frontendOnly && liveState.value.status === 'loading'),
    error: computed(() => !frontendOnly ? liveState.value.error : ''),
    reload: session.load,
  }
}

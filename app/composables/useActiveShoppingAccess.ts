import { computed } from 'vue'
import { CalendarDate, getLocalTimeZone, today } from '@internationalized/date'
import { useShoppingLists } from '@/composables/useShoppingLists'
import { usePermissions } from '@/composables/usePermissions'
import { useOrganizationModules } from '@/composables/useOrganizationModules'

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
  const { shoppingLists: winterLists } = useShoppingLists('winterwochenende')
  const { shoppingLists: summerLists } = useShoppingLists('sommerlager-2027')
  const { canAccessRoute } = usePermissions()
  const { isNavigationEnabled } = useOrganizationModules()

  const canOpenActions = computed(() =>
    canAccessRoute('/actions') && isNavigationEnabled('/actions'),
  )

  // TODO(backend): Platzhalter-Aktionen durch echte Aktionsliste aus der API ersetzen
  const allActions = computed<ShoppingActionSummary[]>(() => {
    const currentDay = today(getLocalTimeZone())
    const exampleStart = currentDay.add({ days: 1 })
    const exampleEnd = currentDay.add({ days: 3 })
    const summerStart = new CalendarDate(2027, 5, 14)
    const summerEnd = new CalendarDate(2027, 5, 27)
    const winterCount = winterLists.value.filter(list => list.recipeEntryKeys.length > 0).length
    const summerCount = summerLists.value.filter(list => list.recipeEntryKeys.length > 0).length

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
  }
}

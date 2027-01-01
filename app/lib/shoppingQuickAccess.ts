import { formatCompactDateRange, formatWeekdayShort } from '@/lib/actionsData'
import type {
  ApiShoppingListDto,
  ApiShoppingQuickAccessActionDto,
  ApiShoppingQuickAccessDto,
} from '@/lib/cookbookApiModel'
import { summarizeShoppingList, type ShoppingListSummaryList } from '@/lib/shoppingList'

export interface ShoppingQuickAccessContext {
  userId: string
  organizationId: string
}

export interface ShoppingQuickAccessState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  actions: ApiShoppingQuickAccessActionDto[]
  error: string
}

/** Anzahl Tage vor Aktionsstart, ab denen der Einkaufs-Schnellzugriff sichtbar ist */
export const SHOPPING_LEAD_DAYS = 2

const DAY_MS = 86_400_000
const CUSTOM_ITEM_PREFIX = 'custom:'

export const emptyShoppingQuickAccessState = (): ShoppingQuickAccessState => ({
  status: 'idle',
  actions: [],
  error: '',
})

export interface OpenShoppingList {
  id: string
  /** z. B. „Fr–Sa · 14.–15. Mai“ */
  label: string
  /** z. B. „2 von 26“ */
  progressLabel: string
  url: string
}

export interface OpenShoppingGroup {
  actionId: string
  title: string
  dateLabel: string
  lists: OpenShoppingList[]
}

function isoDay(iso: string): number {
  return Date.parse(`${iso}T00:00:00Z`) / DAY_MS
}

/** Prüft, ob `today` im Einkaufszeitraum `[startDate − 2 Tage, endDate]` liegt (alles YYYY-MM-DD). */
export function isWithinShoppingWindow(startDate: string, endDate: string, today: string): boolean {
  const day = isoDay(today)
  return day >= isoDay(startDate) - SHOPPING_LEAD_DAYS && day <= isoDay(endDate)
}

export function buildShoppingListUrl(actionId: string, listId: string): string {
  return `/actions/${encodeURIComponent(actionId)}?tab=shoppinglist&list=${encodeURIComponent(listId)}`
}

function toSummaryList(list: ApiShoppingListDto): ShoppingListSummaryList {
  return {
    recipePortionOverrides: list.recipePortionOverrides,
    hiddenIngredientKeys: list.hiddenIngredientKeys,
    customItems: list.items
      .filter(item => item.isCustom)
      .map(item => ({
        id: item.itemKey.startsWith(CUSTOM_ITEM_PREFIX) ? item.itemKey.slice(CUSTOM_ITEM_PREFIX.length) : item.itemKey,
        name: item.name,
        amount: item.amount,
        category: item.category,
      })),
    checkedIngredientKeys: list.items.filter(item => item.isChecked).map(item => item.itemKey),
  }
}

/** Offene Listen je Aktion im Einkaufszeitraum; leere und vollständig abgehakte Listen entfallen. */
export function buildOpenShoppingGroups(
  actions: readonly ApiShoppingQuickAccessActionDto[],
  today: string,
): OpenShoppingGroup[] {
  const groups: OpenShoppingGroup[] = []

  for (const action of actions) {
    if (!isWithinShoppingWindow(action.startDate, action.endDate, today)) continue
    const entryByKey = new Map(action.recipeEntries.map(entry => [entry.key, entry]))
    const firstDay = isoDay(action.startDate)
    const lists: Array<OpenShoppingList & { firstDate: string }> = []

    for (const list of action.lists) {
      const entries = list.recipeEntryKeys.flatMap(key => entryByKey.get(key) ?? [])
      const summary = summarizeShoppingList(toSummaryList(list), entries.map(entry => ({
        key: entry.key,
        recipe: entry.recipe,
        day: {
          dayNumber: isoDay(entry.date) - firstDay + 1,
          shortLabel: formatWeekdayShort(entry.date),
          date: entry.date,
        },
      })))
      if (summary.checkedCount >= summary.totalIngredients) continue

      const dates = entries.map(entry => entry.date).sort()
      const startDate = dates[0]
      const endDate = dates.at(-1)
      lists.push({
        id: list.id,
        label: startDate && endDate
          ? `${summary.title} · ${formatCompactDateRange({ startDate, endDate })}`
          : summary.title,
        progressLabel: `${summary.checkedCount} von ${summary.totalIngredients}`,
        url: buildShoppingListUrl(action.id, list.id),
        firstDate: startDate ?? '',
      })
    }

    if (lists.length === 0) continue
    groups.push({
      actionId: action.id,
      title: action.title,
      dateLabel: formatCompactDateRange(action),
      lists: lists
        .sort((a, b) => a.firstDate.localeCompare(b.firstDate))
        .map(({ firstDate: _firstDate, ...list }) => list),
    })
  }

  return groups
}

export function createShoppingQuickAccessSession(
  getContext: () => ShoppingQuickAccessContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<ApiShoppingQuickAccessDto>,
  publish: (state: ShoppingQuickAccessState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let hasData = false

  function invalidate() {
    generation++
    hasData = false
    controller?.abort()
    controller = undefined
    publish(emptyShoppingQuickAccessState())
  }

  /** `silent` behält den sichtbaren Stand, bis neue Daten da sind; Fehler ändern ihn nicht. */
  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true && hasData
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    }
    else {
      invalidate()
    }
    const context = getContext()
    if (!context) return
    const { userId, organizationId } = context
    const ticket = generation
    const abort = new AbortController()
    controller = abort
    const isCurrent = () => {
      const next = getContext()
      return generation === ticket
        && !abort.signal.aborted
        && next?.userId === userId
        && next.organizationId === organizationId
    }

    if (!silent) publish({ status: 'loading', actions: [], error: '' })
    try {
      const data = await request(organizationId, abort.signal)
      if (!isCurrent()) return
      if (data.organizationId !== organizationId) {
        if (silent) return
        publish({ status: 'error', actions: [], error: 'Die Einkaufsdaten passen nicht zur aktiven Organisation.' })
        return
      }
      hasData = true
      publish({ status: 'ready', actions: data.actions, error: '' })
    }
    catch (error) {
      if (!isCurrent() || silent) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      publish({
        status: 'error',
        actions: [],
        error: code === 403
          ? 'Kein Zugriff auf den Einkaufs-Schnellzugriff dieser Organisation.'
          : 'Die Einkaufs-Aktionen konnten nicht geladen werden.',
      })
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  return { load, invalidate }
}

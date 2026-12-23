import { computed, onMounted } from 'vue'

export interface RecentActionItem {
  id: string
  title: string
  url: string
  dateRange?: string
  openedAt: string
}

export interface RecordRecentActionInput {
  id: string
  title: string
  url: string
  dateRange?: string
}

const STORAGE_KEY = 'vpl-recent-actions'
const MAX_RECENT_ACTIONS = 3

function isValidRecentAction(value: unknown): value is RecentActionItem {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    item.id.length > 0 &&
    typeof item.title === 'string' &&
    item.title.length > 0 &&
    typeof item.url === 'string' &&
    item.url.length > 0 &&
    typeof item.openedAt === 'string' &&
    (item.dateRange === undefined || typeof item.dateRange === 'string')
  )
}

function readStoredRecentActions(): RecentActionItem[] {
  if (!import.meta.client) return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isValidRecentAction).slice(0, MAX_RECENT_ACTIONS)
  }
  catch {
    return []
  }
}

function writeStoredRecentActions(items: RecentActionItem[]) {
  if (!import.meta.client) return

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
  }
  catch {
    // localStorage kann im privaten Modus oder bei vollem Speicher fehlschlagen
  }
}

export function useRecentActions() {
  const recentActionsState = useState<RecentActionItem[]>(
    'recent-actions',
    () => [],
  )
  const hydrated = useState<boolean>('recent-actions-hydrated', () => false)

  function hydrate() {
    if (!import.meta.client || hydrated.value) return
    recentActionsState.value = readStoredRecentActions()
    hydrated.value = true
  }

  onMounted(() => {
    hydrate()
  })

  function recordActionVisit(input: RecordRecentActionInput) {
    hydrate()

    const nextItem: RecentActionItem = {
      id: input.id,
      title: input.title,
      url: input.url,
      dateRange: input.dateRange,
      openedAt: new Date().toISOString(),
    }

    const updated = [
      nextItem,
      ...recentActionsState.value.filter(item => item.id !== input.id),
    ].slice(0, MAX_RECENT_ACTIONS)

    recentActionsState.value = updated
    writeStoredRecentActions(updated)
  }

  function removeRecentAction(id: string) {
    hydrate()

    const updated = recentActionsState.value.filter(item => item.id !== id)
    recentActionsState.value = updated
    writeStoredRecentActions(updated)
  }

  const recentActions = computed(() => recentActionsState.value)

  return {
    recentActions,
    recordActionVisit,
    removeRecentAction,
  }
}

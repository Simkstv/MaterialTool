import { computed, onMounted } from 'vue'
import {
  DEFAULT_ACTION_APPEARANCE,
  isActionColorKey,
  isActionIconKey,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'

export interface RecentActionItem {
  id: string
  title: string
  url: string
  dateRange?: string
  icon?: ActionIconKey
  color?: ActionColorKey
  openedAt: string
}

export interface RecordRecentActionInput {
  id: string
  title: string
  url: string
  dateRange?: string
  icon?: ActionIconKey
  color?: ActionColorKey
}

const STORAGE_KEY = 'vpl-recent-actions'
const MAX_RECENT_ACTIONS = 5
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 Tage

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
    (item.dateRange === undefined || typeof item.dateRange === 'string') &&
    (item.icon === undefined || isActionIconKey(item.icon)) &&
    (item.color === undefined || isActionColorKey(item.color))
  )
}

function sanitizeRecentActions(value: unknown): RecentActionItem[] {
  if (!Array.isArray(value)) return []
  return value.filter(isValidRecentAction).slice(0, MAX_RECENT_ACTIONS)
}

function readLegacyStoredRecentActions(): RecentActionItem[] {
  if (!import.meta.client) return []

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    return sanitizeRecentActions(parsed)
  }
  catch {
    return []
  }
}

function removeLegacyStoredRecentActions() {
  if (!import.meta.client) return

  try {
    window.localStorage.removeItem(STORAGE_KEY)
  }
  catch {
    // localStorage kann im privaten Modus blockiert sein
  }
}

export function useRecentActions() {
  const recentActionsCookie = useCookie<RecentActionItem[]>(STORAGE_KEY, {
    default: () => [],
    maxAge: COOKIE_MAX_AGE,
    path: '/',
    sameSite: 'lax',
  })
  const migrated = useState<boolean>('recent-actions-migrated', () => false)

  const recentActions = computed(() =>
    sanitizeRecentActions(recentActionsCookie.value),
  )

  // Einmalige Migration für bestehende localStorage-Einträge
  onMounted(() => {
    if (migrated.value) return
    migrated.value = true

    if (recentActions.value.length > 0) {
      removeLegacyStoredRecentActions()
      return
    }

    const legacyItems = readLegacyStoredRecentActions()
    if (legacyItems.length > 0) {
      recentActionsCookie.value = legacyItems
      removeLegacyStoredRecentActions()
    }
  })

  function recordActionVisit(input: RecordRecentActionInput) {
    const nextItem: RecentActionItem = {
      id: input.id,
      title: input.title,
      url: input.url,
      dateRange: input.dateRange,
      icon: input.icon ?? DEFAULT_ACTION_APPEARANCE.icon,
      color: input.color ?? DEFAULT_ACTION_APPEARANCE.color,
      openedAt: new Date().toISOString(),
    }

    const updated = [
      nextItem,
      ...recentActions.value.filter(item => item.id !== input.id),
    ].slice(0, MAX_RECENT_ACTIONS)

    recentActionsCookie.value = updated
    removeLegacyStoredRecentActions()
  }

  function updateRecentActionAppearance(
    id: string,
    appearance: Partial<Pick<RecentActionItem, 'icon' | 'color'>>,
  ) {
    const updated = recentActions.value.map(item =>
      item.id === id
        ? {
            ...item,
            icon: appearance.icon ?? item.icon ?? DEFAULT_ACTION_APPEARANCE.icon,
            color: appearance.color ?? item.color ?? DEFAULT_ACTION_APPEARANCE.color,
          }
        : item,
    )

    recentActionsCookie.value = updated
  }

  function removeRecentAction(id: string) {
    const updated = recentActions.value.filter(item => item.id !== id)
    recentActionsCookie.value = updated
  }

  return {
    recentActions,
    recordActionVisit,
    updateRecentActionAppearance,
    removeRecentAction,
  }
}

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

export interface SidebarActionItem extends RecentActionItem {
  isFavorite: boolean
  visitCount: number
}

interface StoredActionVisit extends RecentActionItem {
  visitTimestamps: string[]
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
const FAVORITES_STORAGE_KEY = 'vpl-favorite-actions'
const VISITS_STORAGE_KEY = 'vpl-action-visits'

const MAX_SIDEBAR_ACTIONS = 5
const MAX_STORED_VISITS = 20
const MAX_TIMESTAMPS_PER_ACTION = 30
const DAY_MS = 1000 * 60 * 60 * 24
const FRECENCY_WINDOW_DAYS = 30
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30 // 30 Tage
const FAVORITES_COOKIE_MAX_AGE = 60 * 60 * 24 * 180 // 180 Tage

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

function isValidStoredVisit(value: unknown): value is StoredActionVisit {
  if (!isValidRecentAction(value)) return false
  const item = value as Record<string, unknown>
  return (
    Array.isArray(item.visitTimestamps) &&
    item.visitTimestamps.every(ts => typeof ts === 'string')
  )
}

function sanitizeRecentActions(value: unknown, limit = MAX_SIDEBAR_ACTIONS): RecentActionItem[] {
  if (!Array.isArray(value)) return []
  return value.filter(isValidRecentAction).slice(0, limit)
}

function sanitizeFavorites(value: unknown): RecentActionItem[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: RecentActionItem[] = []
  for (const item of value) {
    if (!isValidRecentAction(item) || seen.has(item.id)) continue
    seen.add(item.id)
    result.push(item)
  }
  return result
}

function sanitizeStoredVisits(value: unknown): StoredActionVisit[] {
  if (!Array.isArray(value)) return []
  const seen = new Set<string>()
  const result: StoredActionVisit[] = []
  for (const item of value) {
    if (!isValidStoredVisit(item) || seen.has(item.id)) continue
    seen.add(item.id)
    result.push({
      ...item,
      visitTimestamps: item.visitTimestamps.slice(0, MAX_TIMESTAMPS_PER_ACTION),
    })
  }
  return result.slice(0, MAX_STORED_VISITS)
}

function computeFrecencyScore(visit: StoredActionVisit, now = Date.now()): number {
  const cutoff = now - FRECENCY_WINDOW_DAYS * DAY_MS
  let score = 0

  for (const rawTs of visit.visitTimestamps) {
    const ts = Date.parse(rawTs)
    if (Number.isNaN(ts) || ts < cutoff) continue
    const ageDays = Math.max(0, (now - ts) / DAY_MS)
    if (ageDays < 3) {
      score += 3
    }
    else if (ageDays < 7) {
      score += 2
    }
    else if (ageDays < 14) {
      score += 1.5
    }
    else {
      score += 1
    }
  }

  return score
}

function sortByFrecency(visits: StoredActionVisit[]): StoredActionVisit[] {
  const now = Date.now()
  return [...visits].sort((a, b) => {
    const scoreDiff = computeFrecencyScore(b, now) - computeFrecencyScore(a, now)
    if (Math.abs(scoreDiff) > 0.001) return scoreDiff

    const timeA = Date.parse(a.openedAt) || 0
    const timeB = Date.parse(b.openedAt) || 0
    if (timeB !== timeA) return timeB - timeA

    return a.title.localeCompare(b.title, 'de')
  })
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

function readStoredVisits(): StoredActionVisit[] {
  if (!import.meta.client) return []

  try {
    const raw = window.localStorage.getItem(VISITS_STORAGE_KEY)
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    return sanitizeStoredVisits(parsed)
  }
  catch {
    return []
  }
}

function writeStoredVisits(visits: StoredActionVisit[]) {
  if (!import.meta.client) return

  try {
    window.localStorage.setItem(
      VISITS_STORAGE_KEY,
      JSON.stringify(visits.slice(0, MAX_STORED_VISITS)),
    )
  }
  catch {
    // localStorage kann im privaten Modus blockiert sein
  }
}

export function useRecentActions() {
  // Kompakter SSR-Snapshot für automatische Einträge (max. 5)
  const recentActionsCookie = useCookie<RecentActionItem[]>(STORAGE_KEY, {
    default: () => [],
    maxAge: COOKIE_MAX_AGE,
    path: '/',
    sameSite: 'lax',
  })

  // Fest angepinnte Favoriten (Reihenfolge bleibt stabil)
  const favoriteActionsCookie = useCookie<RecentActionItem[]>(FAVORITES_STORAGE_KEY, {
    default: () => [],
    maxAge: FAVORITES_COOKIE_MAX_AGE,
    path: '/',
    sameSite: 'lax',
  })

  // Detaillierter Besuchsverlauf für Frecency (clientseitig in localStorage)
  const storedVisits = useState<StoredActionVisit[]>('action-visits-history', () => [])
  const hydrated = useState<boolean>('action-visits-hydrated', () => false)

  const favoriteActions = computed(() =>
    sanitizeFavorites(favoriteActionsCookie.value),
  )

  const favoriteIdSet = computed(() =>
    new Set(favoriteActions.value.map(item => item.id)),
  )

  // Automatisch nach Frecency sortierte Aktionen
  const frequentActions = computed<RecentActionItem[]>(() => {
    if (storedVisits.value.length > 0) {
      return sortByFrecency(storedVisits.value)
        .slice(0, MAX_SIDEBAR_ACTIONS)
        .map(({ visitTimestamps: _timestamps, ...item }) => item)
    }
    return sanitizeRecentActions(recentActionsCookie.value)
  })

  // Hybrid-Liste: Favoriten fest oben, verbleibende Slots (bis 5) automatisch aufgefüllt
  const sidebarActions = computed<SidebarActionItem[]>(() => {
    const visitCountById = new Map<string, number>()
    for (const visit of storedVisits.value) {
      visitCountById.set(visit.id, visit.visitTimestamps.length)
    }

    const pinned: SidebarActionItem[] = favoriteActions.value.map(item => ({
      ...item,
      isFavorite: true,
      visitCount: visitCountById.get(item.id) ?? 0,
    }))

    const remainingSlots = Math.max(0, MAX_SIDEBAR_ACTIONS - pinned.length)
    const autoFilled: SidebarActionItem[] = remainingSlots > 0
      ? frequentActions.value
          .filter(item => !favoriteIdSet.value.has(item.id))
          .slice(0, remainingSlots)
          .map(item => ({
            ...item,
            isFavorite: false,
            visitCount: visitCountById.get(item.id) ?? 1,
          }))
      : []

    return [...pinned, ...autoFilled]
  })

  // Kompatibilitäts-Alias für bestehende Konsumenten
  const recentActions = frequentActions

  function syncRecentCookie(visits: StoredActionVisit[]) {
    recentActionsCookie.value = sortByFrecency(visits)
      .slice(0, MAX_SIDEBAR_ACTIONS)
      .map(({ visitTimestamps: _timestamps, ...item }) => item)
  }

  // Hydration & einmalige Migration bestehender Einträge
  onMounted(() => {
    if (hydrated.value) return
    hydrated.value = true

    let visits = readStoredVisits()

    // Migration aus bestehendem Cookie oder älterem localStorage-Key
    if (visits.length === 0) {
      const cookieItems = sanitizeRecentActions(recentActionsCookie.value)
      const seedItems = cookieItems.length > 0
        ? cookieItems
        : readLegacyStoredRecentActions()

      if (seedItems.length > 0) {
        visits = seedItems.map(item => ({
          ...item,
          visitTimestamps: [item.openedAt],
        }))
        writeStoredVisits(visits)
        syncRecentCookie(visits)
      }
    }

    storedVisits.value = visits
    removeLegacyStoredRecentActions()
  })

  function isFavoriteAction(id: string): boolean {
    return favoriteIdSet.value.has(id)
  }

  function recordActionVisit(input: RecordRecentActionInput) {
    const nowIso = new Date().toISOString()
    const baseItem: RecentActionItem = {
      id: input.id,
      title: input.title,
      url: input.url,
      dateRange: input.dateRange,
      icon: input.icon ?? DEFAULT_ACTION_APPEARANCE.icon,
      color: input.color ?? DEFAULT_ACTION_APPEARANCE.color,
      openedAt: nowIso,
    }

    // Besuchsverlauf aktualisieren (Basis für Frecency-Score)
    const currentVisits = storedVisits.value.length > 0
      ? storedVisits.value
      : readStoredVisits()
    const existing = currentVisits.find(item => item.id === input.id)

    const nextVisit: StoredActionVisit = {
      ...baseItem,
      visitTimestamps: [
        nowIso,
        ...(existing?.visitTimestamps ?? []),
      ].slice(0, MAX_TIMESTAMPS_PER_ACTION),
    }

    const updatedVisits = [
      nextVisit,
      ...currentVisits.filter(item => item.id !== input.id),
    ].slice(0, MAX_STORED_VISITS)

    storedVisits.value = updatedVisits
    writeStoredVisits(updatedVisits)
    syncRecentCookie(updatedVisits)
    removeLegacyStoredRecentActions()

    // Metadaten eines bereits gepinnten Favoriten synchron halten (Reihenfolge bleibt!)
    if (favoriteIdSet.value.has(input.id)) {
      favoriteActionsCookie.value = favoriteActions.value.map(item =>
        item.id === input.id ? { ...item, ...baseItem, openedAt: item.openedAt } : item,
      )
    }
  }

  function toggleFavoriteAction(item: RecordRecentActionInput): boolean {
    const currentFavorites = favoriteActions.value
    const alreadyPinned = currentFavorites.some(fav => fav.id === item.id)

    if (alreadyPinned) {
      favoriteActionsCookie.value = currentFavorites.filter(fav => fav.id !== item.id)
      return false
    }

    const newFavorite: RecentActionItem = {
      id: item.id,
      title: item.title,
      url: item.url,
      dateRange: item.dateRange,
      icon: item.icon ?? DEFAULT_ACTION_APPEARANCE.icon,
      color: item.color ?? DEFAULT_ACTION_APPEARANCE.color,
      openedAt: new Date().toISOString(),
    }

    // Hinten anhängen, damit bestehende Favoriten nicht springen
    favoriteActionsCookie.value = [...currentFavorites, newFavorite]
    return true
  }

  function updateRecentActionAppearance(
    id: string,
    appearance: Partial<Pick<RecentActionItem, 'icon' | 'color'>>,
  ) {
    const applyAppearance = <T extends RecentActionItem>(item: T): T =>
      item.id === id
        ? {
            ...item,
            icon: appearance.icon ?? item.icon ?? DEFAULT_ACTION_APPEARANCE.icon,
            color: appearance.color ?? item.color ?? DEFAULT_ACTION_APPEARANCE.color,
          }
        : item

    const updatedVisits = storedVisits.value.map(applyAppearance)
    storedVisits.value = updatedVisits
    writeStoredVisits(updatedVisits)
    syncRecentCookie(updatedVisits)

    if (favoriteIdSet.value.has(id)) {
      favoriteActionsCookie.value = favoriteActions.value.map(applyAppearance)
    }
  }

  function updateRecentActionTitle(id: string, title: string) {
    const trimmed = title.trim()
    if (!trimmed) return

    const applyTitle = <T extends RecentActionItem>(item: T): T =>
      item.id === id ? { ...item, title: trimmed } : item

    const updatedVisits = storedVisits.value.map(applyTitle)
    storedVisits.value = updatedVisits
    writeStoredVisits(updatedVisits)
    syncRecentCookie(updatedVisits)

    if (favoriteIdSet.value.has(id)) {
      favoriteActionsCookie.value = favoriteActions.value.map(applyTitle)
    }
  }

  function removeRecentAction(id: string) {
    const updatedVisits = storedVisits.value.filter(item => item.id !== id)
    storedVisits.value = updatedVisits
    writeStoredVisits(updatedVisits)
    syncRecentCookie(updatedVisits)

    if (favoriteIdSet.value.has(id)) {
      favoriteActionsCookie.value = favoriteActions.value.filter(item => item.id !== id)
    }
  }

  return {
    recentActions,
    frequentActions,
    favoriteActions,
    sidebarActions,
    isFavoriteAction,
    toggleFavoriteAction,
    recordActionVisit,
    updateRecentActionAppearance,
    updateRecentActionTitle,
    removeRecentAction,
  }
}

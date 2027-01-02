import { berlinCalendarDate, formatDateDe } from '@/lib/format'

export const NEWS_KINDS = ['recipe', 'material', 'action', 'damage', 'task', 'access'] as const
export type NewsKind = (typeof NEWS_KINDS)[number]

export interface NewsItem {
  id: string
  kind: NewsKind
  actor: string
  /** Was passiert ist, ohne Name und Betreff, z. B. „hat ein Rezept angelegt“ */
  text: string
  subject: string
  createdAt: string
  link: string | null
  isNew: boolean
}

export interface NewsContext {
  userId: string
  organizationId: string
}

export interface NewsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** In der geöffneten Ansicht als neu hervorgehoben */
  newItems: NewsItem[]
  earlierItems: NewsItem[]
  /** Es gibt Neues, das noch nicht angesehen wurde (Punkt an der Glocke) */
  hasUnseen: boolean
  error: string
}

export interface NewsSource {
  load: (organizationId: string, signal: AbortSignal) => Promise<unknown>
  /** `until`: Stand der angezeigten Liste; was danach geschah, bleibt neu */
  markSeen: (organizationId: string, until?: string) => Promise<void>
}

export const emptyNewsState = (): NewsState => ({
  status: 'idle',
  newItems: [],
  earlierItems: [],
  hasUnseen: false,
  error: '',
})

export function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** Nur Seiten der App, keine fremden Adressen wie `//example.org`. */
export function isInternalPath(value: unknown): value is string {
  return typeof value === 'string' && /^\/(?![/\\])/.test(value)
}

/** `null` bei einer Art, die diese Version der App noch nicht kennt. */
function parseNewsItem(value: unknown): NewsItem | null {
  if (
    !isRecord(value)
    || typeof value.id !== 'string' || !value.id
    || typeof value.kind !== 'string'
    || typeof value.actor !== 'string'
    || typeof value.text !== 'string'
    || typeof value.subject !== 'string'
    || typeof value.createdAt !== 'string' || Number.isNaN(Date.parse(value.createdAt))
    || (value.link !== null && !isInternalPath(value.link))
    || typeof value.isNew !== 'boolean'
  ) throw new Error('Ungültige Neuigkeit in der API-Antwort.')
  if (!NEWS_KINDS.includes(value.kind as NewsKind)) return null
  return {
    id: value.id,
    kind: value.kind as NewsKind,
    actor: value.actor,
    text: value.text,
    subject: value.subject,
    createdAt: value.createdAt,
    link: value.link as string | null,
    isNew: value.isNew,
  }
}

export function parseNewsResponse(value: unknown, organizationId: string): NewsItem[] {
  if (!isRecord(value) || value.organizationId !== organizationId || !Array.isArray(value.items)) {
    throw new Error('Die Neuigkeiten passen nicht zur aktiven Organisation.')
  }
  return value.items.map(parseNewsItem).filter(item => item !== null)
}

/** „vor 2 Std.“, „gestern“, „vor 3 Tagen“; Tage zählen nach dem Kalender in Berlin. */
export function formatNewsTime(createdAt: string, now: Date = new Date()): string {
  const created = new Date(createdAt)
  const minutes = Math.floor((now.getTime() - created.getTime()) / 60_000)
  if (minutes < 1) return 'gerade eben'
  if (minutes < 60) return `vor ${minutes} Min.`
  const days = Math.round((berlinCalendarDate(now).getTime() - berlinCalendarDate(created).getTime()) / 86_400_000)
  if (days < 1) return `vor ${Math.floor(minutes / 60)} Std.`
  if (days === 1) return 'gestern'
  if (days < 7) return `vor ${days} Tagen`
  const weeks = Math.floor(days / 7)
  if (weeks === 1) return 'vor 1 Woche'
  if (weeks < 5) return `vor ${weeks} Wochen`
  return formatDateDe(created)
}

/** Ein zusammengefasster Eintrag behält seine ID, gilt mit neuer Zeit aber wieder als neu. */
const seenKey = (item: NewsItem) => `${item.id}|${item.createdAt}`

/**
 * Lädt die Neuigkeiten einer Organisation und merkt sich, was angesehen wurde.
 * `seen` wird von allen Ansichten geteilt, damit der Punkt auch dann verschwunden
 * bleibt, wenn „gelesen“ noch unterwegs zum Server ist.
 */
export function createNewsSession(
  getContext: () => NewsContext | null,
  source: NewsSource,
  seen: { value: string[] },
  publish: (state: NewsState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let items: NewsItem[] | null = null
  let loadedAt: string | undefined
  let viewing = false
  let marked = false
  const highlighted = new Set<string>()

  const unseen = () => (items ?? []).filter(item => item.isNew && !seen.value.includes(seenKey(item)))

  function publishItems() {
    if (!items) return
    publish({
      status: 'ready',
      newItems: items.filter(item => highlighted.has(item.id)),
      earlierItems: items.filter(item => !highlighted.has(item.id)),
      hasUnseen: unseen().length > 0,
      error: '',
    })
  }

  function markVisibleAsSeen() {
    const context = getContext()
    if (!viewing || !items || !context) return
    const fresh = unseen()
    for (const item of fresh) highlighted.add(item.id)
    if (fresh.length) seen.value = [...seen.value, ...fresh.map(seenKey)]
    if (marked && !fresh.length) return
    marked = true
    // Schlägt das fehl, sind die Einträge beim nächsten Besuch noch einmal neu.
    void source.markSeen(context.organizationId, loadedAt).catch(() => {})
  }

  /**
   * Nach dem Öffnen kennt der Server alle Zugriffe als gelesen und kürzt die Liste.
   * Die gerade gezeigten bleiben trotzdem stehen, bis die Ansicht das nächste Mal geöffnet wird.
   */
  function keepShownAccess(next: NewsItem[]): NewsItem[] {
    const shown = viewing ? (items ?? []).filter(item => item.kind === 'access' && highlighted.has(item.id)) : []
    const shownIds = new Set(shown.map(item => item.id))
    const added = next.filter(item => !shownIds.has(item.id))
    const isNewAccess = (item: NewsItem) => item.kind === 'access' && item.isNew
    return [...added.filter(isNewAccess), ...shown, ...added.filter(item => !isNewAccess(item))]
  }

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    items = null
    loadedAt = undefined
    marked = false
    highlighted.clear()
    publish(emptyNewsState())
  }

  async function load() {
    const context = getContext()
    if (!context) return invalidate()
    const { userId, organizationId } = context
    controller?.abort()
    const ticket = ++generation
    const abort = new AbortController()
    controller = abort
    const isCurrent = () => {
      const next = getContext()
      return generation === ticket && next?.userId === userId && next.organizationId === organizationId
    }

    // Beim Aktualisieren bleibt die bisherige Liste stehen
    if (!items) publish({ ...emptyNewsState(), status: 'loading' })
    try {
      const response = await source.load(organizationId, abort.signal)
      const next = parseNewsResponse(response, organizationId)
      if (!isCurrent()) return
      items = keepShownAccess(next)
      loadedAt = isRecord(response) && typeof response.loadedAt === 'string' ? response.loadedAt : undefined
      markVisibleAsSeen()
      publishItems()
    }
    catch (error) {
      if (!isCurrent() || items) return
      const failure = error as { statusCode?: number, status?: number } | null
      publish({
        ...emptyNewsState(),
        status: 'error',
        error: (failure?.statusCode ?? failure?.status) === 403
          ? 'Du hast keinen Zugriff auf die Neuigkeiten dieser Organisation.'
          : 'Die Neuigkeiten konnten nicht geladen werden.',
      })
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  /** Ansicht geöffnet: Neues hervorheben und als gelesen melden. */
  function open() {
    viewing = true
    marked = false
    highlighted.clear()
    if (items) {
      markVisibleAsSeen()
      publishItems()
    }
    // Zugriffe von Tool-Admins melden sich nicht live, deshalb beim Öffnen immer nachsehen.
    if (!controller) void load()
  }

  /** Die Hervorhebung endet erst beim nächsten Öffnen, damit beim Ausblenden nichts springt. */
  function close() {
    viewing = false
  }

  return { load, invalidate, open, close }
}

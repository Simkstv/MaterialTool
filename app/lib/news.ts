import { berlinCalendarDate, formatDateDe } from '@/lib/format'

export const NEWS_KINDS = [
  'task', 'membership', 'schedule', 'archive', 'damage', 'material', 'team', 'action', 'recipe', 'shopping', 'access',
] as const
export type NewsKind = (typeof NEWS_KINDS)[number]

/** Betrifft die Person selbst, eine ihrer Aktionen oder den ganzen Stamm. */
export const NEWS_SCOPES = ['personal', 'action', 'organization'] as const
export type NewsScope = (typeof NEWS_SCOPES)[number]

export interface NewsItem {
  id: string
  /** Alle Einträge, die hier zusammengefasst sind; damit wird gelöscht. Leer: nicht löschbar */
  sourceIds: string[]
  kind: NewsKind
  scope: NewsScope
  /** Nur bei `action` */
  actionId: string | null
  actionTitle: string | null
  /** Leer, wenn der Satz für sich steht, z. B. „Sommerlager verschoben“ */
  actor: string
  /** Was passiert ist, ohne Name und Betreff, z. B. „hat ein Rezept angelegt“ */
  text: string
  subject: string
  createdAt: string
  link: string | null
  isNew: boolean
}

/** Alles aus einer Aktion bzw. aus dem Stamm, neueste Einträge zuerst. */
export interface NewsBundle {
  id: string
  scope: Exclude<NewsScope, 'personal'>
  title: string
  summary: string
  createdAt: string
  newCount: number
  items: NewsItem[]
}

export interface NewsContext {
  userId: string
  organizationId: string
}

export interface NewsState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  /** `isNew`: in dieser Ansicht als neu hervorgehoben */
  items: NewsItem[]
  /** Es gibt Neues, das noch nicht angesehen wurde (Punkt an der Glocke) */
  hasUnseen: boolean
  error: string
}

export interface NewsSource {
  load: (organizationId: string, signal: AbortSignal) => Promise<unknown>
  /** `until`: Stand der angezeigten Liste; was danach geschah, bleibt neu */
  markSeen: (organizationId: string, until?: string) => Promise<void>
  dismiss: (organizationId: string, sourceIds: string[]) => Promise<void>
  restore: (organizationId: string, sourceIds: string[]) => Promise<void>
}

export const emptyNewsState = (): NewsState => ({
  status: 'idle',
  items: [],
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
    || !Array.isArray(value.sourceIds)
    || !value.sourceIds.every(id => typeof id === 'string' && id)
    || typeof value.kind !== 'string'
    || !NEWS_SCOPES.includes(value.scope as NewsScope)
    || (value.scope === 'action' && (typeof value.actionId !== 'string' || !value.actionId))
    || (value.actionTitle !== null && typeof value.actionTitle !== 'string')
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
    sourceIds: value.sourceIds as string[],
    kind: value.kind as NewsKind,
    scope: value.scope as NewsScope,
    actionId: value.scope === 'action' ? value.actionId as string : null,
    actionTitle: value.actionTitle as string | null,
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

const ACTION_TOPICS: Partial<Record<NewsKind, string>> = { material: 'Packliste', task: 'Aufgaben', team: 'Team' }
const ORGANIZATION_TOPICS: Partial<Record<NewsKind, [one: string, many: string]>> = {
  action: ['Aktion', 'Aktionen'],
  recipe: ['Rezept', 'Rezepte'],
  shopping: ['Einkaufsliste', 'Einkaufslisten'],
}

/** „Packliste, Aufgaben“, bei einem einzelnen Eintrag „Lukas: Packliste“, im Stamm „1 Aktion, 2 Rezepte“. */
function summarizeNews(items: NewsItem[], scope: NewsBundle['scope']): string {
  const kinds = [...new Set(items.map(item => item.kind))]
  if (scope === 'organization') {
    return kinds.map((kind) => {
      const count = items.filter(item => item.kind === kind).length
      const [one, many] = ORGANIZATION_TOPICS[kind] ?? ['Neuigkeit', 'Neuigkeiten']
      return `${count} ${count === 1 ? one : many}`
    }).join(', ')
  }
  const topics = kinds.map(kind => ACTION_TOPICS[kind] ?? 'Neuigkeit').join(', ')
  return items.length === 1 && items[0]!.actor ? `${items[0]!.actor}: ${topics}` : topics
}

/** Persönliches einzeln, alles andere je Aktion gebündelt; der Stamm steht am Ende. */
export function groupNews(items: NewsItem[]): { personal: NewsItem[], bundles: NewsBundle[] } {
  const groups = new Map<string, NewsItem[]>()
  for (const item of items) {
    if (item.scope === 'personal') continue
    const key = item.scope === 'action' ? `action:${item.actionId}` : 'organization'
    groups.set(key, [...groups.get(key) ?? [], item])
  }
  const bundles = [...groups].map(([id, entries]): NewsBundle => {
    const newest = entries[0]!
    const scope = newest.scope === 'action' ? 'action' : 'organization'
    return {
      id,
      scope,
      title: scope === 'action' ? newest.actionTitle || 'Aktion' : 'Neues im Stamm',
      summary: summarizeNews(entries, scope),
      createdAt: newest.createdAt,
      newCount: entries.filter(entry => entry.isNew).length,
      items: entries,
    }
  })
  return {
    personal: items.filter(item => item.scope === 'personal'),
    // Die Einträge kommen nach Zeit sortiert an, die Aktionen damit auch
    bundles: [...bundles.filter(bundle => bundle.scope === 'action'), ...bundles.filter(bundle => bundle.scope === 'organization')],
  }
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
 * bleibt, wenn „gelesen“ noch unterwegs zum Server ist. Für `dismissed` gilt dasselbe.
 */
export function createNewsSession(
  getContext: () => NewsContext | null,
  source: NewsSource,
  seen: { value: string[] },
  dismissed: { value: string[] },
  publish: (state: NewsState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined
  let items: NewsItem[] | null = null
  let loadedAt: string | undefined
  let viewing = false
  let marked = false
  const highlighted = new Set<string>()

  function visible() {
    const hidden = new Set(dismissed.value)
    return (items ?? []).filter(item => !item.sourceIds.length || !item.sourceIds.every(id => hidden.has(id)))
  }

  const unseen = () => visible().filter(item => item.isNew && !seen.value.includes(seenKey(item)))

  function publishItems() {
    if (!items) return
    publish({
      status: 'ready',
      items: visible().map(item => ({ ...item, isNew: highlighted.has(item.id) })),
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

  /** Blendet Einträge sofort aus bzw. wieder ein und nimmt das zurück, wenn der Server ablehnt. */
  async function setDismissed(sourceIds: string[], hide: boolean) {
    const context = getContext()
    if (!context || !sourceIds.length) return false
    const ids = new Set(sourceIds)
    const apply = (hidden: boolean) => {
      const others = dismissed.value.filter(id => !ids.has(id))
      dismissed.value = hidden ? [...others, ...ids] : others
      publishItems()
    }
    apply(hide)
    try {
      await (hide ? source.dismiss : source.restore)(context.organizationId, sourceIds)
    }
    catch {
      const next = getContext()
      if (next?.userId === context.userId && next.organizationId === context.organizationId) apply(!hide)
      return false
    }
    // Beim Zurückholen fehlen die Einträge, wenn inzwischen neu geladen wurde
    if (!hide) void load()
    return true
  }

  return {
    load,
    invalidate,
    open,
    close,
    dismiss: (sourceIds: string[]) => setDismissed(sourceIds, true),
    restore: (sourceIds: string[]) => setDismissed(sourceIds, false),
  }
}

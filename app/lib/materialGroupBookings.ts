import { materialGroupsPath } from '@/lib/materialGroups'

export interface MaterialGroupDirectBooking {
  actionId: string
  actionTitle: string
  scope: string
  startDate: string
  endDate: string
  quantity: number
  note: string
}

export interface MaterialGroupBookingsSnapshot {
  organizationId: string
  groupId: number
  startDate: string
  endDate: string
  actionsAvailable: boolean
  groupBookings: MaterialGroupDirectBooking[]
}

export interface GroupBookingsContext {
  userId: string
  organizationId: string
  groupId: number
}

export interface GroupBookingsReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  snapshot: MaterialGroupBookingsSnapshot | null
  error: string
}

export const emptyGroupBookingsState = (): GroupBookingsReadState => ({
  status: 'idle',
  snapshot: null,
  error: '',
})

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const uint = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 4294967295
const posUint = (v: unknown): v is number => uint(v) && v > 0
const str = (v: unknown): v is string => typeof v === 'string'
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const idText = (v: unknown): v is string => typeof v === 'string' && /^[1-9][0-9]{0,19}$/.test(v)

function invalid(): never {
  throw new Error('Die Buchungsdaten der Materialgruppe sind ungültig.')
}

export function materialGroupBookingsPath(organizationId: string, groupId: number): string {
  if (!posUint(groupId)) throw new Error('Ungültige Gruppen-ID.')
  return `${materialGroupsPath(organizationId)}/${groupId}/bookings`
}

export function mapGroupBookingsSnapshot(
  raw: unknown,
  organizationId: string,
  groupId: number,
): MaterialGroupBookingsSnapshot {
  materialGroupBookingsPath(organizationId, groupId)
  if (
    !isObj(raw)
    || raw.organizationId !== organizationId
    || raw.groupId !== groupId
    || !str(raw.startDate) || !ISO_DATE.test(raw.startDate)
    || !str(raw.endDate) || !ISO_DATE.test(raw.endDate)
    || typeof raw.actionsAvailable !== 'boolean'
    || !Array.isArray(raw.groupBookings)
  ) invalid()

  const groupBookings = raw.groupBookings.map((item): MaterialGroupDirectBooking => {
    if (
      !isObj(item)
      || !idText(item.actionId)
      || !str(item.actionTitle)
      || !str(item.scope)
      || !str(item.startDate) || !ISO_DATE.test(item.startDate)
      || !str(item.endDate) || !ISO_DATE.test(item.endDate)
      || !posUint(item.quantity)
      || !str(item.note)
    ) invalid()
    return {
      actionId: item.actionId,
      actionTitle: item.actionTitle,
      scope: item.scope,
      startDate: item.startDate,
      endDate: item.endDate,
      quantity: item.quantity,
      note: item.note,
    }
  })

  return {
    organizationId,
    groupId,
    startDate: raw.startDate,
    endDate: raw.endDate,
    actionsAvailable: raw.actionsAvailable,
    groupBookings,
  }
}

export function formatBookingDateRange(startDate: string, endDate: string): string {
  const formatSingle = (iso: string) => {
    const [year, month, day] = iso.split('-')
    if (!year || !month || !day) return iso
    return `${day}.${month}.${year}`
  }
  return startDate === endDate ? formatSingle(startDate) : `${formatSingle(startDate)} – ${formatSingle(endDate)}`
}

export function createGroupBookingsReadSession(
  getContext: () => GroupBookingsContext | null,
  request: (organizationId: string, groupId: number, signal: AbortSignal) => Promise<unknown>,
  publish: (state: GroupBookingsReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyGroupBookingsState())
  }

  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true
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
    const { userId, organizationId, groupId } = context
    const ticket = generation
    const abort = new AbortController()
    controller = abort
    const isCurrent = () => {
      const next = getContext()
      return generation === ticket
        && !abort.signal.aborted
        && next?.userId === userId
        && next.organizationId === organizationId
        && next.groupId === groupId
    }

    if (!silent) publish({ status: 'loading', snapshot: null, error: '' })
    try {
      const raw = await request(organizationId, groupId, abort.signal)
      if (!isCurrent()) return
      const snapshot = mapGroupBookingsSnapshot(raw, organizationId, groupId)
      if (isCurrent()) publish({ status: 'ready', snapshot, error: '' })
    }
    catch (error) {
      if (!isCurrent()) return
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      if (!silent || code === 403 || code === 401) {
        publish({
          status: 'error',
          snapshot: null,
          error: code === 403
            ? 'Du hast keinen Zugriff auf die Buchungen dieser Materialgruppe.'
            : 'Die Buchungen konnten nicht geladen werden.',
        })
      }
    }
    finally {
      if (controller === abort) controller = undefined
    }
  }

  return { load, invalidate }
}

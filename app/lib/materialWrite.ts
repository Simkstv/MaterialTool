import type { MaterialCategory, MaterialStatus } from '@/components/material/materialConfig'

export interface MaterialWritePayload {
  name: string
  category: MaterialCategory
  location: string
  quantity: number
  status: MaterialStatus
  isContainer?: boolean
  parentId?: number | null
}

export function validMaterialWrite(payload: MaterialWritePayload): boolean {
  const name = payload.name.trim()
  const location = payload.location.trim()
  return name.length > 0 && name.length <= 150 && !/[\u0000-\u001f\u007f-\u009f]/.test(name)
    && location.length > 0 && location.length <= 255 && !/[\u0000-\u001f\u007f-\u009f]/.test(location)
    && Number.isInteger(payload.quantity) && payload.quantity >= 0 && payload.quantity <= 4294967295
    && (payload.isContainer === undefined || typeof payload.isContainer === 'boolean')
    && (payload.parentId == null || (typeof payload.isContainer === 'boolean'
      && Number.isInteger(payload.parentId) && payload.parentId > 0 && payload.parentId <= 4294967295))
    && ['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges'].includes(payload.category)
    && ['Im Lager', 'Außer Haus', 'In Reparatur', 'Überprüfen', 'Beschädigt', 'Defekt', 'Verbraucht', 'Leer'].includes(payload.status)
}

export function isMaterialRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4294967295
}

export function materialRevisionQuery(revision: number): { revision: number } {
  if (!isMaterialRevision(revision)) throw new Error('Ungültige Materialversion.')
  return { revision }
}

export function materialWriteError(error: unknown): string {
  const failure = error as { statusCode?: number; status?: number; data?: { errorCode?: string } } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 400: return 'Bitte prüfe die Materialdaten.'
    case 401: return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
    case 403: return 'Du hast keine Berechtigung für diese Änderung.'
    case 404: return 'Das Material ist nicht mehr verfügbar.'
    case 409:
      if (failure?.data?.errorCode === 'MATERIAL_REVISION_CONFLICT')
        return 'Das Material wurde zwischenzeitlich geändert. Schließe den Dialog und öffne das Material erneut.'
      return 'Die Containerzuordnung ist nicht möglich. Prüfe den Inhalt, die Verschachtelung und den ausgewählten Container.'
    default: return 'Speicherstatus unklar. Prüfe den aktualisierten Bestand vor einem erneuten Versuch.'
  }
}

export type MaterialWriteResult = { status: 'success' } | { status: 'error'; message: string } | { status: 'stale' }

// A write is never retried automatically: an interrupted response may follow a commit.
export function createMaterialWriteSession(
  getKey: () => string | null,
  reload: () => Promise<void>,
  publishBusy: (busy: boolean) => void,
  describeError: (error: unknown) => string = materialWriteError,
) {
  let revision = 0
  let busy = false
  function invalidate() { revision++ }
  async function run(
    operation: () => Promise<unknown>,
    options?: { shouldReload?: (result: MaterialWriteResult) => boolean },
  ): Promise<MaterialWriteResult> {
    const key = getKey()
    if (!key || busy) return { status: 'stale' }
    const ticket = revision
    const current = () => revision === ticket && getKey() === key
    busy = true
    publishBusy(true)
    let result: MaterialWriteResult
    try {
      await operation()
      result = { status: 'success' }
    } catch (error) {
      result = { status: 'error', message: describeError(error) }
    }
    try {
      if (!current()) return { status: 'stale' }
      if (options?.shouldReload ? options.shouldReload(result) : true) {
        await reload()
      }
      return current() ? result : { status: 'stale' }
    } finally {
      busy = false
      publishBusy(false)
    }
  }
  return { run, invalidate }
}

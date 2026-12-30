import type { MaterialCategory, MaterialStatus } from '@/components/material/materialConfig'
import { materialListPath } from '@/lib/materialRead'
import { materialWriteError } from '@/lib/materialWrite'

export interface GroupItem { materialId: number; amount: number }
export interface GroupCatalogItem {
  id: number
  organizationId: string
  name: string
  category: MaterialCategory
  location: string
  quantity: number
  status: MaterialStatus
  inventoryNumber: string | null
  isContainer: boolean
  archived: boolean
}
export interface LiveMaterialGroup {
  id: number
  organizationId: string
  name: string
  category: MaterialCategory
  notes: string
  isLocked: boolean
  lockReason: string | null
  revision: number
  items: GroupItem[]
}
export interface MaterialGroupSnapshot {
  organizationId: string
  groups: LiveMaterialGroup[]
  catalog: GroupCatalogItem[]
}
export interface MaterialGroupWritePayload {
  name: string
  category: MaterialCategory
  notes: string
  isLocked: boolean
  lockReason: string | null
  revision?: number
  items: GroupItem[]
}
export interface GroupContext { userId: string; organizationId: string }
export interface GroupReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  snapshot: MaterialGroupSnapshot | null
  error: string
}
export const emptyGroupState = (): GroupReadState => ({ status: 'idle', snapshot: null, error: '' })
export const materialGroupsPath = (orgId: string) => materialListPath(orgId).replace(/\/materials$/, '/material-groups')
const categories = ['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges']
const statuses = ['Im Lager', 'Außer Haus', 'In Reparatur', 'Überprüfen', 'Beschädigt', 'Defekt', 'Verbraucht', 'Leer']
const uint = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 4294967295
const positive = (value: unknown): value is number => uint(value) && value > 0
const string = (value: unknown): value is string => typeof value === 'string'
const noControl = (value: string) => !/[\u0000-\u001f\u007f-\u009f]/.test(value)
const notesControl = (value: string) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/.test(value)
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
function invalid(): never { throw new Error('Die Materialgruppen-Antwort ist ungültig.') }

export function mapGroupDto(
  group: unknown,
  organizationId: string,
  catalogIds?: ReadonlySet<number>,
): LiveMaterialGroup {
  if (!object(group) || group.organizationId !== organizationId || !positive(group.id)
    || !string(group.name) || !string(group.category) || !categories.includes(group.category) || !string(group.notes)
    || typeof group.isLocked !== 'boolean' || (group.lockReason !== null && !string(group.lockReason))
    || !positive(group.revision) || !Array.isArray(group.items) || group.items.length > 250) invalid()
  const seen = new Set<number>()
  const items = group.items.map((item: unknown): GroupItem => {
    if (!object(item) || !positive(item.materialId) || !positive(item.amount)
      || seen.has(item.materialId) || (catalogIds && !catalogIds.has(item.materialId))) invalid()
    seen.add(item.materialId)
    return { materialId: item.materialId, amount: item.amount }
  })
  return { id: group.id, organizationId, name: group.name, category: group.category as MaterialCategory,
    notes: group.notes, isLocked: group.isLocked, lockReason: group.lockReason, revision: group.revision, items }
}

export function upsertGroupInSnapshot(
  snapshot: MaterialGroupSnapshot,
  updated: LiveMaterialGroup,
): MaterialGroupSnapshot {
  if (snapshot.organizationId !== updated.organizationId) return snapshot
  const exists = snapshot.groups.some(group => group.id === updated.id)
  const groups = exists
    ? snapshot.groups.map(group => (group.id === updated.id ? updated : group))
    : [...snapshot.groups, updated]
  return { ...snapshot, groups }
}

export function mapGroupSnapshot(payload: unknown, organizationId: string): MaterialGroupSnapshot {
  materialGroupsPath(organizationId)
  if (!object(payload) || payload.organizationId !== organizationId || !Array.isArray(payload.groups) || !Array.isArray(payload.catalog)) invalid()
  const catalogIds = new Set<number>()
  const catalog = payload.catalog.map((item: unknown): GroupCatalogItem => {
    if (!object(item) || item.organizationId !== organizationId || !positive(item.id) || catalogIds.has(item.id)
      || !string(item.name) || !string(item.category) || !categories.includes(item.category)
      || !string(item.location) || !uint(item.quantity) || !string(item.status) || !statuses.includes(item.status)
      || (item.inventoryNumber !== null && !string(item.inventoryNumber))
      || typeof item.isContainer !== 'boolean' || typeof item.archived !== 'boolean') invalid()
    catalogIds.add(item.id)
    return { id: item.id, organizationId, name: item.name, category: item.category as MaterialCategory,
      location: item.location, quantity: item.quantity, status: item.status as MaterialStatus,
      inventoryNumber: item.inventoryNumber, isContainer: item.isContainer, archived: item.archived }
  })
  const groupIds = new Set<number>()
  const groups = payload.groups.map((raw: unknown): LiveMaterialGroup => {
    const group = mapGroupDto(raw, organizationId, catalogIds)
    if (groupIds.has(group.id)) invalid()
    groupIds.add(group.id)
    return group
  })
  return { organizationId, groups, catalog }
}

export function groupDraft(group?: LiveMaterialGroup): MaterialGroupWritePayload {
  return group ? { name: group.name, category: group.category, notes: group.notes, isLocked: group.isLocked,
    lockReason: group.lockReason, revision: group.revision, items: group.items.map(item => ({ ...item })) }
    : { name: '', category: 'zelt', notes: '', isLocked: false, lockReason: null, items: [] }
}

export function validGroupWrite(payload: MaterialGroupWritePayload, catalog: readonly GroupCatalogItem[], original?: LiveMaterialGroup): boolean {
  const name = payload.name.trim(), notes = payload.notes.trim(), reason = (payload.lockReason ?? '').trim()
  if (!name || name.length > 150 || !noControl(name) || !categories.includes(payload.category)
    || notes.length > 2000 || !notesControl(notes) || reason.length > 255 || !noControl(reason)
    || typeof payload.isLocked !== 'boolean' || payload.items.length > 250
    || (original ? payload.revision !== original.revision : payload.revision !== undefined)) return false
  const lookup = new Map(catalog.map(item => [item.id, item]))
  const previous = new Map(original?.items.map(item => [item.materialId, item.amount]))
  const seen = new Set<number>()
  return payload.items.every(item => {
    if (!positive(item.materialId) || !positive(item.amount) || seen.has(item.materialId)) return false
    seen.add(item.materialId)
    const material = lookup.get(item.materialId)
    return !!material && (!material.archived || previous.get(item.materialId) === item.amount)
  })
}

export function groupItemUnavailable(item: GroupItem, material?: GroupCatalogItem): boolean {
  return !material || material.archived || material.quantity < item.amount || material.status === 'Leer' || material.status === 'Verbraucht'
}

export interface GroupSummary { label: string; severity: 'neutral' | 'warning' | 'defect'; issueCount: number; shortages: number }
export function materialGroupSummary(group: Pick<LiveMaterialGroup, 'items' | 'isLocked'>, lookup: ReadonlyMap<number, GroupCatalogItem>): GroupSummary {
  let shortages = 0, defects = 0, warnings = 0, out = 0, issueCount = 0
  for (const item of group.items) {
    const material = lookup.get(item.materialId)
    const shortage = groupItemUnavailable(item, material)
    const defect = !!material && !material.archived && ['Defekt', 'Beschädigt'].includes(material.status)
    const warning = !!material && !material.archived && ['In Reparatur', 'Überprüfen'].includes(material.status)
    const away = !!material && !material.archived && material.status === 'Außer Haus'
    shortages += Number(shortage); defects += Number(defect); warnings += Number(warning); out += Number(away)
    issueCount += Number(shortage || defect || warning || away)
  }
  const result = (label: string, severity: GroupSummary['severity']): GroupSummary => ({ label, severity, issueCount, shortages })
  if (group.isLocked) return result('Gesperrt', 'warning')
  if (defects) return result('Mit Mängeln', 'defect')
  if (shortages) return result('Unvollständig', 'warning')
  if (warnings) return result('Überprüfen', 'warning')
  if (out) return result('Außer Haus', 'warning')
  return result(group.items.length ? 'Im Lager' : 'Ohne Material', 'neutral')
}

export function groupWriteError(error: unknown): string {
  const failure = error as { statusCode?: number; status?: number } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 400: return 'Bitte prüfe die Gruppendaten und Materialzuordnungen.'
    case 404: return 'Die Materialgruppe ist nicht mehr verfügbar.'
    case 409: return 'Die Gruppe wurde zwischenzeitlich geändert. Öffne sie erneut, bevor du speicherst.'
    default: return materialWriteError(error)
  }
}

export function createGroupReadSession(getContext: () => GroupContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<unknown>, publish: (state: GroupReadState) => void) {
  let generation = 0
  let controller: AbortController | undefined
  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyGroupState())
  }
  async function load(options?: { silent?: boolean }) {
    const silent = options?.silent === true
    if (silent) {
      generation++
      controller?.abort()
      controller = undefined
    } else {
      invalidate()
    }
    const context = getContext()
    if (!context) return
    const { userId, organizationId } = context
    const ticket = generation, abort = new AbortController()
    controller = abort
    const current = () => {
      const next = getContext()
      return generation === ticket && !abort.signal.aborted && next?.userId === userId && next.organizationId === organizationId
    }
    if (!silent) publish({ status: 'loading', snapshot: null, error: '' })
    try {
      const data = await request(organizationId, abort.signal)
      if (!current()) return
      const snapshot = mapGroupSnapshot(data, organizationId)
      if (current()) publish({ status: 'ready', snapshot, error: '' })
    } catch (error) {
      const failure = error as { statusCode?: number; status?: number } | null
      const code = failure?.statusCode ?? failure?.status
      if (current() && (!silent || code === 403 || code === 401)) publish({ status: 'error', snapshot: null, error: code === 403
        ? 'Du hast keinen Zugriff auf die Materialgruppen dieser Organisation.'
        : 'Die Materialgruppen konnten nicht geladen werden. Bitte versuche es erneut.' })
    } finally { if (controller === abort) controller = undefined }
  }
  return { load, invalidate }
}

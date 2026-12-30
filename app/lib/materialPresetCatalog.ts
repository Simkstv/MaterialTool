import type { MaterialCategory } from '@/components/material/materialConfig'
import type { MaterialSetPreset } from '@/components/material/materialGroupsConfig'
import { materialListPath } from '@/lib/materialRead'
import { materialWriteError } from '@/lib/materialWrite'

export interface MaterialPresetCatalogContext {
  userId: string
  organizationId: string
}

export interface MaterialPresetCatalogItem {
  id: number
  name: string
  amount: number
  isPool: boolean
}

export interface MaterialPresetCatalogEntry {
  id: number
  organizationId: string
  name: string
  category: MaterialCategory
  revision: number
  items: MaterialPresetCatalogItem[]
}

export interface MaterialPresetCatalogSnapshot {
  organizationId: string
  presets: MaterialPresetCatalogEntry[]
}

export interface MaterialPresetCatalogWritePayload {
  name: string
  category: MaterialCategory
  revision?: number
  items: Array<{
    name: string
    amount: number
    isPool: boolean
  }>
}

export interface MaterialPresetCatalogReadState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  entries: MaterialPresetCatalogEntry[]
  presets: MaterialSetPreset[]
  error: string
}

export const emptyMaterialPresetCatalogState = (): MaterialPresetCatalogReadState => ({
  status: 'idle',
  entries: [],
  presets: [],
  error: '',
})

export const materialPresetsPath = (organizationId: string): string =>
  materialListPath(organizationId).replace(/\/materials$/, '/material-presets')

const categories = new Set<MaterialCategory>(['zelt', 'kueche', 'tools', 'hygiene', 'sonstiges'])
const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const isPositiveUint = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 4294967295
const isText = (value: unknown): value is string => typeof value === 'string'
const hasNoControlChars = (value: string): boolean => !/[\u0000-\u001f\u007f-\u009f]/.test(value)

class InvalidMaterialPresetResponse extends Error {}

function invalidResponse(): never {
  throw new InvalidMaterialPresetResponse(
    'Die API hat ungültige oder nicht zu dieser Organisation gehörende Materialvorlagen geliefert.',
  )
}

export function mapMaterialPresetCatalog(
  payload: unknown,
  organizationId: string,
): MaterialPresetCatalogSnapshot {
  materialPresetsPath(organizationId)
  if (!isObject(payload) || payload.organizationId !== organizationId || !Array.isArray(payload.presets)) {
    invalidResponse()
  }

  const presetIds = new Set<number>()
  const presets = payload.presets.map((rawPreset: unknown): MaterialPresetCatalogEntry => {
    if (!isObject(rawPreset)
      || rawPreset.organizationId !== organizationId
      || !isPositiveUint(rawPreset.id)
      || presetIds.has(rawPreset.id)
      || !isText(rawPreset.name)
      || !isText(rawPreset.category)
      || !categories.has(rawPreset.category as MaterialCategory)
      || !isPositiveUint(rawPreset.revision)
      || !Array.isArray(rawPreset.items)
      || rawPreset.items.length < 1
      || rawPreset.items.length > 50) {
      invalidResponse()
    }
    const presetName = rawPreset.name.trim()
    if (!presetName || presetName.length > 135 || !hasNoControlChars(presetName)) {
      invalidResponse()
    }
    presetIds.add(rawPreset.id)

    const itemIds = new Set<number>()
    const items = rawPreset.items.map((rawItem: unknown): MaterialPresetCatalogItem => {
      if (!isObject(rawItem)
        || !isPositiveUint(rawItem.id)
        || itemIds.has(rawItem.id)
        || !isText(rawItem.name)
        || !isPositiveUint(rawItem.amount)
        || typeof rawItem.isPool !== 'boolean') {
        invalidResponse()
      }
      const itemName = rawItem.name.trim()
      if (!itemName || itemName.length > 150 || !hasNoControlChars(itemName)) {
        invalidResponse()
      }
      itemIds.add(rawItem.id)
      return {
        id: rawItem.id,
        name: itemName,
        amount: rawItem.amount,
        isPool: rawItem.isPool,
      }
    })

    return {
      id: rawPreset.id,
      organizationId,
      name: presetName,
      category: rawPreset.category as MaterialCategory,
      revision: rawPreset.revision,
      items,
    }
  })

  return { organizationId, presets }
}

export function toMaterialSetPresets(entries: readonly MaterialPresetCatalogEntry[]): MaterialSetPreset[] {
  return entries.map(entry => ({
    id: String(entry.id),
    name: entry.name,
    category: entry.category,
    items: entry.items.map(item => ({
      id: String(item.id),
      name: item.name,
      amount: item.amount,
      isPool: item.isPool,
    })),
  }))
}

export function validMaterialPresetCatalogWrite(
  payload: MaterialPresetCatalogWritePayload,
  original?: MaterialPresetCatalogEntry,
): boolean {
  const name = payload.name.trim()
  if (!name || name.length > 135 || !hasNoControlChars(name)
    || !categories.has(payload.category)
    || (original ? payload.revision !== original.revision : payload.revision !== undefined)
    || !Array.isArray(payload.items)
    || payload.items.length < 1
    || payload.items.length > 50) {
    return false
  }
  return payload.items.every((item) => {
    const itemName = item.name.trim()
    return !!itemName && itemName.length <= 150 && hasNoControlChars(itemName)
      && isPositiveUint(item.amount)
      && typeof item.isPool === 'boolean'
  })
}

export function materialPresetCatalogWriteError(error: unknown): string {
  const failure = error as { statusCode?: number; status?: number } | null
  switch (failure?.statusCode ?? failure?.status) {
    case 400: return 'Bitte prüfe Vorlagenname, Kategorie und Teile.'
    case 404: return 'Die Materialvorlage ist nicht mehr verfügbar.'
    case 409: return 'Die Vorlage wurde zwischenzeitlich geändert. Lade sie erneut, bevor du speicherst.'
    default: return materialWriteError(error)
  }
}

function readErrorText(error: unknown): string {
  if (error instanceof InvalidMaterialPresetResponse) return error.message
  const failure = error as { statusCode?: number; status?: number } | null
  const code = failure?.statusCode ?? failure?.status
  if (code === 401) return 'Deine Sitzung ist abgelaufen. Bitte melde dich erneut an.'
  if (code === 403) return 'Du hast keinen Zugriff auf die Materialvorlagen dieser Organisation.'
  return 'Die Materialvorlagen konnten nicht geladen werden. Bitte versuche es erneut.'
}

// Each request captures both identity and organization. Abort is a resource
// optimization, not the security boundary: late resolutions are also ignored.
export function createMaterialPresetReadSession(
  getContext: () => MaterialPresetCatalogContext | null,
  request: (organizationId: string, signal: AbortSignal) => Promise<unknown>,
  publish: (state: MaterialPresetCatalogReadState) => void,
) {
  let generation = 0
  let controller: AbortController | undefined

  function invalidate() {
    generation++
    controller?.abort()
    controller = undefined
    publish(emptyMaterialPresetCatalogState())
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
    const ticket = generation
    const abort = new AbortController()
    controller = abort
    const current = () => {
      const next = getContext()
      return ticket === generation && !abort.signal.aborted
        && next?.userId === userId && next.organizationId === organizationId
    }
    if (!silent) publish({ status: 'loading', entries: [], presets: [], error: '' })
    try {
      materialPresetsPath(organizationId)
      const data = await request(organizationId, abort.signal)
      if (!current()) return
      const snapshot = mapMaterialPresetCatalog(data, organizationId)
      if (current()) {
        publish({
          status: 'ready',
          entries: snapshot.presets,
          presets: toMaterialSetPresets(snapshot.presets),
          error: '',
        })
      }
    } catch (error) {
      if (current() && !silent) {
        publish({
          status: 'error',
          entries: [],
          presets: [],
          error: readErrorText(error),
        })
      }
    } finally {
      if (controller === abort) controller = undefined
    }
  }

  return { load, invalidate }
}

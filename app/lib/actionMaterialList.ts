import type { Component } from 'vue'
import { Flag, Layers, Package, Tent, Utensils, Wifi } from '@lucide/vue'
import { parseQuickShoppingItem } from '@/lib/shoppingList'
import type { PlanerBlockType } from '@/components/aktionen/PlanerBlock.vue'
import type { PlanerDay, PlanerEvent } from '@/composables/useActionPlaner'

export function getMaterialCategoryIcon(
  category?: string,
  kind?: 'material' | 'group' | 'custom',
): Component {
  if (kind === 'group') return Layers
  const normalized = (category ?? '').trim().toLowerCase()
  switch (normalized) {
    case 'zelt':
    case 'zelte':
      return Tent
    case 'orga':
      return Flag
    case 'technik':
      return Wifi
    case 'küche':
    case 'kueche':
      return Utensils
    case 'sonstiges':
      return Package
    default:
      return Package
  }
}

export type MaterialPlannerGroupKey = 'Programm' | 'Essen' | 'Neutral'

export interface MaterialPlannerGroupMeta {
  key: MaterialPlannerGroupKey
  label: string
  headerBgClass: string
  headerTextClass: string
  headerBorderClass: string
  stripBgClass: string
  stripTextClass: string
  stripBorderClass: string
}

export const MATERIAL_PLANNER_GROUP_ORDER: MaterialPlannerGroupKey[] = [
  'Programm',
  'Essen',
  'Neutral',
]

export const MATERIAL_PLANNER_GROUP_META: Record<MaterialPlannerGroupKey, MaterialPlannerGroupMeta> = {
  Programm: {
    key: 'Programm',
    label: 'Programm',
    headerBgClass: 'bg-brand-indigo',
    headerTextClass: 'text-brand-indigo-foreground',
    headerBorderClass: 'border-brand-indigo-ring/25',
    stripBgClass: 'bg-brand-indigo/50',
    stripTextClass: 'text-brand-indigo-foreground',
    stripBorderClass: 'border-brand-indigo-ring/25',
  },
  Essen: {
    key: 'Essen',
    label: 'Essen',
    headerBgClass: 'bg-brand-mint',
    headerTextClass: 'text-brand-mint-foreground',
    headerBorderClass: 'border-brand-mint-ring/25',
    stripBgClass: 'bg-brand-mint/50',
    stripTextClass: 'text-brand-mint-foreground',
    stripBorderClass: 'border-brand-mint-ring/25',
  },
  Neutral: {
    key: 'Neutral',
    label: 'Sonstiges',
    headerBgClass: 'bg-brand-amber',
    headerTextClass: 'text-brand-amber-foreground',
    headerBorderClass: 'border-brand-amber-ring/25',
    stripBgClass: 'bg-brand-amber/50',
    stripTextClass: 'text-brand-amber-foreground',
    stripBorderClass: 'border-brand-amber-ring/25',
  },
}

export function resolvePlannerGroupKey(blockType: PlanerBlockType): MaterialPlannerGroupKey {
  if (blockType === 'Programm') return 'Programm'
  if (blockType === 'Essen') return 'Essen'
  return 'Neutral'
}

export interface ActionMaterialOwnRow {
  id: string
  /** Optional remote action_material_items ID if persisted via backend */
  remoteId?: string
  remoteRevision?: number
  kind: 'material' | 'group' | 'custom'
  catalogId?: string
  materialId?: number | null
  groupId?: number | null
  name: string
  quantity: number
  category?: string
  subtitle?: string
  note?: string
  isCustom?: boolean
}

export interface PlannerMaterialListEntry {
  key: string
  name: string
  quantity: number
  kind: 'material' | 'custom'
  catalogId?: string
  category?: string
  blockId: string
  blockTitle: string
  dayLabel: string
  groupKey: MaterialPlannerGroupKey
}

export interface PlannerMaterialGroup {
  key: MaterialPlannerGroupKey
  meta: MaterialPlannerGroupMeta
  items: PlannerMaterialListEntry[]
}

export interface PacklistRowItem {
  key: string
  name: string
  subtitle: string
  quantity: number
  source: 'own' | MaterialPlannerGroupKey
  blockId?: string
}

/**
 * Gruppiert alle Materialien aus den Planer-Blöcken nach Programm, Essen und Sonstiges.
 * Leere Gruppen werden automatisch ausgelassen.
 */
export function buildPlannerMaterialGroups(
  events: PlanerEvent[],
  days: PlanerDay[],
): PlannerMaterialGroup[] {
  const dayLabelMap = new Map<string, string>()
  for (const day of days) {
    dayLabelMap.set(day.id, day.shortLabel || day.label)
  }

  const buckets: Record<MaterialPlannerGroupKey, PlannerMaterialListEntry[]> = {
    Programm: [],
    Essen: [],
    Neutral: [],
  }

  const sortedEvents = [...events].sort((a, b) => {
    if (a.dayId !== b.dayId) return a.dayId.localeCompare(b.dayId)
    return a.startMinutes - b.startMinutes
  })

  for (const ev of sortedEvents) {
    const materials = ev.materials ?? []
    if (materials.length === 0) continue
    const groupKey = resolvePlannerGroupKey(ev.type)
    const dayLabel = dayLabelMap.get(ev.dayId) ?? ''

    for (const mat of materials) {
      const name = mat.name.trim()
      if (!name) continue
      const isCatalog = Boolean(mat.catalogId)
      buckets[groupKey].push({
        key: `planner:${ev.id}:${mat.id}`,
        name,
        quantity: Math.max(1, Math.round(mat.amount || 1)),
        kind: isCatalog ? 'material' : 'custom',
        catalogId: mat.catalogId,
        category: mat.category || undefined,
        blockId: ev.id,
        blockTitle: ev.title,
        dayLabel,
        groupKey,
      })
    }
  }

  const groups: PlannerMaterialGroup[] = []
  for (const key of MATERIAL_PLANNER_GROUP_ORDER) {
    const items = buckets[key]
    if (items.length === 0) continue
    groups.push({
      key,
      meta: MATERIAL_PLANNER_GROUP_META[key],
      items,
    })
  }
  return groups
}

/**
 * Zerlegt schnelle Eingaben wie "2 Panzertape", "3x Kabeltrommel" oder "Gitarre"
 * durch Wiederverwendung von `parseQuickShoppingItem` aus der Einkaufsliste.
 */
export function parseQuickMaterialItem(raw: string): {
  name: string
  quantity: number
} | null {
  const parsed = parseQuickShoppingItem(raw)
  if (!parsed) return null

  let quantity = 1
  const numMatch = parsed.amount.match(/\d+/)
  if (numMatch) {
    const n = Number.parseInt(numMatch[0], 10)
    if (Number.isFinite(n) && n > 0) quantity = n
  }

  return {
    name: parsed.name,
    quantity,
  }
}

export function formatMaterialQuantity(quantity: number): string {
  return `${Math.max(1, Math.round(quantity))}×`
}

export function formatMaterialListAsText(
  title: string,
  ownItems: PacklistRowItem[],
  plannerGroups: Array<{ label: string; items: PacklistRowItem[] }>,
): string {
  const lines: string[] = [`Packliste: ${title}`, '']

  if (ownItems.length > 0) {
    lines.push('Eigene Liste')
    for (const item of ownItems) {
      lines.push(`[ ] ${formatMaterialQuantity(item.quantity)} ${item.name}${item.subtitle ? ` (${item.subtitle})` : ''}`)
    }
    lines.push('')
  }

  for (const group of plannerGroups) {
    if (group.items.length === 0) continue
    lines.push(group.label)
    for (const item of group.items) {
      lines.push(`[ ] ${formatMaterialQuantity(item.quantity)} ${item.name}${item.subtitle ? ` (${item.subtitle})` : ''}`)
    }
    lines.push('')
  }

  return lines.join('\n').trim()
}

function escapeCsvCell(value: string): string {
  if (/[;"\n\r]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`
  }
  return value
}

export function formatMaterialListAsCsv(
  ownItems: PacklistRowItem[],
  plannerGroups: Array<{ label: string; items: PacklistRowItem[] }>,
): string {
  const rows: string[] = ['Bereich;Material;Menge;Hinweis']
  for (const item of ownItems) {
    rows.push([
      'Eigene Liste',
      escapeCsvCell(item.name),
      String(item.quantity),
      escapeCsvCell(item.subtitle),
    ].join(';'))
  }
  for (const group of plannerGroups) {
    for (const item of group.items) {
      rows.push([
        escapeCsvCell(group.label),
        escapeCsvCell(item.name),
        String(item.quantity),
        escapeCsvCell(item.subtitle),
      ].join(';'))
    }
  }
  return `\uFEFF${rows.join('\n')}`
}

export function buildMaterialListExportFilename(title: string, ext: 'csv' | 'txt'): string {
  const safe = (title || 'aktion')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/gi, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return `packliste-${safe || 'aktion'}.${ext}`
}

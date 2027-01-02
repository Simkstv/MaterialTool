import { type TableCellMaterialLine } from './TableCellMaterial.vue'
import { type GroupLinePosition, type GroupLineVariant } from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'

export type MaterialCategory = 'zelt' | 'kueche' | 'tools' | 'hygiene' | 'sonstiges'
export type MaterialStatus =
  | 'Im Lager'
  | 'Außer Haus'
  | 'In Reparatur'
  | 'Überprüfen'
  | 'Beschädigt'
  | 'Defekt'
  | 'Verbraucht'
  | 'Leer'

export interface MaterialBooking {
  actionId?: string
  actionName: string
  dateRange: string
}

export type MaterialLogType = 'booking' | 'note' | 'damage' | 'checked'

export function isDefectEntry(entry: MaterialLogEntry): boolean {
  return entry.type === 'damage' && /\bdefekt\b/i.test(entry.title)
}

export interface MaterialLogEntry {
  id: string
  type: MaterialLogType
  date: string
  /** ISO-Zeitstempel für echte chronologische Sortierung & Monats-Gruppierung */
  timestamp?: string
  title: string
  text?: string
  author?: string
  photoUrl?: string | null
  photoName?: string | null
  /** Herkunft bei aggregierten Einträgen (z. B. Einzelitem-Name in einer Gruppe) */
  sourceLabel?: string
  /** Optionale Referenz auf die Material-/Katalog-ID für Deep-Links */
  sourceId?: string
  /** Optionale Referenz auf eine Aktion für Direktlink */
  actionId?: string
  /** Read-only Einträge (z. B. von Einzelitems innerhalb einer Gruppe) */
  readonly?: boolean
  /** Oben im Logbuch angepinnter Hinweis */
  pinned?: boolean
  /** Für type === 'damage': ob der Mangel bereits behoben wurde */
  resolved?: boolean
  resolvedAt?: string
  resolvedBy?: string
}

export interface Material {
  id: number
  /** Required for live records; frontend-only demo records have no revision. */
  revision?: number
  name: string
  quantity: number
  targetQuantity?: number
  parentId?: number | null
  belongsTo?: string
  category: MaterialCategory
  subCategory?: string
  icon?: MaterialIconName
  location: string
  status: MaterialStatus
  nextBooking?: MaterialBooking
  lastChecked?: { date: string; by?: string | null; source?: 'log' | 'return' }
  logEntries?: MaterialLogEntry[]
  organization?: string
  damageLock?: string
  inventoryNumber?: string
  isContainer?: boolean
  children?: Material[]
}

export interface MaterialRow {
  material: Material
  isGroup: boolean
  lines: TableCellMaterialLine[]
  separatorOffsetPx: number
}

export const categories: Record<MaterialCategory, { label: string }> = {
  zelt: { label: 'Zelt' },
  kueche: { label: 'Küche' },
  tools: { label: 'Werkzeug' },
  hygiene: { label: 'Hygiene' },
  sonstiges: { label: 'Sonstiges' },
}

export const statusStyles: Record<MaterialStatus, { badge: string; dot: string }> = {
  'Im Lager': {
    badge: 'bg-transparent px-0 text-foreground',
    dot: 'bg-status-in-stock-dot',
  },
  'Außer Haus': {
    badge: 'bg-status-out text-status-out-foreground border-status-out-border',
    dot: 'bg-status-out-dot',
  },
  'In Reparatur': {
    badge: 'bg-status-repair text-status-repair-foreground border-status-repair-border',
    dot: 'bg-status-repair-dot',
  },
  'Überprüfen': {
    badge: 'bg-status-check text-status-check-foreground border-status-check-border',
    dot: 'bg-status-check-dot',
  },
  'Beschädigt': {
    badge: 'bg-status-damaged text-status-damaged-foreground border-status-damaged-border',
    dot: 'bg-status-damaged-dot',
  },
  'Defekt': {
    badge: 'bg-status-defect text-status-defect-foreground border-status-defect-border',
    dot: 'bg-status-defect-dot',
  },
  'Verbraucht': {
    badge: 'bg-secondary text-secondary-foreground',
    dot: 'bg-muted-foreground',
  },
  'Leer': {
    badge: 'bg-status-empty text-status-empty-foreground border-status-empty-border',
    dot: 'bg-status-empty-dot',
  },
}

export function belongsToStyle(_value?: string): string {
  return 'bg-secondary text-secondary-foreground'
}

const categoryFallbackIcons: Record<MaterialCategory, MaterialIconName> = {
  zelt: 'Kothe',
  kueche: 'Besteck',
  tools: 'Hammer',
  hygiene: 'Papier',
  sonstiges: 'Papier',
}

export function resolveMaterialIcon(
  material: Pick<Material, 'name' | 'category' | 'icon' | 'isContainer' | 'children'>,
): MaterialIconName {
  if (material.icon) {
    return material.icon
  }

  if (material.isContainer || material.children?.length) {
    return 'Kiste'
  }

  const name = material.name.toLowerCase()

  // Vor Kothe und Jurte, sonst bekämen Jurtenstangen das Icon der Jurte
  if (/(kothen|jurten)[\s-]?stange/.test(name)) return 'Stangen'
  if (name.includes('kothenblatt')) return 'Kothenblatt'
  if (name.includes('jurtenbahn')) return 'Jurtenbahn'
  if (name.includes('kothe')) return 'Kothe'
  if (name.includes('jurte')) return 'Jurte'
  if (name.includes('sudan')) return 'Sudan'
  if (name.includes('sg 20') || name.includes('sg20')) return 'SG 20/30'
  if (name.includes('seil')) return 'Seil'
  if (name.includes('hering')) return 'Heringe'
  if (name.includes('stange')) return 'Stangen'
  if (name.includes('topf')) return 'Topf'
  if (name.includes('messer')) return 'Messer'
  if (name.includes('besteck')) return 'Besteck'
  if (name.includes('schraubenzieher')) return 'Schraubenzieher'
  if (name.includes('hammer')) return 'Hammer'
  if (name.includes('stecker')) return 'Stecker'
  if (name.includes('lampe') || name.includes('licht')) return 'Lampe'
  if (name.includes('feuer')) return 'Feuer'
  if (name.includes('nebel') || name.includes('technik')) return 'Technik'

  return categoryFallbackIcons[material.category]
}

function getLinePosition(index: number, total: number): GroupLinePosition {
  if (total === 1) return 'Single'
  if (index === total - 1) return 'Last'
  if (index === 0) return 'First'
  return 'Middle'
}

function getSeparatorOffsetPx(
  depth: number,
  isOpen: boolean,
  isLast: boolean,
  lineIsLastStack: boolean[],
): number {
  if (depth === 0) return 0
  if (isOpen || !isLast) return 48 + (depth - 1) * 40

  for (let k = lineIsLastStack.length - 1; k >= 0; k -= 1) {
    if (!lineIsLastStack[k]) {
      return 48 + k * 40
    }
  }

  return 0
}

/**
 * Flattens a hierarchical material tree into visible table rows with connector lines.
 */
export function appendMaterialRows(
  items: Material[],
  depth: number,
  lineIsLastStack: boolean[],
  isItemExpanded: (material: Material) => boolean,
  rows: MaterialRow[],
) {
  items.forEach((material, index) => {
    const children = material.children ?? []
    const isGroup = Boolean(material.isContainer || children.length)
    const isLast = index === items.length - 1
    const isOpen = Boolean(children.length && isItemExpanded(material))

    const lines: TableCellMaterialLine[] = []
    for (let level = 0; level < depth; level += 1) {
      const variant: GroupLineVariant = level === 0 ? 'Group' : 'Nested Group'
      if (level < depth - 1) {
        lines.push({
          variant,
          position: 'Middle',
          showBranch: false,
          hidden: lineIsLastStack[level],
        })
      }
      else {
        lines.push({
          variant,
          position: getLinePosition(index, items.length),
          showBranch: true,
        })
      }
    }

    rows.push({
      material,
      isGroup,
      lines,
      separatorOffsetPx: getSeparatorOffsetPx(depth, isOpen, isLast, lineIsLastStack),
    })

    if (isOpen) {
      const nextStack = depth >= 1 ? [...lineIsLastStack, isLast] : lineIsLastStack
      appendMaterialRows(children, depth + 1, nextStack, isItemExpanded, rows)
    }
  })
}

/**
 * Opt-out-Logik für angeheftete Hinweise:
 * Offene Schäden (Defekt & Beschädigt) sind automatisch angepinnt, solange sie
 * nicht explizit gelöst (`pinned: false`) oder behoben (`resolved: true`) wurden.
 * Normale Notizen bleiben Opt-in (`pinned: true`).
 */
export function isEntryPinned(entry: MaterialLogEntry): boolean {
  if (entry.type === 'damage' && !entry.resolved) {
    return entry.pinned !== false
  }
  return entry.pinned === true
}

import { type TableCellMaterialLine } from './TableCellMaterial.vue'
import { type GroupLinePosition, type GroupLineVariant } from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'

export type MaterialCategory = 'zelt' | 'kueche' | 'tools' | 'sonstiges'
export type MaterialStatus = 'Im Lager' | 'In Reparatur' | 'Außer Haus' | 'Beschädigt'
export type MaterialCondition = 'Intakt' | 'Prüfung' | 'Beschädigt' | 'Defekt'

export interface Material {
  id: number
  name: string
  quantity: number
  targetQuantity?: number
  belongsTo?: string
  category: MaterialCategory
  subCategory?: string
  icon?: MaterialIconName
  location: string
  status: MaterialStatus
  condition: MaterialCondition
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
  sonstiges: { label: 'Sonstiges' },
}

export const statusStyles: Record<MaterialStatus, { badge: string; dot: string }> = {
  'Im Lager': {
    badge: 'bg-[#e6f7ed] text-[#193b2d] dark:bg-[#29a383]/15 dark:text-[#6ee7b7] dark:border-[#29a383]/25',
    dot: 'bg-[#29a383]',
  },
  'In Reparatur': {
    badge: 'bg-[#fef9c3] text-[#713f12] dark:bg-[#f5d90a]/15 dark:text-[#fde047] dark:border-[#f5d90a]/25',
    dot: 'bg-[#f5d90a]',
  },
  'Außer Haus': {
    badge: 'bg-[#e6f4fe] text-[#193b2d] dark:bg-[#0090ff]/15 dark:text-[#7dd3fc] dark:border-[#0090ff]/25',
    dot: 'bg-[#0090ff]',
  },
  'Beschädigt': {
    badge: 'bg-[#fce7eb] text-[#193b2d] dark:bg-[#e54666]/15 dark:text-[#fda4af] dark:border-[#e54666]/25',
    dot: 'bg-[#e54666]',
  },
}

export const conditionStyles: Record<MaterialCondition, string> = {
  Intakt: 'bg-[#e6f7ed] text-[#208368] dark:bg-[#29a383]/15 dark:text-[#6ee7b7] dark:border-[#29a383]/25',
  Prüfung: 'bg-[#fef9c3] text-[#854d0e] dark:bg-[#f5d90a]/15 dark:text-[#fde047] dark:border-[#f5d90a]/25',
  Beschädigt: 'bg-[#ffedd5] text-[#9a3412] dark:bg-[#f97316]/15 dark:text-[#fdba74] dark:border-[#f97316]/25',
  Defekt: 'bg-[#fce1e1] text-[#e7000b] dark:bg-[#e54666]/15 dark:text-[#fca5a5] dark:border-[#e54666]/25',
}

export function belongsToStyle(value?: string): string {
  if (value?.startsWith('Kothe')) {
    return 'bg-[#e5484d] text-white'
  }

  if (value?.startsWith('Sudan')) {
    return 'bg-[#0090ff] text-white'
  }

  return 'bg-secondary text-secondary-foreground'
}

const categoryFallbackIcons: Record<MaterialCategory, MaterialIconName> = {
  zelt: 'Kothe',
  kueche: 'Besteck',
  tools: 'Hammer',
  sonstiges: 'Papier',
}

export function resolveMaterialIcon(material: Material): MaterialIconName {
  if (material.icon) {
    return material.icon
  }

  if (material.isContainer || material.children?.length) {
    return 'Kiste'
  }

  const name = material.name.toLowerCase()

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

import { categories, type Material, type MaterialStatus } from '@/components/material/materialConfig'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

export interface MaterialFilters {
  /** Kategorie oder `alles` */
  category: string
  search: string
  locations: readonly string[]
  statuses: readonly MaterialStatus[]
}

export function matchesMaterialFilters(material: Material, filters: MaterialFilters): boolean {
  const searchableFields = [
    material.name,
    material.inventoryNumber,
    material.belongsTo,
    material.location,
    categories[material.category].label,
    material.status,
    material.nextBooking?.actionName,
    material.nextBooking?.dateRange,
  ]

  return (
    (filters.category === 'alles' || material.category === filters.category)
    && matchesFuzzyQuery(filters.search, searchableFields)
    && (filters.locations.length === 0
      || filters.locations.some(location => material.location.toLowerCase() === location.toLowerCase()))
    && (filters.statuses.length === 0 || filters.statuses.includes(material.status))
  )
}

/** Alle Einzelmaterialien ohne Container und Sets, auch aus verschachtelten Einträgen. */
export function collectSingleMaterials(items: readonly Material[]): Material[] {
  const result: Material[] = []
  for (const item of items) {
    const hasChildren = Boolean(item.children?.length)
    if (!item.isContainer && !hasChildren) {
      result.push({ ...item, children: undefined })
    }
    if (hasChildren) {
      result.push(...collectSingleMaterials(item.children!))
    }
  }
  return result
}

import type { Material, MaterialStatus } from '@/components/material/materialConfig'

/** Das Dringendere zuerst */
const ISSUE_STATUSES = ['Defekt', 'Beschädigt'] as const satisfies readonly MaterialStatus[]

export interface MaterialIssueGroup {
  status: (typeof ISSUE_STATUSES)[number]
  materials: Material[]
}

/** Defektes und beschädigtes Material auf allen Ebenen, auch Kisten und deren Inhalt. */
export function groupMaterialIssues(items: readonly Material[]): MaterialIssueGroup[] {
  const all: Material[] = []
  const collect = (entries: readonly Material[]) => {
    for (const entry of entries) {
      all.push(entry)
      collect(entry.children ?? [])
    }
  }
  collect(items)
  return ISSUE_STATUSES
    .map(status => ({
      status,
      materials: all
        .filter(material => material.status === status)
        .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }) || a.id - b.id),
    }))
    .filter(group => group.materials.length > 0)
}

/** Zweite Zeile: unterscheidet gleichnamiges Material */
export function formatMaterialIssueDetails(material: Material): string | undefined {
  return [material.belongsTo, material.inventoryNumber, material.location].filter(Boolean).join(' · ') || undefined
}

const MATERIAL_ISSUE_ROLES: readonly string[] = ['OrganizationAdmin', 'Materialwart']

/** Um defektes Material kümmern sich Materialwarte und Organisationsadmins. */
export function handlesMaterialIssues(roles: readonly string[]): boolean {
  return roles.some(role => MATERIAL_ISSUE_ROLES.includes(role))
}

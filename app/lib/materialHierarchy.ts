import type { Material } from '@/components/material/materialConfig'

export interface ContainerOption {
  id: number
  label: string
}

// A filtered table row may omit some children. Always resolve edit targets and
// options against the complete organization inventory, not the filtered tree.
export function findInventoryMaterial(items: readonly Material[], id: number): Material | undefined {
  for (const item of items) {
    if (item.id === id) return item
    const nested = findInventoryMaterial(item.children ?? [], id)
    if (nested) return nested
  }
}

export function getContainerOptions(items: readonly Material[], excludedId?: number): ContainerOption[] {
  const options: ContainerOption[] = []
  function collect(nodes: readonly Material[], parentPath: string) {
    for (const item of nodes) {
      // Excluding the entire subtree prevents selecting a descendant as a parent.
      if (item.id === excludedId) continue
      const path = parentPath ? `${parentPath} / ${item.name}` : item.name
      if (item.isContainer) {
        const identifier = item.inventoryNumber ?? `#${item.id}`
        options.push({ id: item.id, label: `${path} · ${identifier}` })
      }
      collect(item.children ?? [], path)
    }
  }
  collect(items, '')
  return options
}

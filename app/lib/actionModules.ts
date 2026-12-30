import type { ActionModuleKey } from '@/components/aktionen/ActionFormModal.vue'

export const ACTION_TABS_STORAGE_KEY = 'materialtool:action-tabs'

export const MODULE_TAB_MAP: Record<ActionModuleKey, string> = {
  planner: 'calendar',
  shopping: 'shoppinglist',
  material: 'materiallist',
}

export const ALL_MODULE_TAB_VALUES = [
  'calendar',
  'shoppinglist',
  'materiallist',
  'teilnehmer',
] as const

const VALID_MODULE_TAB_SET = new Set<string>(ALL_MODULE_TAB_VALUES)

export function moduleKeysToTabValues(
  modules: readonly ActionModuleKey[],
  preserveTabs: readonly string[] = ['teilnehmer'],
): string[] {
  const selected = new Set<string>(modules.map(key => MODULE_TAB_MAP[key]))
  for (const tab of preserveTabs) {
    if (tab === 'teilnehmer') selected.add(tab)
  }
  return ALL_MODULE_TAB_VALUES.filter(tab => selected.has(tab))
}

export function tabValuesToModuleKeys(tabValues: readonly string[]): ActionModuleKey[] {
  const set = new Set(tabValues)
  const keys: ActionModuleKey[] = []
  for (const [key, tabValue] of Object.entries(MODULE_TAB_MAP) as Array<[ActionModuleKey, string]>) {
    if (set.has(tabValue)) keys.push(key)
  }
  return keys
}

export function readStoredActionModuleTabs(actionId: string): string[] {
  if (!import.meta.client) return [...ALL_MODULE_TAB_VALUES]
  try {
    const raw = window.localStorage.getItem(ACTION_TABS_STORAGE_KEY)
    if (!raw) return [...ALL_MODULE_TAB_VALUES]
    const parsed = JSON.parse(raw)
    if (!parsed || typeof parsed !== 'object') return [...ALL_MODULE_TAB_VALUES]
    const entry = (parsed as Record<string, unknown>)[actionId]
    if (!Array.isArray(entry)) return [...ALL_MODULE_TAB_VALUES]
    return entry.filter((v): v is string => typeof v === 'string' && VALID_MODULE_TAB_SET.has(v))
  }
  catch {
    return [...ALL_MODULE_TAB_VALUES]
  }
}

export function writeStoredActionModuleTabs(actionId: string, tabValues: readonly string[]) {
  if (!import.meta.client) return
  try {
    const raw = window.localStorage.getItem(ACTION_TABS_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) : {}
    const next = parsed && typeof parsed === 'object' ? { ...parsed } : {}
    next[actionId] = [...tabValues]
    window.localStorage.setItem(ACTION_TABS_STORAGE_KEY, JSON.stringify(next))
  }
  catch {
    // ignore storage quota errors
  }
}

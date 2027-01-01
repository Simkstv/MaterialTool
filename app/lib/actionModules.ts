import type { ActionModuleKey } from '@/lib/actionsApiModel'

const MODULE_TABS: Record<ActionModuleKey, string> = {
  planner: 'calendar',
  shopping: 'shoppinglist',
  material: 'materiallist',
}

const MODULE_KEYS = Object.keys(MODULE_TABS) as ActionModuleKey[]

/** Vorauswahl beim Anlegen einer Aktion. */
export function defaultActionModules(): ActionModuleKey[] {
  return [...MODULE_KEYS]
}

/** Tabs der gewählten Module; „teilnehmer“ ist ein Tab, aber kein Modul der Aktion. */
export function moduleKeysToTabValues(modules: readonly ActionModuleKey[]): string[] {
  return MODULE_KEYS.filter(key => modules.includes(key)).map(key => MODULE_TABS[key])
}

/** `null`, wenn der Tab zu keinem Modul gehört. */
export function tabValueToModuleKey(tabValue: string): ActionModuleKey | null {
  return MODULE_KEYS.find(key => MODULE_TABS[key] === tabValue) ?? null
}

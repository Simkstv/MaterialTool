import { ACTION_API_MODULES, type ActionModuleKey } from '@/lib/actionsApiModel'

/** Modulauswahl der Aktionen für den Betrieb ohne Backend (`npm run dev:frontend`). */
export function useDemoActionModules() {
  const selections = useState<Record<string, ActionModuleKey[]>>('demo-action-modules', () => ({}))

  function getModules(actionId: string): ActionModuleKey[] {
    return selections.value[actionId] ?? [...ACTION_API_MODULES]
  }

  function setModules(actionId: string, modules: readonly ActionModuleKey[]) {
    selections.value = { ...selections.value, [actionId]: [...modules] }
  }

  return { getModules, setModules }
}

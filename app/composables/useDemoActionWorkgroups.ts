import type { ActionNewWorkgroup } from '@/lib/actionsApiModel'

/** Beim Anlegen gewählte AKs für den Betrieb ohne Backend (`npm run dev:frontend`). */
export function useDemoActionWorkgroups() {
  const selections = useState<Record<string, ActionNewWorkgroup[]>>('demo-action-workgroups', () => ({}))

  function getWorkgroups(actionId: string): ActionNewWorkgroup[] | undefined {
    return selections.value[actionId]
  }

  function setWorkgroups(actionId: string, workgroups: readonly ActionNewWorkgroup[]) {
    selections.value = { ...selections.value, [actionId]: [...workgroups] }
  }

  return { getWorkgroups, setWorkgroups }
}

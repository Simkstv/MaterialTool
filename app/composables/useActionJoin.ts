import type { ActionItem } from '@/lib/actionsData'

/** Aktion, für die in der Übersicht gerade der Beitrittscode abgefragt wird */
export function useActionJoin() {
  const joinTarget = useState<{ id: string, title: string } | null>('action-join-target', () => null)

  function requestJoin(action: Pick<ActionItem, 'id' | 'title'>) {
    joinTarget.value = { id: action.id, title: action.title }
  }

  function clearJoinTarget() {
    joinTarget.value = null
  }

  return { joinTarget, requestJoin, clearJoinTarget }
}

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

  /** In der Capture-Phase, damit der Link gar nicht erst navigiert */
  function interceptLockedAction(event: MouseEvent, action: ActionItem) {
    if (action.canAccess !== false) return
    event.preventDefault()
    event.stopPropagation()
    requestJoin(action)
  }

  return { joinTarget, requestJoin, clearJoinTarget, interceptLockedAction }
}

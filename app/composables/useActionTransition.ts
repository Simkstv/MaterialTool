export function useActionTransition() {
  const transitionActionId = useState<string | null>('action-transition-id', () => null)

  function setTransitionActionId(id: string | null) {
    transitionActionId.value = id
  }

  function clearTransitionActionId() {
    transitionActionId.value = null
  }

  function getCardContainerTransitionStyle(id: string) {
    return transitionActionId.value === id
      ? { viewTransitionName: 'action-hero-card' }
      : undefined
  }

  function getCardIconTransitionStyle(id: string) {
    return transitionActionId.value === id
      ? { viewTransitionName: 'action-hero-icon' }
      : undefined
  }

  function getCardTitleTransitionStyle(id: string) {
    return transitionActionId.value === id
      ? { viewTransitionName: 'action-hero-title' }
      : undefined
  }

  return {
    transitionActionId,
    setTransitionActionId,
    clearTransitionActionId,
    getCardContainerTransitionStyle,
    getCardIconTransitionStyle,
    getCardTitleTransitionStyle,
  }
}

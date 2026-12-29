import type { ActionColorKey } from '@/lib/actionAppearance'
import { getActionSurfaceColor } from '@/lib/actionsData'

export function useActionTransition() {
  const transitionActionId = useState<string | null>('action-transition-id', () => null)
  const transitionActionColor = useState<ActionColorKey | null>('action-transition-color', () => null)

  function applySurfaceColor(color: ActionColorKey | null) {
    if (!import.meta.client) return
    if (color) {
      document.documentElement.style.setProperty(
        '--action-transition-color',
        getActionSurfaceColor(color),
      )
    }
    else {
      document.documentElement.style.removeProperty('--action-transition-color')
    }
  }

  function setTransitionActionId(id: string | null, color?: ActionColorKey | null) {
    transitionActionId.value = id
    if (color !== undefined) {
      transitionActionColor.value = color
      applySurfaceColor(color)
    }
  }

  function clearTransitionActionId() {
    transitionActionId.value = null
    transitionActionColor.value = null
    applySurfaceColor(null)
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
    transitionActionColor,
    setTransitionActionId,
    clearTransitionActionId,
    getCardContainerTransitionStyle,
    getCardIconTransitionStyle,
    getCardTitleTransitionStyle,
  }
}

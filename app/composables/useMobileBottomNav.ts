import { onBeforeUnmount, onMounted } from 'vue'

/** Blendet die mobile Bottom-Navigation vorübergehend aus (z. B. während der Suche). */
export function useMobileBottomNav() {
  const hidden = useState<boolean>('mobile-bottom-nav-hidden', () => false)
  return { hidden }
}

/** Liefert `false`, wenn die Seite nichts zu tun hat und an den Anfang scrollen soll */
type ActiveTabTapHandler = (behavior: ScrollBehavior) => boolean

let activeTabTapHandler: ActiveTabTapHandler | null = null

/** Eigenes Scrollziel der Seite, wenn ihr bereits aktiver Tab angetippt wird. */
export function useActiveTabTap(handler: ActiveTabTapHandler) {
  onMounted(() => { activeTabTapHandler = handler })
  onBeforeUnmount(() => {
    if (activeTabTapHandler === handler) activeTabTapHandler = null
  })
}

export function handleActiveTabTap(behavior: ScrollBehavior): boolean {
  return activeTabTapHandler?.(behavior) ?? false
}

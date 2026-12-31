/** Blendet die mobile Bottom-Navigation vorübergehend aus (z. B. während der Suche). */
export function useMobileBottomNav() {
  const hidden = useState<boolean>('mobile-bottom-nav-hidden', () => false)
  return { hidden }
}

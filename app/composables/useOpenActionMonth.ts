/** Aufgeklappter Monat in der Übersicht; bleibt gemerkt, solange man direkt aus einer Aktion zurückkommt */
export function useOpenActionMonth() {
  return useState<string | null>('action-calendar-open-month-key', () => null)
}

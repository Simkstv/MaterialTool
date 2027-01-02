import type { ActionItem } from '@/lib/actionsData'

/**
 * Kartenstapel eines Monats: Reihenfolge, Maße und das Einrasten der Lupe.
 * Tiefe 0 ist die vordere Karte, alle Maße sind Pixel.
 */

/** Sichtbare Kante je Karte in Ruhe, nach hinten schmaler */
const REST_EDGES = [0, 7, 6, 5, 4, 3, 2]
const REST_SHRINK = [0, 0.06, 0.11, 0.15, 0.18, 0.205, 0.225, 0.24]
/** Höhe eines offenen Titels */
export const STACK_TITLE_HEIGHT = 30
/** Zusätzlicher Weg, bis die Lupe zur Nachbarkarte springt */
const SNAP = 4
/** So weit steht die hinterste Karte beim Hover über dem Stapel */
export const STACK_HOVER_LIFT = 8

/** Nächste oder laufende Aktion nach vorn, vergangene nach hinten */
export function orderStackActions<T extends Pick<ActionItem, 'startDate' | 'endDate'>>(
  actions: readonly T[],
  todayIso: string,
): T[] {
  const sorted = [...actions].sort((a, b) => a.startDate.localeCompare(b.startDate))
  return [
    ...sorted.filter(action => action.endDate >= todayIso),
    ...sorted.filter(action => action.endDate < todayIso),
  ]
}

/** Abstand der Oberkante jeder Karte zur vorderen, in Ruhe */
export function restOffsets(count: number): number[] {
  const offsets = [0]
  for (let depth = 1; depth < count; depth++) {
    offsets.push(offsets[depth - 1]! + (REST_EDGES[depth] ?? 1))
  }
  return offsets
}

/** Breite einer Karte; `hover` läuft von 0 (Ruhe) bis 1 (aufgeklappt) */
export function stackScale(depth: number, hover: number): number {
  const rest = REST_SHRINK[depth] ?? 0.25
  return 1 - rest * (1 - hover) - Math.min(depth * 0.012, 0.08) * hover
}

function edgeHeight(count: number): number {
  return count > 6 ? 9 : 12
}

/** Ab vier Karten ist nur ein Titel offen, darunter sind alle lesbar */
function usesLens(count: number): boolean {
  return count > 3
}

/** Sichtbare Höhe einer hinteren Karte beim Hover */
export function stripHeight(depth: number, count: number, openDepth: number): number {
  return !usesLens(count) || depth === openDepth ? STACK_TITLE_HEIGHT : edgeHeight(count)
}

/** Streifen von oben (hinterste Karte) nach unten als [Anfang, Ende] */
function stripSpans(count: number, openDepth: number): [number, number][] {
  const spans: [number, number][] = []
  let top = -STACK_HOVER_LIFT
  for (let depth = count - 1; depth > 0; depth--) {
    const height = stripHeight(depth, count, openDepth)
    spans[depth] = [top, top + height]
    top += height
  }
  spans[0] = [top, Number.POSITIVE_INFINITY]
  return spans
}

/** Karte, auf der die Lupe beim Betreten des Stapels einrastet */
export function enterStack(pointerY: number, count: number, openDepth: number): number {
  const spans = stripSpans(count, openDepth)
  if (pointerY >= spans[0]![0]) return 0
  if (usesLens(count)) {
    const index = Math.round((pointerY + STACK_HOVER_LIFT - STACK_TITLE_HEIGHT / 2) / edgeHeight(count))
    return Math.min(count - 1, Math.max(1, count - 1 - index))
  }
  const depth = spans.findIndex(([top, bottom]) => pointerY >= top && pointerY < bottom)
  return depth < 0 ? count - 1 : depth
}

function snapLimits(depth: number, count: number, openDepth: number): [number, number] {
  const spans = stripSpans(count, openDepth)
  if (depth === 0) return [spans[0]![0] - SNAP, Number.POSITIVE_INFINITY]
  const [top, bottom] = spans[depth]!
  // Gemessen ab der Mitte des offenen Titels, so liegt der Zeiger nach jedem Wechsel nahe der Mitte
  const middle = (top + bottom) / 2
  const half = usesLens(count) ? edgeHeight(count) / 2 : (bottom - top) / 2
  return [
    depth === count - 1 ? Number.NEGATIVE_INFINITY : middle - half - SNAP,
    depth === 1 ? spans[1]![1] + SNAP : middle + half + SNAP,
  ]
}

/** Folgt dem Zeiger immer nur zur Nachbarkarte, damit keine übersprungen wird */
export function moveInStack(
  pointerY: number,
  count: number,
  current: { active: number, open: number },
): { active: number, open: number } {
  let { active, open } = current
  active = Math.min(active, count - 1)
  for (let step = 0; step < count; step++) {
    const [top, bottom] = snapLimits(active, count, open)
    const next = active + (pointerY < top ? 1 : pointerY > bottom ? -1 : 0)
    if (next === active || next < 0 || next >= count) break
    active = next
    if (active > 0) open = active
  }
  return { active, open }
}

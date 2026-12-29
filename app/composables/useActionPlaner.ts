import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { CalendarDate } from '@internationalized/date'
import type { PlanerBlockType } from '@/components/aktionen/PlanerBlock.vue'
import type {
  PlanerAttachment,
  PlanerBlockMaterial,
} from '@/components/aktionen/PlanerBlockDrawer.vue'

export interface PlanerDay {
  id: string
  label: string
  shortLabel: string
  date: string
  dayNumber: number
  iso: CalendarDate
}

export interface PlanerEvent {
  id: string
  dayId: string
  title: string
  startMinutes: number
  endMinutes: number
  type: PlanerBlockType
  people: string[]
  recipeId?: string
  recipeName?: string
  recipeIds?: string[]
  notesHtml?: string
  attachments?: PlanerAttachment[]
  materials?: PlanerBlockMaterial[]
  preferredCol?: number
}

// TODO(backend): Platzhalter-Tage und -Blöcke später durch Aktions-/Planer-API ersetzen
export const PLANER_DAYS: PlanerDay[] = [
  { id: 'd1', label: 'Freitag', shortLabel: 'Fr', date: '14. Mai', dayNumber: 1, iso: new CalendarDate(2027, 5, 14) },
  { id: 'd2', label: 'Samstag', shortLabel: 'Sa', date: '15. Mai', dayNumber: 2, iso: new CalendarDate(2027, 5, 15) },
  { id: 'd3', label: 'Sonntag', shortLabel: 'So', date: '16. Mai', dayNumber: 3, iso: new CalendarDate(2027, 5, 16) },
  { id: 'd4', label: 'Montag', shortLabel: 'Mo', date: '17. Mai', dayNumber: 4, iso: new CalendarDate(2027, 5, 17) },
  { id: 'd5', label: 'Dienstag', shortLabel: 'Di', date: '18. Mai', dayNumber: 5, iso: new CalendarDate(2027, 5, 18) },
  { id: 'd6', label: 'Mittwoch', shortLabel: 'Mi', date: '19. Mai', dayNumber: 6, iso: new CalendarDate(2027, 5, 19) },
  { id: 'd7', label: 'Donnerstag', shortLabel: 'Do', date: '20. Mai', dayNumber: 7, iso: new CalendarDate(2027, 5, 20) },
  { id: 'd8', label: 'Freitag', shortLabel: 'Fr', date: '21. Mai', dayNumber: 8, iso: new CalendarDate(2027, 5, 21) },
  { id: 'd9', label: 'Samstag', shortLabel: 'Sa', date: '22. Mai', dayNumber: 9, iso: new CalendarDate(2027, 5, 22) },
  { id: 'd10', label: 'Sonntag', shortLabel: 'So', date: '23. Mai', dayNumber: 10, iso: new CalendarDate(2027, 5, 23) },
  { id: 'd11', label: 'Montag', shortLabel: 'Mo', date: '24. Mai', dayNumber: 11, iso: new CalendarDate(2027, 5, 24) },
  { id: 'd12', label: 'Dienstag', shortLabel: 'Di', date: '25. Mai', dayNumber: 12, iso: new CalendarDate(2027, 5, 25) },
  { id: 'd13', label: 'Mittwoch', shortLabel: 'Mi', date: '26. Mai', dayNumber: 13, iso: new CalendarDate(2027, 5, 26) },
  { id: 'd14', label: 'Donnerstag', shortLabel: 'Do', date: '27. Mai', dayNumber: 14, iso: new CalendarDate(2027, 5, 27) },
]

const INITIAL_EVENTS: PlanerEvent[] = [
  // Tag 1 – Freitag
  {
    id: 'anreise',
    dayId: 'd1',
    title: 'Anreise',
    startMinutes: 14 * 60,
    endMinutes: 15 * 60 + 30,
    type: 'Neutral',
    people: ['Jacob'],
  },
  {
    id: 'zelte',
    dayId: 'd1',
    title: 'Zelte aufbauen',
    startMinutes: 16 * 60,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'abendessen-d1',
    dayId: 'd1',
    title: 'Abendessen',
    startMinutes: 18 * 60 + 30,
    endMinutes: 19 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
    recipeId: 'bolognese',
    recipeName: 'Bolognese',
    recipeIds: ['bolognese'],
  },

  // Tag 2 – Samstag
  {
    id: 'fruehstueck-d2',
    dayId: 'd2',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'workshops',
    dayId: 'd2',
    title: 'Workshops & Spiele',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'werkstatt',
    dayId: 'd2',
    title: 'Werkstatt',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob', 'Noah Bauer'],
  },
  {
    id: 'mittagessen-d2',
    dayId: 'd2',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 30,
    type: 'Essen',
    people: ['Jacob'],
    recipeId: 'linsencurry',
    recipeName: 'Linsencurry',
    recipeIds: ['linsencurry'],
  },
  {
    id: 'lagerolympiade',
    dayId: 'd2',
    title: 'Lagerolympiade',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'lagerfeuer',
    dayId: 'd2',
    title: 'Lagerfeuer',
    startMinutes: 18 * 60,
    endMinutes: 19 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },

  // Tag 3 – Sonntag
  {
    id: 'fruehstueck-d3',
    dayId: 'd3',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'gottesdienst',
    dayId: 'd3',
    title: 'Pfingstgottesdienst',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'mittagessen-d3',
    dayId: 'd3',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 45,
    type: 'Essen',
    people: ['Jacob'],
    recipeId: 'kartoffeln',
    recipeName: 'Kartoffeln mit Kräuterquark und Leinöl',
    recipeIds: ['kartoffeln'],
  },
  {
    id: 'gelaendespiel',
    dayId: 'd3',
    title: 'Geländespiel',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'abendessen-d3',
    dayId: 'd3',
    title: 'Abendessen',
    startMinutes: 18 * 60,
    endMinutes: 19 * 60 + 15,
    type: 'Essen',
    people: ['Jacob', 'Lea Hoffmann'],
    recipeId: 'lagerdoener',
    recipeName: 'Lagerdöner',
    recipeIds: ['lagerdoener'],
  },

  // Tag 4 – Montag
  {
    id: 'fruehstueck-d4',
    dayId: 'd4',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Jacob'],
  },
  {
    id: 'bauten-d4',
    dayId: 'd4',
    title: 'Lagerbauten',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Programm',
    people: ['Noah Bauer'],
  },
  {
    id: 'mittagessen-d4',
    dayId: 'd4',
    title: 'Mittagessen',
    startMinutes: 12 * 60 + 30,
    endMinutes: 13 * 60 + 30,
    type: 'Essen',
    people: ['Theresa Brandt'],
    recipeId: 'bolognese',
    recipeName: 'Bolognese',
    recipeIds: ['bolognese'],
  },
  {
    id: 'badetag-d4',
    dayId: 'd4',
    title: 'Badetag am See',
    startMinutes: 14 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Maya Weber'],
  },

  // Tag 5 – Dienstag (Hajk Start)
  {
    id: 'fruehstueck-d5',
    dayId: 'd5',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'hajk-packen-d5',
    dayId: 'd5',
    title: 'Rucksäcke packen',
    startMinutes: 9 * 60 + 30,
    endMinutes: 10 * 60 + 30,
    type: 'Neutral',
    people: ['Jacob'],
  },
  {
    id: 'hajk-d5',
    dayId: 'd5',
    title: 'Hajk · Etappe 1',
    startMinutes: 11 * 60,
    endMinutes: 17 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },

  // Tag 6 – Mittwoch (Hajk Rückkehr)
  {
    id: 'hajk-d6',
    dayId: 'd6',
    title: 'Hajk · Rückweg',
    startMinutes: 9 * 60,
    endMinutes: 13 * 60,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },
  {
    id: 'mittagessen-d6',
    dayId: 'd6',
    title: 'Spätes Mittagessen',
    startMinutes: 13 * 60 + 30,
    endMinutes: 14 * 60 + 45,
    type: 'Essen',
    people: ['Theresa Brandt'],
    recipeId: 'linsencurry',
    recipeName: 'Linsencurry',
    recipeIds: ['linsencurry'],
  },
  {
    id: 'relax-d6',
    dayId: 'd6',
    title: 'Freizeit & Wäsche',
    startMinutes: 15 * 60 + 30,
    endMinutes: 17 * 60 + 30,
    type: 'Neutral',
    people: ['Simon Ocker'],
  },

  // Tag 7 – Donnerstag
  {
    id: 'fruehstueck-d7',
    dayId: 'd7',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'stadtspiel-d7',
    dayId: 'd7',
    title: 'Stadtspiel',
    startMinutes: 10 * 60,
    endMinutes: 14 * 60,
    type: 'Programm',
    people: ['Maya Weber', 'Benjamin Kaczynski'],
  },
  {
    id: 'abendessen-d7',
    dayId: 'd7',
    title: 'Grillen',
    startMinutes: 18 * 60,
    endMinutes: 20 * 60,
    type: 'Essen',
    people: ['Theresa Brandt', 'Simon Ocker'],
    recipeId: 'lagerdoener',
    recipeName: 'Lagerdöner',
    recipeIds: ['lagerdoener'],
  },

  // Tag 8 – Freitag
  {
    id: 'fruehstueck-d8',
    dayId: 'd8',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'bergfest-vorb-d8',
    dayId: 'd8',
    title: 'Bergfest vorbereiten',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Neutral',
    people: ['Simon Ocker', 'Lea Hoffmann'],
  },
  {
    id: 'bergfest-d8',
    dayId: 'd8',
    title: 'Bergfest',
    startMinutes: 17 * 60,
    endMinutes: 21 * 60,
    type: 'Programm',
    people: ['Jacob', 'Maya Weber'],
  },

  // Tag 9 – Samstag
  {
    id: 'fruehstueck-d9',
    dayId: 'd9',
    title: 'Langschläfer-Brunch',
    startMinutes: 9 * 60,
    endMinutes: 11 * 60,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'turnier-d9',
    dayId: 'd9',
    title: 'Völkerball-Turnier',
    startMinutes: 14 * 60,
    endMinutes: 16 * 60 + 30,
    type: 'Programm',
    people: ['Benjamin Kaczynski'],
  },

  // Tag 10 – Sonntag
  {
    id: 'fruehstueck-d10',
    dayId: 'd10',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'gottesdienst-d10',
    dayId: 'd10',
    title: 'Lagergottesdienst',
    startMinutes: 10 * 60,
    endMinutes: 11 * 60 + 30,
    type: 'Programm',
    people: ['Jacob'],
  },
  {
    id: 'besuchertag-d10',
    dayId: 'd10',
    title: 'Eltern- & Besuchertag',
    startMinutes: 13 * 60,
    endMinutes: 17 * 60,
    type: 'Neutral',
    people: ['Jacob', 'Simon Ocker'],
  },

  // Tag 11 – Montag
  {
    id: 'fruehstueck-d11',
    dayId: 'd11',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'workshop-d11',
    dayId: 'd11',
    title: 'Kreativ-Workshops',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60 + 30,
    type: 'Programm',
    people: ['Maya Weber', 'Lea Hoffmann'],
  },
  {
    id: 'nachtwanderung-d11',
    dayId: 'd11',
    title: 'Nachtwanderung',
    startMinutes: 21 * 60,
    endMinutes: 22 * 60 + 30,
    type: 'Programm',
    people: ['Noah Bauer'],
  },

  // Tag 12 – Dienstag
  {
    id: 'fruehstueck-d12',
    dayId: 'd12',
    title: 'Frühstück',
    startMinutes: 8 * 60 + 30,
    endMinutes: 9 * 60 + 45,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'kanutour-d12',
    dayId: 'd12',
    title: 'Kanutour',
    startMinutes: 10 * 60 + 30,
    endMinutes: 16 * 60,
    type: 'Programm',
    people: ['Jacob', 'Benjamin Kaczynski'],
  },

  // Tag 13 – Mittwoch
  {
    id: 'fruehstueck-d13',
    dayId: 'd13',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'material-d13',
    dayId: 'd13',
    title: 'Material sortieren',
    startMinutes: 10 * 60,
    endMinutes: 12 * 60,
    type: 'Neutral',
    people: ['Simon Ocker'],
  },
  {
    id: 'abschlussabend-d13',
    dayId: 'd13',
    title: 'Bunter Abschlussabend',
    startMinutes: 18 * 60 + 30,
    endMinutes: 21 * 60 + 30,
    type: 'Programm',
    people: ['Jacob', 'Lea Hoffmann'],
  },

  // Tag 14 – Donnerstag
  {
    id: 'fruehstueck-d14',
    dayId: 'd14',
    title: 'Frühstück',
    startMinutes: 8 * 60,
    endMinutes: 9 * 60 + 15,
    type: 'Essen',
    people: ['Theresa Brandt'],
  },
  {
    id: 'abbau',
    dayId: 'd14',
    title: 'Lager abbauen',
    startMinutes: 10 * 60,
    endMinutes: 13 * 60,
    type: 'Neutral',
    people: ['Jacob', 'Simon Ocker'],
  },
  {
    id: 'abreise',
    dayId: 'd14',
    title: 'Abreise',
    startMinutes: 13 * 60 + 30,
    endMinutes: 14 * 60 + 45,
    type: 'Neutral',
    people: ['Jacob'],
  },
]

export function getEventRecipeIds(event: Pick<PlanerEvent, 'recipeId' | 'recipeIds'>): string[] {
  const ids = event.recipeIds?.length
    ? event.recipeIds
    : (event.recipeId ? [event.recipeId] : [])
  return Array.from(new Set(ids.filter(Boolean)))
}

// TODO(backend): Platzhalter-Portionen (Teilnehmende + Helfende) später aus der Aktion laden
export const DEFAULT_ACTION_PORTIONS = 35

export function useActionPlaner() {
  const events = useScopedFeatureState('planer-events', () => structuredClone(INITIAL_EVENTS), { action: true })
  const defaultPortions = useScopedFeatureState('planer-portions', () => DEFAULT_ACTION_PORTIONS, { action: true })
  return {
    days: PLANER_DAYS.map(day => ({ ...day })),
    events,
    defaultPortions,
    getEventRecipeIds,
  }
}

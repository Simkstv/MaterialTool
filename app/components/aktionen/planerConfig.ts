import type { Component } from 'vue'
import { Flag, Rocket, Utensils } from '@lucide/vue'
import { getProfileAvatar } from '@/lib/profileImages'
import type { PlanerBlockType } from './PlanerBlock.vue'

export {
  useRecipes as usePlanerRecipes,
  type RecipeOption,
  type RecipeIngredientSummary,
  type RecipeStepSegment,
  type RecipeStepSummary,
} from '@/composables/useRecipes'

export interface PlanerDayOption {
  id: string
  label: string
  date: string
}

export interface PersonOption {
  id: string
  name: string
  shortName: string
  role: string
  initials: string
  avatar: string
  avatarClass: string
}

export interface PlanerBlockTypeMeta {
  label: string
  icon: Component
  tabTone: 'indigo' | 'mint' | 'amber'
  blockClass: string
  selectedClass: string
  floatingRingClass: string
  headerClass: string
  dividerClass: string
  actionButtonClass: string
  menuItemClass: string
  iconClass: string
}

export const PLANER_TIME_BOUNDS = {
  dayStartMinutes: 0,
  dayEndMinutes: 24 * 60,
  stepMinutes: 15,
} as const

export const PLANER_BLOCK_TYPES: Record<PlanerBlockType, PlanerBlockTypeMeta> = {
  Programm: {
    label: 'Programm',
    icon: Rocket,
    tabTone: 'indigo',
    blockClass: 'bg-brand-indigo text-brand-indigo-foreground hover:bg-brand-indigo-hover',
    selectedClass: 'bg-brand-indigo-hover ring-[1.5px] ring-inset ring-brand-indigo-ring',
    floatingRingClass: 'ring-[1.5px] ring-inset ring-brand-indigo-ring',
    headerClass: 'bg-brand-indigo text-brand-indigo-foreground',
    dividerClass: 'bg-brand-indigo-foreground/20',
    actionButtonClass: 'text-brand-indigo-foreground hover:bg-brand-indigo-foreground/10 hover:text-brand-indigo-foreground',
    menuItemClass: 'focus:bg-brand-indigo focus:text-brand-indigo-foreground',
    iconClass: 'text-brand-indigo-foreground',
  },
  Essen: {
    label: 'Essen',
    icon: Utensils,
    tabTone: 'mint',
    blockClass: 'bg-brand-mint text-brand-mint-foreground hover:bg-brand-mint-hover',
    selectedClass: 'bg-brand-mint-hover ring-[1.5px] ring-inset ring-brand-mint-ring',
    floatingRingClass: 'ring-[1.5px] ring-inset ring-brand-mint-ring',
    headerClass: 'bg-brand-mint text-brand-mint-foreground',
    dividerClass: 'bg-brand-mint-foreground/20',
    actionButtonClass: 'text-brand-mint-foreground hover:bg-brand-mint-foreground/10 hover:text-brand-mint-foreground',
    menuItemClass: 'focus:bg-brand-mint focus:text-brand-mint-foreground',
    iconClass: 'text-brand-mint-foreground',
  },
  Neutral: {
    label: 'Sonstiges',
    icon: Flag,
    tabTone: 'amber',
    blockClass: 'bg-brand-amber text-brand-amber-foreground hover:bg-brand-amber-hover',
    selectedClass: 'bg-brand-amber-hover ring-[1.5px] ring-inset ring-brand-amber-ring',
    floatingRingClass: 'ring-[1.5px] ring-inset ring-brand-amber-ring',
    headerClass: 'bg-brand-amber text-brand-amber-foreground',
    dividerClass: 'bg-brand-amber-foreground/20',
    actionButtonClass: 'text-brand-amber-foreground hover:bg-brand-amber-foreground/10 hover:text-brand-amber-foreground',
    menuItemClass: 'focus:bg-brand-amber focus:text-brand-amber-foreground',
    iconClass: 'text-brand-amber-foreground',
  },
}

export const PLANER_BLOCK_TYPE_LIST: PlanerBlockType[] = ['Programm', 'Essen', 'Neutral']

// TODO(backend): Platzhalter-Personenliste später über Benutzer-/Helfenden-API laden
export const PLANER_PEOPLE: PersonOption[] = [
  {
    id: 'benjamin',
    name: 'Benjamin Kaczynski',
    shortName: 'Benjamin',
    role: 'AK Programm',
    initials: 'BK',
    avatar: getProfileAvatar('Woodbadge'),
    avatarClass: 'bg-sky-100 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300',
  },
  {
    id: 'maya',
    name: 'Maya Weber',
    shortName: 'Maya',
    role: 'AK Programm',
    initials: 'MW',
    avatar: getProfileAvatar('Jungpfadfinder'),
    avatarClass: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  },
  {
    id: 'theresa',
    name: 'Theresa Brandt',
    shortName: 'Theresa',
    role: 'AK Küche',
    initials: 'TB',
    avatar: getProfileAvatar('Pfadfinder'),
    avatarClass: 'bg-brand-amber text-brand-amber-foreground',
  },
  {
    id: 'jacob',
    name: 'Jacob Hilke',
    shortName: 'Jacob',
    role: 'Aktionsleitung',
    initials: 'JH',
    avatar: getProfileAvatar('Rover'),
    avatarClass: 'bg-brand-mint text-brand-mint-foreground',
  },
  {
    id: 'simon',
    name: 'Simon Ocker',
    shortName: 'Simon',
    role: 'AK Material',
    initials: 'SO',
    avatar: getProfileAvatar('Leiter'),
    avatarClass: 'bg-brand-indigo text-brand-indigo-foreground',
  },
  {
    id: 'lea',
    name: 'Lea Hoffmann',
    shortName: 'Lea',
    role: 'AK Programm',
    initials: 'LH',
    avatar: getProfileAvatar('Woelflinge'),
    avatarClass: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  },
  {
    id: 'noah',
    name: 'Noah Bauer',
    shortName: 'Noah',
    role: 'AK Technik',
    initials: 'NB',
    avatar: getProfileAvatar('Woelflinge'),
    avatarClass: 'bg-violet-100 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
  },
]

export function resolvePlanerPerson(label: string): PersonOption | undefined {
  return PLANER_PEOPLE.find(person => person.shortName === label || person.name === label)
}


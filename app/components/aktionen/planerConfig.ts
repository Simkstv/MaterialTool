import type { Component } from 'vue'
import { ref } from 'vue'
import { Flag, Rocket, Utensils } from '@lucide/vue'
import { getProfileAvatar } from '@/lib/profileImages'
import type { PlanerBlockType } from './PlanerBlock.vue'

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

export interface RecipeIngredientSummary {
  name: string
  amount: string
  category: string
}

export interface RecipeStepSegment {
  text?: string
  chip?: string
}

export interface RecipeStepSummary {
  title: string
  ingredientCount: number
  lines: RecipeStepSegment[][]
}

export interface RecipeOption {
  id: string
  name: string
  diet: string
  imageUrl?: string
  portions: number
  ingredients: RecipeIngredientSummary[]
  steps: RecipeStepSummary[]
}

export interface PlanerBlockTypeMeta {
  label: string
  icon: Component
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
  dayStartMinutes: 6 * 60,
  dayEndMinutes: 24 * 60,
  stepMinutes: 15,
} as const

export const PLANER_BLOCK_TYPES: Record<PlanerBlockType, PlanerBlockTypeMeta> = {
  Programm: {
    label: 'Programm',
    icon: Rocket,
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
    avatarClass: 'bg-sky-100 text-sky-700',
  },
  {
    id: 'maya',
    name: 'Maya Weber',
    shortName: 'Maya',
    role: 'AK Programm',
    initials: 'MW',
    avatar: getProfileAvatar('Jungpfadfinder'),
    avatarClass: 'bg-rose-100 text-rose-700',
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
    avatarClass: 'bg-violet-100 text-violet-700',
  },
  {
    id: 'noah',
    name: 'Noah Bauer',
    shortName: 'Noah',
    role: 'AK Technik',
    initials: 'NB',
    avatar: getProfileAvatar('Woelflinge'),
    avatarClass: 'bg-violet-100 text-violet-700',
  },
]

export function resolvePlanerPerson(label: string): PersonOption | undefined {
  return PLANER_PEOPLE.find(person => person.shortName === label || person.name === label)
}

// TODO(backend): Platzhalter-Rezeptliste später über Kochbuch-API laden
const sharedRecipes = ref<RecipeOption[]>([
  {
    id: 'linsencurry',
    name: 'Linsencurry',
    diet: 'Vegetarisch · Laktosefrei',
    portions: 10,
    ingredients: [
      { name: 'Rote Linsen', amount: '3,2 kg', category: 'Nudeln, Reis & Co.' },
      { name: 'Kokosmilch', amount: '10 Dosen', category: 'Konserven' },
      { name: 'Zwiebeln', amount: '2,1 kg', category: 'Obst & Gemüse' },
      { name: 'Passierte Tomaten', amount: '6 l', category: 'Konserven' },
      { name: 'Currypulver', amount: '140 g', category: 'Gewürze' },
    ],
    steps: [
      {
        title: 'Vorbereitung',
        ingredientCount: 2,
        lines: [[
          { text: 'Die' },
          { chip: '2,1 kg Zwiebeln' },
          { text: 'fein würfeln.' },
          { chip: '3,2 kg Rote Linsen' },
          { text: 'in einem Sieb gut abspülen.' },
        ]],
      },
      {
        title: 'Zubereitung',
        ingredientCount: 3,
        lines: [
          [
            { text: 'Zwiebeln im großen Topf glasig dünsten und' },
            { chip: '140 g Currypulver' },
            { text: 'kurz anrösten.' },
          ],
          [
            { text: 'Mit' },
            { chip: '6 l Passierte Tomaten' },
            { text: 'und' },
            { chip: '10 Dosen Kokosmilch' },
            { text: 'ca. 20 Min. köcheln lassen.' },
          ],
        ],
      },
    ],
  },
  {
    id: 'lagerdoener',
    name: 'Lagerdöner',
    diet: 'Vegetarisch',
    portions: 10,
    ingredients: [
      { name: 'Fladenbrot', amount: '12 Stk.', category: 'Brot / Gebäck' },
      { name: 'Sojaschnetzel', amount: '2,5 kg', category: 'Konserven' },
      { name: 'Gurke', amount: '6 Stk.', category: 'Obst & Gemüse' },
    ],
    steps: [
      {
        title: 'Vorbereitung',
        ingredientCount: 2,
        lines: [[
          { text: 'Die' },
          { chip: '6 Stk. Gurke' },
          { text: 'in Scheiben schneiden und' },
          { chip: '12 Stk. Fladenbrot' },
          { text: 'aufwärmen.' },
        ]],
      },
    ],
  },
  {
    id: 'kartoffeln',
    name: 'Kartoffeln mit Quark',
    diet: 'Vegetarisch',
    portions: 10,
    ingredients: [
      { name: 'Kartoffeln', amount: '10 kg', category: 'Obst & Gemüse' },
      { name: 'Speisequark', amount: '4 kg', category: 'Milchprodukte' },
    ],
    steps: [
      {
        title: 'Kochen',
        ingredientCount: 1,
        lines: [[{ chip: '10 kg Kartoffeln' }, { text: 'ca. 20 Min. in Salzwasser gar kochen.' }]],
      },
    ],
  },
  {
    id: 'bolognese',
    name: 'Bolognese',
    diet: 'Vegetarisch',
    portions: 10,
    ingredients: [
      { name: 'Spaghetti', amount: '4,5 kg', category: 'Nudeln, Reis & Co.' },
      { name: 'Passierte Tomaten', amount: '8 l', category: 'Konserven' },
    ],
    steps: [
      {
        title: 'Zubereitung',
        ingredientCount: 1,
        lines: [[{ chip: '4,5 kg Spaghetti' }, { text: 'al dente kochen und mit Soße servieren.' }]],
      },
    ],
  },
])

export function usePlanerRecipes() {
  function addRecipe(recipe: RecipeOption) {
    sharedRecipes.value = [recipe, ...sharedRecipes.value]
  }

  function findRecipe(id?: string): RecipeOption | null {
    if (!id) return null
    return sharedRecipes.value.find(recipe => recipe.id === id) ?? null
  }

  return {
    recipes: sharedRecipes,
    addRecipe,
    findRecipe,
  }
}

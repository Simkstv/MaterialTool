import type { Component } from 'vue'
import { Flag, Rocket, Utensils } from '@lucide/vue'
import { isUnsignedBigIntId, type PlannerPersonOptionDto } from '@/lib/actionPlannerModel'
import { defaultAvatar, getProfileAvatar } from '@/lib/profileImages'
import type { RecipeOption } from '@/composables/useRecipes'
import type { PlanerBlockType } from './PlanerBlock.vue'

export {
  useRecipes as usePlanerRecipes,
  type RecipeOption,
  type RecipeIngredientSummary,
  type RecipeStepSegment,
  type RecipeStepSummary,
} from '@/composables/useRecipes'

/** Einem Termin zugeordnete Rezepte als Original-IDs, damit die Auswahl auch angepasste Kopien als gewählt zeigt. */
export function toOriginalRecipeIds(
  ids: string[],
  findRecipe: (id?: string) => RecipeOption | null,
): string[] {
  return ids.map(id => findRecipe(id)?.plannerSourceId ?? id)
}

/** Fügt ein Rezept hinzu oder entfernt es samt einer für den Termin angepassten Kopie. */
export function togglePlannedRecipe(
  ids: string[],
  recipeId: string,
  findRecipe: (id?: string) => RecipeOption | null,
): string[] {
  const remaining = ids.filter(id => (findRecipe(id)?.plannerSourceId ?? id) !== recipeId)
  return remaining.length < ids.length ? remaining : [...ids, recipeId]
}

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

export function mapPlannerPersonOption(person: PlannerPersonOptionDto): PersonOption {
  return {
    id: person.id,
    name: person.name,
    shortName: person.shortName,
    role: person.roleLabel?.trim() || 'Mitglied',
    initials: person.initials || '?',
    avatar: person.avatarKey ? getProfileAvatar(person.avatarKey) : defaultAvatar,
    avatarClass: 'bg-secondary text-secondary-foreground',
  }
}

export function resolvePersonFromOptions(
  label: string,
  people: PersonOption[],
): PersonOption | undefined {
  return people.find(
    person => person.id === label || person.shortName === label || person.name === label,
  )
}

export function resolvePeopleUserIds(
  labels: string[],
  people: PersonOption[],
  fallbackIds?: string[],
): string[] {
  const result: string[] = []
  const seen = new Set<string>()
  const push = (id: string | undefined) => {
    if (!id || !isUnsignedBigIntId(id) || seen.has(id)) return
    seen.add(id)
    result.push(id)
  }

  for (const id of fallbackIds ?? []) {
    push(id)
  }

  if (result.length === 0) {
    for (const label of labels) {
      const match = resolvePersonFromOptions(label, people)
      push(match?.id)
    }
  }

  return result
}


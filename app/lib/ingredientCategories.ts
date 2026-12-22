import type { Component } from 'vue'
import {
  CakeSlice,
  Candy,
  Carrot,
  Coffee,
  Croissant,
  CupSoda,
  Dna,
  Milk,
  Nut,
  Package,
  PillBottle,
  Soup,
  SprayCan,
  Wheat,
  Wine,
} from '@lucide/vue'

export interface IngredientCategoryOption {
  label: string
  icon: Component
  fillClass: string
  textClass: string
}

export const ingredientCategories: IngredientCategoryOption[] = [
  { label: 'Obst, Gemüse & Kräuter', icon: Carrot, fillClass: 'bg-emerald-500/12', textClass: 'text-emerald-700 dark:text-emerald-400' },
  { label: 'Brot / Gebäck', icon: Croissant, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Milchprodukte, Käse, Eier & Co.', icon: Milk, fillClass: 'bg-yellow-500/15', textClass: 'text-yellow-700 dark:text-yellow-400' },
  { label: 'Brotaufstriche & Co.', icon: PillBottle, fillClass: 'bg-yellow-500/15', textClass: 'text-yellow-700 dark:text-yellow-400' },
  { label: 'Kaffee & Tee', icon: Coffee, fillClass: 'bg-orange-500/12', textClass: 'text-orange-700 dark:text-orange-400' },
  { label: 'Backzutaten', icon: CakeSlice, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Nudeln, Reis & Co.', icon: Dna, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Nüsse, Kerne & Trockenobst', icon: Nut, fillClass: 'bg-orange-500/12', textClass: 'text-orange-700 dark:text-orange-400' },
  { label: 'Konserven / Fertiggerichte', icon: Soup, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Essig, Öl & Soßen', icon: Wine, fillClass: 'bg-rose-500/12', textClass: 'text-rose-700 dark:text-rose-400' },
  { label: 'Snack & Süßwaren', icon: Candy, fillClass: 'bg-pink-500/12', textClass: 'text-pink-700 dark:text-pink-400' },
  { label: 'Cerealien', icon: Wheat, fillClass: 'bg-amber-500/12', textClass: 'text-amber-700 dark:text-amber-400' },
  { label: 'Gewürze', icon: Package, fillClass: 'bg-violet-500/12', textClass: 'text-violet-700 dark:text-violet-400' },
  { label: 'Drogerie', icon: SprayCan, fillClass: 'bg-slate-500/12', textClass: 'text-slate-700 dark:text-slate-400' },
  { label: 'Getränke', icon: CupSoda, fillClass: 'bg-sky-500/12', textClass: 'text-sky-700 dark:text-sky-400' },
]

const categoryByLabel = new Map(
  ingredientCategories.map(category => [category.label, category] as const),
)

export function getCategoryFillClass(label: string): string {
  return categoryByLabel.get(label)?.fillClass ?? 'bg-muted'
}

export function getCategoryTextClass(label: string): string {
  return categoryByLabel.get(label)?.textClass ?? 'text-muted-foreground'
}

export function getCategoryColorClass(label: string): string {
  const found = categoryByLabel.get(label)
  return found ? `${found.fillClass} ${found.textClass}` : 'bg-muted text-muted-foreground'
}

export function getCategoryIcon(label: string): Component | null {
  return categoryByLabel.get(label)?.icon ?? null
}

/**
 * Tolerante Icon-Auflösung für Kurz- und Langnamen von Zutatenkategorien
 * (z. B. "Obst & Gemüse" -> "Obst, Gemüse & Kräuter").
 */
export function resolveIngredientCategoryIcon(category: string): Component {
  const exact = categoryByLabel.get(category)
  if (exact) return exact.icon

  if (category.includes('Obst') || category.includes('Gemüse') || category.includes('Kräuter')) return Carrot
  if (category.includes('Brotaufstrich')) return PillBottle
  if (category.includes('Brot') || category.includes('Gebäck')) return Croissant
  if (category.includes('Milch') || category.includes('Käse') || category.includes('Eier')) return Milk
  if (category.includes('Kaffee') || category.includes('Tee')) return Coffee
  if (category.includes('Back')) return CakeSlice
  if (category.includes('Nudel') || category.includes('Reis')) return Dna
  if (category.includes('Nüsse') || category.includes('Kern')) return Nut
  if (category.includes('Konserv') || category.includes('Fertig')) return Soup
  if (category.includes('Essig') || category.includes('Öl') || category.includes('Soße')) return Wine
  if (category.includes('Snack') || category.includes('Süß')) return Candy
  if (category.includes('Cereal') || category.includes('Cerial')) return Wheat
  if (category.includes('Drogerie')) return SprayCan
  if (category.includes('Getränk')) return CupSoda
  return Package
}

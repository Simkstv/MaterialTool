import { computed } from 'vue'
import { useScopedFeatureStorage } from '@/composables/useScopedFeatureState'
import { matchesFuzzyQuery } from '@/lib/fuzzySearch'

export interface CatalogIngredient {
  name: string
  defaultUnit: string
  category: string
  defaultType: string
  aliases?: string[]
}

// TODO(backend): Zutatenkatalog (BASE_INGREDIENTS + customIngredients in localStorage) später über Backend-API laden/speichern
const BASE_INGREDIENTS: CatalogIngredient[] = [
  // Obst, Gemüse & Kräuter
  { name: 'Zwiebeln', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Knoblauch', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Kartoffeln', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Karotten', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Tomaten', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Paprika', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Gurke', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Zucchini', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Äpfel', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Bananen', defaultUnit: 'kg', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Zitrone', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Petersilie', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },
  { name: 'Schnittlauch', defaultUnit: 'Stk.', category: 'Obst, Gemüse & Kräuter', defaultType: 'Normal' },

  // Brot / Gebäck
  { name: 'Brötchen', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegetarisch' },
  { name: 'Toastbrot', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Vollkornbrot', defaultUnit: 'g', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Baguette', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },
  { name: 'Wraps / Fladenbrot', defaultUnit: 'Stk.', category: 'Brot / Gebäck', defaultType: 'Vegan' },

  // Milchprodukte, Käse, Eier & Co.
  { name: 'Milch', defaultUnit: 'l', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Hafermilch', defaultUnit: 'l', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegan' },
  { name: 'Butter', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Margarine', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegan' },
  { name: 'Gouda', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Reibekäse', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Feta', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Quark', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Joghurt', defaultUnit: 'g', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Sahne', defaultUnit: 'ml', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },
  { name: 'Eier', defaultUnit: 'Stk.', category: 'Milchprodukte, Käse, Eier & Co.', defaultType: 'Vegetarisch' },

  // Brotaufstriche & Co.
  { name: 'Marmelade', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegan' },
  { name: 'Honig', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Nuss-Nougat-Creme', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Frischkäse', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegetarisch' },
  { name: 'Hummus', defaultUnit: 'g', category: 'Brotaufstriche & Co.', defaultType: 'Vegan' },

  // Kaffee & Tee
  { name: 'Kaffee', defaultUnit: 'g', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Kakaopulver', defaultUnit: 'g', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Früchtetee', defaultUnit: 'Stk.', category: 'Kaffee & Tee', defaultType: 'Vegan' },
  { name: 'Pfefferminztee', defaultUnit: 'Stk.', category: 'Kaffee & Tee', defaultType: 'Vegan' },

  // Backzutaten
  { name: 'Mehl', defaultUnit: 'g', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Zucker', defaultUnit: 'g', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Backpulver', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Hefe', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },
  { name: 'Vanillezucker', defaultUnit: 'Stk.', category: 'Backzutaten', defaultType: 'Vegan' },

  // Nudeln, Reis & Co.
  { name: 'Spaghetti', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Penne', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Basmatireis', defaultUnit: 'kg', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Couscous', defaultUnit: 'g', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },
  { name: 'Rote Linsen', defaultUnit: 'g', category: 'Nudeln, Reis & Co.', defaultType: 'Vegan' },

  // Nüsse, Kerne & Trockenobst
  { name: 'Sonnenblumenkerne', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },
  { name: 'Cashewkerne', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },
  { name: 'Rosinen', defaultUnit: 'g', category: 'Nüsse, Kerne & Trockenobst', defaultType: 'Vegan' },

  // Konserven / Fertiggerichte
  { name: 'Passierte Tomaten', defaultUnit: 'ml', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Tomaten passiert', 'Passata'] },
  { name: 'Gehackte Tomaten', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Tomaten stückig', 'Stückige Tomaten', 'Dosentomaten', 'Tomaten gehackt'] },
  { name: 'Tomaten stückig', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan', aliases: ['Stückige Tomaten', 'Gehackte Tomaten'] },
  { name: 'Kidneybohnen', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Mais', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Kichererbsen', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Kokosmilch', defaultUnit: 'Dose', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },
  { name: 'Tomatenmark', defaultUnit: 'EL', category: 'Konserven / Fertiggerichte', defaultType: 'Vegan' },

  // Essig, Öl & Soßen
  { name: 'Olivenöl', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Sonnenblumenöl', defaultUnit: 'ml', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Essig', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Sojasoße', defaultUnit: 'EL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Ketchup', defaultUnit: 'ml', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },
  { name: 'Senf', defaultUnit: 'TL', category: 'Essig, Öl & Soßen', defaultType: 'Vegan' },

  // Snack & Süßwaren
  { name: 'Schokolade', defaultUnit: 'g', category: 'Snack & Süßwaren', defaultType: 'Vegetarisch' },
  { name: 'Butterkekse', defaultUnit: 'g', category: 'Snack & Süßwaren', defaultType: 'Vegetarisch' },

  // Cerialien
  { name: 'Haferflocken', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },
  { name: 'Müsli', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },
  { name: 'Cornflakes', defaultUnit: 'g', category: 'Cerialien', defaultType: 'Vegan' },

  // Gewürze
  { name: 'Salz', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Pfeffer', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Paprikapulver', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Currypulver', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Oregano', defaultUnit: 'TL', category: 'Gewürze', defaultType: 'Vegan' },
  { name: 'Gemüsebrühe', defaultUnit: 'EL', category: 'Gewürze', defaultType: 'Vegan' },

  // Drogerie
  { name: 'Spülmittel', defaultUnit: 'ml', category: 'Drogerie', defaultType: 'Normal' },
  { name: 'Küchenrolle', defaultUnit: 'Stk.', category: 'Drogerie', defaultType: 'Normal' },
  { name: 'Müllbeutel', defaultUnit: 'Stk.', category: 'Drogerie', defaultType: 'Normal' },

  // Getränke
  { name: 'Apfelsaft', defaultUnit: 'l', category: 'Getränke', defaultType: 'Vegan' },
  { name: 'Mineralwasser', defaultUnit: 'Kästen', category: 'Getränke', defaultType: 'Vegan' },
  { name: 'Apfelschorle', defaultUnit: 'Kästen', category: 'Getränke', defaultType: 'Vegan' },
]

export function useIngredientCatalog() {
  const customIngredients = useScopedFeatureStorage<CatalogIngredient[]>('ingredient-catalog', () => [])

  const catalog = computed<CatalogIngredient[]>(() => {
    const seen = new Set<string>()
    const merged: CatalogIngredient[] = []

    for (const item of [...customIngredients.value, ...BASE_INGREDIENTS]) {
      const key = item.name.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      merged.push(item)
    }

    return merged
  })

  function searchIngredients(query: string, limit = 8): CatalogIngredient[] {
    const q = query.trim()
    if (!q) {
      return catalog.value.slice(0, limit)
    }

    const qLower = q.toLowerCase()
    const fullMatches = catalog.value.filter(item =>
      matchesFuzzyQuery(q, [item.name, item.category, ...(item.aliases ?? [])]),
    )

    const tokens = q.split(/\s+/).filter(t => t.length >= 3)
    const partialMatches = tokens.length > 1
      ? catalog.value.filter(item =>
          !fullMatches.includes(item) &&
          tokens.some(token => matchesFuzzyQuery(token, [item.name, ...(item.aliases ?? [])])),
        )
      : []

    fullMatches.sort((a, b) => {
      const aName = a.name.toLowerCase()
      const bName = b.name.toLowerCase()
      const aStarts = aName.startsWith(qLower) ? 0 : (aName.includes(qLower) ? 1 : 2)
      const bStarts = bName.startsWith(qLower) ? 0 : (bName.includes(qLower) ? 1 : 2)
      if (aStarts !== bStarts) return aStarts - bStarts
      return aName.localeCompare(bName, 'de')
    })

    return [...fullMatches, ...partialMatches].slice(0, limit)
  }

  function learnIngredients(
    items: Array<{ name: string; unit: string; category: string; type: string }>,
  ) {
    const next = [...customIngredients.value]

    for (const raw of items) {
      const trimmedName = raw.name.trim()
      if (!trimmedName) continue
      const key = trimmedName.toLowerCase()

      const entry: CatalogIngredient = {
        name: trimmedName,
        defaultUnit: raw.unit || 'Stk.',
        category: raw.category || '',
        defaultType: raw.type || '',
      }

      const existingIdx = next.findIndex(item => item.name.trim().toLowerCase() === key)
      if (existingIdx >= 0) {
        next.splice(existingIdx, 1)
      }
      next.unshift(entry)
    }

    customIngredients.value = next.slice(0, 200)
  }

  return {
    catalog,
    searchIngredients,
    learnIngredients,
  }
}

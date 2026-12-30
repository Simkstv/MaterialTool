import { computed, onScopeDispose, watch } from 'vue'
import { toast } from 'vue-sonner'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useRealtimeEvents } from '@/composables/useRealtimeEvents'
import { cookbookApi } from '@/services/cookbookApi'
import { isValidRealtimeId } from '@/lib/realtimeEvents'
import {
  assertBigIntId,
  cookbookErrorMessage,
  createCookbookReadSession,
  fileToValidatedImageDataUrl,
  isValidBigIntId,
  validateRecipeImageDataUrl,
  validateRecipeWritePayload,
  type ApiRecipeCategory,
  type ApiRecipeDietForm,
  type ApiRecipeDto,
  type RecipeWritePayload,
} from '@/lib/cookbookApiModel'
import bologneseImg from '@/assets/img/recipes/bolognese.jpg'
import lagerdoenerImg from '@/assets/img/recipes/lagerdoener.jpg'
import linsencurryImg from '@/assets/img/recipes/linsencurry.jpg'

export const RECIPE_CATEGORIES = [
  'Frühstück',
  'Vorspeise',
  'Hauptgericht',
  'Beilage',
  'Dessert',
  'Snack',
] as const

export type RecipeCategory = (typeof RECIPE_CATEGORIES)[number]

export const RECIPE_DIET_FORMS = [
  'Vegan',
  'Vegetarisch',
  'Mit Fleisch',
  'Mit Fisch',
] as const

export type RecipeDietForm = (typeof RECIPE_DIET_FORMS)[number]

export const DEFAULT_RECIPE_TAGS = [
  'Laktosefrei',
  'Glutenfrei',
] as const

export interface RecipeArchiveEntry {
  id: string
  eventName: string
  dateLabel: string
  portions: number
}

export interface RecipeIngredientSummary {
  name: string
  amount: string
  category: string
  type?: string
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
  category: RecipeCategory
  dietForm: RecipeDietForm
  tags: string[]
  diet: string
  imageUrl?: string
  portions: number
  revision?: number
  ingredients: RecipeIngredientSummary[]
  steps: RecipeStepSummary[]
  usageHistory?: RecipeArchiveEntry[]
}

const pendingRecipeImageFiles = new WeakMap<RecipeOption, File>()
const pendingRecipeRemoveImage = new WeakMap<RecipeOption, boolean>()

export interface RecipeModalSavePayload {
  name: string
  category?: string
  dietForm?: string
  tags: string[]
  portions?: number
  image?: File | null
  removeImage?: boolean
  ingredients?: Array<{
    name: string
    amount: number | undefined
    unit?: string
    category?: string
    type?: string
  }>
  steps?: Array<{
    title: string
    segments: Array<
      | { id: string; type: 'text'; text: string }
      | { id: string; type: 'ingredient'; ingredientIndex: number; amount: number }
    >
  }>
}

function formatRecipeAmount(amount: number | undefined, unit: string): string {
  const num = Number.isFinite(amount) ? Number(amount) : 0
  const formatted = num % 1 === 0
    ? String(num)
    : num.toLocaleString('de-DE', { maximumFractionDigits: 2 })
  return [formatted, unit.trim()].filter(Boolean).join(' ')
}

function resolveRecipeCategory(raw?: string): RecipeCategory {
  if (raw && (RECIPE_CATEGORIES as readonly string[]).includes(raw)) {
    return raw as RecipeCategory
  }
  return 'Hauptgericht'
}

function resolveRecipeDietForm(raw?: string): RecipeDietForm {
  if (raw && (RECIPE_DIET_FORMS as readonly string[]).includes(raw)) {
    return raw as RecipeDietForm
  }
  return 'Vegetarisch'
}

export function createRecipeFromModalData(
  data: RecipeModalSavePayload,
  existing?: RecipeOption,
): RecipeOption {
  const rawIngredients = data.ingredients ?? []
  const mappedIngredients: RecipeIngredientSummary[] = rawIngredients
    .filter(item => item.name.trim().length > 0)
    .map(item => ({
      name: item.name.trim(),
      amount: formatRecipeAmount(item.amount, item.unit ?? ''),
      category: item.category?.trim() || 'Sonstiges',
      ...(item.type?.trim() ? { type: item.type.trim() } : {}),
    }))

  const mappedSteps: RecipeStepSummary[] = (data.steps ?? [])
    .map((step, stepIndex) => {
      const lines: RecipeStepSegment[][] = [[]]
      let ingredientCount = 0

      for (const seg of step.segments ?? []) {
        if (seg.type === 'ingredient') {
          const refIng = rawIngredients[seg.ingredientIndex]
          if (!refIng || !refIng.name.trim()) continue
          const chipLabel = `${formatRecipeAmount(seg.amount, refIng.unit ?? '')} ${refIng.name.trim()}`.trim()
          lines[lines.length - 1]!.push({ chip: chipLabel })
          ingredientCount += 1
        }
        else if (seg.type === 'text' && seg.text) {
          const parts = seg.text.split(/\r?\n/)
          parts.forEach((part, partIdx) => {
            if (partIdx > 0) lines.push([])
            const cleaned = part.trim()
            if (cleaned) lines[lines.length - 1]!.push({ text: cleaned })
          })
        }
      }

      const nonEmptyLines = lines.filter(line => line.length > 0)
      return {
        title: step.title?.trim() || `Schritt ${stepIndex + 1}`,
        ingredientCount,
        lines: nonEmptyLines,
      }
    })
    .filter(step => step.lines.length > 0)

  const tags = data.tags.map(tag => tag.trim()).filter(Boolean)
  const dietForm = resolveRecipeDietForm(data.dietForm ?? existing?.dietForm)
  const dietParts = [dietForm, ...tags]

  const result: RecipeOption = {
    id: existing?.id ?? `recipe-${Date.now()}`,
    name: data.name.trim(),
    category: resolveRecipeCategory(data.category),
    dietForm,
    tags,
    diet: dietParts.join(' · '),
    portions: data.portions && data.portions > 0 ? data.portions : (existing?.portions ?? 10),
    revision: existing?.revision,
    imageUrl: data.image
      ? URL.createObjectURL(data.image)
      : data.removeImage
        ? undefined
        : existing?.imageUrl,
    ingredients: mappedIngredients,
    steps: mappedSteps,
    usageHistory: existing?.usageHistory ?? [],
  }
  if (data.image) {
    pendingRecipeImageFiles.set(result, data.image)
  }
  if (data.removeImage) {
    pendingRecipeRemoveImage.set(result, true)
  }
  return result
}

// Nur für den frontendOnly-Entwicklungsmodus ohne Backend
const INITIAL_RECIPES: RecipeOption[] = [
  {
    id: 'linsencurry',
    name: 'Linsencurry',
    category: 'Hauptgericht',
    dietForm: 'Vegan',
    tags: ['Laktosefrei'],
    diet: 'Vegan · Laktosefrei',
    imageUrl: linsencurryImg,
    portions: 10,
    usageHistory: [
      { id: 'lc-1', eventName: 'Sommerlager 2026', dateLabel: 'Aug. 2026', portions: 48 },
      { id: 'lc-2', eventName: 'Pfingstlager 2026', dateLabel: 'Mai 2026', portions: 32 },
      { id: 'lc-3', eventName: 'Herbstwochenende 2025', dateLabel: 'Okt. 2025', portions: 24 },
      { id: 'lc-4', eventName: 'Sommerlager 2025', dateLabel: 'Aug. 2025', portions: 44 },
    ],
    ingredients: [
      { name: 'Rote Linsen (getrocknet)', amount: '750 g', category: 'Nudeln, Reis & Co.' },
      { name: 'Basmatireis', amount: '900 g', category: 'Nudeln, Reis & Co.' },
      { name: 'Kokosmilch (cremig, 400 ml)', amount: '3 Dosen', category: 'Konserven / Fertiggerichte' },
      { name: 'Passierte Tomaten (Passata)', amount: '1 l', category: 'Konserven / Fertiggerichte' },
      { name: 'Gemüsebrühe (angerührt)', amount: '1,2 l', category: 'Konserven / Fertiggerichte' },
      { name: 'Zwiebeln (gelb, mittelgroß)', amount: '500 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Knoblauchzehen', amount: '6 Zehen', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Ingwer (frisch)', amount: '60 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Karotten', amount: '400 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Limetten (unbehandelt)', amount: '3 Stk.', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Koriander (frisch)', amount: '1 Bund', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Rapsöl oder Kokosöl', amount: '4 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Currypulver (mild bis mittelscharf)', amount: '3 EL', category: 'Gewürze' },
      { name: 'Kurkuma & Kreuzkümmel (gemahlen)', amount: '2 TL', category: 'Gewürze' },
    ],
    steps: [
      {
        title: 'Vorbereitung',
        ingredientCount: 6,
        lines: [
          [
            { text: 'Die' },
            { chip: '500 g Zwiebeln (gelb, mittelgroß)' },
            { text: 'schälen und in feine Würfel schneiden.' },
            { chip: '6 Zehen Knoblauchzehen' },
            { text: 'sowie' },
            { chip: '60 g Ingwer (frisch)' },
            { text: 'ebenfalls schälen und sehr fein hacken oder reiben, damit sich die Aromen später gleichmäßig im Curry verteilen.' },
          ],
          [
            { text: 'Die' },
            { chip: '400 g Karotten' },
            { text: 'gründlich waschen, bei Bedarf schälen und in ca. 1 cm kleine Würfel schneiden.' },
            { chip: '750 g Rote Linsen (getrocknet)' },
            { text: 'in einem feinmaschigen Sieb unter kaltem Wasser so lange abspülen, bis das Wasser weitgehend klar bleibt.' },
            { chip: '1 Bund Koriander (frisch)' },
            { text: 'waschen, trocken schütteln und die Blätter grob abzupfen.' },
          ],
        ],
      },
      {
        title: 'Anbraten & Köcheln',
        ingredientCount: 6,
        lines: [
          [
            { text: 'In einem ausreichend großen Topf' },
            { chip: '4 EL Rapsöl oder Kokosöl' },
            { text: 'bei mittlerer Hitze erwärmen. Die vorbereiteten Zwiebeln darin ca. 5 Minuten glasig dünsten, dann Knoblauch, Ingwer und Karottenwürfel zugeben und weitere 3 Minuten anschwitzen.' },
          ],
          [
            { text: 'Nun' },
            { chip: '3 EL Currypulver (mild bis mittelscharf)' },
            { text: 'und' },
            { chip: '2 TL Kurkuma & Kreuzkümmel (gemahlen)' },
            { text: 'über das Gemüse streuen und unter ständigem Rühren ca. 1 Minute kurz anrösten, bis die Gewürze intensiv duften. Vorsicht: nicht zu heiß werden lassen, sonst werden sie bitter.' },
          ],
          [
            { text: 'Die abgespülten roten Linsen untermischen und alles mit' },
            { chip: '1,2 l Gemüsebrühe (angerührt)' },
            { text: ',' },
            { chip: '1 l Passierte Tomaten (Passata)' },
            { text: 'und' },
            { chip: '3 Dosen Kokosmilch (cremig, 400 ml)' },
            { text: 'ablöschen. Einmal kräftig aufkochen lassen, dann die Hitze reduzieren und offen 18–22 Minuten sanft köcheln lassen. Dabei regelmäßig bis auf den Topfboden umrühren, damit die Linsen nicht ansetzen.' },
          ],
        ],
      },
      {
        title: 'Reis kochen & Servieren',
        ingredientCount: 2,
        lines: [
          [
            { text: 'Parallel' },
            { chip: '900 g Basmatireis' },
            { text: 'waschen, mit der doppelten Menge leicht gesalzenem Wasser aufkochen und abgedeckt bei niedriger Hitze ca. 12–15 Minuten quellen lassen. Anschließend kurz vom Herd nehmen und mit einer Gabel auflockern.' },
          ],
          [
            { text: 'Das fertige Curry bei Bedarf mit etwas heißem Wasser oder Brühe verlängern, mit Salz und Pfeffer kräftig abschmecken und den Saft von' },
            { chip: '3 Stk. Limetten (unbehandelt)' },
            { text: 'erst kurz vor dem Servieren einrühren (einige Spalten für den Tisch zurückbehalten). In Schalen mit dem Basmatireis anrichten und mit frischem Koriander bestreuen.' },
          ],
        ],
      },
    ],
  },
  {
    id: 'lagerdoener',
    name: 'Lagerdöner',
    category: 'Hauptgericht',
    dietForm: 'Vegetarisch',
    tags: [],
    diet: 'Vegetarisch',
    imageUrl: lagerdoenerImg,
    portions: 10,
    usageHistory: [
      { id: 'ld-1', eventName: 'Sommerlager 2026', dateLabel: 'Aug. 2026', portions: 50 },
      { id: 'ld-2', eventName: 'Osterlager 2026', dateLabel: 'Apr. 2026', portions: 28 },
      { id: 'ld-3', eventName: 'Pfingstlager 2025', dateLabel: 'Jun. 2025', portions: 36 },
    ],
    ingredients: [
      { name: 'Fladenbrot (Sesam, groß)', amount: '5 Stk.', category: 'Brot / Gebäck' },
      { name: 'Sojaschnetzel (grob, getrocknet)', amount: '600 g', category: 'Konserven / Fertiggerichte' },
      { name: 'Gemüsebrühe (für die Marinade)', amount: '1,2 l', category: 'Konserven / Fertiggerichte' },
      { name: 'Salatgurke', amount: '2 Stk.', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Strauchtomaten', amount: '800 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Rotkohl (frisch)', amount: '500 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Eisbergsalat', amount: '1 Stk.', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Zwiebeln (weiß oder rot)', amount: '300 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Naturjoghurt (3,5 %)', amount: '800 g', category: 'Milchprodukte, Käse, Eier & Co.' },
      { name: 'Sojasauce', amount: '4 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Rapsöl oder Olivenöl', amount: '5 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Weißweinessig & Zitronensaft', amount: '3 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Dönergewürz (Kreuzkümmel, Paprika, Oregano)', amount: '4 EL', category: 'Gewürze' },
      { name: 'Knoblauch & Schnittlauch (für die Soße)', amount: '1 Bund', category: 'Obst, Gemüse & Kräuter' },
    ],
    steps: [
      {
        title: 'Sojaschnetzel einweichen & marinieren',
        ingredientCount: 4,
        lines: [
          [
            { text: 'Die' },
            { chip: '600 g Sojaschnetzel (grob, getrocknet)' },
            { text: 'in eine große Schüssel geben und mit heißer' },
            { chip: '1,2 l Gemüsebrühe (für die Marinade)' },
            { text: 'vollständig übergießen. Abgedeckt etwa 15 Minuten quellen lassen, bis sie weich, aber noch bissfest sind.' },
          ],
          [
            { text: 'Danach in ein Sieb abgießen und portionsweise sehr kräftig ausdrücken — je trockener die Schnetzel sind, desto knuspriger werden sie später in der Pfanne. Anschließend mit' },
            { chip: '4 EL Sojasauce' },
            { text: 'und' },
            { chip: '4 EL Dönergewürz (Kreuzkümmel, Paprika, Oregano)' },
            { text: 'sorgfältig vermischen und kurz ziehen lassen.' },
          ],
        ],
      },
      {
        title: 'Gemüse & Kräutersoße vorbereiten',
        ingredientCount: 7,
        lines: [
          [
            { text: 'Die' },
            { chip: '2 Stk. Salatgurke' },
            { text: 'und' },
            { chip: '800 g Strauchtomaten' },
            { text: 'waschen und in dünne Scheiben schneiden.' },
            { chip: '500 g Rotkohl (frisch)' },
            { text: 'sehr fein hobeln oder schneiden, mit etwas Salz und' },
            { chip: '3 EL Weißweinessig & Zitronensaft' },
            { text: 'kräftig durchkneten, damit er angenehm weich und aromatisch wird.' },
          ],
          [
            { chip: '1 Stk. Eisbergsalat' },
            { text: 'in schmale Streifen schneiden und waschen,' },
            { chip: '300 g Zwiebeln (weiß oder rot)' },
            { text: 'in feine Ringe hobeln.' },
          ],
          [
            { text: 'Für die Joghurtsoße' },
            { chip: '800 g Naturjoghurt (3,5 %)' },
            { text: 'mit' },
            { chip: '1 Bund Knoblauch & Schnittlauch (für die Soße)' },
            { text: 'glatt rühren, mit Salz, Pfeffer und einem Spritzer Zitrone abschmecken und bis zum Servieren kalt stellen.' },
          ],
        ],
      },
      {
        title: 'Anbraten & Ausgeben',
        ingredientCount: 2,
        lines: [
          [
            { text: 'In großen Pfannen oder einem Bräter' },
            { chip: '5 EL Rapsöl oder Olivenöl' },
            { text: 'stark erhitzen. Die marinierten Sojaschnetzel in nicht zu dicker Schicht ca. 8–10 Minuten goldbraun und knusprig anbraten — bei größeren Gruppen lieber in zwei Durchgängen braten, sonst ziehen sie Wasser.' },
          ],
          [
            { text: 'Die' },
            { chip: '5 Stk. Fladenbrot (Sesam, groß)' },
            { text: 'halbieren oder vierteln, kurz im Backofen oder auf dem Grill knusprig aufbacken und einschneiden. Als Buffet-Straße aufbauen, damit sich alle selbst mit Soße, Gemüse und warmen Sojaschnetzeln füllen können.' },
          ],
        ],
      },
    ],
  },
  {
    id: 'kartoffeln',
    name: 'Kartoffeln mit Kräuterquark und Leinöl',
    category: 'Hauptgericht',
    dietForm: 'Vegetarisch',
    tags: ['Glutenfrei'],
    diet: 'Vegetarisch · Glutenfrei',
    portions: 10,
    usageHistory: [
      { id: 'kk-1', eventName: 'Sippenwochenende 2026', dateLabel: 'Jun. 2026', portions: 18 },
      { id: 'kk-2', eventName: 'Sommerlager 2025', dateLabel: 'Aug. 2025', portions: 44 },
    ],
    ingredients: [
      { name: 'Kartoffeln (vorwiegend festkochend)', amount: '3 kg', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Speisequark (Magerstufe)', amount: '1,2 kg', category: 'Milchprodukte, Käse, Eier & Co.' },
      { name: 'Schmand oder Crème fraîche', amount: '400 g', category: 'Milchprodukte, Käse, Eier & Co.' },
      { name: 'Milch (oder Sprudelwasser zum Glattrühren)', amount: '200 ml', category: 'Milchprodukte, Käse, Eier & Co.' },
      { name: 'Leinöl (kaltgepresst, zum Beträufeln)', amount: '100 ml', category: 'Essig, Öl & Soßen' },
      { name: 'Frühlingszwiebeln', amount: '1 Bund', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Schnittlauch & Petersilie (gemischt)', amount: '2 Bund', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Radieschen (als frische Beilage)', amount: '2 Bund', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Zitronensaft', amount: '2 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Salz, Pfeffer & Kümmel (optional)', amount: '3 TL', category: 'Gewürze' },
    ],
    steps: [
      {
        title: 'Kartoffeln vorbereiten & garen',
        ingredientCount: 2,
        lines: [
          [
            { text: 'Die' },
            { chip: '3 kg Kartoffeln (vorwiegend festkochend)' },
            { text: 'gründlich abbürsten und nach Größe sortieren — sehr große Knollen halbieren, damit alle gleichzeitig gar sind. Mit kaltem Wasser bedeckt in einen großen Topf geben und mit' },
            { chip: '3 TL Salz, Pfeffer & Kümmel (optional)' },
            { text: 'würzen.' },
          ],
          [
            { text: 'Aufkochen und bei mittlerer Hitze je nach Größe etwa 20–25 Minuten gar kochen. Mit einem kleinen Messer anstechen: Rutscht die Kartoffel leicht von der Klinge, abgießen und noch 2 Minuten im offenen Topf ausdampfen lassen.' },
          ],
        ],
      },
      {
        title: 'Kräuterquark anrühren',
        ingredientCount: 6,
        lines: [
          [
            { text: 'Während die Kartoffeln kochen,' },
            { chip: '1,2 kg Speisequark (Magerstufe)' },
            { text: ',' },
            { chip: '400 g Schmand oder Crème fraîche' },
            { text: 'und' },
            { chip: '200 ml Milch (oder Sprudelwasser zum Glattrühren)' },
            { text: 'in einer großen Schüssel cremig aufschlagen. Die Konsistenz sollte streichfähig, aber nicht zu flüssig sein.' },
          ],
          [
            { chip: '1 Bund Frühlingszwiebeln' },
            { text: 'und' },
            { chip: '2 Bund Schnittlauch & Petersilie (gemischt)' },
            { text: 'waschen, trocken tupfen und fein schneiden. Zusammen mit' },
            { chip: '2 EL Zitronensaft' },
            { text: 'unter den Quark rühren und kräftig mit Salz und frisch gemahlenem Pfeffer abschmecken.' },
          ],
        ],
      },
      {
        title: 'Anrichten',
        ingredientCount: 2,
        lines: [
          [
            { text: 'Die' },
            { chip: '2 Bund Radieschen (als frische Beilage)' },
            { text: 'putzen, vierteln oder in Scheiben schneiden und separat in einer Schale servieren. Die dampfenden Pellkartoffeln mit dem Kräuterquark auf den Tisch stellen und nach Geschmack mit' },
            { chip: '100 ml Leinöl (kaltgepresst, zum Beträufeln)' },
            { text: 'beträufeln.' },
          ],
        ],
      },
    ],
  },
  {
    id: 'bolognese',
    name: 'Bolognese',
    category: 'Hauptgericht',
    dietForm: 'Vegetarisch',
    tags: [],
    diet: 'Vegetarisch',
    imageUrl: bologneseImg,
    portions: 10,
    usageHistory: [
      { id: 'bo-1', eventName: 'Osterlager 2026', dateLabel: 'Apr. 2026', portions: 30 },
    ],
    ingredients: [
      { name: 'Spaghetti', amount: '1,2 kg', category: 'Nudeln, Reis & Co.' },
      { name: 'Braune oder rote Linsen (getrocknet)', amount: '350 g', category: 'Nudeln, Reis & Co.' },
      { name: 'Gehackte Tomaten (stückig)', amount: '4 Dosen', category: 'Konserven / Fertiggerichte' },
      { name: 'Passierte Tomaten', amount: '1 l', category: 'Konserven / Fertiggerichte' },
      { name: 'Tomatenmark (dreifach konzentriert)', amount: '4 EL', category: 'Konserven / Fertiggerichte' },
      { name: 'Gemüsebrühe', amount: '600 ml', category: 'Konserven / Fertiggerichte' },
      { name: 'Karotten', amount: '400 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Staudensellerie', amount: '250 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Zwiebeln', amount: '400 g', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Knoblauchzehen', amount: '5 Zehen', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Olivenöl', amount: '5 EL', category: 'Essig, Öl & Soßen' },
      { name: 'Parmesan (frisch gerieben, extra zum Servieren)', amount: '250 g', category: 'Milchprodukte, Käse, Eier & Co.' },
      { name: 'Basilikum (frisch)', amount: '1 Bund', category: 'Obst, Gemüse & Kräuter' },
      { name: 'Italienische Kräuter (Oregano, Thymian, Rosmarin)', amount: '3 EL', category: 'Gewürze' },
    ],
    steps: [
      {
        title: 'Soffritto schneiden & Linsen waschen',
        ingredientCount: 5,
        lines: [
          [
            { text: 'Die' },
            { chip: '400 g Zwiebeln' },
            { text: ',' },
            { chip: '400 g Karotten' },
            { text: 'und' },
            { chip: '250 g Staudensellerie' },
            { text: 'putzen und in möglichst feine, gleichmäßige Würfel schneiden — so entsteht die klassische, herzhafte Basis der Soße.' },
            { chip: '5 Zehen Knoblauchzehen' },
            { text: 'ebenfalls fein hacken.' },
          ],
          [
            { text: 'Die' },
            { chip: '350 g Braune oder rote Linsen (getrocknet)' },
            { text: 'in einem Sieb gründlich abspülen und abtropfen lassen.' },
          ],
        ],
      },
      {
        title: 'Soße schmoren',
        ingredientCount: 6,
        lines: [
          [
            { chip: '5 EL Olivenöl' },
            { text: 'in einem großen, schweren Topf erhitzen. Zwiebeln, Karotten und Sellerie darin ca. 8 Minuten bei mittlerer Hitze weich und leicht süßlich dünsten. Knoblauch und' },
            { chip: '4 EL Tomatenmark (dreifach konzentriert)' },
            { text: 'einrühren und weitere 2 Minuten kräftig anrösten, damit die Säure des Marks verfliegt.' },
          ],
          [
            { text: 'Die Linsen dazugeben und mit' },
            { chip: '600 ml Gemüsebrühe' },
            { text: ',' },
            { chip: '4 Dosen Gehackte Tomaten (stückig)' },
            { text: 'und' },
            { chip: '1 l Passierte Tomaten' },
            { text: 'auffüllen.' },
            { chip: '3 EL Italienische Kräuter (Oregano, Thymian, Rosmarin)' },
            { text: 'sowie eine Prise Zucker gegen die Tomatensäure unterrühren.' },
          ],
          [
            { text: 'Die Soße zugedeckt bei schwacher Hitze mindestens 25–30 Minuten sanft köcheln lassen — je länger sie zieht, desto runder schmeckt sie. Gelegentlich umrühren und gegen Ende offen etwas einkochen lassen, bis eine sämige Bolognese entsteht.' },
          ],
        ],
      },
      {
        title: 'Nudeln kochen & Anrichten',
        ingredientCount: 3,
        lines: [
          [
            { text: 'Reichlich Salzwasser (ca. 10 g Salz pro Liter) in einem zweiten großen Topf aufkochen und die' },
            { chip: '1,2 kg Spaghetti' },
            { text: 'darin al dente garen. Vor dem Abgießen eine Kelle Nudelwasser abschöpfen und bei Bedarf unter die Soße rühren, damit sie noch besser an der Pasta haftet.' },
          ],
          [
            { text: 'Die Spaghetti direkt auf Teller oder in Schalen geben, großzügig mit der heißen Linsen-Bolognese bedecken und mit' },
            { chip: '250 g Parmesan (frisch gerieben, extra zum Servieren)' },
            { text: 'sowie gezupftem' },
            { chip: '1 Bund Basilikum (frisch)' },
            { text: 'garnieren. Tipp für Gruppen: Parmesan getrennt bereitstellen, damit sich vegane Teilnehmende unkompliziert bedienen können.' },
          ],
        ],
      },
    ],
  },
]

function mapApiRecipeToOption(dto: ApiRecipeDto, existingUsage?: RecipeArchiveEntry[]): RecipeOption {
  const tags = dto.tags.map(tag => tag.trim()).filter(Boolean)
  const dietParts = [dto.dietForm, ...tags]
  return {
    id: dto.id,
    name: dto.name,
    category: dto.category,
    dietForm: dto.dietForm,
    tags,
    diet: dietParts.join(' · '),
    imageUrl: dto.imageDataUrl ?? undefined,
    portions: dto.portions,
    revision: dto.revision,
    ingredients: dto.ingredients.map(ing => ({
      name: ing.name,
      amount: ing.amount,
      category: ing.category,
      ...(ing.type ? { type: ing.type } : {}),
    })),
    steps: dto.steps.map(step => ({
      title: step.title,
      ingredientCount: step.ingredientCount,
      lines: step.lines.map(line => line.map(seg => (
        seg.chip ? { chip: seg.chip } : { text: seg.text ?? '' }
      ))),
    })),
    usageHistory: existingUsage ?? [],
  }
}

async function buildRecipeWritePayload(recipe: RecipeOption, existing?: RecipeOption): Promise<RecipeWritePayload> {
  const pendingFile = pendingRecipeImageFiles.get(recipe)
  const removeImage = pendingRecipeRemoveImage.get(recipe) === true
    || (!recipe.imageUrl && Boolean(existing?.imageUrl))

  let imageDataUrl: string | null = null
  if (pendingFile) {
    imageDataUrl = await fileToValidatedImageDataUrl(pendingFile)
  }
  else if (recipe.imageUrl && recipe.imageUrl.startsWith('data:')) {
    const check = validateRecipeImageDataUrl(recipe.imageUrl)
    if (!check.valid) {
      throw new Error(check.error ?? 'Ungültiges Rezeptbild.')
    }
    imageDataUrl = check.value
  }

  const payload: RecipeWritePayload = {
    name: recipe.name.trim(),
    category: recipe.category as ApiRecipeCategory,
    dietForm: recipe.dietForm as ApiRecipeDietForm,
    tags: recipe.tags.map(tag => tag.trim()).filter(Boolean),
    portions: recipe.portions > 0 ? Math.round(recipe.portions) : 10,
    imageDataUrl,
    ...(existing ? { revision: existing.revision, removeImage } : {}),
    ingredients: recipe.ingredients.map(ing => ({
      name: ing.name.trim(),
      amount: ing.amount.trim(),
      category: ing.category.trim() || 'Sonstiges',
      type: ing.type?.trim() || null,
    })),
    steps: recipe.steps.map(step => ({
      title: step.title.trim() || 'Schritt',
      ingredientCount: step.ingredientCount,
      lines: step.lines.map(line => line
        .filter(seg => Boolean(seg.chip) || Boolean(seg.text))
        .map(seg => (seg.chip ? { chip: seg.chip.trim() } : { text: seg.text ?? '' })),
      ).filter(line => line.length > 0),
    })),
  }

  if (!validateRecipeWritePayload(payload, Boolean(existing))) {
    throw new Error('Bitte prüfe die Rezeptdaten vor dem Speichern.')
  }
  return payload
}

export function useRecipes() {
  const { user, activeOrganization, frontendOnly } = useCurrentUser()
  const sharedRecipes = useScopedFeatureState<RecipeOption[]>(
    'recipes',
    () => (frontendOnly ? structuredClone(INITIAL_RECIPES) : []),
  )
  const customRecipeTags = useScopedFeatureState<string[]>('recipe-tags', () => [])
  const recipesStatus = useScopedFeatureState<'idle' | 'loading' | 'ready' | 'error'>(
    'recipes-status',
    () => (frontendOnly ? 'ready' : 'idle'),
  )
  const recipesError = useScopedFeatureState<string>('recipes-error', () => '')
  const recipesBusy = useScopedFeatureState<boolean>('recipes-busy', () => false)
  const loadedOrgId = useScopedFeatureState<string | null>('recipes-loaded-org', () => null)

  const getContext = () => {
    const userId = user.value.id
    const organizationId = activeOrganization.value?.id
    if (!userId || !organizationId || !isValidBigIntId(organizationId)) return null
    return { userId, organizationId }
  }

  const readSession = createCookbookReadSession(
    getContext,
    (organizationId, signal) => cookbookApi.getRecipes(organizationId, signal),
    (state) => {
      recipesStatus.value = state.status
      recipesError.value = state.error
      if (state.status === 'ready' && state.data) {
        const previousUsage = new Map(sharedRecipes.value.map(r => [r.id, r.usageHistory ?? []]))
        sharedRecipes.value = state.data.recipes.map(dto =>
          mapApiRecipeToOption(dto, previousUsage.get(dto.id)),
        )
        loadedOrgId.value = state.data.organizationId
      }
      else if (state.status === 'error') {
        sharedRecipes.value = []
      }
    },
  )

  async function loadRecipes(force = false) {
    if (frontendOnly) {
      recipesStatus.value = 'ready'
      return
    }
    const ctx = getContext()
    if (!ctx) {
      readSession.invalidate()
      sharedRecipes.value = []
      loadedOrgId.value = null
      return
    }
    if (!force && loadedOrgId.value === ctx.organizationId && recipesStatus.value === 'ready') {
      return
    }
    await readSession.load({ silent: force && recipesStatus.value === 'ready' })
  }

  const realtimeTarget = computed(() => {
    if (frontendOnly) return null
    const ctx = getContext()
    if (!ctx || !isValidRealtimeId(ctx.organizationId)) return null
    return { organizationId: ctx.organizationId }
  })

  if (!frontendOnly && import.meta.client) {
    useRealtimeEvents({
      target: realtimeTarget,
      onEvent(event) {
        if (event.type === 'cookbook.recipe.changed') {
          void loadRecipes(true)
        }
      },
      onReconnect() {
        if (getContext()) {
          void loadRecipes(true)
        }
      },
    })
  }

  async function refreshUsage(recipeId: string): Promise<RecipeArchiveEntry[]> {
    if (frontendOnly) {
      return findRecipe(recipeId)?.usageHistory ?? []
    }
    const ctx = getContext()
    if (!ctx || !isValidBigIntId(recipeId)) return []
    try {
      const response = await cookbookApi.getRecipeUsage(ctx.organizationId, recipeId)
      const entries: RecipeArchiveEntry[] = response.entries.map(e => ({
        id: e.id,
        eventName: e.eventName,
        dateLabel: e.dateLabel,
        portions: e.portions,
      }))
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === recipeId ? { ...recipe, usageHistory: entries } : recipe,
      )
      return entries
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return []
    }
  }

  if (!frontendOnly && import.meta.client) {
    watch(
      () => [user.value.id, activeOrganization.value?.id] as const,
      ([, orgId]) => {
        if (orgId) {
          void loadRecipes()
        }
        else {
          readSession.invalidate()
          sharedRecipes.value = []
          loadedOrgId.value = null
        }
      },
      { immediate: true },
    )
    onScopeDispose(() => readSession.invalidate())
  }

  const availableTags = computed(() => {
    const tagSet = new Set<string>([...DEFAULT_RECIPE_TAGS, ...customRecipeTags.value])
    for (const recipe of sharedRecipes.value) {
      for (const tag of recipe.tags) {
        if (tag.trim()) tagSet.add(tag.trim())
      }
    }
    return Array.from(tagSet)
  })

  function registerTag(tag: string) {
    const trimmed = tag.trim()
    if (!trimmed || customRecipeTags.value.includes(trimmed)) return
    customRecipeTags.value = [...customRecipeTags.value, trimmed]
  }

  async function addRecipe(recipe: RecipeOption): Promise<{ ok: boolean; error?: string; recipe?: RecipeOption }> {
    if (frontendOnly) {
      sharedRecipes.value = [recipe, ...sharedRecipes.value]
      return { ok: true, recipe }
    }
    const ctx = getContext()
    if (!ctx) {
      const errorMessage = 'Keine aktive Organisation ausgewählt.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      const payload = await buildRecipeWritePayload(recipe)
      const created = await cookbookApi.createRecipe(ctx.organizationId, payload)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      const mapped = mapApiRecipeToOption(created, [])
      sharedRecipes.value = [mapped, ...sharedRecipes.value.filter(r => r.id !== mapped.id)]
      recipesStatus.value = 'ready'
      return { ok: true, recipe: mapped }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  async function updateRecipe(id: string, updated: RecipeOption): Promise<{ ok: boolean; error?: string; recipe?: RecipeOption }> {
    if (frontendOnly) {
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === id ? updated : recipe,
      )
      return { ok: true, recipe: updated }
    }
    const ctx = getContext()
    const existing = findRecipe(id)
    if (!ctx || !existing || !existing.revision) {
      const errorMessage = 'Das Rezept konnte nicht aktualisiert werden. Lade die Liste neu.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      assertBigIntId(id, 'Rezept-ID')
      const payload = await buildRecipeWritePayload(updated, existing)
      const saved = await cookbookApi.updateRecipe(ctx.organizationId, id, payload)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      const mapped = mapApiRecipeToOption(saved, existing.usageHistory)
      sharedRecipes.value = sharedRecipes.value.map(recipe =>
        recipe.id === id ? mapped : recipe,
      )
      return { ok: true, recipe: mapped }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
        const status = (error as { statusCode?: number; status?: number } | null)?.statusCode
          ?? (error as { status?: number } | null)?.status
        if (status === 409) {
          await loadRecipes(true)
        }
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  async function deleteRecipe(id: string): Promise<{ ok: boolean; error?: string }> {
    if (frontendOnly) {
      sharedRecipes.value = sharedRecipes.value.filter(recipe => recipe.id !== id)
      return { ok: true }
    }
    const ctx = getContext()
    const existing = findRecipe(id)
    if (!ctx || !existing || !existing.revision) {
      const errorMessage = 'Das Rezept konnte nicht gelöscht werden. Lade die Liste neu.'
      recipesError.value = errorMessage
      toast.error(errorMessage)
      return { ok: false, error: errorMessage }
    }
    recipesBusy.value = true
    recipesError.value = ''
    try {
      assertBigIntId(id, 'Rezept-ID')
      await cookbookApi.archiveRecipe(ctx.organizationId, id, existing.revision!)
      if (activeOrganization.value?.id !== ctx.organizationId) {
        return { ok: false, error: 'Die aktive Organisation wurde gewechselt.' }
      }
      sharedRecipes.value = sharedRecipes.value.filter(recipe => recipe.id !== id)
      return { ok: true }
    }
    catch (error) {
      const errorMessage = cookbookErrorMessage(error)
      if (activeOrganization.value?.id === ctx.organizationId) {
        recipesError.value = errorMessage
        toast.error(errorMessage)
        await loadRecipes(true)
      }
      return { ok: false, error: errorMessage }
    }
    finally {
      recipesBusy.value = false
    }
  }

  function findRecipe(id?: string): RecipeOption | null {
    if (!id) return null
    return sharedRecipes.value.find(recipe => recipe.id === id) ?? null
  }

  return {
    recipes: sharedRecipes,
    recipesStatus,
    recipesError,
    recipesBusy,
    availableTags,
    registerTag,
    loadRecipes,
    refreshUsage,
    addRecipe,
    updateRecipe,
    deleteRecipe,
    findRecipe,
  }
}

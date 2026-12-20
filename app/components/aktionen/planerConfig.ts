import type { Component } from 'vue'
import { ref } from 'vue'
import { Flag, Rocket, Utensils } from '@lucide/vue'
import { getProfileAvatar } from '@/lib/profileImages'
import bologneseImg from '@/assets/img/recipes/bolognese.jpg'
import lagerdoenerImg from '@/assets/img/recipes/lagerdoener.jpg'
import linsencurryImg from '@/assets/img/recipes/linsencurry.jpg'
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
  dayStartMinutes: 0,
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
    diet: 'Vegetarisch · Laktosefrei · Vegan',
    imageUrl: linsencurryImg,
    portions: 10,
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
    diet: 'Vegetarisch',
    imageUrl: lagerdoenerImg,
    portions: 10,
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
    diet: 'Vegetarisch · Glutenfrei',
    portions: 10,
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
    diet: 'Vegetarisch',
    imageUrl: bologneseImg,
    portions: 10,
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

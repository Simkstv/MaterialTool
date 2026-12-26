import {
  Blocks,
  Hammer,
  SoapDispenserDroplet,
  Tent,
  Utensils,
} from '@lucide/vue'
import type { MaterialCategory, MaterialLogEntry, MaterialStatus } from './materialConfig'

export interface MaterialGroupCategoryMeta {
  key: MaterialCategory
  label: string
  heading: string
  icon: typeof Tent
}

export const MATERIAL_GROUP_CATEGORIES: MaterialGroupCategoryMeta[] = [
  { key: 'zelt', label: 'Zelte', heading: 'ZELTE', icon: Tent },
  { key: 'tools', label: 'Werkzeuge & Technik', heading: 'WERKZEUGE & TECHNIK', icon: Hammer },
  { key: 'kueche', label: 'Küche', heading: 'KÜCHE', icon: Utensils },
  { key: 'hygiene', label: 'Hygiene', heading: 'HYGIENE', icon: SoapDispenserDroplet },
  { key: 'sonstiges', label: 'Sonstiges', heading: 'SONSTIGES', icon: Blocks },
]

export function getGroupCategoryMeta(key: MaterialCategory): MaterialGroupCategoryMeta {
  return MATERIAL_GROUP_CATEGORIES.find(c => c.key === key) ?? MATERIAL_GROUP_CATEGORIES[4]!
}

export interface MaterialGroupCatalogItem {
  id: string
  name: string
  materialType?: string
  inventoryNumber?: string
  isPool?: boolean
  category: MaterialCategory
  location: string
  status: MaterialStatus
  stockCount: number
  unit: string
}

export interface MaterialGroupItem {
  id: string
  catalogId?: string
  name: string
  amount: number
  status?: MaterialStatus
}

export interface MaterialGroupBooking {
  id: string
  dateRange: string
  /** ISO-Zeitstempel für chronologische Einordnung im Logbuch */
  timestamp?: string
  actionName: string
  isPast?: boolean
  returnNote?: string
}

export interface MaterialGroup {
  id: string
  name: string
  category: MaterialCategory
  isLocked?: boolean
  lockReason?: string
  notesHtml: string
  logEntries?: MaterialLogEntry[]
  bookings: MaterialGroupBooking[]
  items: MaterialGroupItem[]
}

export interface MaterialGroupStatusSummary {
  primaryStatus: MaterialStatus
  issueCount: number
  issueSeverity: 'defect' | 'warning' | null
  filledItemsCount: number
}

const DEFECT_STATUSES: MaterialStatus[] = ['Defekt', 'Beschädigt', 'Leer']
const WARNING_STATUSES: MaterialStatus[] = ['In Reparatur', 'Überprüfen', 'Verbraucht']

export function computeGroupStatusSummary(group: MaterialGroup): MaterialGroupStatusSummary {
  const filledItems = group.items.filter(item => item.name.trim().length > 0)
  let defectCount = 0
  let warningCount = 0
  let hasOutOfStock = false

  for (const item of filledItems) {
    if (!item.status) continue
    if (DEFECT_STATUSES.includes(item.status)) {
      defectCount += 1
    }
    else if (WARNING_STATUSES.includes(item.status)) {
      warningCount += 1
    }
    else if (item.status === 'Außer Haus') {
      hasOutOfStock = true
    }
  }

  const issueCount = defectCount + warningCount
  const issueSeverity: 'defect' | 'warning' | null = defectCount > 0
    ? 'defect'
    : warningCount > 0
      ? 'warning'
      : null

  return {
    primaryStatus: hasOutOfStock ? 'Außer Haus' : 'Im Lager',
    issueCount,
    issueSeverity,
    filledItemsCount: filledItems.length,
  }
}

export function createEmptyGroupItem(): MaterialGroupItem {
  return {
    id: `grp-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    amount: 1,
  }
}

export function generateInventoryNumber(
  materialType: string,
  existingNumbers: string[],
): string {
  const prefix = materialType
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 4) || 'MAT'
  const existing = new Set(existingNumbers.map(n => n.toUpperCase()))

  let index = 1
  while (index < 10000) {
    const candidate = `DB-${prefix}-${String(index).padStart(3, '0')}`
    if (!existing.has(candidate)) {
      return candidate
    }
    index += 1
  }
  return `DB-${prefix}-${Date.now().toString().slice(-4)}`
}

// TODO(backend): Materialkatalog über API laden (`GET /api/organizations/{id}/materials`)
export const INITIAL_MATERIAL_CATALOG: MaterialGroupCatalogItem[] = [
  { id: 'kothenblatt-1', name: 'Kothenblatt 1', materialType: 'Kothenblatt', inventoryNumber: 'DB-KOTH-001', category: 'zelt', location: 'Materialkeller / vorne', status: 'Im Lager', stockCount: 4, unit: 'Stk.' },
  { id: 'kothenblatt-2', name: 'Kothenblatt 2', materialType: 'Kothenblatt', inventoryNumber: 'DB-KOTH-002', category: 'zelt', location: 'Materialkeller / vorne', status: 'Beschädigt', stockCount: 1, unit: 'Stk.' },
  { id: 'kothenkreuz', name: 'Kothenkreuz', materialType: 'Kothenkreuz', inventoryNumber: 'DB-KRZ-001', category: 'zelt', location: 'Materialkeller / Stangenlager', status: 'Im Lager', stockCount: 6, unit: 'Stk.' },
  { id: 'jurtenbahn', name: 'Jurtenbahn (Seitenwand)', materialType: 'Jurtenbahn', inventoryNumber: 'DB-JURT-001', category: 'zelt', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 8, unit: 'Stk.' },
  { id: 'jurtendach', name: 'Jurtendach', materialType: 'Jurtendach', inventoryNumber: 'DB-JDAC-001', category: 'zelt', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 2, unit: 'Stk.' },
  { id: 'jurtenstangen', name: 'Jurtenstangen', materialType: 'Jurtenstangen', inventoryNumber: 'DB-JSTA-001', category: 'zelt', location: 'Materialkeller / Stangenlager', status: 'Außer Haus', stockCount: 12, unit: 'Stk.' },
  { id: 'heringe-stahl', name: 'Heringe (Stahl)', materialType: 'Heringe (Stahl)', inventoryNumber: 'DB-HERI-001', isPool: true, category: 'zelt', location: 'Materialkeller / vorne', status: 'Im Lager', stockCount: 40, unit: 'Stk.' },
  { id: 'heringe-holz', name: 'Heringe (Holz)', materialType: 'Heringe (Holz)', inventoryNumber: 'DB-HERH-001', isPool: true, category: 'zelt', location: 'Materialkeller / vorne', status: 'Überprüfen', stockCount: 16, unit: 'Stk.' },
  { id: 'seil-sisal', name: 'Seile (10m) — Sisal', materialType: 'Seil (10m) — Sisal', inventoryNumber: 'DB-SEIL-001', isPool: true, category: 'zelt', location: 'Materialkeller / vorne', status: 'Im Lager', stockCount: 18, unit: 'Stk.' },
  { id: 'abspannseil', name: 'Abspannseil Kothe', materialType: 'Abspannseil Kothe', inventoryNumber: 'DB-ABSP-001', category: 'zelt', location: 'Materialkeller / vorne', status: 'Defekt', stockCount: 2, unit: 'Stk.' },
  { id: 'sudanplane', name: 'Sudanplane', materialType: 'Sudanplane', inventoryNumber: 'DB-SUDA-001', category: 'zelt', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 2, unit: 'Stk.' },
  { id: 'sg20-stangen', name: 'SG 20 Stangensatz', materialType: 'SG 20 Stangensatz', inventoryNumber: 'DB-SG20-001', category: 'zelt', location: 'Materialkeller / Stangenlager', status: 'Im Lager', stockCount: 1, unit: 'Set' },
  { id: 'gummihammer', name: 'Gummihammer', materialType: 'Gummihammer', inventoryNumber: 'DB-GHAM-001', isPool: true, category: 'tools', location: 'Materialkeller / vorne', status: 'Im Lager', stockCount: 5, unit: 'Stk.' },
  { id: 'latthammer', name: 'Latthammer', materialType: 'Latthammer', inventoryNumber: 'DB-LHAM-001', isPool: true, category: 'tools', location: 'Gruppenraum', status: 'In Reparatur', stockCount: 1, unit: 'Stk.' },
  { id: 'akkuschrauber', name: 'Akkuschrauber 18V', materialType: 'Akkuschrauber 18V', inventoryNumber: 'DB-AKKU-001', category: 'tools', location: 'Gruppenraum', status: 'Im Lager', stockCount: 2, unit: 'Stk.' },
  { id: 'kabeltrommel', name: 'Kabeltrommel (25m)', materialType: 'Kabeltrommel (25m)', inventoryNumber: 'DB-KABE-001', isPool: true, category: 'tools', location: 'Materialkeller / vorne', status: 'Im Lager', stockCount: 3, unit: 'Stk.' },
  { id: 'topf-set', name: 'Großes Topf-Set', materialType: 'Großes Topf-Set', inventoryNumber: 'DB-TOPF-001', category: 'kueche', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 2, unit: 'Set' },
  { id: 'gaskocher', name: 'Gaskocher (2-flammig)', materialType: 'Gaskocher (2-flammig)', inventoryNumber: 'DB-GASK-001', category: 'kueche', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 3, unit: 'Stk.' },
  { id: 'gasflasche', name: 'Gasflasche 11kg', materialType: 'Gasflasche 11kg', inventoryNumber: 'DB-GASF-001', isPool: true, category: 'kueche', location: 'Materialkeller / hinten', status: 'Leer', stockCount: 1, unit: 'Stk.' },
  { id: 'kuechenbesteck', name: 'Kochbesteck-Rolle', materialType: 'Kochbesteck-Rolle', inventoryNumber: 'DB-KOCH-001', category: 'kueche', location: 'Materialkeller / hinten', status: 'Im Lager', stockCount: 2, unit: 'Set' },
  { id: 'erste-hilfe', name: 'Erste-Hilfe-Set', materialType: 'Erste-Hilfe-Set', inventoryNumber: 'DB-EHIL-001', category: 'hygiene', location: 'Gruppenraum', status: 'Überprüfen', stockCount: 2, unit: 'Stk.' },
  { id: 'flatterband', name: 'Flatterband rot', materialType: 'Flatterband rot', inventoryNumber: 'DB-FLAT-001', isPool: true, category: 'sonstiges', location: 'Gruppenraum', status: 'Im Lager', stockCount: 6, unit: 'Roll.' },
]

export interface MaterialSetPresetItem {
  id: string
  name: string
  amount: number
  isPool?: boolean
}

export interface MaterialSetPreset {
  id: string
  name: string
  category: MaterialCategory
  items: MaterialSetPresetItem[]
}

// TODO(backend): Set-Vorlagen über API laden (`GET /api/material-presets`)
export const INITIAL_MATERIAL_PRESETS: MaterialSetPreset[] = [
  {
    id: 'preset-kothe',
    name: 'Kothe',
    category: 'zelt',
    items: [
      { id: 'pk-blatt', name: 'Kothenblatt', amount: 4 },
      { id: 'pk-kreuz', name: 'Kothenkreuz', amount: 1 },
      { id: 'pk-seil', name: 'Abspannseil Kothe', amount: 2 },
      { id: 'pk-heringe', name: 'Heringe (Stahl)', amount: 12, isPool: true },
    ],
  },
  {
    id: 'preset-jurte',
    name: 'Jurte',
    category: 'zelt',
    items: [
      { id: 'pj-dach', name: 'Jurtendach', amount: 1 },
      { id: 'pj-bahn', name: 'Jurtenbahn (Seitenwand)', amount: 6 },
      { id: 'pj-stangen', name: 'Jurtenstangen', amount: 12 },
      { id: 'pj-heringe', name: 'Heringe (Stahl)', amount: 24, isPool: true },
    ],
  },
  {
    id: 'preset-sudan',
    name: 'Sudan',
    category: 'zelt',
    items: [
      { id: 'ps-plane', name: 'Sudanplane', amount: 1 },
      { id: 'ps-seil', name: 'Seile (10m) — Sisal', amount: 4, isPool: true },
      { id: 'ps-abspann', name: 'Abspannseil', amount: 2 },
      { id: 'ps-heringe', name: 'Heringe (Holz)', amount: 10, isPool: true },
    ],
  },
  {
    id: 'preset-kueche',
    name: 'Küchen-Kiste',
    category: 'kueche',
    items: [
      { id: 'pkk-topf', name: 'Großes Topf-Set', amount: 1 },
      { id: 'pkk-kocher', name: 'Gaskocher (2-flammig)', amount: 1 },
      { id: 'pkk-besteck', name: 'Kochbesteck-Rolle', amount: 1 },
    ],
  },
]

// TODO(backend): Materialgruppen über API laden & live speichern
export const INITIAL_MATERIAL_GROUPS: MaterialGroup[] = [
  {
    id: 'kothe-1',
    name: 'Kothe 1',
    category: 'zelt',
    notesHtml: '',
    logEntries: [
      {
        id: 'grp-log-k1-1',
        type: 'damage',
        date: '19. Okt.',
        timestamp: '2026-10-19T14:30:00.000Z',
        title: 'Status: Defekt',
        text: 'Abspannseil gerissen – muss vor dem Pfingstlager getauscht werden.',
        author: 'Hannah',
        sourceLabel: 'Abspannseil Kothe',
        sourceId: 'abspannseil',
        readonly: true,
        pinned: true,
      },
      {
        id: 'grp-log-k1-2',
        type: 'note',
        date: '18. Okt.',
        timestamp: '2026-10-18T18:10:00.000Z',
        title: 'Notiz',
        text: 'Beim letzten Lager trocken eingepackt.',
        author: 'Benjamin',
      },
      {
        id: 'grp-log-k1-3',
        type: 'damage',
        date: '07. Sep.',
        timestamp: '2026-09-07T09:45:00.000Z',
        title: 'Status: Beschädigt',
        text: 'Kleines Loch an der unteren Öse vermerkt.',
        author: 'Hannah',
        sourceLabel: 'Kothenblatt 2',
        sourceId: 'kothenblatt-2',
        readonly: true,
      },
    ],
    bookings: [
      { id: 'b-1', dateRange: '22.–25. Mai', actionName: 'Pfingstlager' },
      { id: 'b-2', dateRange: '12.–14. Jun.', actionName: 'Sommerwochenende' },
      { id: 'b-3', dateRange: '03.–10. Aug.', actionName: 'Zeltlager Allgäu' },
      { id: 'b-p1', dateRange: '16.–18. Okt. 2026', timestamp: '2026-10-18T16:00:00.000Z', actionName: 'Herbstlager', isPast: true, returnNote: 'Abspannseil gerissen, trocken eingepackt' },
      { id: 'b-p2', dateRange: '04.–06. Sep. 2026', timestamp: '2026-09-06T17:00:00.000Z', actionName: 'Stufenwochenende', isPast: true, returnNote: 'Vollständig zurück' },
    ],
    items: [
      { id: 'k1-1', catalogId: 'kothenblatt-1', name: 'Kothenblatt 1', amount: 4, status: 'Im Lager' },
      { id: 'k1-2', catalogId: 'kothenkreuz', name: 'Kothenkreuz', amount: 1, status: 'Im Lager' },
      { id: 'k1-3', catalogId: 'heringe-stahl', name: 'Heringe (Stahl)', amount: 12, status: 'Im Lager' },
      { id: 'k1-4', catalogId: 'abspannseil', name: 'Abspannseil Kothe', amount: 2, status: 'Defekt' },
      { id: 'k1-5', catalogId: 'kothenblatt-2', name: 'Kothenblatt 2', amount: 1, status: 'Beschädigt' },
      { id: 'k1-6', catalogId: 'gummihammer', name: 'Gummihammer', amount: 1, status: 'Im Lager' },
    ],
  },
  {
    id: 'sudan-1',
    name: 'Sudan 1',
    category: 'zelt',
    isLocked: true,
    lockReason: 'Abspannseil gerissen – wartet auf Ersatzteil',
    notesHtml: '',
    logEntries: [
      {
        id: 'grp-log-s1-lock',
        type: 'note',
        date: '19. Okt.',
        timestamp: '2026-10-19T09:00:00.000Z',
        title: 'Gruppe gesperrt',
        text: 'Gruppe gesperrt: Abspannseil gerissen – wartet auf Ersatzteil',
        author: 'Hannah',
        readonly: true,
      },
    ],
    bookings: [
      { id: 'b-4', dateRange: '22.–25. Mai', actionName: 'Pfingstlager' },
      { id: 'b-5', dateRange: '03.–10. Aug.', actionName: 'Zeltlager Allgäu' },
      { id: 'b-p3', dateRange: '16.–18. Okt. 2026', timestamp: '2026-10-18T16:00:00.000Z', actionName: 'Herbstlager', isPast: true, returnNote: 'Abspannseil gerissen – wartet auf Ersatzteil' },
    ],
    items: [
      { id: 's1-1', catalogId: 'sudanplane', name: 'Sudanplane', amount: 1, status: 'Im Lager' },
      { id: 's1-2', catalogId: 'seil-sisal', name: 'Seile (10m) — Sisal', amount: 4, status: 'Im Lager' },
      { id: 's1-3', catalogId: 'abspannseil', name: 'Abspannseil Kothe', amount: 1, status: 'Defekt' },
      { id: 's1-4', catalogId: 'heringe-holz', name: 'Heringe (Holz)', amount: 10, status: 'Überprüfen' },
    ],
  },
  {
    id: 'jurte-1',
    name: 'Jurte 1',
    category: 'zelt',
    notesHtml: '',
    logEntries: [
      {
        id: 'grp-log-j1-1',
        type: 'checked',
        date: '12. Mai',
        timestamp: '2026-05-12T10:00:00.000Z',
        title: 'Geprüft & OK',
        text: 'Vollständig im hinteren Regal gelagert.',
        author: 'Benjamin',
      },
    ],
    bookings: [],
    items: [
      { id: 'j1-1', catalogId: 'jurtendach', name: 'Jurtendach', amount: 1, status: 'Im Lager' },
      { id: 'j1-2', catalogId: 'jurtenbahn', name: 'Jurtenbahn (Seitenwand)', amount: 6, status: 'Im Lager' },
      { id: 'j1-3', catalogId: 'jurtenstangen', name: 'Jurtenstangen', amount: 12, status: 'Außer Haus' },
      { id: 'j1-4', catalogId: 'heringe-stahl', name: 'Heringe (Stahl)', amount: 24, status: 'Im Lager' },
    ],
  },
  {
    id: 'sg-20',
    name: 'SG 20',
    category: 'zelt',
    notesHtml: '',
    bookings: [
      { id: 'b-6', dateRange: '12.–14. Jun.', actionName: 'Sommerwochenende' },
      { id: 'b-7', dateRange: '03.–10. Aug.', actionName: 'Zeltlager Allgäu' },
    ],
    items: [
      { id: 'sg-1', catalogId: 'sg20-stangen', name: 'SG 20 Stangensatz', amount: 1, status: 'Im Lager' },
      { id: 'sg-2', catalogId: 'heringe-stahl', name: 'Heringe (Stahl)', amount: 16, status: 'Im Lager' },
      { id: 'sg-3', catalogId: 'gummihammer', name: 'Gummihammer', amount: 2, status: 'Im Lager' },
    ],
  },
  {
    id: 'werkzeugkiste',
    name: 'Werkzeugkiste',
    category: 'tools',
    notesHtml: '',
    bookings: [
      { id: 'b-8', dateRange: '22.–25. Mai', actionName: 'Pfingstlager' },
      { id: 'b-p4', dateRange: '11.–12. Jul. 2026', timestamp: '2026-07-12T15:00:00.000Z', actionName: 'Arbeitseinsatz Heim', isPast: true, returnNote: 'Latthammer-Stiel locker' },
    ],
    items: [
      { id: 'w-1', catalogId: 'akkuschrauber', name: 'Akkuschrauber 18V', amount: 1, status: 'Im Lager' },
      { id: 'w-2', catalogId: 'latthammer', name: 'Latthammer', amount: 1, status: 'In Reparatur' },
      { id: 'w-3', catalogId: 'kabeltrommel', name: 'Kabeltrommel (25m)', amount: 1, status: 'Im Lager' },
    ],
  },
  {
    id: 'kuechen-kiste-1',
    name: 'Küchen-Kiste 1',
    category: 'kueche',
    notesHtml: '',
    bookings: [
      { id: 'b-9', dateRange: '03.–10. Aug.', actionName: 'Zeltlager Allgäu' },
    ],
    items: [
      { id: 'kk-1', catalogId: 'topf-set', name: 'Großes Topf-Set', amount: 1, status: 'Im Lager' },
      { id: 'kk-2', catalogId: 'gaskocher', name: 'Gaskocher (2-flammig)', amount: 1, status: 'Im Lager' },
      { id: 'kk-3', catalogId: 'kuechenbesteck', name: 'Kochbesteck-Rolle', amount: 1, status: 'Im Lager' },
    ],
  },
]

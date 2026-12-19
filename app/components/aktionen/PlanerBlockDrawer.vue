<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowRightToLine,
  ArrowUpRight,
  Bold,
  Carrot,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CookingPot,
  Copy,
  Dna,
  Download,
  Ellipsis,
  FileText,
  Flag,
  Italic,
  Link2,
  List,
  ListOrdered,
  Package,
  Plus,
  Rocket,
  Search,
  Soup,
  Tag,
  Tent,
  Trash2,
  Underline,
  Upload,
  Utensils,
  UtensilsCrossed,
  Wifi,
  X,
} from '@lucide/vue'
import RecipeModal from '@/components/cookbook/modals/RecipeModal.vue'
import DraggableRowList from '@/components/common/DraggableRowList.vue'
import MenuScrollContainer from '@/components/common/MenuScrollContainer.vue'
import PersonTag from '@/components/common/PersonTag.vue'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button, buttonVariants } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import { defaultAvatar, profileImages } from '@/lib/profileImages'
import { cn } from '@/lib/utils'
import type { PlanerBlockType } from './PlanerBlock.vue'
import type { PlanerDayOption } from './PlanerBlockModal.vue'

export interface PlanerAttachment {
  id: string
  name: string
  ext: string
  sizeLabel: string
  uploadedBy: string
  url?: string
  isObjectUrl?: boolean
}

export interface PlanerBlockMaterial {
  id: string
  name: string
  amount: number
  category: string
  catalogId?: string
  maxAvailable?: number
}

export interface PlanerDrawerBlock {
  id: string
  dayId: string
  title: string
  startMinutes: number
  endMinutes: number
  type: PlanerBlockType
  people: string[]
  recipeId?: string
  recipeName?: string
  notesHtml?: string
  attachments?: PlanerAttachment[]
  materials?: PlanerBlockMaterial[]
}

interface PersonOption {
  id: string
  name: string
  shortName: string
  role: string
  initials: string
  avatar: string
  avatarClass: string
}

interface MaterialCatalogItem {
  id: string
  name: string
  unit: string
  category: string
  available: number
  blocked?: boolean
}

interface RecipeIngredientItem {
  name: string
  amount: string
  category: string
}

interface RecipeStepSegment {
  text?: string
  chip?: string
}

interface RecipeStepPreview {
  title: string
  ingredientCount: number
  lines: RecipeStepSegment[][]
}

interface RecipeOption {
  id: string
  name: string
  diet: string
  portions: number
  imageUrl?: string
  ingredients: RecipeIngredientItem[]
  steps: RecipeStepPreview[]
}

const props = defineProps<{
  block: PlanerDrawerBlock | null
  days: PlanerDayOption[]
  subtitle?: string
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  update: [payload: PlanerDrawerBlock]
  delete: [id: string]
  duplicate: [id: string]
}>()

const DAY_START_MINUTES = 6 * 60
const DAY_END_MINUTES = 24 * 60
const STEP_MINUTES = 15
const ACCEPTED_FILES = '.pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg,.webp,.txt'
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024

function getProfileAvatar(name: string) {
  return profileImages.find(image => image.name === name)?.url ?? defaultAvatar
}

// TODO(backend): Platzhalter-Personenliste später über Benutzer-/Helfenden-API laden
const availablePeople: PersonOption[] = [
  { id: 'benjamin', name: 'Benjamin Kaczynski', shortName: 'Benjamin', role: 'AK Programm', initials: 'BK', avatar: getProfileAvatar('Woodbadge'), avatarClass: 'bg-sky-100 text-sky-700' },
  { id: 'maya', name: 'Maya Weber', shortName: 'Maya', role: 'AK Programm', initials: 'MW', avatar: getProfileAvatar('Jungpfadfinder'), avatarClass: 'bg-rose-100 text-rose-700' },
  { id: 'theresa', name: 'Theresa Brandt', shortName: 'Theresa', role: 'AK Küche', initials: 'TB', avatar: getProfileAvatar('Pfadfinder'), avatarClass: 'bg-brand-amber text-brand-amber-foreground' },
  { id: 'jacob', name: 'Jacob Hilke', shortName: 'Jacob', role: 'Aktionsleitung', initials: 'JH', avatar: getProfileAvatar('Rover'), avatarClass: 'bg-brand-mint text-brand-mint-foreground' },
  { id: 'simon', name: 'Simon Ocker', shortName: 'Simon', role: 'AK Material', initials: 'SO', avatar: getProfileAvatar('Leiter'), avatarClass: 'bg-brand-indigo text-brand-indigo-foreground' },
  { id: 'lea', name: 'Lea Hoffmann', shortName: 'Lea', role: 'AK Programm', initials: 'LH', avatar: getProfileAvatar('Woelflinge'), avatarClass: 'bg-violet-100 text-violet-700' },
]

// TODO(backend): Platzhalter-Materialliste inkl. Verfügbarkeit später über Lager-/Buchungs-API laden
const materialCatalog: MaterialCatalogItem[] = [
  { id: 'seil-sisal', name: 'Seile (10m) — Sisal', unit: 'Stk.', category: 'Zelte', available: 12 },
  { id: 'heringe-stahl', name: 'Heringe (Stahl)', unit: 'Stk.', category: 'Zelte', available: 24 },
  { id: 'erste-hilfe', name: 'Erste-Hilfe-Set', unit: 'Stk.', category: 'Orga', available: 1 },
  { id: 'jurtenstangen', name: 'Jurtenstangen', unit: 'Stk.', category: 'Zelte', available: 0, blocked: true },
  { id: 'abspannseil', name: 'Abspannseil Kothe', unit: 'Stk.', category: 'Zelte', available: 20 },
  { id: 'jurtenplane', name: 'Jurtenplane', unit: 'Stk.', category: 'Zelte', available: 4 },
  { id: 'flatterband', name: 'Flatterband rot', unit: 'Roll.', category: 'Orga', available: 6 },
  { id: 'walkie-talkies', name: 'Walkie-Talkies', unit: 'Stk.', category: 'Technik', available: 6 },
]

const materialCategories = [
  { label: 'Zelte', icon: Tent },
  { label: 'Orga', icon: Flag },
  { label: 'Technik', icon: Wifi },
  { label: 'Küche', icon: Utensils },
  { label: 'Sonstiges', icon: Package },
] as const

function getMaterialCategoryIcon(label: string) {
  return materialCategories.find(c => c.label === label)?.icon ?? Tag
}

// TODO(backend): Platzhalter-Rezeptliste später über Kochbuch-API laden
const availableRecipes = ref<RecipeOption[]>([
  {
    id: 'linsencurry',
    name: 'Linsencurry',
    diet: 'Vegetarisch · Laktosefrei',
    portions: 42,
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
    portions: 42,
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
    portions: 42,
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
    portions: 42,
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

const activeTab = ref<'overview' | 'material' | 'recipe'>('overview')
const dayPickerOpen = ref(false)
const peopleOpen = ref(false)
const personQuery = ref('')
const deleteDialogOpen = ref(false)
const moreMenuOpen = ref(false)
const copyFeedback = ref(false)
const recipeModalOpen = ref(false)
const recipeQuery = ref('')
const isDraggingFiles = ref(false)
const fileInputRef = ref<HTMLInputElement | null>(null)
const notesEditorRef = ref<HTMLDivElement | null>(null)
const startEditingText = ref<string | null>(null)
const endEditingText = ref<string | null>(null)

// Local editable mirror of active block for instant live editing
const draft = ref<PlanerDrawerBlock | null>(null)
const activeMaterialRowId = ref<string | null>(null)
const highlightedMaterialIndex = ref(-1)
const materialListRef = ref<{ isDragging?: boolean } | null>(null)
const isDraggingMaterial = ref(false)
const materialNameInputRefs = new Map<string, HTMLInputElement>()
const materialAmountInputRefs = new Map<string, HTMLInputElement>()
const materialAnchorRefs = new Map<string, HTMLElement>()

function createEmptyMaterial(): PlanerBlockMaterial {
  return {
    id: `mat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    amount: 1,
    category: '',
  }
}

function setMaterialNameRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) materialNameInputRefs.set(id, input)
  else materialNameInputRefs.delete(id)
}

function setMaterialAmountRef(id: string, el: unknown) {
  const input = (el as { $el?: HTMLElement } | null)?.$el ?? (el as HTMLInputElement | null)
  if (input instanceof HTMLInputElement) materialAmountInputRefs.set(id, input)
  else materialAmountInputRefs.delete(id)
}

function setMaterialAnchorRef(id: string, el: unknown) {
  if (el instanceof HTMLElement) materialAnchorRefs.set(id, el)
  else materialAnchorRefs.delete(id)
}

const filledMaterialsCount = computed(() =>
  (draft.value?.materials ?? []).filter(m => m.name.trim().length > 0).length,
)

const createdObjectUrls = new Set<string>()

onBeforeUnmount(() => {
  for (const url of createdObjectUrls) {
    URL.revokeObjectURL(url)
  }
  createdObjectUrls.clear()
})

watch(
  [() => open.value, () => props.block?.id],
  ([isOpen, blockId], prev) => {
    if (!isOpen || !props.block) return
    if (prev && isOpen === prev[0] && blockId === prev[1]) return
    draft.value = {
      ...props.block,
      people: [...props.block.people],
      attachments: [...(props.block.attachments ?? [])],
      materials: (props.block.materials?.length ?? 0) > 0
        ? props.block.materials!.map(m => ({ ...m }))
        : [createEmptyMaterial()],
      notesHtml: props.block.notesHtml ?? '',
    }
    activeTab.value = draft.value.type === 'Essen' ? 'recipe' : 'overview'
    personQuery.value = ''
    recipeQuery.value = ''
    activeMaterialRowId.value = null
    highlightedMaterialIndex.value = -1
    isDraggingMaterial.value = false
    startEditingText.value = null
    endEditingText.value = null
    nextTick(() => {
      if (notesEditorRef.value) {
        notesEditorRef.value.innerHTML = draft.value?.notesHtml ?? ''
      }
    })
  },
  { immediate: true },
)

watch(
  () => activeTab.value,
  (tab) => {
    if (tab === 'overview') {
      nextTick(() => {
        if (notesEditorRef.value && draft.value) {
          notesEditorRef.value.innerHTML = draft.value.notesHtml ?? ''
        }
      })
    }
  },
)

function emitUpdate() {
  if (!draft.value) return
  emit('update', {
    ...draft.value,
    people: [...draft.value.people],
    attachments: [...(draft.value.attachments ?? [])],
    materials: (draft.value.materials ?? []).map(m => ({ ...m })),
  })
}

const blockTypeMeta: Record<PlanerBlockType, { label: string; class: string; icon: typeof Rocket }> = {
  Programm: { label: 'Programm', class: 'bg-brand-indigo text-brand-indigo-foreground hover:bg-brand-indigo-hover', icon: Rocket },
  Essen: { label: 'Essen', class: 'bg-brand-mint text-brand-mint-foreground hover:bg-brand-mint-hover', icon: Utensils },
  Neutral: { label: 'Neutral', class: 'bg-brand-amber text-brand-amber-foreground hover:bg-brand-amber-hover', icon: Flag },
}

const currentTypeMeta = computed(() => blockTypeMeta[draft.value?.type ?? 'Programm'])

function setBlockType(type: PlanerBlockType) {
  if (!draft.value) return
  draft.value.type = type
  if (type !== 'Essen' && activeTab.value === 'recipe') {
    activeTab.value = 'overview'
  }
  emitUpdate()
}

function handleTitleInput(event: Event) {
  if (!draft.value) return
  draft.value.title = (event.target as HTMLInputElement).value
  emitUpdate()
}

// ── Day & Time helpers ──────────────────────────────────
const currentDayIndex = computed(() =>
  Math.max(0, props.days.findIndex(day => day.id === draft.value?.dayId)),
)

const currentDayLabel = computed(() => {
  const day = props.days[currentDayIndex.value]
  return day ? `${day.label}, ${day.date}` : ''
})

function stepDay(delta: number) {
  if (!draft.value) return
  const nextIndex = Math.max(0, Math.min(props.days.length - 1, currentDayIndex.value + delta))
  const nextDay = props.days[nextIndex]
  if (nextDay) {
    draft.value.dayId = nextDay.id
    emitUpdate()
  }
}

function setDay(dayId: string) {
  if (!draft.value) return
  draft.value.dayId = dayId
  emitUpdate()
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

function parseTimeInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const normalized = trimmed.replace(/[.,\s]+/g, ':')
  const colonMatch = normalized.match(/^(\d{1,2}):(\d{0,2})$/)
  if (colonMatch) {
    const hours = Number(colonMatch[1])
    const mins = colonMatch[2] ? Number(colonMatch[2].padEnd(2, '0')) : 0
    if (hours >= 0 && hours <= 24 && mins >= 0 && mins < 60) return hours * 60 + mins
    return null
  }
  if (/^\d{1,4}$/.test(trimmed)) {
    const hours = trimmed.length <= 2 ? Number(trimmed) : trimmed.length === 3 ? Number(trimmed.slice(0, 1)) : Number(trimmed.slice(0, 2))
    const mins = trimmed.length <= 2 ? 0 : trimmed.length === 3 ? Number(trimmed.slice(1)) : Number(trimmed.slice(2))
    if (hours >= 0 && hours <= 24 && mins >= 0 && mins < 60) return hours * 60 + mins
  }
  return null
}

function stepStartTime(delta: number) {
  if (!draft.value) return
  const snapped = Math.round(draft.value.startMinutes / STEP_MINUTES) * STEP_MINUTES
  draft.value.startMinutes = Math.max(DAY_START_MINUTES, Math.min(draft.value.endMinutes - STEP_MINUTES, snapped + delta))
  emitUpdate()
}

function stepEndTime(delta: number) {
  if (!draft.value) return
  const snapped = Math.round(draft.value.endMinutes / STEP_MINUTES) * STEP_MINUTES
  draft.value.endMinutes = Math.min(DAY_END_MINUTES, Math.max(draft.value.startMinutes + STEP_MINUTES, snapped + delta))
  emitUpdate()
}

function handleStartBlur() {
  if (draft.value && startEditingText.value !== null && startEditingText.value.trim() !== '') {
    const parsed = parseTimeInput(startEditingText.value)
    if (parsed !== null) {
      draft.value.startMinutes = Math.max(DAY_START_MINUTES, Math.min(draft.value.endMinutes - STEP_MINUTES, parsed))
      emitUpdate()
    }
  }
  startEditingText.value = null
}

function handleEndBlur() {
  if (draft.value && endEditingText.value !== null && endEditingText.value.trim() !== '') {
    const parsed = parseTimeInput(endEditingText.value)
    if (parsed !== null) {
      draft.value.endMinutes = Math.min(DAY_END_MINUTES, Math.max(draft.value.startMinutes + STEP_MINUTES, parsed))
      emitUpdate()
    }
  }
  endEditingText.value = null
}

// ── People helpers ──────────────────────────────────────
function resolvePerson(label: string): PersonOption | undefined {
  return availablePeople.find(p => p.shortName === label || p.name === label)
}

const filteredPeople = computed(() => {
  const q = personQuery.value.trim().toLowerCase()
  if (!q) return availablePeople
  return availablePeople.filter(p =>
    p.name.toLowerCase().includes(q) || p.role.toLowerCase().includes(q),
  )
})

function isPersonSelected(person: PersonOption): boolean {
  if (!draft.value) return false
  return draft.value.people.includes(person.shortName) || draft.value.people.includes(person.name)
}

function togglePerson(person: PersonOption) {
  if (!draft.value) return
  if (isPersonSelected(person)) {
    draft.value.people = draft.value.people.filter(e => e !== person.shortName && e !== person.name)
  }
  else {
    draft.value.people = [...draft.value.people, person.shortName]
  }
  emitUpdate()
}

function removePerson(label: string) {
  if (!draft.value) return
  draft.value.people = draft.value.people.filter(e => e !== label)
  emitUpdate()
}

// ── Rich Text Notes helpers ─────────────────────────────
function handleNotesInput() {
  if (!draft.value || !notesEditorRef.value) return
  draft.value.notesHtml = notesEditorRef.value.innerHTML
  emitUpdate()
}

function execFormat(command: string) {
  notesEditorRef.value?.focus()
  if (command === 'createLink') {
    const url = window.prompt('Link-Adresse eingeben (https://…):')
    if (url) document.execCommand('createLink', false, url)
  }
  else {
    document.execCommand(command, false)
  }
  handleNotesInput()
}

const isNotesEmpty = computed(() => {
  const html = draft.value?.notesHtml ?? ''
  const stripped = html.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').trim()
  return stripped.length === 0
})

// ── Attachments helpers ─────────────────────────────────
function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

function fileBadgeMeta(ext: string): { label: string; class: string } {
  const normalized = ext.toLowerCase()
  if (['doc', 'docx', 'txt', 'md'].includes(normalized)) {
    return { label: normalized === 'docx' ? 'DOC' : normalized.toUpperCase().slice(0, 3), class: 'bg-brand-indigo text-brand-indigo-foreground' }
  }
  if (['pdf', 'xls', 'xlsx'].includes(normalized)) {
    return { label: normalized.toUpperCase().slice(0, 3), class: 'bg-brand-amber text-brand-amber-foreground' }
  }
  if (['png', 'jpg', 'jpeg', 'webp'].includes(normalized)) {
    return { label: 'IMG', class: 'bg-brand-mint text-brand-mint-foreground' }
  }
  return { label: normalized.toUpperCase().slice(0, 3) || 'DAT', class: 'bg-secondary text-secondary-foreground' }
}

function addFiles(files: FileList | File[]) {
  if (!draft.value) return
  const next = [...(draft.value.attachments ?? [])]
  for (const file of Array.from(files)) {
    if (file.size > MAX_FILE_SIZE_BYTES) continue
    const ext = file.name.split('.').pop() ?? 'dat'
    const url = URL.createObjectURL(file)
    createdObjectUrls.add(url)
    next.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext,
      sizeLabel: formatFileSize(file.size),
      uploadedBy: 'Benjamin',
      url,
      isObjectUrl: true,
    })
  }
  draft.value.attachments = next
  emitUpdate()
}

function handleFileSelect(event: Event) {
  const input = event.target as HTMLInputElement
  if (input.files?.length) addFiles(input.files)
  input.value = ''
}

function handleFileDrop(event: DragEvent) {
  isDraggingFiles.value = false
  if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files)
}

function removeAttachment(id: string) {
  if (!draft.value) return
  const target = (draft.value.attachments ?? []).find(a => a.id === id)
  if (target?.isObjectUrl && target.url) {
    URL.revokeObjectURL(target.url)
    createdObjectUrls.delete(target.url)
  }
  draft.value.attachments = (draft.value.attachments ?? []).filter(a => a.id !== id)
  emitUpdate()
}

// ── Material helpers (matching RecipeModal.vue Zutaten UX) ──
const activeMaterialRow = computed(() =>
  (draft.value?.materials ?? []).find(m => m.id === activeMaterialRowId.value) ?? null,
)

const filteredCatalog = computed(() => {
  const q = (activeMaterialRow.value?.name ?? '').trim().toLowerCase()
  if (!q) return materialCatalog
  return materialCatalog.filter(item =>
    item.name.toLowerCase().includes(q) || item.category.toLowerCase().includes(q),
  )
})

function openMaterialSuggestions(rowId: string) {
  activeMaterialRowId.value = rowId
  highlightedMaterialIndex.value = -1
}

function closeMaterialSuggestions() {
  activeMaterialRowId.value = null
  highlightedMaterialIndex.value = -1
}

function focusMaterialAmount(rowId: string) {
  nextTick(() => {
    const input = materialAmountInputRefs.get(rowId)
    input?.focus()
    input?.select()
  })
}

function focusMaterialName(rowId: string) {
  nextTick(() => {
    materialNameInputRefs.get(rowId)?.focus()
  })
}

function selectCatalogMaterialForRow(row: PlanerBlockMaterial, item: MaterialCatalogItem) {
  if (item.blocked) return
  row.name = item.name
  row.category = item.category
  row.catalogId = item.id
  row.maxAvailable = item.available
  row.amount = Math.min(Math.max(1, row.amount || 1), item.available)
  closeMaterialSuggestions()
  emitUpdate()
  focusMaterialAmount(row.id)
}

function handleMaterialNameInput(row: PlanerBlockMaterial) {
  if (row.catalogId) {
    const cat = materialCatalog.find(c => c.id === row.catalogId)
    if (!cat || cat.name !== row.name) {
      row.catalogId = undefined
      row.maxAvailable = undefined
    }
  }
  openMaterialSuggestions(row.id)
  emitUpdate()
}

function getMaterialCompletionSuffix(row: PlanerBlockMaterial): string {
  if (activeMaterialRowId.value !== row.id || isDraggingMaterial.value) return ''
  const typed = row.name
  if (!typed.trim()) return ''
  const top = filteredCatalog.value.find(
    item => !item.blocked && item.name.toLowerCase().startsWith(typed.toLowerCase()),
  )
  if (!top) return ''
  return top.name.slice(typed.length)
}

function handleMaterialNameKeydown(row: PlanerBlockMaterial, event: KeyboardEvent) {
  const list = filteredCatalog.value

  if (event.key === 'ArrowDown') {
    event.preventDefault()
    if (activeMaterialRowId.value !== row.id) openMaterialSuggestions(row.id)
    if (list.length === 0) return
    let idx = highlightedMaterialIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx + 1) % list.length
      if (!list[idx]?.blocked) {
        highlightedMaterialIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'ArrowUp') {
    event.preventDefault()
    if (list.length === 0) return
    let idx = highlightedMaterialIndex.value <= 0 ? list.length : highlightedMaterialIndex.value
    for (let step = 0; step < list.length; step++) {
      idx = (idx - 1 + list.length) % list.length
      if (!list[idx]?.blocked) {
        highlightedMaterialIndex.value = idx
        break
      }
    }
    return
  }

  if (event.key === 'Escape' && activeMaterialRowId.value === row.id) {
    event.preventDefault()
    event.stopPropagation()
    closeMaterialSuggestions()
    return
  }

  if (event.key === 'Tab' && getMaterialCompletionSuffix(row)) {
    const top = list.find(
      item => !item.blocked && item.name.toLowerCase().startsWith(row.name.toLowerCase()),
    )
    if (top) {
      event.preventDefault()
      selectCatalogMaterialForRow(row, top)
    }
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const highlighted = highlightedMaterialIndex.value >= 0 ? list[highlightedMaterialIndex.value] : undefined
    if (highlighted && !highlighted.blocked) {
      selectCatalogMaterialForRow(row, highlighted)
      return
    }
    const inlineMatch = row.name.trim()
      ? list.find(item => !item.blocked && item.name.toLowerCase().startsWith(row.name.toLowerCase()))
      : undefined
    if (inlineMatch) {
      selectCatalogMaterialForRow(row, inlineMatch)
      return
    }
    closeMaterialSuggestions()
    focusMaterialAmount(row.id)
  }
}

function addMaterialRow() {
  if (!draft.value) return
  const next = createEmptyMaterial()
  draft.value.materials = [...(draft.value.materials ?? []), next]
  emitUpdate()
  focusMaterialName(next.id)
}

function handleMaterialAmountEnter(index: number) {
  if (!draft.value?.materials) return
  const nextRow = draft.value.materials[index + 1]
  if (nextRow) {
    focusMaterialName(nextRow.id)
    return
  }
  addMaterialRow()
}

function removeMaterial(id: string) {
  if (!draft.value) return
  const remaining = (draft.value.materials ?? []).filter(m => m.id !== id)
  draft.value.materials = remaining.length > 0 ? remaining : [createEmptyMaterial()]
  emitUpdate()
}

function updateMaterialAmount(item: PlanerBlockMaterial, raw: string | number) {
  const num = Math.max(1, Number.parseInt(String(raw), 10) || 1)
  item.amount = item.maxAvailable !== undefined ? Math.min(num, item.maxAvailable) : num
  emitUpdate()
}

function setMaterialCategory(item: PlanerBlockMaterial, category: string) {
  item.category = category
  emitUpdate()
}

function moveMaterial(fromIndex: number, toIndex: number) {
  if (!draft.value?.materials) return
  if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return
  if (fromIndex >= draft.value.materials.length || toIndex >= draft.value.materials.length) return
  const next = [...draft.value.materials]
  const [moved] = next.splice(fromIndex, 1)
  if (!moved) return
  next.splice(toIndex, 0, moved)
  draft.value.materials = next
  emitUpdate()
}

// ── Recipe helpers ──────────────────────────────────────
const selectedRecipe = computed(() =>
  availableRecipes.value.find(r => r.id === draft.value?.recipeId) ?? null,
)

const filteredRecipes = computed(() => {
  const q = recipeQuery.value.trim().toLowerCase()
  if (!q) return availableRecipes.value
  return availableRecipes.value.filter(r =>
    r.name.toLowerCase().includes(q) || r.diet.toLowerCase().includes(q),
  )
})

function selectRecipe(recipe: RecipeOption) {
  if (!draft.value) return
  draft.value.recipeId = recipe.id
  draft.value.recipeName = recipe.name
  recipeQuery.value = ''
  emitUpdate()
}

function clearRecipe() {
  if (!draft.value) return
  draft.value.recipeId = undefined
  draft.value.recipeName = undefined
  emitUpdate()
}

function handleRecipeCreated(data: { name: string; tags: string[]; image?: File | null }) {
  const created: RecipeOption = {
    id: `recipe-${Date.now()}`,
    name: data.name.trim(),
    diet: data.tags.length ? data.tags.join(' · ') : 'Rezept',
    portions: 42,
    imageUrl: data.image ? URL.createObjectURL(data.image) : undefined,
    ingredients: [],
    steps: [],
  }
  availableRecipes.value = [created, ...availableRecipes.value]
  selectRecipe(created)
  recipeModalOpen.value = false
}

function ingredientCategoryIcon(category: string) {
  if (category.includes('Obst') || category.includes('Gemüse')) return Carrot
  if (category.includes('Nudeln') || category.includes('Reis')) return Dna
  if (category.includes('Konserven')) return Soup
  return Package
}

// ── Actions ─────────────────────────────────────────────
function handleCopyLink() {
  if (!draft.value) return
  navigator.clipboard?.writeText(`${window.location.href}#block-${draft.value.id}`).catch(() => {})
  copyFeedback.value = true
  window.setTimeout(() => {
    copyFeedback.value = false
  }, 1500)
}

function handleDuplicate() {
  if (!draft.value) return
  emit('duplicate', draft.value.id)
  open.value = false
}

function confirmDelete() {
  if (!draft.value) return
  emit('delete', draft.value.id)
  deleteDialogOpen.value = false
  open.value = false
}
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      variant="floating"
      :show-close-button="false"
      class="flex w-[640px] max-w-[calc(100vw-1.5rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[640px]"
    >
      <template v-if="draft">
        <SheetTitle class="sr-only">
          {{ draft.title || 'Blockdetails' }}
        </SheetTitle>
        <SheetDescription class="sr-only">
          Bearbeite Blocktitel, Verantwortliche, Zeitraum, Notizen, Anhänge und Material.
        </SheetDescription>

        <!-- Top Action Bar (Asana-style: Type Left | More | Close Right) -->
        <div class="flex shrink-0 items-center justify-between border-b border-border px-6 py-3">
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <button
                type="button"
                aria-label="Blocktyp ändern"
                :class="cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  currentTypeMeta.class,
                )"
              >
                <component
                  :is="currentTypeMeta.icon"
                  class="size-3.5 shrink-0"
                />
                <span>{{ currentTypeMeta.label }}</span>
                <ChevronDown class="size-3.5 opacity-70" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="start"
              class="w-44"
            >
              <DropdownMenuItem
                class="focus:bg-brand-indigo focus:text-brand-indigo-foreground"
                @select="setBlockType('Programm')"
              >
                <Rocket class="size-4 text-brand-indigo-foreground" />
                <span class="flex-1">Programm</span>
                <Check
                  v-if="draft.type === 'Programm'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
              <DropdownMenuItem
                class="focus:bg-brand-mint focus:text-brand-mint-foreground"
                @select="setBlockType('Essen')"
              >
                <Utensils class="size-4 text-brand-mint-foreground" />
                <span class="flex-1">Essen</span>
                <Check
                  v-if="draft.type === 'Essen'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
              <DropdownMenuItem
                class="focus:bg-brand-amber focus:text-brand-amber-foreground"
                @select="setBlockType('Neutral')"
              >
                <Flag class="size-4 text-brand-amber-foreground" />
                <span class="flex-1">Neutral</span>
                <Check
                  v-if="draft.type === 'Neutral'"
                  class="size-3.5 opacity-70"
                />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <div class="flex items-center gap-1.5">
            <DropdownMenu v-model:open="moreMenuOpen">
              <DropdownMenuTrigger as-child>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Weitere Aktionen"
                >
                  <Ellipsis class="size-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                class="w-48"
              >
                <DropdownMenuItem @select="handleDuplicate">
                  <Copy class="size-4" />
                  Block duplizieren
                </DropdownMenuItem>
                <DropdownMenuItem @select="handleCopyLink">
                  <Link2 class="size-4" />
                  {{ copyFeedback ? 'Link kopiert' : 'Link kopieren' }}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  @select="deleteDialogOpen = true"
                >
                  <Trash2 class="size-4" />
                  Block löschen
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>

            <span
              aria-hidden="true"
              class="h-4.5 w-px bg-border"
            />

            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label="Schließen"
              @click="open = false"
            >
              <ArrowRightToLine class="size-4" />
            </Button>
          </div>
        </div>

        <!-- Header (Title — matching RecipeModal.vue inline input) -->
        <div class="flex shrink-0 px-6 pt-5 pb-4">
          <Input
            :model-value="draft.title"
            aria-label="Blockname"
            placeholder="Blockname …"
            class="h-auto w-full border-transparent bg-transparent px-1.5 py-1 font-sans text-xl leading-7 font-semibold tracking-normal shadow-none transition-[color,box-shadow,background-color,border-color,padding] hover:bg-muted/50 focus-visible:border-ring focus-visible:bg-background focus-visible:px-3 focus-visible:shadow-xs md:text-xl"
            @input="handleTitleInput"
          />
        </div>

        <!-- Meta (Verantwortliche + Zeitraum) -->
        <div class="flex shrink-0 flex-col gap-3.5 px-6 pb-5">
          <!-- Verantwortliche -->
          <div class="flex items-center gap-3">
            <span class="w-28 shrink-0 text-xs font-medium text-muted-foreground">
              Verantwortliche
            </span>
            <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <PersonTag
                v-for="label in draft.people"
                :key="label"
                :name="label"
                :avatar="resolvePerson(label)?.avatar"
                :initials="resolvePerson(label)?.initials"
                :avatar-class="resolvePerson(label)?.avatarClass"
                variant="outline"
                removable
                @remove="removePerson(label)"
              />

              <Popover v-model:open="peopleOpen">
                <PopoverTrigger as-child>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    roundness="rounded"
                  >
                    <Plus class="size-3.5" />
                    Hinzufügen
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  :side-offset="6"
                  class="w-76 overflow-hidden p-0"
                >
                  <div class="border-b border-border p-1.5">
                    <div class="flex items-center gap-2 rounded-sm bg-muted/60 px-2 py-1.5">
                      <Search class="size-3.5 shrink-0 text-muted-foreground" />
                      <input
                        v-model="personQuery"
                        type="text"
                        placeholder="Person suchen …"
                        class="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                      >
                    </div>
                  </div>
                  <MenuScrollContainer max-height="220px">
                    <button
                      v-for="person in filteredPeople"
                      :key="person.id"
                      type="button"
                      class="flex w-full items-center gap-2.5 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-accent"
                      @click="togglePerson(person)"
                    >
                      <Avatar class="size-7 shrink-0 border-0">
                        <AvatarImage
                          :src="person.avatar"
                          :alt="person.name"
                        />
                        <AvatarFallback :class="person.avatarClass">
                          {{ person.initials }}
                        </AvatarFallback>
                      </Avatar>
                      <div class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-sm font-medium text-foreground">
                          {{ person.name }}
                        </span>
                        <span class="truncate text-xs text-muted-foreground">
                          {{ person.role }}
                        </span>
                      </div>
                      <Checkbox
                        :model-value="isPersonSelected(person)"
                        class="pointer-events-none"
                      />
                    </button>
                  </MenuScrollContainer>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <!-- Zeitraum (matching PlanerBlockModal.vue) -->
          <div class="flex items-center gap-3">
            <span class="w-28 shrink-0 text-xs font-medium text-muted-foreground">
              Zeitraum
            </span>
            <div class="flex min-w-0 flex-1 flex-wrap items-center gap-3">
              <ButtonGroup class="min-w-[205px] flex-1">
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  :disabled="currentDayIndex <= 0"
                  aria-label="Vorheriger Tag"
                  @click="stepDay(-1)"
                >
                  <ChevronLeft class="size-4" />
                </Button>
                <DropdownMenu v-model:open="dayPickerOpen">
                  <DropdownMenuTrigger as-child>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      class="flex-1 justify-center font-medium"
                    >
                      {{ currentDayLabel }}
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="center"
                    class="w-56"
                  >
                    <DropdownMenuRadioGroup
                      :model-value="draft.dayId"
                      @update:model-value="(v) => setDay(String(v))"
                    >
                      <DropdownMenuRadioItem
                        v-for="day in props.days"
                        :key="day.id"
                        :value="day.id"
                      >
                        <template #indicator-icon>
                          <Check class="size-4" />
                        </template>
                        <span class="flex items-baseline gap-1.5">
                          <span class="font-medium">{{ day.label }}</span>
                          <span class="text-xs text-muted-foreground">{{ day.date }}</span>
                        </span>
                      </DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  :disabled="currentDayIndex >= props.days.length - 1"
                  aria-label="Nächster Tag"
                  @click="stepDay(1)"
                >
                  <ChevronRight class="size-4" />
                </Button>
              </ButtonGroup>

              <div class="flex items-center gap-2">
                <div class="flex h-8 w-24 overflow-hidden rounded-md border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                  <input
                    :value="startEditingText ?? formatMinutes(draft.startMinutes)"
                    type="text"
                    aria-label="Startzeit"
                    class="h-full w-16 bg-transparent text-center text-sm font-medium tabular-nums outline-none"
                    @focus="startEditingText = ''"
                    @input="startEditingText = ($event.target as HTMLInputElement).value"
                    @blur="handleStartBlur"
                    @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                  >
                  <div class="flex w-8 shrink-0 flex-col border-l border-border">
                    <button
                      type="button"
                      aria-label="Startzeit erhöhen"
                      class="flex flex-1 items-center justify-center hover:bg-muted"
                      @click="stepStartTime(STEP_MINUTES)"
                    >
                      <ChevronUp class="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Startzeit verringern"
                      class="flex flex-1 items-center justify-center hover:bg-muted"
                      @click="stepStartTime(-STEP_MINUTES)"
                    >
                      <ChevronDown class="size-3" />
                    </button>
                  </div>
                </div>

                <span class="text-sm text-muted-foreground">–</span>

                <div class="flex h-8 w-24 overflow-hidden rounded-md border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                  <input
                    :value="endEditingText ?? formatMinutes(draft.endMinutes)"
                    type="text"
                    aria-label="Endzeit"
                    class="h-full w-16 bg-transparent text-center text-sm font-medium tabular-nums outline-none"
                    @focus="endEditingText = ''"
                    @input="endEditingText = ($event.target as HTMLInputElement).value"
                    @blur="handleEndBlur"
                    @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
                  >
                  <div class="flex w-8 shrink-0 flex-col border-l border-border">
                    <button
                      type="button"
                      aria-label="Endzeit erhöhen"
                      class="flex flex-1 items-center justify-center hover:bg-muted"
                      @click="stepEndTime(STEP_MINUTES)"
                    >
                      <ChevronUp class="size-3" />
                    </button>
                    <button
                      type="button"
                      aria-label="Endzeit verringern"
                      class="flex flex-1 items-center justify-center hover:bg-muted"
                      @click="stepEndTime(-STEP_MINUTES)"
                    >
                      <ChevronDown class="size-3" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Tabs (website variant="nav") -->
        <Tabs
          v-model="activeTab"
          class="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div class="shrink-0 border-b border-border px-6 pb-3.5">
            <TabsList variant="nav">
              <TabsTrigger
                v-if="draft.type === 'Essen'"
                value="recipe"
                variant="nav"
              >
                <CookingPot />
                Rezept
              </TabsTrigger>
              <TabsTrigger
                value="overview"
                variant="nav"
              >
                <FileText />
                Notizen & Anhänge
              </TabsTrigger>
              <TabsTrigger
                value="material"
                variant="nav"
              >
                <Package />
                Material
                <span
                  v-if="filledMaterialsCount > 0"
                  class="rounded-full bg-secondary px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground in-data-[state=active]:bg-background/80 in-data-[state=active]:text-foreground"
                >
                  {{ filledMaterialsCount }}
                </span>
              </TabsTrigger>
            </TabsList>
          </div>

          <!-- Scrollable Tab Content -->
          <div class="min-h-0 flex-1 overflow-y-auto p-6">
            <!-- TAB 1: Übersicht (Notizen + Anhänge) -->
            <TabsContent
              value="overview"
              class="m-0 flex flex-col gap-7"
            >
              <!-- Notizen (auto-hugging Rich Text Box with bottom Ghost Toolbar) -->
              <section class="flex flex-col gap-3">
                <h3 class="text-base font-semibold leading-6 text-foreground">
                  Notizen
                </h3>
                <div class="flex flex-col gap-4 rounded-lg border border-border bg-background px-4 pt-3.5 pb-3 transition-shadow focus-within:border-foreground/30 focus-within:ring-2 focus-within:ring-ring/20">
                  <div class="relative min-h-40">
                    <span
                      v-if="isNotesEmpty"
                      class="pointer-events-none absolute inset-0 text-sm leading-6 text-muted-foreground"
                    >
                      Notizen oder Ablauf hinzufügen …
                    </span>
                    <div
                      ref="notesEditorRef"
                      contenteditable="true"
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Notizen"
                      class="min-h-40 w-full text-sm leading-6 text-foreground outline-none [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:underline"
                      @input="handleNotesInput"
                    />
                  </div>

                  <div class="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Fett"
                      @mousedown.prevent="execFormat('bold')"
                    >
                      <Bold class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Kursiv"
                      @mousedown.prevent="execFormat('italic')"
                    >
                      <Italic class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Unterstrichen"
                      @mousedown.prevent="execFormat('underline')"
                    >
                      <Underline class="size-3.5" />
                    </Button>
                    <span class="mx-1 h-3.5 w-px bg-border" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Aufzählungsliste"
                      @mousedown.prevent="execFormat('insertUnorderedList')"
                    >
                      <List class="size-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Nummerierte Liste"
                      @mousedown.prevent="execFormat('insertOrderedList')"
                    >
                      <ListOrdered class="size-3.5" />
                    </Button>
                    <span class="mx-1 h-3.5 w-px bg-border" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Link einfügen"
                      @mousedown.prevent="execFormat('createLink')"
                    >
                      <Link2 class="size-3.5" />
                    </Button>
                  </div>
                </div>
              </section>

              <!-- Anhänge -->
              <section
                :class="cn(
                  'flex flex-col gap-3 rounded-xl transition-colors',
                  isDraggingFiles && 'bg-muted/60 ring-2 ring-dashed ring-ring',
                )"
                @dragover.prevent="isDraggingFiles = true"
                @dragleave.prevent="isDraggingFiles = false"
                @drop.prevent="handleFileDrop"
              >
                <div class="flex items-center justify-between gap-2">
                  <div class="flex items-center gap-2">
                    <h3 class="text-base font-semibold leading-6 text-foreground">
                      Anhänge
                    </h3>
                    <span
                      v-if="(draft.attachments?.length ?? 0) > 0"
                      class="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-muted-foreground"
                    >
                      {{ draft.attachments?.length }}
                    </span>
                  </div>

                  <input
                    ref="fileInputRef"
                    type="file"
                    multiple
                    :accept="ACCEPTED_FILES"
                    class="hidden"
                    @change="handleFileSelect"
                  >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    @click="fileInputRef?.click()"
                  >
                    <Plus class="size-3.5" />
                    Datei hinzufügen
                  </Button>
                </div>

                <!-- Attachment rows -->
                <div
                  v-if="(draft.attachments?.length ?? 0) > 0"
                  class="flex flex-col gap-2.5"
                >
                  <div
                    v-for="att in draft.attachments"
                    :key="att.id"
                    class="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5"
                  >
                    <div
                      :class="cn(
                        'flex size-9 shrink-0 items-center justify-center rounded-md text-[10px] font-bold',
                        fileBadgeMeta(att.ext).class,
                      )"
                    >
                      {{ fileBadgeMeta(att.ext).label }}
                    </div>
                    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span class="truncate text-sm font-medium text-foreground">
                        {{ att.name }}
                      </span>
                      <span class="truncate text-xs text-muted-foreground">
                        {{ att.ext.toUpperCase() }} · {{ att.sizeLabel }} · von {{ att.uploadedBy }}
                      </span>
                    </div>
                    <div class="flex shrink-0 items-center gap-0.5">
                      <Button
                        v-if="att.url"
                        as="a"
                        :href="att.url"
                        :download="att.name"
                        variant="ghost"
                        size="icon-xs"
                        :aria-label="`${att.name} herunterladen`"
                      >
                        <Download class="size-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        :aria-label="`${att.name} entfernen`"
                        @click="removeAttachment(att.id)"
                      >
                        <Trash2 class="size-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>

                <!-- Empty State Dropzone (compact single-line so Notizen leads visually) -->
                <button
                  v-else
                  type="button"
                  class="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-4 py-3.5 text-center text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
                  @click="fileInputRef?.click()"
                >
                  <Upload class="size-4 shrink-0" />
                  <span class="text-sm">
                    Dateien hier ablegen oder auswählen
                  </span>
                  <span class="text-xs text-muted-foreground/80">
                    · max. 15 MB
                  </span>
                </button>
              </section>
            </TabsContent>

            <!-- TAB 2: Material (exact RecipeModal Zutaten UX: Drag&Drop, Enter->Menge->Next Row, no unit dropdown) -->
            <TabsContent
              value="material"
              class="m-0 flex flex-col gap-2"
            >
              <!-- Column headers -->
              <div class="grid grid-cols-[minmax(0,1fr)_80px_76px] items-center gap-2.5 text-sm font-medium text-muted-foreground">
                <span>Material</span>
                <span>Menge</span>
                <span>Kategorie</span>
              </div>

              <!-- Draggable Material Rows (shared DraggableRowList component) -->
              <DraggableRowList
                ref="materialListRef"
                :items="draft.materials ?? []"
                grid-class="grid grid-cols-[minmax(0,1fr)_80px_76px] items-center gap-2.5"
                row-label="Material verschieben"
                @move="moveMaterial"
                @drag-start="() => { isDraggingMaterial = true; closeMaterialSuggestions() }"
                @drag-end="isDraggingMaterial = false"
              >
                <template #row="{ item, index }">

                  <!-- Material Name Input + Autocomplete Popover -->
                  <Popover
                    :open="activeMaterialRowId === item.id"
                    @update:open="(val) => { if (!val && activeMaterialRowId === item.id) closeMaterialSuggestions() }"
                  >
                    <PopoverAnchor as-child>
                      <div
                        :ref="(el) => setMaterialAnchorRef(item.id, el)"
                        class="relative min-w-0"
                      >
                        <div
                          v-if="getMaterialCompletionSuffix(item)"
                          aria-hidden="true"
                          class="pointer-events-none absolute inset-0 flex items-center overflow-hidden border border-transparent px-3 text-sm whitespace-pre"
                        >
                          <span class="invisible">{{ item.name }}</span>
                          <span class="text-muted-foreground">{{ getMaterialCompletionSuffix(item) }}</span>
                        </div>
                        <Input
                          :ref="(el) => setMaterialNameRef(item.id, el)"
                          v-model="item.name"
                          placeholder="Material"
                          aria-label="Material"
                          @focus="openMaterialSuggestions(item.id)"
                          @input="handleMaterialNameInput(item)"
                          @keydown="handleMaterialNameKeydown(item, $event)"
                        />
                      </div>
                    </PopoverAnchor>

                    <PopoverContent
                      align="start"
                      :side-offset="6"
                      class="w-(--reka-popover-trigger-width) min-w-[280px] overflow-hidden p-0"
                      @open-auto-focus.prevent
                      @interact-outside="(e) => { if (materialAnchorRefs.get(item.id)?.contains(e.target as Node)) e.preventDefault() }"
                    >
                      <MenuScrollContainer max-height="240px">
                        <button
                          v-for="(catItem, cIdx) in filteredCatalog"
                          :key="catItem.id"
                          type="button"
                          :disabled="catItem.blocked"
                          :class="cn(
                            'flex w-full items-center gap-2.5 rounded-sm px-2 py-2 text-left transition-colors',
                            catItem.blocked
                              ? 'cursor-not-allowed opacity-65'
                              : highlightedMaterialIndex === cIdx
                                ? 'bg-accent text-accent-foreground'
                                : 'hover:bg-accent hover:text-accent-foreground',
                          )"
                          @mouseenter="() => { if (!catItem.blocked) highlightedMaterialIndex = cIdx }"
                          @click="selectCatalogMaterialForRow(item, catItem)"
                        >
                          <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                            <component
                              :is="getMaterialCategoryIcon(catItem.category)"
                              class="size-3.5"
                            />
                          </span>
                          <span
                            :class="cn(
                              'min-w-0 flex-1 truncate text-sm font-medium',
                              catItem.blocked ? 'text-muted-foreground' : 'text-foreground',
                            )"
                          >
                            {{ catItem.name }}
                          </span>
                          <span
                            v-if="catItem.blocked"
                            class="shrink-0 rounded-full bg-status-defect px-2 py-0.5 text-xs font-medium text-status-defect-foreground"
                          >
                            Belegt
                          </span>
                          <span
                            v-else
                            class="shrink-0 text-xs text-muted-foreground"
                          >
                            {{ catItem.available }} frei
                          </span>
                        </button>
                      </MenuScrollContainer>
                    </PopoverContent>
                  </Popover>

                  <!-- Menge (no unit dropdown, Enter -> next row) -->
                  <Input
                    :ref="(el) => setMaterialAmountRef(item.id, el)"
                    :model-value="item.amount"
                    type="number"
                    min="1"
                    :max="item.maxAvailable"
                    aria-label="Menge"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    @update:model-value="(val) => updateMaterialAmount(item, val)"
                    @keydown.enter.prevent="handleMaterialAmountEnter(index)"
                  />

                  <!-- Real Kategorie DropdownMenu (monochrome pill style) -->
                  <DropdownMenu>
                    <DropdownMenuTrigger as-child>
                      <button
                        type="button"
                        aria-label="Kategorie wählen"
                        :class="cn(
                          'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background text-sm shadow-xs transition-colors outline-none hover:bg-accent/50 focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                          item.category ? 'p-1' : 'px-2.5 text-muted-foreground',
                        )"
                      >
                        <template v-if="item.category">
                          <span class="flex h-full w-full items-center justify-between rounded-md bg-secondary px-2 text-foreground">
                            <component
                              :is="getMaterialCategoryIcon(item.category)"
                              class="size-3.5 shrink-0"
                            />
                            <ChevronDown class="size-3 text-muted-foreground" />
                          </span>
                        </template>
                        <template v-else>
                          <Tag class="size-3.5 shrink-0" />
                          <ChevronDown class="size-3 shrink-0 opacity-60" />
                        </template>
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      class="w-48"
                    >
                      <DropdownMenuItem
                        v-for="cat in materialCategories"
                        :key="cat.label"
                        class="gap-2.5 px-2 py-1.5"
                        @select="setMaterialCategory(item, cat.label)"
                      >
                        <span class="flex size-6 shrink-0 items-center justify-center rounded-md bg-secondary text-foreground">
                          <component
                            :is="cat.icon"
                            class="size-3.5"
                          />
                        </span>
                        <span class="min-w-0 flex-1 truncate text-sm font-medium text-foreground">
                          {{ cat.label }}
                        </span>
                        <Check
                          v-if="item.category === cat.label"
                          class="size-3.5 shrink-0 text-muted-foreground"
                        />
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>

                  <!-- Remove button (absolutely positioned in right 24px margin, symmetric to GripVertical) -->
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    :aria-label="`${item.name || 'Zeile'} entfernen`"
                    :class="cn(
                      'absolute top-1/2 -right-6 -translate-y-1/2 text-muted-foreground transition-opacity hover:text-destructive',
                      (draft.materials?.length ?? 0) <= 1 && !item.name
                        ? 'pointer-events-none opacity-0'
                        : 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100',
                    )"
                    @click="removeMaterial(item.id)"
                  >
                    <X class="size-3.5" />
                  </Button>
                </template>

                <template #ghost="{ item }">
                  <Input
                    :model-value="item.name"
                    placeholder="Material"
                    readonly
                    tabindex="-1"
                  />
                  <Input
                    :model-value="item.amount"
                    type="number"
                    placeholder="1"
                    readonly
                    tabindex="-1"
                    class="text-right tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  />
                  <div
                    :class="cn(
                      'flex h-9 w-full items-center justify-between rounded-md border border-input bg-background text-sm shadow-xs',
                      item.category ? 'p-1' : 'px-2.5 text-muted-foreground',
                    )"
                  >
                    <template v-if="item.category">
                      <span class="flex h-full w-full items-center justify-between rounded-md bg-secondary px-2 text-foreground">
                        <component
                          :is="getMaterialCategoryIcon(item.category)"
                          class="size-3.5 shrink-0"
                        />
                        <ChevronDown class="size-3 text-muted-foreground" />
                      </span>
                    </template>
                    <template v-else>
                      <Tag class="size-3.5 shrink-0" />
                      <ChevronDown class="size-3 shrink-0 opacity-60" />
                    </template>
                  </div>
                </template>

                <template #footer>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    class="w-fit"
                    @click="addMaterialRow"
                  >
                    <Plus class="size-4" />
                    Material hinzufügen
                  </Button>
                </template>
              </DraggableRowList>
            </TabsContent>

            <!-- TAB 3: Rezept (only for Essen blocks) -->
            <TabsContent
              v-if="draft.type === 'Essen'"
              value="recipe"
              class="m-0 flex flex-col gap-5"
            >
              <!-- Selected Recipe -->
              <template v-if="selectedRecipe">
                <div class="flex items-center gap-3.5 rounded-xl border border-border bg-card p-3">
                  <div class="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-secondary text-muted-foreground">
                    <img
                      v-if="selectedRecipe.imageUrl"
                      :src="selectedRecipe.imageUrl"
                      :alt="selectedRecipe.name"
                      class="size-full object-cover"
                    >
                    <UtensilsCrossed
                      v-else
                      class="size-5"
                    />
                  </div>
                  <div class="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span class="truncate text-sm font-semibold text-foreground">
                      {{ selectedRecipe.name }}
                    </span>
                    <span class="truncate text-xs text-muted-foreground">
                      {{ selectedRecipe.diet }}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Rezept entfernen"
                    @click="clearRecipe"
                  >
                    <Trash2 class="size-4" />
                  </Button>
                </div>

                <!-- Zutaten Table (monochrome icon before category name) -->
                <section
                  v-if="selectedRecipe.ingredients.length"
                  class="flex flex-col gap-2.5"
                >
                  <div class="flex items-center justify-between">
                    <h3 class="text-base font-semibold leading-6 text-foreground">
                      Zutaten
                    </h3>
                    <span class="text-xs text-muted-foreground">
                      {{ selectedRecipe.ingredients.length }} Zutaten · für {{ selectedRecipe.portions }} Portionen
                    </span>
                  </div>
                  <div class="overflow-hidden rounded-lg border border-border bg-card">
                    <div
                      v-for="(ing, idx) in selectedRecipe.ingredients"
                      :key="ing.name"
                      :class="cn(
                        'grid grid-cols-[minmax(0,1fr)_84px_150px] items-center gap-3 px-3.5 py-2.5 text-sm',
                        idx < selectedRecipe.ingredients.length - 1 && 'border-b border-border',
                      )"
                    >
                      <span class="truncate font-medium text-foreground">{{ ing.name }}</span>
                      <span class="font-medium tabular-nums text-foreground">{{ ing.amount }}</span>
                      <span class="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                        <component
                          :is="ingredientCategoryIcon(ing.category)"
                          class="size-3.5 shrink-0"
                        />
                        <span class="truncate">{{ ing.category }}</span>
                      </span>
                    </div>
                  </div>
                </section>

                <!-- Anleitung Steps (matching RecipeStepEditor.vue spacing + inline chips) -->
                <section
                  v-if="selectedRecipe.steps.length"
                  class="flex flex-col gap-6"
                >
                  <div class="flex items-center justify-between">
                    <h3 class="text-base font-semibold leading-6 text-foreground">
                      Anleitung
                    </h3>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      as="a"
                      href="/kochbuch"
                    >
                      Im Kochbuch öffnen
                      <ArrowUpRight class="size-3.5" />
                    </Button>
                  </div>

                  <div
                    v-for="(step, idx) in selectedRecipe.steps"
                    :key="step.title"
                    class="flex flex-col gap-2.5"
                  >
                    <div class="flex items-center gap-2">
                      <span class="flex size-6 items-center justify-center rounded-md bg-secondary text-xs font-medium text-muted-foreground">
                        {{ idx + 1 }}
                      </span>
                      <span class="text-sm font-semibold text-foreground">
                        {{ step.title }}
                      </span>
                    </div>

                    <div class="flex flex-col gap-2 pl-8">
                      <p
                        v-for="(line, lIdx) in step.lines"
                        :key="lIdx"
                        class="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm leading-7 text-foreground"
                      >
                        <template
                          v-for="(seg, sIdx) in line"
                          :key="sIdx"
                        >
                          <span
                            v-if="seg.chip"
                            class="inline-flex items-center rounded-md border border-border bg-secondary px-2.5 py-0.5 text-xs font-medium text-foreground"
                          >
                            {{ seg.chip }}
                          </span>
                          <span v-else>{{ seg.text }}</span>
                        </template>
                      </p>
                      <span class="text-xs text-muted-foreground">
                        {{ step.ingredientCount }} {{ step.ingredientCount === 1 ? 'Zutat' : 'Zutaten' }}
                      </span>
                    </div>
                  </div>
                </section>
              </template>

              <!-- Empty Recipe State (Search + Neues Rezept) -->
              <template v-else>
                <div class="flex items-center gap-2.5">
                  <div class="flex h-9 flex-1 items-center gap-2 rounded-md border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
                    <Search class="size-4 shrink-0 text-muted-foreground" />
                    <input
                      v-model="recipeQuery"
                      type="text"
                      placeholder="Rezept suchen …"
                      aria-label="Rezept suchen"
                      class="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
                    >
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    class="shrink-0"
                    @click="recipeModalOpen = true"
                  >
                    <Plus class="size-4" />
                    Neues Rezept
                  </Button>
                </div>

                <div class="overflow-hidden rounded-md border border-border bg-popover p-1 shadow-xs">
                  <button
                    v-for="recipe in filteredRecipes"
                    :key="recipe.id"
                    type="button"
                    class="flex w-full items-center gap-3 rounded-sm px-2 py-2 text-left transition-colors hover:bg-accent hover:text-accent-foreground"
                    @click="selectRecipe(recipe)"
                  >
                    <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                      <UtensilsCrossed class="size-4" />
                    </span>
                    <span class="flex min-w-0 flex-1 flex-col">
                      <span class="truncate text-sm font-medium text-foreground">{{ recipe.name }}</span>
                      <span class="truncate text-xs text-muted-foreground">{{ recipe.diet }}</span>
                    </span>
                  </button>
                </div>
              </template>
            </TabsContent>
          </div>
        </Tabs>

        <!-- Delete Confirmation AlertDialog -->
        <AlertDialog v-model:open="deleteDialogOpen">
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Block wirklich löschen?</AlertDialogTitle>
              <AlertDialogDescription>
                Der Block „{{ draft.title || 'Neuer Block' }}“ wird inkl. aller Notizen, Anhänge und Material-Zuordnungen entfernt.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Abbrechen</AlertDialogCancel>
              <AlertDialogAction
                :class="buttonVariants({ variant: 'destructive' })"
                @click="confirmDelete"
              >
                Block löschen
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <!-- Neues Rezept Modal -->
        <RecipeModal
          v-model:open="recipeModalOpen"
          @save="handleRecipeCreated"
        />
      </template>
    </SheetContent>
  </Sheet>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import {
  AlertTriangle,
  ArrowRightToLine,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronRight,
  CircleCheck,
  Copy,
  FileText,
  MessageSquareText,
  Package,
  Pencil,
  Tent,
  Trash2,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetTitle,
} from '@/components/ui/sheet'
import {
  TableBody,
  TableCell,
  TableRow,
} from '@/components/ui/table'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import DataTable, { type DataTableColumn } from '@/components/common/DataTable.vue'
import MobileBackButton from '@/components/common/MobileBackButton.vue'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { useMaterialReturn } from '@/composables/useMaterialReturn'
import MaterialIconWrapper from './MaterialIconWrapper.vue'
import MaterialStatusBadge from './MaterialStatusBadge.vue'
import TableCellMaterial from './TableCellMaterial.vue'
import {
  type Material,
  type MaterialLogEntry,
  type MaterialLogType,
  type MaterialRow,
  appendMaterialRows,
  categories,
  resolveMaterialIcon,
} from './materialConfig'

const props = defineProps<{
  material: Material | null
}>()

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  selectBelongsTo: [belongsTo: string]
  proposeChange: [material: Material]
  reportDamage: [material: Material]
}>()

const { user: currentUser } = useCurrentUser()
const { getRecordsForMaterial } = useMaterialReturn()
const currentUserName = computed(() =>
  currentUser.value.firstName?.trim() || 'Frontend Developer',
)

const contentColumns: DataTableColumn[] = [
  { key: 'item', label: 'Item', colClass: 'min-w-[240px]' },
  { key: 'quantity', label: 'Menge', colClass: 'w-20' },
  { key: 'targetQuantity', label: 'Soll', colClass: 'w-20' },
  { key: 'status', label: 'Status', colClass: 'w-34' },
]

const activeTab = ref<'overview' | 'content'>('overview')
const expandedIds = ref<number[]>([])
const inventoryCopied = ref(false)

// Logbuch-Composer & Bearbeitung eigener Einträge
const newNoteText = ref('')
const editingEntryId = ref<string | null>(null)
const editNoteText = ref('')

// Foto-Lightbox für Logbuch-Anhänge
const previewDialogOpen = ref(false)
const previewEntry = ref<MaterialLogEntry | null>(null)

// TODO(backend): Logbuch-Einträge pro Material über API laden & persistieren
const localLogsByMaterialId = reactive<Record<number, MaterialLogEntry[]>>({})

const hasChildren = computed(() => Boolean(props.material?.children?.length))

const inventoryNumber = computed(() =>
  props.material?.inventoryNumber ?? 'DB-K-8059-E7C5-C200',
)

const lastCheckedText = computed(() => {
  const checked = props.material?.lastChecked
  if (checked) return `${checked.date} · ${checked.by}`
  // TODO(backend): Echten letzten Inventur-/Prüfzeitpunkt liefern
  return '12. Mai · Benjamin'
})

function buildFallbackLog(material: Material): MaterialLogEntry[] {
  const entries: MaterialLogEntry[] = []

  if (material.status === 'Defekt' || material.status === 'Beschädigt') {
    entries.push({
      id: `log-dmg-${material.id}`,
      type: 'damage',
      date: '14. Okt.',
      title: `Status: ${material.status}`,
      text: 'Schaden festgestellt und zur Prüfung vermerkt.',
      author: 'Hannah',
    })
  }

  // TODO(backend): Echte Logbuch-Einträge später aus der API laden
  entries.push(
    {
      id: `log-${material.id}-1`,
      type: 'booking',
      date: '10.–12. Okt.',
      title: 'Stufenwochenende',
      text: 'Vollständig und trocken zurückgegeben.',
      author: currentUserName.value,
    },
    {
      id: `log-${material.id}-2`,
      type: 'note',
      date: '26. Juli',
      title: 'Hinweis',
      text: 'Leicht feucht eingepackt, im Materialkeller gelüftet.',
      author: 'Hannah',
    },
    {
      id: `log-${material.id}-3`,
      type: 'checked',
      date: '12. Mai',
      title: 'Geprüft & OK',
      author: 'Benjamin',
    },
  )

  return entries
}

watch(
  () => props.material?.id,
  (id) => {
    activeTab.value = 'overview'
    newNoteText.value = ''
    editingEntryId.value = null
    editNoteText.value = ''
    inventoryCopied.value = false

    const firstChildIds = (props.material?.children ?? [])
      .filter(child => Boolean(child.children?.length))
      .map(child => child.id)
    expandedIds.value = firstChildIds

    if (id !== undefined && props.material && !(id in localLogsByMaterialId)) {
      localLogsByMaterialId[id] = props.material.logEntries?.length
        ? props.material.logEntries.map(entry => ({ ...entry }))
        : buildFallbackLog(props.material)
    }
  },
  { immediate: true },
)

function formatShortDateDe(isoString: string): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: 'short',
    }).format(new Date(isoString))
  }
  catch {
    return ''
  }
}

const currentLogEntries = computed<MaterialLogEntry[]>(() => {
  const material = props.material
  if (!material) return []

  const returnEntries: MaterialLogEntry[] = getRecordsForMaterial(material).map(record => ({
    id: `log-ret-${record.id}`,
    type: record.status === 'Im Lager' ? 'checked' : 'damage',
    date: formatShortDateDe(record.returnedAt),
    title: `Rückgabe · ${record.status}`,
    text: record.note || undefined,
    author: record.returnedBy,
    photoUrl: record.photoPreviewUrl ?? null,
    photoName: record.photoName ?? null,
  }))

  return [...returnEntries, ...(localLogsByMaterialId[material.id] ?? [])]
})

function openPhotoPreview(entry: MaterialLogEntry) {
  if (!entry.photoUrl) return
  previewEntry.value = entry
  previewDialogOpen.value = true
}

const logTypeMeta: Record<MaterialLogType, { icon: typeof Calendar; dotClass: string }> = {
  booking: {
    icon: Calendar,
    dotClass: 'bg-muted-foreground/60',
  },
  note: {
    icon: MessageSquareText,
    dotClass: 'bg-primary/70',
  },
  checked: {
    icon: CircleCheck,
    dotClass: 'bg-status-in-stock-dot',
  },
  damage: {
    icon: AlertTriangle,
    dotClass: 'bg-status-damaged-dot',
  },
}

function canEditEntry(entry: MaterialLogEntry): boolean {
  return entry.type === 'note' && entry.author === currentUserName.value
}

function formatTodayShortDe(): string {
  return new Intl.DateTimeFormat('de-DE', {
    day: '2-digit',
    month: 'short',
  }).format(new Date())
}

function submitNewNote() {
  const text = newNoteText.value.trim()
  const id = props.material?.id
  if (!text || id === undefined) return

  const entry: MaterialLogEntry = {
    id: `log-note-${Date.now()}`,
    type: 'note',
    date: formatTodayShortDe(),
    title: 'Notiz',
    text,
    author: currentUserName.value,
  }

  localLogsByMaterialId[id] = [entry, ...(localLogsByMaterialId[id] ?? [])]
  newNoteText.value = ''
  // TODO(backend): Neuen Logbuch-Eintrag per API speichern
  toast.success('Notiz im Logbuch gespeichert.')
}

function startEditingEntry(entry: MaterialLogEntry) {
  if (!canEditEntry(entry)) return
  editingEntryId.value = entry.id
  editNoteText.value = entry.text ?? ''
}

function cancelEditingEntry() {
  editingEntryId.value = null
  editNoteText.value = ''
}

function saveEditedEntry(entry: MaterialLogEntry) {
  const text = editNoteText.value.trim()
  if (!text || !canEditEntry(entry)) return
  entry.text = text
  editingEntryId.value = null
  editNoteText.value = ''
  // TODO(backend): Geänderten eigenen Logbuch-Eintrag per API speichern
  toast.success('Notiz aktualisiert.')
}

function deleteEntry(entryId: string) {
  const id = props.material?.id
  if (id === undefined) return
  const target = (localLogsByMaterialId[id] ?? []).find(e => e.id === entryId)
  if (!target || !canEditEntry(target)) return

  localLogsByMaterialId[id] = (localLogsByMaterialId[id] ?? []).filter(e => e.id !== entryId)
  // TODO(backend): Eigenen Logbuch-Eintrag per API löschen
  toast.success('Notiz gelöscht.')
}

function copyInventoryNumber() {
  navigator.clipboard?.writeText(inventoryNumber.value).catch(() => {})
  inventoryCopied.value = true
  toast.success('Inventarnummer kopiert.')
  window.setTimeout(() => {
    inventoryCopied.value = false
  }, 1500)
}

function handleBookingClick(actionName: string) {
  toast.info(`Buchung „${actionName}“ — Direktlink zur Aktionsplanung folgt.`)
}

function isExpanded(id: number) {
  return expandedIds.value.includes(id)
}

function toggleExpanded(id: number) {
  if (isExpanded(id)) {
    expandedIds.value = expandedIds.value.filter(entry => entry !== id)
  }
  else {
    expandedIds.value = [...expandedIds.value, id]
  }
}

const contentRows = computed<MaterialRow[]>(() => {
  const children = props.material?.children ?? []
  if (children.length === 0) return []

  const rows: MaterialRow[] = []
  appendMaterialRows(
    children,
    0,
    [],
    item => Boolean(item.children?.length && isExpanded(item.id)),
    rows,
  )
  return rows
})

function countContentStats(items: Material[]): { total: number; intact: number } {
  return items.reduce(
    (acc, item) => {
      acc.total += 1
      if (item.status === 'Im Lager' || item.status === 'Außer Haus') {
        acc.intact += 1
      }
      if (item.children?.length) {
        const nested = countContentStats(item.children)
        acc.total += nested.total
        acc.intact += nested.intact
      }
      return acc
    },
    { total: 0, intact: 0 },
  )
}

const contentStats = computed(() =>
  countContentStats(props.material?.children ?? []),
)

const belongsToIcon = computed(() => {
  const value = props.material?.belongsTo
  if (!value) return Package
  if (value.startsWith('Kothe') || value.startsWith('Sudan')) return Tent
  return Package
})
</script>

<template>
  <Sheet v-model:open="open">
    <SheetContent
      side="right"
      variant="floating"
      :show-close-button="false"
      class="flex w-full max-w-none flex-col gap-0 overflow-hidden p-0 md:w-[640px] md:max-w-[640px]"
      @close-auto-focus.prevent
    >
      <template v-if="material">
        <SheetTitle class="sr-only">
          {{ material.name }}
        </SheetTitle>
        <SheetDescription class="sr-only">
          Detailansicht für {{ material.name }}
        </SheetDescription>

        <!-- Header mit Zurück (Mobile), Name (mittig auf Mobile), Status und Schließen (Desktop) -->
        <div class="grid shrink-0 grid-cols-[2rem_1fr_auto] items-center gap-2 border-b border-border px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 md:flex md:justify-between md:gap-3 md:px-6 md:py-3.5">
          <MobileBackButton
            aria-label="Zurück zur Übersicht"
            @click="open = false"
          />

          <div class="flex min-w-0 flex-col items-center text-center md:flex-row md:items-center md:gap-3 md:text-left">
            <MaterialIconWrapper
              :icon="resolveMaterialIcon(material)"
              class="hidden size-9 shrink-0 md:flex [&_svg]:size-5"
            />
            <div class="flex min-w-0 flex-col">
              <h2 class="truncate text-base font-semibold leading-6 text-foreground md:text-lg">
                {{ material.name }}
              </h2>
              <span class="truncate text-xs font-medium text-muted-foreground">
                {{ material.subCategory ?? categories[material.category].label }}
              </span>
            </div>
          </div>

          <div class="flex shrink-0 items-center justify-end gap-2">
            <MaterialStatusBadge :status="material.status" />
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="hidden md:inline-flex"
              aria-label="Schließen"
              @click="open = false"
            >
              <ArrowRightToLine class="size-4" />
            </Button>
          </div>
        </div>

        <!-- Scrollable Body -->
        <ScrollArea class="min-h-0 flex-1 overflow-hidden">
          <!-- Klare Materialgruppen-Zuordnung als erstes Element -->
          <div
            v-if="material.belongsTo"
            class="border-b border-border px-5 py-2 md:px-6"
          >
            <button
              type="button"
              class="group -mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="emit('selectBelongsTo', material.belongsTo)"
            >
              <div class="flex size-8 shrink-0 items-center justify-center rounded-md bg-secondary text-secondary-foreground">
                <component
                  :is="belongsToIcon"
                  class="size-4"
                />
              </div>
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Gehört zur Materialgruppe
                </span>
                <span class="truncate text-sm font-semibold leading-5 text-foreground">
                  {{ material.belongsTo }}
                </span>
              </div>
              <span class="flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground">
                Gruppe öffnen
                <ArrowUpRight class="size-3.5" />
              </span>
            </button>
          </div>

          <!-- Offenes Stammdaten-Raster ohne Rahmen-Kasten -->
          <div class="border-b border-border px-5 py-4 md:px-6">
            <div class="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3">
              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Menge
                </span>
                <span class="truncate text-sm font-medium leading-5 text-foreground tabular-nums">
                  {{ material.quantity }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Lagerort
                </span>
                <span
                  class="truncate text-sm font-medium leading-5 text-foreground"
                  :title="material.location"
                >
                  {{ material.location }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Kategorie
                </span>
                <span class="truncate text-sm font-medium leading-5 text-foreground">
                  {{ categories[material.category].label }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Inventarnummer
                </span>
                <div class="flex min-w-0 items-center gap-1">
                  <span
                    class="truncate font-mono text-xs font-medium leading-5 text-foreground"
                    :title="inventoryNumber"
                  >
                    {{ inventoryNumber }}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-xs"
                    class="shrink-0 text-muted-foreground hover:text-foreground"
                    aria-label="Inventarnummer kopieren"
                    @click="copyInventoryNumber"
                  >
                    <Check
                      v-if="inventoryCopied"
                      class="size-3.5"
                    />
                    <Copy
                      v-else
                      class="size-3.5"
                    />
                  </Button>
                </div>
              </div>

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Schadenssperre
                </span>
                <span
                  class="truncate text-sm font-medium leading-5 text-foreground"
                  :title="material.damageLock ?? 'Keine Sperre'"
                >
                  {{ material.damageLock ?? 'Keine Sperre' }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col gap-0.5">
                <span class="text-xs font-medium leading-4 text-muted-foreground">
                  Zuletzt geprüft
                </span>
                <span
                  class="truncate text-sm font-medium leading-5 text-foreground"
                  :title="lastCheckedText"
                >
                  {{ lastCheckedText }}
                </span>
              </div>
            </div>
          </div>

          <!-- Sticky Tabs (nur wenn Inhalt vorhanden) -->
          <Tabs
            v-model="activeTab"
            class="flex flex-col gap-0"
          >
            <div
              v-if="hasChildren"
              class="sticky top-0 z-10 border-b border-border bg-background px-5 pt-1 pb-3 md:px-6"
            >
              <TabsList variant="nav">
                <TabsTrigger
                  value="overview"
                  variant="nav"
                >
                  <FileText />
                  Übersicht
                </TabsTrigger>
                <TabsTrigger
                  value="content"
                  variant="nav"
                >
                  <Package />
                  Inhalt
                  <span class="ml-0.5 text-xs text-muted-foreground tabular-nums">
                    {{ contentStats.total }}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            <!-- Tab: Übersicht (Geplante Buchung + Einheitliches Logbuch) -->
            <TabsContent
              value="overview"
              class="m-0 flex flex-col gap-6 px-5 pt-4 pb-6 md:px-6"
            >
              <!-- 1. Geplante Buchung -->
              <section class="flex flex-col gap-1.5 border-b border-border pb-4">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Nächste Buchung
                </h3>

                <button
                  v-if="material.nextBooking"
                  type="button"
                  class="group -mx-2.5 flex w-[calc(100%+1.25rem)] items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  @click="handleBookingClick(material.nextBooking.actionName)"
                >
                  <Calendar class="size-4 shrink-0 text-muted-foreground" />
                  <div class="flex min-w-0 flex-1 flex-col">
                    <span class="truncate text-sm font-medium text-foreground">
                      {{ material.nextBooking.actionName }}
                    </span>
                    <span class="text-xs text-muted-foreground tabular-nums">
                      {{ material.nextBooking.dateRange }}
                    </span>
                  </div>
                  <ChevronRight class="size-4 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100" />
                </button>

                <p
                  v-else
                  class="text-sm text-muted-foreground"
                >
                  Aktuell nicht verplant.
                </p>
              </section>

              <!-- 2. Einheitliches Logbuch -->
              <section class="flex flex-col gap-3">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Logbuch
                </h3>

                <!-- Direkteingabe ohne zusätzlichen Rahmen / ohne Layout-Sprung -->
                <form
                  class="flex items-center gap-2"
                  @submit.prevent="submitNewNote"
                >
                  <Input
                    v-model="newNoteText"
                    placeholder="Notiz nachtragen (z. B. noch leicht feucht) …"
                    aria-label="Neue Logbuch-Notiz"
                    class="h-8 flex-1 text-sm"
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    size="sm"
                    class="shrink-0"
                    :disabled="!newNoteText.trim()"
                  >
                    Eintragen
                  </Button>
                </form>

                <!-- Zeitstrahl -->
                <div
                  v-if="currentLogEntries.length > 0"
                  class="flex flex-col"
                >
                  <div
                    v-for="(entry, idx) in currentLogEntries"
                    :key="entry.id"
                    class="group relative flex items-stretch gap-3"
                  >
                    <!-- Timeline-Spur -->
                    <div
                      class="relative flex w-4 shrink-0 justify-center"
                      aria-hidden="true"
                    >
                      <span
                        class="absolute w-px bg-border"
                        :class="[
                          idx === 0 ? 'top-3.5' : 'top-0',
                          idx === currentLogEntries.length - 1 ? 'bottom-[calc(100%-0.875rem)]' : 'bottom-0',
                        ]"
                      />
                      <span
                        class="relative z-10 mt-2.5 size-2.5 shrink-0 rounded-full border-2 border-background"
                        :class="logTypeMeta[entry.type].dotClass"
                      />
                    </div>

                    <!-- Eintrag -->
                    <div class="mb-3 flex min-w-0 flex-1 flex-col gap-1">
                      <div class="flex min-w-0 items-center justify-between gap-2">
                        <div class="flex min-w-0 items-center gap-2">
                          <span class="shrink-0 text-xs font-medium text-muted-foreground tabular-nums">
                            {{ entry.date }}
                          </span>
                          <span class="truncate text-sm font-medium text-foreground">
                            {{ entry.title }}
                          </span>
                          <span
                            v-if="entry.author"
                            class="shrink-0 text-xs text-muted-foreground/80"
                          >
                            · {{ entry.author }}
                          </span>
                        </div>

                        <!-- Nur eigene Notizen bearbeitbar; fremde Einträge bleiben read-only -->
                        <div
                          v-if="canEditEntry(entry) && editingEntryId !== entry.id"
                          class="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
                        >
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            class="text-muted-foreground hover:text-foreground"
                            aria-label="Eigene Notiz bearbeiten"
                            @click="startEditingEntry(entry)"
                          >
                            <Pencil class="size-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            class="text-muted-foreground hover:text-destructive"
                            aria-label="Eigene Notiz löschen"
                            @click="deleteEntry(entry.id)"
                          >
                            <Trash2 class="size-3.5" />
                          </Button>
                        </div>
                      </div>

                      <!-- Inline-Bearbeitung nur für eigene Notiz -->
                      <form
                        v-if="editingEntryId === entry.id"
                        class="flex items-center gap-2 pt-0.5"
                        @submit.prevent="saveEditedEntry(entry)"
                      >
                        <Input
                          v-model="editNoteText"
                          aria-label="Eigene Notiz bearbeiten"
                          class="h-8 text-sm"
                          autofocus
                        />
                        <Button
                          type="submit"
                          size="xs"
                          :disabled="!editNoteText.trim()"
                        >
                          Speichern
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          @click="cancelEditingEntry"
                        >
                          Abbrechen
                        </Button>
                      </form>

                      <p
                        v-else-if="entry.text"
                        class="rounded-md bg-muted/40 px-2.5 py-1.5 text-xs leading-4 text-muted-foreground"
                      >
                        {{ entry.text }}
                      </p>

                      <!-- Angehängtes Foto (z. B. aus Rückgabe) -->
                      <button
                        v-if="entry.photoUrl"
                        type="button"
                        class="mt-1 inline-flex w-fit cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-muted/30 p-1.5 pr-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        :aria-label="`Foto ansehen: ${entry.photoName || entry.title}`"
                        @click="openPhotoPreview(entry)"
                      >
                        <img
                          :src="entry.photoUrl"
                          :alt="entry.photoName || `Angehängtes Foto zu ${entry.title}`"
                          class="size-12 shrink-0 rounded-md object-cover"
                        >
                        <div class="flex min-w-0 flex-col">
                          <span class="max-w-48 truncate text-xs font-medium text-foreground">
                            {{ entry.photoName || 'Foto ansehen' }}
                          </span>
                          <span class="text-xs text-muted-foreground">
                            Zum Vergrößern anklicken
                          </span>
                        </div>
                      </button>
                    </div>
                  </div>
                </div>

                <p
                  v-else
                  class="text-sm text-muted-foreground"
                >
                  Noch keine Einträge im Logbuch.
                </p>
              </section>
            </TabsContent>

            <!-- Tab: Inhalt (nur bei Containern / Einträgen mit Kindern) -->
            <TabsContent
              v-if="hasChildren"
              value="content"
              class="m-0 flex flex-col gap-3 px-5 pt-4 pb-6 md:px-6"
            >
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-sm font-medium leading-5 text-muted-foreground">
                  Enthaltene Teile
                </h3>
                <span class="text-xs font-medium text-muted-foreground">
                  {{ contentStats.intact }} von {{ contentStats.total }} Teilen intakt
                </span>
              </div>

              <DataTable
                :columns="contentColumns"
                :empty="contentRows.length === 0"
                table-class="min-w-[560px]"
              >
                <TableBody class="[&_tr:not(:last-child)>td:not(:first-child)]:border-b [&_tr:not(:last-child)>td:not(:first-child)]:border-border">
                  <TableRow
                    v-for="(row, rowIndex) in contentRows"
                    :key="row.material.id"
                    class="h-14 border-b-0 font-medium hover:bg-muted/50"
                  >
                    <TableCell class="relative p-0">
                      <TableCellMaterial
                        :name="row.material.name"
                        :kategorie="row.material.subCategory ?? categories[row.material.category].label"
                        :icon="resolveMaterialIcon(row.material)"
                        :is-group="row.isGroup"
                        :state="Boolean(row.material.children?.length && isExpanded(row.material.id)) ? 'Open' : 'Default'"
                        :lines="row.lines"
                        :expand-disabled="!row.material.children?.length"
                        @toggle="toggleExpanded(row.material.id)"
                      />
                      <div
                        v-if="rowIndex < contentRows.length - 1"
                        class="pointer-events-none absolute bottom-0 right-0 h-px bg-border"
                        :style="{ left: `${row.separatorOffsetPx}px` }"
                        aria-hidden="true"
                      />
                    </TableCell>
                    <TableCell>{{ row.material.quantity }}</TableCell>
                    <TableCell>{{ row.material.targetQuantity ?? row.material.quantity }}</TableCell>
                    <TableCell>
                      <MaterialStatusBadge :status="row.material.status" />
                    </TableCell>
                  </TableRow>
                </TableBody>
              </DataTable>
            </TabsContent>
          </Tabs>
        </ScrollArea>

        <!-- Footer -->
        <SheetFooter class="flex-row items-center justify-end gap-2 border-t border-border bg-secondary/50 px-5 py-3 md:px-6">
          <Button
            variant="ghost"
            size="sm"
            @click="emit('proposeChange', material)"
          >
            Änderung vorschlagen
          </Button>
          <Button
            variant="outline"
            size="sm"
            @click="emit('reportDamage', material)"
          >
            Schaden melden
          </Button>
        </SheetFooter>
      </template>
    </SheetContent>
  </Sheet>

  <PhotoPreviewDialog
    v-model:open="previewDialogOpen"
    :src="previewEntry?.photoUrl ?? null"
    :alt="previewEntry?.photoName || previewEntry?.title || 'Angehängtes Foto'"
    :title="previewEntry?.photoName || previewEntry?.title || 'Angehängtes Foto'"
    :meta="previewEntry ? [previewEntry.date, previewEntry.title, previewEntry.author].filter(Boolean).join(' · ') : undefined"
    :description="previewEntry?.text"
  />
</template>

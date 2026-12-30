<script setup lang="ts">
import { formatDateDe } from '@/lib/format'
import { computed, onBeforeUnmount, ref } from 'vue'
import { toast } from 'vue-sonner'
import { useOrganizationModules } from '@/composables/useOrganizationModules'
import { usePermissions } from '@/composables/usePermissions'
import { compressImageToWebP, IMAGE_COMPRESSION_PRESETS } from '@/lib/imageCompression'
import {
  MAX_MATERIAL_LOG_PHOTO_BYTES,
  inferMaterialLogPhotoMimeType,
} from '@/lib/materialLogEntries'
import {
  AlertTriangle,
  ArrowUpRight,
  Calendar,
  Check,
  ChevronDown,
  CircleCheck,
  History,
  ImagePlus,
  Lock,
  LockOpen,
  MessageSquareText,
  Pencil,
  Pin,
  PinOff,
  Trash2,
  X,
} from '@lucide/vue'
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
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Textarea } from '@/components/ui/textarea'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupTextarea,
} from '@/components/ui/input-group'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'
import PhotoPreviewDialog from '@/components/common/PhotoPreviewDialog.vue'
import MaterialPinnedNotes from './MaterialPinnedNotes.vue'
import { isDefectEntry, isEntryPinned, type MaterialLogEntry, type MaterialLogType } from './materialConfig'

export type ComposerLogType = Exclude<MaterialLogType, 'booking'>
type ComposerOptionKey = 'note' | 'checked' | 'damaged' | 'defect'
type LogFilterKey = 'all' | 'damage' | 'note'

export type TimelineLogEntry = MaterialLogEntry & { isAudit?: boolean }

export interface AddLogEntryPayload {
  type: ComposerLogType
  title?: string
  text: string
  photoUrl?: string | null
  photoName?: string | null
  photoFile?: File | null
}

const props = withDefaults(defineProps<{
  entries: TimelineLogEntry[]
  currentUserName: string
  title?: string
  composerPlaceholder?: string
  submitLabel?: string
  emptyText?: string
  showComposer?: boolean
  showFilters?: boolean
  showPinned?: boolean
  showSystemToggle?: boolean
  clickableSources?: boolean
  auditMode?: boolean
}>(), {
  title: undefined,
  composerPlaceholder: 'Notiz hinzufügen …',
  submitLabel: 'Eintragen',
  emptyText: 'Noch keine Einträge im Logbuch.',
  showComposer: true,
  showFilters: true,
  showPinned: true,
  showSystemToggle: false,
  clickableSources: false,
})

const emit = defineEmits<{
  'add-entry': [payload: AddLogEntryPayload]
  'update-note': [payload: { id: string; text: string }]
  'delete-note': [id: string]
  'toggle-pin': [entry: MaterialLogEntry]
  'resolve-entry': [entry: MaterialLogEntry]
  'source-click': [entry: MaterialLogEntry]
}>()

const newNoteText = ref('')
const selectedType = ref<ComposerOptionKey>('note')
const selectedPhotoUrl = ref<string | null>(null)
const selectedPhotoName = ref<string | null>(null)
const selectedPhotoFile = ref<File | null>(null)
const fileInputRef = ref<HTMLInputElement | null>(null)
const showSystemChanges = ref(true)

const editingEntryId = ref<string | null>(null)
const editNoteText = ref('')

const activeFilter = ref<LogFilterKey>('all')

const previewDialogOpen = ref(false)
const previewEntry = ref<MaterialLogEntry | null>(null)

const { hasPermission } = usePermissions()
const { isModuleEnabled } = useOrganizationModules()
const canOpenActions = computed(() => hasPermission('Actions.view') && isModuleEnabled('actions'))

const pendingDeleteEntry = ref<MaterialLogEntry | null>(null)
const deleteDialogOpen = ref(false)

const logTypeMeta: Record<MaterialLogType, { label: string; icon: typeof Calendar; dotClass: string }> = {
  booking: {
    label: 'Buchung',
    icon: Calendar,
    dotClass: 'bg-muted-foreground/50',
  },
  note: {
    label: 'Notiz',
    icon: MessageSquareText,
    dotClass: 'bg-primary',
  },
  checked: {
    label: 'Geprüft & OK',
    icon: CircleCheck,
    dotClass: 'bg-status-in-stock-dot',
  },
  damage: {
    label: 'Mangel',
    icon: AlertTriangle,
    dotClass: 'bg-status-damaged-dot',
  },
}

const composerTypeOptions = computed<{
  value: ComposerOptionKey
  logType: ComposerLogType
  title: string
  label: string
  dotClass: string
  placeholder: string
  submitLabel: string
}[]>(() => [
  {
    value: 'note',
    logType: 'note',
    title: 'Notiz',
    label: 'Notiz',
    dotClass: logTypeMeta.note.dotClass,
    placeholder: props.composerPlaceholder,
    submitLabel: 'Notiz speichern',
  },
  {
    value: 'checked',
    logType: 'checked',
    title: 'Geprüft & OK',
    label: 'Geprüft & OK',
    dotClass: logTypeMeta.checked.dotClass,
    placeholder: 'Prüfergebnis beschreiben (z. B. vollständig & trocken) …',
    submitLabel: 'Prüfung speichern',
  },
  {
    value: 'damaged',
    logType: 'damage',
    title: 'Beschädigt',
    label: 'Beschädigt',
    dotClass: 'bg-status-damaged-dot',
    placeholder: 'Beschädigung beschreiben (noch nutzbar / reparierbar) …',
    submitLabel: 'Beschädigung melden',
  },
  {
    value: 'defect',
    logType: 'damage',
    title: 'Defekt',
    label: 'Defekt',
    dotClass: 'bg-status-defect-dot',
    placeholder: 'Defekt beschreiben (nicht einsatzbereit) …',
    submitLabel: 'Defekt melden',
  },
])

const currentComposerOption = computed(() =>
  composerTypeOptions.value.find(opt => opt.value === selectedType.value) ?? composerTypeOptions.value[0]!,
)

const currentSubmitLabel = computed(() =>
  props.submitLabel && props.submitLabel !== 'Eintragen'
    ? props.submitLabel
    : currentComposerOption.value.submitLabel,
)

const filterOptions = computed<{ key: LogFilterKey; label: string; count: number }[]>(() => [
  { key: 'all', label: 'Alle', count: props.entries.length },
  { key: 'damage', label: 'Schäden', count: props.entries.filter(e => e.type === 'damage').length },
  { key: 'note', label: 'Notizen', count: props.entries.filter(e => e.type === 'note' || e.type === 'checked').length },
])

function isAuditEntry(entry: TimelineLogEntry): boolean {
  return Boolean(props.auditMode || entry.isAudit || entry.id.startsWith('audit:'))
}

const auditEntryCount = computed(() =>
  props.entries.filter(isAuditEntry).length,
)

function sortEntriesChronologically(list: TimelineLogEntry[]): TimelineLogEntry[] {
  return [...list].sort((a, b) => {
    const aTime = a.timestamp ? Date.parse(a.timestamp) : NaN
    const bTime = b.timestamp ? Date.parse(b.timestamp) : NaN
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) return bTime - aTime
    if (!Number.isNaN(aTime)) return -1
    if (!Number.isNaN(bTime)) return 1
    return 0
  })
}

const pinnedEntries = computed(() =>
  sortEntriesChronologically(props.entries.filter(entry => !isAuditEntry(entry) && isEntryPinned(entry))),
)

const filteredTimelineEntries = computed(() => {
  let list = props.entries
  if (props.showSystemToggle && !showSystemChanges.value) {
    list = list.filter(entry => !isAuditEntry(entry))
  }
  if (activeFilter.value === 'damage') {
    list = list.filter(entry => entry.type === 'damage')
  }
  else if (activeFilter.value === 'note') {
    list = list.filter(entry => entry.type === 'note' || entry.type === 'checked')
  }
  return sortEntriesChronologically(list)
})

function formatMonthYearDe(timestamp?: string): string | null {
  if (!timestamp) return null
  try {
    return formatDateDe(timestamp, { month: 'long', year: 'numeric' })
  }
  catch {
    return null
  }
}

const timelineRows = computed(() => {
  const entries = filteredTimelineEntries.value
  const months = new Set(entries.map(e => formatMonthYearDe(e.timestamp)).filter(Boolean))
  const showMonthHeaders = months.size > 1

  let lastMonth: string | null = null
  return entries.map((entry) => {
    const month = showMonthHeaders ? formatMonthYearDe(entry.timestamp) : null
    const monthHeader = month && month !== lastMonth ? month : null
    if (month) lastMonth = month
    return { entry, monthHeader }
  })
})

function displayTitle(entry: TimelineLogEntry): string {
  if (!isAuditEntry(entry) && entry.type === 'note' && entry.text) {
    return entry.text
  }
  return entry.title.replace(/^Status:\s*/i, '')
}

function displayBody(entry: TimelineLogEntry): string | null {
  if (!isAuditEntry(entry) && entry.type === 'note' && entry.text) {
    return null
  }
  return entry.text || null
}

function displayDate(entry: MaterialLogEntry): string {
  return entry.date.replace(/\s+\d{4}$/, '')
}

function isLockEntry(entry: MaterialLogEntry): boolean {
  return entry.id.startsWith('grp-lock-') || entry.title === 'Gruppe gesperrt'
}

function isUnlockEntry(entry: MaterialLogEntry): boolean {
  return entry.id.startsWith('grp-unlock-') || entry.title === 'Gruppe entsperrt'
}

function isResolvedEventEntry(entry: MaterialLogEntry): boolean {
  return entry.id.startsWith('log-resolved-') || entry.id.startsWith('grp-resolved-')
}

function resolvedSubject(entry: MaterialLogEntry): string {
  return entry.title
    .replace(/^Status:\s*/i, '')
    .replace(/\s+behoben$/i, '')
    .trim()
}

function canEditEntry(entry: TimelineLogEntry): boolean {
  return !isAuditEntry(entry)
    && !entry.readonly
    && (entry.type === 'note' || entry.type === 'checked')
    && !isLockEntry(entry)
    && !isUnlockEntry(entry)
    && !isResolvedEventEntry(entry)
    && entry.author === props.currentUserName
}

function canPinEntry(entry: TimelineLogEntry): boolean {
  return !isAuditEntry(entry) && entry.type !== 'booking' && !entry.resolved && !isResolvedEventEntry(entry)
}

function triggerPhotoPick() {
  fileInputRef.value?.click()
}

async function handlePhotoSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const rawFile = input.files?.[0]
  input.value = ''
  if (!rawFile) return

  if (!inferMaterialLogPhotoMimeType(rawFile)) {
    toast.error('Bitte wähle ein JPEG-, PNG- oder WebP-Foto aus.')
    return
  }

  const file = await compressImageToWebP(rawFile, IMAGE_COMPRESSION_PRESETS.damage)
  if (file.size <= 0) {
    toast.error('Das ausgewählte Foto ist leer.')
    return
  }
  if (file.size > MAX_MATERIAL_LOG_PHOTO_BYTES) {
    toast.error('Das Foto darf maximal 5 MB groß sein.')
    return
  }
  if (!inferMaterialLogPhotoMimeType(file)) {
    toast.error('Bitte wähle ein JPEG-, PNG- oder WebP-Foto aus.')
    return
  }

  if (selectedPhotoUrl.value?.startsWith('blob:')) {
    URL.revokeObjectURL(selectedPhotoUrl.value)
  }
  selectedPhotoFile.value = file
  selectedPhotoUrl.value = URL.createObjectURL(file)
  selectedPhotoName.value = file.name
}

function clearSelectedPhoto() {
  if (selectedPhotoUrl.value?.startsWith('blob:')) {
    URL.revokeObjectURL(selectedPhotoUrl.value)
  }
  selectedPhotoFile.value = null
  selectedPhotoUrl.value = null
  selectedPhotoName.value = null
}

function submitNewEntry() {
  const text = newNoteText.value.trim()
  if (!text) return
  emit('add-entry', {
    type: currentComposerOption.value.logType,
    title: currentComposerOption.value.title,
    text,
    photoUrl: selectedPhotoUrl.value,
    photoName: selectedPhotoName.value,
    photoFile: selectedPhotoFile.value,
  })
  newNoteText.value = ''
  selectedType.value = 'note'
  selectedPhotoFile.value = null
  selectedPhotoUrl.value = null
  selectedPhotoName.value = null
}

onBeforeUnmount(() => {
  clearSelectedPhoto()
})

function startEditingEntry(entry: MaterialLogEntry) {
  editingEntryId.value = entry.id
  editNoteText.value = entry.text ?? ''
}

function cancelEditingEntry() {
  editingEntryId.value = null
  editNoteText.value = ''
}

function saveEditedEntry(entry: MaterialLogEntry) {
  const nextText = editNoteText.value.trim()
  if (!nextText) return
  emit('update-note', { id: entry.id, text: nextText })
  cancelEditingEntry()
}

function requestDeleteEntry(entry: MaterialLogEntry) {
  pendingDeleteEntry.value = entry
  deleteDialogOpen.value = true
}

function confirmDeleteEntry() {
  const entry = pendingDeleteEntry.value
  if (!entry) return
  if (editingEntryId.value === entry.id) {
    cancelEditingEntry()
  }
  emit('delete-note', entry.id)
  pendingDeleteEntry.value = null
  deleteDialogOpen.value = false
}

function openPhotoPreview(entry: MaterialLogEntry) {
  if (!entry.photoUrl) return
  previewEntry.value = entry
  previewDialogOpen.value = true
}

const timelineContainerRef = ref<HTMLElement | null>(null)
const minTimelineHeight = ref<number | null>(null)

function getScrollViewport(el: HTMLElement): HTMLElement | null {
  const rekaViewport = el.closest<HTMLElement>('[data-slot="scroll-area-viewport"]')
  if (rekaViewport) return rekaViewport

  let parent = el.parentElement
  while (parent) {
    const { overflowY } = window.getComputedStyle(parent)
    if (overflowY === 'auto' || overflowY === 'scroll') return parent
    parent = parent.parentElement
  }
  return null
}

function handleFilterChange(nextFilter: LogFilterKey) {
  if (nextFilter === activeFilter.value) return

  const el = timelineContainerRef.value
  const viewport = el ? getScrollViewport(el) : null
  if (el && viewport) {
    const viewportBottom = viewport.getBoundingClientRect().bottom
    const listTop = el.getBoundingClientRect().top
    const remainingHeight = Math.ceil(viewportBottom - listTop)
    minTimelineHeight.value = remainingHeight > 0 ? remainingHeight : null
  }

  activeFilter.value = nextFilter
}

function resetState() {
  newNoteText.value = ''
  selectedType.value = 'note'
  clearSelectedPhoto()
  editingEntryId.value = null
  editNoteText.value = ''
  activeFilter.value = 'all'
  showSystemChanges.value = true
  minTimelineHeight.value = null
}

defineExpose({ resetState })
</script>

<template>
  <div class="flex flex-col gap-5">
    <!-- Kopfzeile: Titel + Filter + Systemänderungen-Toggle auf einer ruhigen Linie -->
    <div
      v-if="title || $slots['title-after'] || $slots.actions || (showFilters && entries.length > 0) || (showSystemToggle && auditEntryCount > 0)"
      class="flex flex-wrap items-center justify-between gap-3"
    >
      <div
        v-if="title || $slots['title-after']"
        class="flex items-center gap-1.5"
      >
        <h3
          v-if="title"
          class="text-sm font-medium leading-5 text-muted-foreground"
        >
          {{ title }}
        </h3>
        <slot name="title-after" />
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <Tabs
          v-if="showFilters && entries.length > 0"
          :model-value="activeFilter"
          @update:model-value="handleFilterChange($event as LogFilterKey)"
        >
          <TabsList
            variant="nav"
            class="flex-wrap gap-1 md:gap-0"
            aria-label="Logbuch filtern"
          >
            <TabsTrigger
              v-for="option in filterOptions"
              :key="option.key"
              :value="option.key"
              variant="nav"
            >
              <span>{{ option.label }}</span>
              <span class="text-muted-foreground tabular-nums">{{ option.count }}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <Button
          v-if="showSystemToggle && auditEntryCount > 0"
          type="button"
          :variant="showSystemChanges ? 'secondary' : 'ghost'"
          size="sm"
          class="text-xs text-muted-foreground hover:text-foreground"
          :aria-pressed="showSystemChanges"
          @click="showSystemChanges = !showSystemChanges"
        >
          <History class="size-3.5" aria-hidden="true" />
          <span>Systemänderungen</span>
          <span class="tabular-nums opacity-80">{{ auditEntryCount }}</span>
        </Button>

        <slot name="actions" />
      </div>
    </div>

    <!-- Angepinnte Hinweise (getrennt über dem Eingabe-/Verlaufsfluss) -->
    <MaterialPinnedNotes
      v-if="showPinned"
      :entries="pinnedEntries"
      :clickable-sources="clickableSources"
      @toggle-pin="emit('toggle-pin', $event)"
      @resolve-entry="emit('resolve-entry', $event)"
      @source-click="emit('source-click', $event)"
    />

    <!-- Direkt verbundener Composer + Zeitstrahl (klar, wohin neue Einträge fallen) -->
    <div class="flex flex-col">
      <form
        v-if="showComposer"
        class="relative flex items-stretch gap-3.5"
        @submit.prevent="submitNewEntry"
      >
        <!-- Zeitstrahl-Ankerpunkt des Composers -->
        <div
          class="relative flex w-6 shrink-0 flex-col items-center gap-1"
          aria-hidden="true"
        >
          <span
            class="mt-3.5 size-2.5 shrink-0 rounded-full"
            :class="currentComposerOption.dotClass"
          />
          <span
            v-if="timelineRows.length > 0"
            class="w-px flex-1 bg-border"
          />
        </div>

        <div class="flex min-w-0 flex-1 flex-col gap-2 pb-6">
          <InputGroup class="rounded-lg bg-background">
            <InputGroupTextarea
              v-model="newNoteText"
              :placeholder="currentComposerOption.placeholder"
              :aria-label="currentComposerOption.placeholder"
              rows="2"
              class="min-h-14"
              @keydown.meta.enter.prevent="submitNewEntry"
              @keydown.ctrl.enter.prevent="submitNewEntry"
            />

            <!-- Foto-Vorschau im Composer -->
            <div
              v-if="selectedPhotoUrl"
              class="mx-3 mb-2 inline-flex w-fit self-start items-center gap-2 rounded-md bg-secondary p-1.5"
            >
              <img
                :src="selectedPhotoUrl"
                :alt="selectedPhotoName || 'Ausgewähltes Foto'"
                class="size-6 shrink-0 rounded-sm object-cover"
              >
              <span class="max-w-48 truncate text-xs font-medium text-foreground/85">
                {{ selectedPhotoName || 'Foto angehängt' }}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                class="text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
                aria-label="Foto entfernen"
                @click="clearSelectedPhoto"
              >
                <X class="size-3" />
              </Button>
            </div>

            <InputGroupAddon
              align="block-end"
              class="justify-between gap-2 p-2"
            >
              <div class="flex items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger as-child>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label="Eintragstyp wählen"
                    >
                      <span
                        class="size-2 shrink-0 rounded-full"
                        :class="currentComposerOption.dotClass"
                      />
                      <span>{{ currentComposerOption.label }}</span>
                      <ChevronDown class="size-3.5 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    align="start"
                    class="w-44"
                  >
                    <DropdownMenuItem
                      v-for="option in composerTypeOptions"
                      :key="option.value"
                      @select="selectedType = option.value"
                    >
                      <span
                        class="size-2 shrink-0 rounded-full"
                        :class="option.dotClass"
                      />
                      <span class="flex-1">{{ option.label }}</span>
                      <Check
                        v-if="selectedType === option.value"
                        class="size-4"
                      />
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>

                <input
                  ref="fileInputRef"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  class="sr-only"
                  aria-label="Foto anhängen"
                  @change="handlePhotoSelected"
                >
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  class="text-muted-foreground hover:text-foreground"
                  aria-label="Foto anhängen"
                  @click="triggerPhotoPick"
                >
                  <ImagePlus class="size-4" />
                  <span class="hidden sm:inline">Foto</span>
                </Button>
              </div>

              <Button
                type="submit"
                size="sm"
                :disabled="!newNoteText.trim()"
              >
                {{ currentSubmitLabel }}
              </Button>
            </InputGroupAddon>
          </InputGroup>
        </div>
      </form>

      <!-- Zeitstrahl -->
      <div
        ref="timelineContainerRef"
        class="flex flex-col"
        :style="minTimelineHeight ? { minHeight: `${minTimelineHeight}px` } : undefined"
      >
        <div
          v-if="timelineRows.length > 0"
          class="flex flex-col"
        >
        <template
          v-for="({ entry, monthHeader }, idx) in timelineRows"
          :key="entry.id"
        >
          <!-- Ruhiger Monats-Trenner -->
          <div
            v-if="monthHeader"
            class="relative flex items-stretch gap-3.5"
          >
            <div
              class="relative flex w-6 shrink-0 justify-center"
              aria-hidden="true"
            >
              <span
                v-if="showComposer || idx > 0"
                class="absolute inset-y-0 w-px bg-border"
              />
            </div>
            <div
              class="flex min-w-0 flex-1 items-center gap-3 pb-3.5"
              :class="idx > 0 ? 'pt-5' : 'pt-1'"
            >
              <span class="shrink-0 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {{ monthHeader }}
              </span>
              <span class="h-px flex-1 bg-border/70" />
            </div>
          </div>

          <!-- Kompakte System-Event-Zeile (GitHub/Linear-Stil) für behobene Mängel -->
          <div
            v-if="isResolvedEventEntry(entry)"
            class="relative -ml-2.5 -mr-1.5 mb-1.5 flex items-stretch gap-3.5 pl-2.5 pr-1.5 py-0.5 last:mb-0"
          >
            <div
              class="relative -mt-0.5 -mb-2 flex w-6 shrink-0 flex-col items-center gap-1"
              aria-hidden="true"
            >
              <span
                class="h-0.5 w-px shrink-0"
                :class="showComposer || idx > 0 || monthHeader ? 'bg-border' : 'bg-transparent'"
              />
              <span class="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-brand-mint text-brand-mint-foreground">
                <Check class="size-2.5" />
              </span>
              <span
                v-if="idx < timelineRows.length - 1"
                class="w-px flex-1 bg-border"
              />
            </div>

            <div class="flex min-h-6 min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs leading-5 text-muted-foreground">
              <span>
                <template v-if="entry.author">
                  <span class="font-medium text-foreground/80">{{ entry.author }}</span>
                  hat „<span class="font-medium text-foreground/80">{{ resolvedSubject(entry) }}</span>“ als behoben markiert
                </template>
                <template v-else>
                  „<span class="font-medium text-foreground/80">{{ resolvedSubject(entry) }}</span>“ als behoben markiert
                </template>
                <span class="tabular-nums"> · {{ displayDate(entry) }}</span>
              </span>
              <button
                v-if="entry.sourceLabel && clickableSources"
                type="button"
                class="inline-flex shrink-0 cursor-pointer items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="`${entry.sourceLabel} öffnen`"
                @click="emit('source-click', entry)"
              >
                <Badge
                  variant="outline"
                  size="sm"
                  class="transition-colors hover:bg-accent hover:text-accent-foreground"
                >
                  {{ entry.sourceLabel }}
                </Badge>
              </button>
              <Badge
                v-else-if="entry.sourceLabel"
                variant="outline"
                size="sm"
                class="shrink-0"
              >
                {{ entry.sourceLabel }}
              </Badge>
            </div>
          </div>

          <div
            v-else
            class="group relative -ml-2.5 -mr-1.5 mb-1.5 flex items-stretch gap-3.5 rounded-lg pl-2.5 pr-1.5 py-1.5 transition-colors last:mb-0 hover:bg-muted/60"
          >
            <!-- Durchgängige Timeline-Spur -->
            <div
              class="relative -mt-1.5 -mb-3 flex w-6 shrink-0 flex-col items-center gap-1"
              aria-hidden="true"
            >
              <span
                class="w-px shrink-0"
                :class="[
                  (entry.type === 'damage' && !entry.resolved) || isLockEntry(entry) || isUnlockEntry(entry) || entry.resolved || isAuditEntry(entry)
                    ? 'h-1.5'
                    : editingEntryId === entry.id && entry.type === 'note'
                      ? 'h-5.5 md:h-4'
                      : 'h-3.5',
                  showComposer || idx > 0 || monthHeader ? 'bg-border' : 'bg-transparent',
                ]"
              />
              <span
                v-if="entry.type === 'damage' && !entry.resolved"
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-transparent transition-colors"
                :class="isDefectEntry(entry)
                  ? 'bg-status-defect text-status-defect-foreground group-hover:border-status-defect-dot/35'
                  : 'bg-status-damaged text-status-damaged-foreground group-hover:border-status-damaged-dot/35'"
              >
                <AlertTriangle class="size-3.5 -translate-y-px" />
              </span>
              <span
                v-else-if="isLockEntry(entry)"
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-transparent bg-secondary text-muted-foreground transition-colors group-hover:border-border"
              >
                <Lock class="size-3" />
              </span>
              <span
                v-else-if="isUnlockEntry(entry)"
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-transparent bg-brand-mint text-brand-mint-foreground transition-colors group-hover:border-status-in-stock-dot/30"
              >
                <LockOpen class="size-3" />
              </span>
              <span
                v-else-if="entry.resolved"
                class="inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-transparent bg-brand-mint text-brand-mint-foreground transition-colors group-hover:border-status-in-stock-dot/30"
              >
                <Check class="size-3.5" />
              </span>
              <span
                v-else-if="isAuditEntry(entry)"
                class="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground"
              >
                <History class="size-3" />
              </span>
              <span
                v-else
                class="size-2 shrink-0 rounded-full"
                :class="logTypeMeta[entry.type].dotClass"
              />
              <span
                v-if="idx < timelineRows.length - 1"
                class="w-px flex-1 bg-border"
              />
            </div>

            <!-- Eintrag: 1. WAS (linksbündig) · 2. Detail · 3. Wer & Wann -->
            <div class="flex min-w-0 flex-1 flex-col gap-0.5">
              <div
                v-if="!(editingEntryId === entry.id && entry.type === 'note')"
                class="flex min-h-8 min-w-0 items-center justify-between gap-4"
              >
                <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                  <span
                    class="whitespace-pre-line break-words text-sm font-medium leading-5"
                    :class="isAuditEntry(entry) || entry.resolved
                      ? 'text-muted-foreground'
                      : isDefectEntry(entry)
                        ? 'text-status-defect-foreground'
                        : entry.type === 'damage'
                          ? 'text-status-damaged-foreground'
                          : 'text-foreground'"
                  >
                    {{ displayTitle(entry) }}
                  </span>
                  <Badge
                    v-if="entry.resolved"
                    variant="success"
                    size="sm"
                    class="shrink-0"
                  >
                    <Check />
                    Behoben
                  </Badge>
                  <button
                    v-if="entry.sourceLabel && clickableSources"
                    type="button"
                    class="inline-flex shrink-0 cursor-pointer items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    :aria-label="`${entry.sourceLabel} öffnen`"
                    @click="emit('source-click', entry)"
                  >
                    <Badge
                      variant="outline"
                      size="sm"
                      class="transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      {{ entry.sourceLabel }}
                    </Badge>
                  </button>
                  <Badge
                    v-else-if="entry.sourceLabel"
                    variant="outline"
                    size="sm"
                    class="shrink-0"
                  >
                    {{ entry.sourceLabel }}
                  </Badge>
                  <NuxtLink
                    v-if="entry.actionId && canOpenActions"
                    :to="`/actions/${encodeURIComponent(entry.actionId)}`"
                    class="inline-flex shrink-0 items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    aria-label="Zugehörige Aktion öffnen"
                  >
                    <Badge
                      variant="outline"
                      size="sm"
                      class="gap-1 transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      Zur Aktion
                      <ArrowUpRight class="size-3" />
                    </Badge>
                  </NuxtLink>
                  <Pin
                    v-if="isEntryPinned(entry)"
                    class="size-3.5 shrink-0 text-muted-foreground"
                    role="img"
                    aria-label="Angepinnt"
                  />
                </div>

                <!-- Hover-Aktionen (größere Klickfläche, durch Zeilen-Hover klar zugeordnet) -->
                <div
                  v-if="!isAuditEntry(entry) && editingEntryId !== entry.id"
                  class="flex shrink-0 items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100"
                >
                  <Button
                    v-if="entry.type === 'damage' && !entry.resolved"
                    type="button"
                    variant="ghost"
                    size="sm"
                    class="text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
                    @click="emit('resolve-entry', entry)"
                  >
                    <Check class="size-3.5" />
                    Behoben
                  </Button>
                  <Button
                    v-if="canPinEntry(entry)"
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
                    :aria-label="isEntryPinned(entry) ? 'Hinweis lösen' : 'Hinweis anpinnen'"
                    @click="emit('toggle-pin', entry)"
                  >
                    <PinOff v-if="isEntryPinned(entry)" class="size-4" />
                    <Pin v-else class="size-4" />
                  </Button>
                  <Button
                    v-if="canEditEntry(entry)"
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
                    aria-label="Eintrag bearbeiten"
                    @click="startEditingEntry(entry)"
                  >
                    <Pencil class="size-4" />
                  </Button>
                  <Button
                    v-if="canEditEntry(entry)"
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    class="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label="Eintrag löschen"
                    @click="requestDeleteEntry(entry)"
                  >
                    <Trash2 class="size-4" />
                  </Button>
                </div>
              </div>

              <!-- Inline-Bearbeitung nur für eigene Notiz / Prüfung -->
              <form
                v-if="editingEntryId === entry.id"
                class="flex flex-col gap-2"
                :class="entry.type !== 'note' ? 'pt-1' : undefined"
                @submit.prevent="saveEditedEntry(entry)"
              >
                <Textarea
                  v-model="editNoteText"
                  aria-label="Eigene Notiz bearbeiten"
                  rows="2"
                  autofocus
                  @keydown.meta.enter.prevent="saveEditedEntry(entry)"
                  @keydown.ctrl.enter.prevent="saveEditedEntry(entry)"
                  @keydown.esc.prevent="cancelEditingEntry"
                />
                <div class="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    @click="cancelEditingEntry"
                  >
                    Abbrechen
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    :disabled="!editNoteText.trim()"
                  >
                    Speichern
                  </Button>
                </div>
              </form>

              <p
                v-else-if="displayBody(entry)"
                class="whitespace-pre-line break-words text-sm leading-5 text-muted-foreground"
              >
                {{ displayBody(entry) }}
              </p>

              <!-- Sekundäre Meta-Zeile: Wer & Wann -->
              <p class="pt-0.5 text-xs text-muted-foreground/80 tabular-nums">
                <template v-if="entry.author">{{ entry.author }} · </template>{{ displayDate(entry) }}
              </p>

              <!-- Angehängtes Foto -->
              <button
                v-if="entry.photoUrl"
                type="button"
                class="mt-1.5 inline-flex w-fit cursor-pointer items-center gap-2.5 rounded-lg bg-secondary p-1.5 pr-3 text-left transition-colors hover:bg-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
        </template>
        </div>

        <p
          v-else
          class="pl-7 text-sm text-muted-foreground"
        >
          {{ activeFilter === 'all' ? emptyText : 'Keine Einträge für diesen Filter.' }}
        </p>
      </div>
    </div>

    <PhotoPreviewDialog
      v-model:open="previewDialogOpen"
      :src="previewEntry?.photoUrl ?? null"
      :alt="previewEntry?.photoName || previewEntry?.title || 'Angehängtes Foto'"
      :title="previewEntry?.photoName || previewEntry?.title || 'Angehängtes Foto'"
      :meta="previewEntry ? [previewEntry.date, previewEntry.title, previewEntry.sourceLabel, previewEntry.author].filter(Boolean).join(' · ') : undefined"
      :description="previewEntry?.text"
    />

    <AlertDialog v-model:open="deleteDialogOpen">
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eintrag löschen?</AlertDialogTitle>
          <AlertDialogDescription>
            Dieser Logbuch-Eintrag wird unwiderruflich entfernt.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            :class="buttonVariants({ variant: 'destructive' })"
            @click="confirmDeleteEntry"
          >
            Löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

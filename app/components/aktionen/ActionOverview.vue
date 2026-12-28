<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import {
  ArrowRight,
  Compass,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Trash2,
  UserMinus,
  UserPlus,
  X,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import PlanerAttachments, { type PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'
import PlanerPeopleList from '@/components/aktionen/PlanerPeopleList.vue'
import ActionWorkgroupForm, { getAkIcon, type AkIconKey } from '@/components/aktionen/ActionWorkgroupForm.vue'
import { type PersonOption } from '@/components/aktionen/planerConfig'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import RichTextEditor from '@/components/common/RichTextEditor.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'
import { useDragWiggle } from '@/composables/useDragWiggle'
import { useLocationAutocomplete, type LocationSuggestion } from '@/composables/useLocationAutocomplete'
import { usePlanerPeoplePicker } from '@/composables/usePlanerPeoplePicker'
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
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from '@/components/ui/context-menu'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { formatFileSize } from '@/lib/format'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  actionTitle: string
  initialLocation?: string
}>(), {
  initialLocation: 'Westerwald',
})

const emit = defineEmits<{
  navigateTab: [tab: string]
}>()

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface ActionTodoItem {
  id: string
  title: string
  done: boolean
  isModule?: boolean
  targetTab?: string
  targetLabel?: string
}

// ---------------------------------------------------------------------------
// Notizen (RichTextEditor)
// ---------------------------------------------------------------------------
// TODO(backend): Notizen, Ort, AKs, Anhänge und ToDos über Aktions-API laden & speichern
const notesHtml = ref(
  '<p>Unser 14-tägiges Stammes-Sommerlager im Westerwald für rund 42 Teilnehmende (Wölflinge bis Rover). Schwerpunkt ist dieses Jahr ein gemeinsames Geländespiel mit drei Tageswanderungen, Lagerbauten und einem bunten Abend am zweiten Wochenende.</p>',
)

// ---------------------------------------------------------------------------
// Ort (Inline-Editor mit Autocomplete)
// ---------------------------------------------------------------------------
const locationName = ref('Zeltplatz Fuchsbau')
const locationAddress = ref(props.initialLocation ? `Waldstraße 12, 56457 ${props.initialLocation}` : 'Waldstraße 12, 56457 Westerwald')
const locationCoords = ref<{ lat: number, lon: number } | null>(null)
const isEditingLocation = ref(false)
const isManualLocationMode = ref(false)
const locationQuery = ref('')
const locationNameDraft = ref(locationName.value)
const locationAddressDraft = ref(locationAddress.value)
const activeSuggestionIndex = ref(-1)
const locationSearchInputRef = ref<{ $el?: HTMLInputElement } | HTMLInputElement | null>(null)
const locationNameInputRef = ref<{ $el?: HTMLInputElement } | HTMLInputElement | null>(null)

const {
  suggestions: locationSuggestions,
  isLoading: isSearchingLocation,
  hasSearched: hasSearchedLocation,
  error: locationSearchError,
  search: searchLocationSuggestions,
  clear: clearLocationSuggestions,
} = useLocationAutocomplete()

watch(
  () => props.initialLocation,
  (nextLocation) => {
    if (nextLocation) {
      locationAddress.value = `Waldstraße 12, 56457 ${nextLocation}`
    }
  },
)

function focusInputRef(target: { $el?: HTMLInputElement } | HTMLInputElement | null, select = false) {
  const el = target instanceof HTMLInputElement ? target : target?.$el
  const input = el instanceof HTMLInputElement ? el : el?.querySelector?.('input')
  if (!input) return
  input.focus()
  if (select) input.select()
}

async function startLocationEdit(manual = false) {
  locationNameDraft.value = locationName.value
  locationAddressDraft.value = locationAddress.value
  locationQuery.value = locationName.value
  activeSuggestionIndex.value = -1
  isManualLocationMode.value = manual
  clearLocationSuggestions()
  isEditingLocation.value = true
  await nextTick()
  if (manual) {
    focusInputRef(locationNameInputRef.value, true)
  }
  else {
    focusInputRef(locationSearchInputRef.value, true)
  }
}

function cancelLocationEdit() {
  isEditingLocation.value = false
  isManualLocationMode.value = false
  activeSuggestionIndex.value = -1
  clearLocationSuggestions()
}

async function toggleManualLocationMode(manual: boolean) {
  isManualLocationMode.value = manual
  activeSuggestionIndex.value = -1
  if (manual) {
    locationNameDraft.value = locationQuery.value.trim() || locationName.value
    locationAddressDraft.value = locationAddress.value
    clearLocationSuggestions()
    await nextTick()
    focusInputRef(locationNameInputRef.value, true)
  }
  else {
    locationQuery.value = locationNameDraft.value.trim() || locationName.value
    await nextTick()
    focusInputRef(locationSearchInputRef.value, true)
  }
}

function handleLocationQueryInput(value: string | number) {
  const query = String(value)
  locationQuery.value = query
  activeSuggestionIndex.value = -1
  searchLocationSuggestions(query)
}

function selectLocationSuggestion(suggestion: LocationSuggestion) {
  locationName.value = suggestion.name
  locationAddress.value = suggestion.address
  locationCoords.value = { lat: suggestion.lat, lon: suggestion.lon }
  cancelLocationEdit()
  toast.success('Ort aktualisiert')
}

function saveLocationFromQuery() {
  const trimmed = locationQuery.value.trim()
  if (!trimmed) return
  locationName.value = trimmed
  if (trimmed !== locationNameDraft.value.trim()) {
    locationAddress.value = ''
    locationCoords.value = null
  }
  cancelLocationEdit()
  toast.success('Ort aktualisiert')
}

function handleLocationSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    if (locationSuggestions.value.length > 0) {
      clearLocationSuggestions()
      activeSuggestionIndex.value = -1
    }
    else {
      cancelLocationEdit()
    }
    return
  }

  if (event.key === 'ArrowDown' && locationSuggestions.value.length > 0) {
    event.preventDefault()
    activeSuggestionIndex.value = (activeSuggestionIndex.value + 1) % locationSuggestions.value.length
    return
  }

  if (event.key === 'ArrowUp' && locationSuggestions.value.length > 0) {
    event.preventDefault()
    activeSuggestionIndex.value = activeSuggestionIndex.value <= 0
      ? locationSuggestions.value.length - 1
      : activeSuggestionIndex.value - 1
    return
  }

  if (event.key === 'Enter') {
    event.preventDefault()
    const highlighted = activeSuggestionIndex.value >= 0
      ? locationSuggestions.value[activeSuggestionIndex.value]
      : undefined
    if (highlighted) {
      selectLocationSuggestion(highlighted)
    }
    else {
      saveLocationFromQuery()
    }
  }
}

function saveLocation() {
  const nextName = locationNameDraft.value.trim()
  const nextAddress = locationAddressDraft.value.trim()
  if (!nextName && !nextAddress) return
  if (nextAddress !== locationAddress.value) {
    locationCoords.value = null
  }
  locationName.value = nextName || locationName.value
  locationAddress.value = nextAddress
  cancelLocationEdit()
  toast.success('Ort aktualisiert')
}

const mapsUrl = computed(() => {
  if (locationCoords.value) {
    return `https://www.google.com/maps/search/?api=1&query=${locationCoords.value.lat},${locationCoords.value.lon}`
  }
  const query = [locationName.value, locationAddress.value].filter(Boolean).join(', ')
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
})

async function copyAddress() {
  const text = [locationName.value, locationAddress.value].filter(Boolean).join(', ')
  if (!text) return
  try {
    await navigator.clipboard.writeText(text)
    toast.success('Adresse kopiert')
  }
  catch {
    toast.error('Adresse konnte nicht kopiert werden')
  }
}

// ---------------------------------------------------------------------------
// Verantwortliche & AKs (Single Source of Truth via useActionWorkgroups)
// ---------------------------------------------------------------------------
const {
  workgroups,
  allPeople,
  peopleById,
  orderedWorkgroups,
  uniqueMemberIds,
  getMembers,
  isPersonInWorkgroup,
  togglePersonInWorkgroup,
  removePersonFromWorkgroup,
  removePersonFromAction,
  createWorkgroup,
  updateWorkgroup,
  deleteWorkgroup,
} = useActionWorkgroups()

// Personen aus AK entfernen (sofort, ohne Modal-Reibung) oder per Rechtsklick aus gesamter Aktion
function executeRemovePersonFromAction(personId: string, personName: string) {
  removePersonFromAction(personId)
  toast.success(`${personName} wurde aus der Aktion entfernt`)
}

// AK erstellen (oben rechts) & AK bearbeiten (direkt am jeweiligen ⋯-Button)
const createAkPopoverOpen = ref(false)
const editAkPopoverId = ref<string | null>(null)

function handleCreateAk(payload: { name: string, icon: AkIconKey }) {
  createWorkgroup(payload.name, payload.icon)
  createAkPopoverOpen.value = false
  toast.success(`${payload.name} angelegt`)
}

function handleEditAk(groupId: string, payload: { name: string, icon: AkIconKey }) {
  updateWorkgroup(groupId, payload.name, payload.icon)
  editAkPopoverId.value = null
  toast.success(`${payload.name} aktualisiert`)
}

function openEditAkPopover(group: ActionWorkgroup) {
  editAkPopoverId.value = group.id
}

// AK löschen (Personen werden automatisch nach "Sonstige" verschoben)
const pendingDeleteAk = ref<ActionWorkgroup | null>(null)

function requestDeleteAk(group: ActionWorkgroup) {
  if (group.isProtected) return
  if (group.memberIds.length > 0) {
    pendingDeleteAk.value = group
    return
  }
  executeDeleteAk(group.id)
}

function executeDeleteAk(groupId: string) {
  const deletedName = deleteWorkgroup(groupId)
  pendingDeleteAk.value = null
  if (deletedName) {
    toast.success(`${deletedName} gelöscht`)
  }
}

// Inline Person hinzufügen Popover pro AK (exakt wie im PlanerBlockDrawer via usePlanerPeoplePicker)
const openPersonPopoverAkId = ref<string | null>(null)
const personPopoverOpen = computed({
  get: () => openPersonPopoverAkId.value !== null,
  set: (isOpen: boolean) => {
    if (!isOpen) openPersonPopoverAkId.value = null
  },
})

const {
  query: personSearch,
  highlightedIndex: highlightedPersonIndex,
  filteredPeople,
  completionSuffix: personCompletionSuffix,
  handleKeydown: handlePersonSearchKeydown,
  reset: resetPersonPicker,
} = usePlanerPeoplePicker({
  open: personPopoverOpen,
  people: allPeople,
  isSelected: (person) =>
    openPersonPopoverAkId.value
      ? isPersonInWorkgroup(person.id, openPersonPopoverAkId.value)
      : false,
  onToggle: (person) => {
    if (openPersonPopoverAkId.value) {
      togglePersonInWorkgroup(person.id, openPersonPopoverAkId.value)
    }
  },
})

function setPersonPopoverOpen(groupId: string, open: boolean) {
  if (open) {
    openPersonPopoverAkId.value = groupId
    resetPersonPicker()
  }
  else if (openPersonPopoverAkId.value === groupId) {
    openPersonPopoverAkId.value = null
    resetPersonPicker()
  }
}

function getSelectedNamesForGroup(group: ActionWorkgroup): string[] {
  return group.memberIds
    .map(id => peopleById.value.get(id)?.name)
    .filter((name): name is string => Boolean(name))
}

// Pointer-basiertes Drag & Drop mit useDragWiggle (wie in ActionPlaner & DraggableRowList)
const dragWiggle = useDragWiggle()

interface PersonDragState {
  person: PersonOption
  sourceGroupId: string
  width: number
  height: number
  offsetX: number
  offsetY: number
  clientX: number
  clientY: number
  hasMoved: boolean
}

const dragState = ref<PersonDragState | null>(null)
const dragOverGroupId = ref<string | null>(null)
const dragInsertIndex = ref<number | null>(null)
const pendingPointerDrag = ref<PersonDragState | null>(null)

const DRAG_THRESHOLD_PX = 4

function findDropGroupId(clientX: number, clientY: number): string | null {
  const elements = document.elementsFromPoint(clientX, clientY)
  for (const el of elements) {
    if (el instanceof HTMLElement && el.dataset.akDropId) {
      return el.dataset.akDropId
    }
  }
  return null
}

function computeInsertIndex(groupId: string, clientX: number, clientY: number): number {
  const container = document.querySelector<HTMLElement>(`[data-ak-drop-id="${groupId}"] [data-person-chips]`)
  if (!container) return 0
  const chips = Array.from(container.querySelectorAll<HTMLElement>('[data-person-chip]'))
  if (chips.length === 0) return 0

  for (let i = 0; i < chips.length; i++) {
    const rect = chips[i]!.getBoundingClientRect()
    const inSameRow = clientY >= rect.top - 8 && clientY <= rect.bottom + 8
    if (inSameRow && clientX < rect.left + rect.width / 2) {
      return i
    }
    if (clientY < rect.top - 8) {
      return i
    }
  }
  return chips.length
}

function shouldShowPlaceholder(group: ActionWorkgroup, index: number): boolean {
  const active = dragState.value
  if (!active || dragOverGroupId.value !== group.id || dragInsertIndex.value !== index) return false
  // Kein Platzhalter im Ziel-AK, wenn Person dort bereits Mitglied ist
  if (active.sourceGroupId !== group.id && group.memberIds.includes(active.person.id)) return false
  return true
}

function shouldShowEndPlaceholder(group: ActionWorkgroup): boolean {
  const active = dragState.value
  if (!active || dragOverGroupId.value !== group.id) return false
  if (active.sourceGroupId !== group.id && group.memberIds.includes(active.person.id)) return false
  return dragInsertIndex.value === group.memberIds.length
}

function handlePersonPointerDown(event: PointerEvent, person: PersonOption, sourceGroupId: string) {
  if (event.button !== 0) return
  const target = event.target as HTMLElement | null
  if (target?.closest('button, [role="menuitem"]')) return

  const cardEl = event.currentTarget as HTMLElement | null
  if (!cardEl) return
  const rect = cardEl.getBoundingClientRect()

  pendingPointerDrag.value = {
    person,
    sourceGroupId,
    width: rect.width,
    height: rect.height,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
    clientX: event.clientX,
    clientY: event.clientY,
    hasMoved: false,
  }

  window.addEventListener('pointermove', handleWindowPointerMove)
  window.addEventListener('pointerup', handleWindowPointerUp)
  window.addEventListener('pointercancel', handleWindowPointerCancel)
}

function handleWindowPointerMove(event: PointerEvent) {
  const candidate = pendingPointerDrag.value ?? dragState.value
  if (!candidate) return

  if (!candidate.hasMoved) {
    const dx = event.clientX - candidate.clientX
    const dy = event.clientY - candidate.clientY
    if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return

    candidate.hasMoved = true
    pendingPointerDrag.value = null
    dragState.value = candidate
    document.body.style.userSelect = 'none'
    document.body.style.cursor = 'grabbing'
    dragWiggle.start(event.clientX, event.clientY)
  }

  if (!dragState.value) return
  dragState.value.clientX = event.clientX
  dragState.value.clientY = event.clientY
  dragWiggle.update(event.clientX, event.clientY)

  const hoveredGroupId = findDropGroupId(event.clientX, event.clientY)
  if (!hoveredGroupId) {
    dragOverGroupId.value = null
    dragInsertIndex.value = null
    return
  }

  dragOverGroupId.value = hoveredGroupId
  dragInsertIndex.value = computeInsertIndex(hoveredGroupId, event.clientX, event.clientY)
}

function cleanupPointerListeners() {
  window.removeEventListener('pointermove', handleWindowPointerMove)
  window.removeEventListener('pointerup', handleWindowPointerUp)
  window.removeEventListener('pointercancel', handleWindowPointerCancel)
  document.body.style.userSelect = ''
  document.body.style.cursor = ''
}

function handleWindowPointerCancel() {
  cleanupPointerListeners()
  pendingPointerDrag.value = null
  dragState.value = null
  dragOverGroupId.value = null
  dragInsertIndex.value = null
  dragWiggle.reset()
}

function handleWindowPointerUp(event: PointerEvent) {
  cleanupPointerListeners()
  const active = dragState.value
  const targetGroupId = active ? findDropGroupId(event.clientX, event.clientY) : null
  const insertAt = targetGroupId ? computeInsertIndex(targetGroupId, event.clientX, event.clientY) : 0

  pendingPointerDrag.value = null
  dragState.value = null
  dragOverGroupId.value = null
  dragInsertIndex.value = null
  dragWiggle.reset()

  if (!active || !targetGroupId) return

  const sourceGroup = workgroups.value.find(group => group.id === active.sourceGroupId)
  const targetGroup = workgroups.value.find(group => group.id === targetGroupId)
  if (!sourceGroup || !targetGroup) return

  // Umsortieren innerhalb desselben AKs
  if (targetGroupId === active.sourceGroupId) {
    const fromIndex = sourceGroup.memberIds.indexOf(active.person.id)
    if (fromIndex < 0) return
    const adjustedIndex = insertAt > fromIndex ? insertAt - 1 : insertAt
    if (adjustedIndex === fromIndex) return
    sourceGroup.memberIds.splice(fromIndex, 1)
    sourceGroup.memberIds.splice(adjustedIndex, 0, active.person.id)
    return
  }

  // Kein Duplikat anlegen, wenn Person bereits im Ziel-AK ist
  if (targetGroup.memberIds.includes(active.person.id)) {
    toast.info(`${active.person.name} ist bereits in ${targetGroup.name}.`)
    return
  }

  sourceGroup.memberIds = sourceGroup.memberIds.filter(id => id !== active.person.id)
  const clamped = Math.max(0, Math.min(insertAt, targetGroup.memberIds.length))
  targetGroup.memberIds.splice(clamped, 0, active.person.id)
}

const floatingCardStyle = computed(() => {
  const active = dragState.value
  if (!active) return {}
  const left = active.clientX - active.offsetX
  const top = active.clientY - active.offsetY
  return {
    left: `${left}px`,
    top: `${top}px`,
    width: `${active.width}px`,
    height: `${active.height}px`,
    ...dragWiggle.getWiggleStyle(left, top, active.height, active.width),
  }
})

onBeforeUnmount(() => {
  cleanupPointerListeners()
})

// ---------------------------------------------------------------------------
// Anhänge (bestehende PlanerAttachments-Komponente)
// ---------------------------------------------------------------------------
const attachments = ref<PlanerAttachment[]>([
  {
    id: 'att-vertrag',
    name: 'Mietvertrag.pdf',
    ext: 'pdf',
    sizeLabel: '1,4 MB',
    uploadedBy: 'Jacob',
    kind: 'pdf',
  },
  {
    id: 'att-einkauf',
    name: 'Einkaufsplan',
    ext: 'sheet',
    sizeLabel: 'Google Sheets',
    uploadedBy: 'Theresa',
    kind: 'google-sheet',
    url: 'https://docs.google.com/spreadsheets',
  },
  {
    id: 'att-elternbrief',
    name: 'Elternbrief',
    ext: 'doc',
    sizeLabel: 'Google Docs',
    uploadedBy: 'Benjamin',
    kind: 'google-doc',
    url: 'https://docs.google.com/document',
  },
])

function handleAddFiles(files: File[]) {
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'file'
    const isPreviewable = ext === 'pdf' || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
    attachments.value.push({
      id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: file.name,
      ext,
      sizeLabel: formatFileSize(file.size),
      uploadedBy: 'Du',
      url: isPreviewable ? URL.createObjectURL(file) : undefined,
      isObjectUrl: isPreviewable,
    })
  }
}

function handleAddLink(attachment: PlanerAttachment) {
  attachments.value.push(attachment)
}

function handleRemoveAttachment(id: string) {
  const target = attachments.value.find(item => item.id === id)
  if (target?.isObjectUrl && target.url) {
    URL.revokeObjectURL(target.url)
  }
  attachments.value = attachments.value.filter(item => item.id !== id)
}

// ---------------------------------------------------------------------------
// ToDos (selbst abhakbare Modul-ToDos + eigene ToDos ohne Tab-Link)
// ---------------------------------------------------------------------------
const todos = ref<ActionTodoItem[]>([
  {
    id: 'todo-location',
    title: 'Zeltplatz oder Ort gebucht',
    done: true,
    isModule: true,
  },
  {
    id: 'todo-schedule',
    title: 'Tagesplan erstellt',
    done: true,
    isModule: true,
    targetTab: 'calendar',
    targetLabel: 'Planer',
  },
  {
    id: 'todo-registration',
    title: 'Anmeldung erstellt',
    done: false,
    isModule: true,
    targetTab: 'teilnehmer',
    targetLabel: 'Teilnehmende',
  },
  {
    id: 'todo-food',
    title: 'Essen geplant',
    done: false,
    isModule: true,
    targetTab: 'shoppinglist',
    targetLabel: 'Einkaufsliste',
  },
  {
    id: 'todo-material',
    title: 'Material geplant',
    done: false,
    isModule: true,
    targetTab: 'materiallist',
    targetLabel: 'Materialliste',
  },
  {
    id: 'todo-bus',
    title: 'Busunternehmen anfragen',
    done: false,
    isModule: false,
  },
])

const completedTodoCount = computed(() => todos.value.filter(item => item.done).length)
const todoProgressPercent = computed(() =>
  todos.value.length === 0 ? 0 : Math.round((completedTodoCount.value / todos.value.length) * 100),
)

const isAddingTodo = ref(false)
const newTodoDraft = ref('')
const newTodoInputRef = ref<{ $el?: HTMLElement } | null>(null)

function startAddTodo() {
  isAddingTodo.value = true
  newTodoDraft.value = ''
  nextTick(() => {
    const input = newTodoInputRef.value?.$el?.querySelector('input') ?? newTodoInputRef.value?.$el
    if (input instanceof HTMLInputElement) input.focus()
  })
}

function submitNewTodo() {
  const trimmed = newTodoDraft.value.trim()
  if (!trimmed) {
    isAddingTodo.value = false
    return
  }
  todos.value.push({
    id: `todo-${Date.now()}`,
    title: trimmed,
    done: false,
    isModule: false,
  })
  newTodoDraft.value = ''
  isAddingTodo.value = false
}

function cancelAddTodo() {
  newTodoDraft.value = ''
  isAddingTodo.value = false
}

function removeTodo(id: string) {
  todos.value = todos.value.filter(item => item.id !== id)
}

function toggleTodo(id: string, checked: boolean | 'indeterminate') {
  const target = todos.value.find(item => item.id === id)
  if (!target) return
  target.done = checked === true
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col gap-6 pb-4 lg:flex-row lg:items-stretch lg:gap-0 lg:overflow-hidden lg:pb-0">
    <!-- Linke Spalte: eigene ScrollArea auf Desktop + zentrierter max-w-Container -->
    <div class="flex min-h-0 min-w-0 flex-1 flex-col lg:overflow-hidden">
      <ScrollArea class="min-h-0 flex-1 lg:pr-4">
        <div class="flex w-full flex-col items-center lg:pt-4 lg:pb-0">
          <div class="flex w-full max-w-[860px] flex-col gap-6">
        <!-- 1. Notizen -->
        <section :class="cn('flex flex-col gap-2.5', dragState && 'pointer-events-none select-none')">
          <div class="flex min-h-8 items-center">
            <h2 class="text-sm font-medium leading-5 text-muted-foreground">
              Notizen
            </h2>
          </div>
          <RichTextEditor
            v-model="notesHtml"
            placeholder="Kurze Beschreibung oder Notizen zur Aktion …"
            aria-label="Notizen"
            min-height-class="min-h-28"
          />
        </section>

        <!-- 2. Verantwortliche & AKs -->
        <section class="flex flex-col gap-2.5">
          <div :class="cn('flex flex-wrap items-center justify-between gap-2', dragState && 'pointer-events-none select-none')">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-medium leading-5 text-muted-foreground">
                Verantwortliche
              </h2>
              <Badge
                variant="secondary"
                size="sm"
                class="text-muted-foreground tabular-nums"
              >
                {{ uniqueMemberIds.size }}
              </Badge>
            </div>

            <div class="flex items-center gap-1">
              <ResponsivePopover
                v-model:open="createAkPopoverOpen"
                title="AK anlegen"
                align="end"
                content-class="w-[272px] rounded-xl p-3"
              >
                <template #trigger>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                  >
                    <Plus class="size-3.5" />
                    AK anlegen
                  </Button>
                </template>

                <ActionWorkgroupForm
                  submit-label="Erstellen"
                  @submit="handleCreateAk"
                  @cancel="createAkPopoverOpen = false"
                />
              </ResponsivePopover>
            </div>
          </div>

          <!-- Kompakte AK-Zeilen in fester Reihenfolge -->
          <div class="flex flex-col gap-2">
            <div
              v-for="group in orderedWorkgroups"
              :key="group.id"
              :data-ak-drop-id="group.id"
              :class="cn(
                'group/ak flex flex-col gap-2 rounded-[10px] bg-muted/55 px-3 py-2.5 transition-colors sm:flex-row sm:items-start sm:gap-3',
                dragOverGroupId === group.id && 'bg-brand-indigo/35 ring-1 ring-inset ring-brand-indigo-ring/50',
              )"
            >
              <!-- AK Label links -->
              <div class="flex shrink-0 items-center justify-between gap-2 sm:w-36 sm:pt-1.5">
                <div class="flex min-w-0 items-center gap-1.5">
                  <component
                    :is="getAkIcon(group.icon)"
                    :class="cn(
                      'size-3.5 shrink-0',
                      group.kind === 'other' ? 'text-muted-foreground' : 'text-foreground/80',
                    )"
                    aria-hidden="true"
                  />
                  <span
                    :class="cn(
                      'truncate text-xs font-semibold leading-4',
                      group.kind === 'other' ? 'text-muted-foreground' : 'text-foreground',
                    )"
                  >
                    {{ group.name }}
                  </span>
                  <span class="text-[11px] font-medium text-muted-foreground/70 tabular-nums">
                    {{ group.memberIds.length }}
                  </span>
                </div>

                <!-- Mobile AK-Aktionen -->
                <div class="flex items-center gap-0.5 sm:hidden">
                  <DropdownMenu v-if="!group.isProtected">
                    <DropdownMenuTrigger as-child>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        :aria-label="`Optionen für ${group.name}`"
                      >
                        <MoreHorizontal class="size-3.5" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      class="w-48"
                    >
                      <DropdownMenuItem @click="openEditAkPopover(group)">
                        <Pencil class="size-3.5" />
                        AK bearbeiten
                      </DropdownMenuItem>
                      <DropdownMenuItem @click="setPersonPopoverOpen(group.id, true)">
                        <UserPlus class="size-3.5" />
                        Person hinzufügen
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        class="text-destructive focus:text-destructive"
                        @click="requestDeleteAk(group)"
                      >
                        <Trash2 class="size-3.5" />
                        AK löschen
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <!-- Kompakte, ziehbare Mini-Cards (rounded-lg) -->
              <div
                data-person-chips
                class="flex min-h-[30px] min-w-0 flex-1 flex-wrap items-center gap-1.5"
              >
                <template
                  v-for="(person, personIndex) in getMembers(group)"
                  :key="`${group.id}-${person.id}`"
                >
                  <!-- Live Drop-Platzhalter an der genauen Einfügeposition -->
                  <div
                    v-if="shouldShowPlaceholder(group, personIndex)"
                    class="pointer-events-none shrink-0 rounded-lg bg-foreground/10 transition-all duration-150"
                    :style="{ width: `${dragState!.width}px`, height: `${dragState!.height}px` }"
                    aria-hidden="true"
                  />

                  <ContextMenu>
                    <ContextMenuTrigger as-child>
                      <div
                        data-person-chip
                        :class="cn(
                          'group/person flex cursor-grab touch-none select-none items-center gap-1.5 rounded-lg border border-border/60 bg-background py-1 pr-2 pl-1.5 transition-[box-shadow,border-color,opacity] hover:border-border hover:shadow-xs active:cursor-grabbing',
                          dragState?.person.id === person.id && dragState?.sourceGroupId === group.id && 'border-dashed border-border bg-foreground/10 opacity-40 shadow-none',
                        )"
                        @pointerdown="handlePersonPointerDown($event, person, group.id)"
                      >
                        <Avatar class="size-5 shrink-0 border-0">
                          <AvatarImage
                            :src="person.avatar"
                            :alt="person.name"
                          />
                          <AvatarFallback :class="cn('text-[9px]', person.avatarClass)">
                            {{ person.initials }}
                          </AvatarFallback>
                        </Avatar>
                        <span class="text-xs font-medium leading-4 text-foreground">
                          {{ person.name }}
                        </span>

                        <button
                          type="button"
                          :aria-label="`${person.name} aus ${group.name} entfernen`"
                          :class="cn(
                            '-mr-1 ml-0.5 flex size-4.5 items-center justify-center rounded-sm text-muted-foreground opacity-0 transition-opacity hover:bg-secondary hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            dragState ? 'pointer-events-none opacity-0' : 'group-hover/person:opacity-100',
                          )"
                          @click.stop="removePersonFromWorkgroup(person.id, group.id)"
                        >
                          <X class="size-3" />
                        </button>
                      </div>
                    </ContextMenuTrigger>
                    <ContextMenuContent class="w-52">
                      <ContextMenuItem @click="removePersonFromWorkgroup(person.id, group.id)">
                        <UserMinus class="size-3.5" />
                        Aus {{ group.name }} entfernen
                      </ContextMenuItem>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        class="text-destructive focus:text-destructive"
                        @click="executeRemovePersonFromAction(person.id, person.name)"
                      >
                        <Trash2 class="size-3.5" />
                        Aus Aktion entfernen
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                </template>

                <!-- Live Drop-Platzhalter am Ende der AK-Zeile -->
                <div
                  v-if="shouldShowEndPlaceholder(group)"
                  class="pointer-events-none shrink-0 rounded-lg bg-foreground/10 transition-all duration-150"
                  :style="{ width: `${dragState!.width}px`, height: `${dragState!.height}px` }"
                  aria-hidden="true"
                />

                <!-- Inline + Button direkt neben den Personenchips (wie im PlanerBlockDrawer) -->
                <ResponsivePopover
                  :open="openPersonPopoverAkId === group.id"
                  :title="`Person zu ${group.name}`"
                  description="Suche und wähle eine oder mehrere Personen aus."
                  align="start"
                  :side-offset="6"
                  content-class="w-76 overflow-hidden p-0"
                  drawer-content-class="h-[75dvh]"
                  @update:open="(open) => setPersonPopoverOpen(group.id, open)"
                >
                  <template #trigger>
                    <Button
                      type="button"
                      variant="ghost"
                      :size="group.memberIds.length === 0 ? 'xs' : 'icon-xs'"
                      roundness="rounded"
                      :aria-label="group.memberIds.length > 0 ? `Person zu ${group.name} hinzufügen` : undefined"
                      :class="dragState
                        ? 'pointer-events-none opacity-0'
                        : group.memberIds.length === 0
                          ? 'text-muted-foreground hover:text-foreground'
                          : 'text-muted-foreground opacity-100 transition-opacity hover:text-foreground sm:opacity-0 sm:group-hover/ak:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100'"
                    >
                      <Plus class="size-3.5" />
                      <span v-if="group.memberIds.length === 0">Person hinzufügen</span>
                    </Button>
                  </template>

                  <template #drawer-subheader>
                    <SearchInput
                      v-model="personSearch"
                      type="search"
                      enterkeyhint="search"
                      clearable
                      placeholder="Person suchen …"
                      aria-label="Person suchen"
                      @keydown="handlePersonSearchKeydown"
                    />
                  </template>

                  <template #default="{ isMobile }">
                    <PlanerPeopleList
                      v-if="isMobile"
                      variant="sheet"
                      :people="filteredPeople"
                      :selected="getSelectedNamesForGroup(group)"
                      @toggle="(person) => togglePersonInWorkgroup(person.id, group.id)"
                    />
                    <div
                      v-else
                      class="flex flex-col"
                    >
                      <div class="border-b border-border p-1.5">
                        <SearchInput
                          v-model="personSearch"
                          variant="subtle"
                          :completion-suffix="personCompletionSuffix"
                          :show-enter-hint="Boolean(personCompletionSuffix) || highlightedPersonIndex >= 0"
                          placeholder="Person suchen …"
                          aria-label="Person suchen"
                          @keydown="handlePersonSearchKeydown"
                        />
                      </div>
                      <PlanerPeopleList
                        :people="filteredPeople"
                        :selected="getSelectedNamesForGroup(group)"
                        :highlighted-index="highlightedPersonIndex"
                        max-height="220px"
                        @highlight="highlightedPersonIndex = $event"
                        @toggle="(person) => togglePersonInWorkgroup(person.id, group.id)"
                      />
                    </div>
                  </template>
                </ResponsivePopover>
              </div>

              <!-- Desktop AK-Aktionen rechts (⋯ Menü + direkt verankertes Bearbeiten-Popover) -->
              <div
                v-if="!group.isProtected"
                :class="cn(
                  'hidden shrink-0 items-center gap-0.5 pt-0.5 sm:flex',
                  dragState && 'pointer-events-none opacity-0',
                )"
              >
                <ResponsivePopover
                  :open="editAkPopoverId === group.id"
                  title="AK bearbeiten"
                  align="end"
                  :side-offset="6"
                  content-class="w-[272px] rounded-xl p-3"
                  @update:open="(open) => { if (!open && editAkPopoverId === group.id) editAkPopoverId = null }"
                >
                  <template #trigger>
                    <DropdownMenu>
                      <DropdownMenuTrigger as-child>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          class="text-muted-foreground opacity-0 transition-opacity group-hover/ak:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                          :aria-label="`Optionen für ${group.name}`"
                        >
                          <MoreHorizontal class="size-3.5" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        class="w-48"
                      >
                        <DropdownMenuItem @click="openEditAkPopover(group)">
                          <Pencil class="size-3.5" />
                          AK bearbeiten
                        </DropdownMenuItem>
                        <DropdownMenuItem @click="setPersonPopoverOpen(group.id, true)">
                          <UserPlus class="size-3.5" />
                          Person hinzufügen
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          class="text-destructive focus:text-destructive"
                          @click="requestDeleteAk(group)"
                        >
                          <Trash2 class="size-3.5" />
                          AK löschen
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </template>

                  <ActionWorkgroupForm
                    :initial-name="group.name"
                    :initial-icon="group.icon"
                    submit-label="Speichern"
                    @submit="(payload) => handleEditAk(group.id, payload)"
                    @cancel="editAkPopoverId = null"
                  />
                </ResponsivePopover>
              </div>
            </div>
          </div>
        </section>

          <!-- 3. Anhänge (bestehende PlanerAttachments-Komponente) -->
          <div :class="cn(dragState && 'pointer-events-none select-none')">
            <PlanerAttachments
              :attachments="attachments"
              :columns="3"
              @add-files="handleAddFiles"
              @add-link="handleAddLink"
              @remove="handleRemoveAttachment"
            />
          </div>
          </div>
        </div>
      </ScrollArea>
    </div>

    <!-- Vertikaler Separator (Desktop, volle Höhe fixiert) -->
    <Separator
      orientation="vertical"
      class="hidden lg:block lg:self-stretch lg:data-[orientation=vertical]:h-auto"
    />

    <!-- Rechte Spalte: eigene ScrollArea auf Desktop (Ort & ToDos immer im Blick) -->
    <aside :class="cn('flex min-h-0 w-full shrink-0 flex-col lg:w-[394px] lg:overflow-hidden', dragState && 'pointer-events-none select-none')">
      <ScrollArea class="min-h-0 flex-1 lg:-mr-4">
        <div class="flex flex-col gap-6 lg:pt-4 lg:pr-4 lg:pl-4">
      <!-- Ort (kompakt mit 72x72 Mini-Map + Inline-Autocomplete) -->
      <section class="flex flex-col gap-2.5">
        <div class="flex min-h-8 items-center justify-between gap-2">
          <h2 class="text-sm font-medium leading-5 text-muted-foreground">
            Ort
          </h2>

          <Button
            v-if="!isEditingLocation"
            type="button"
            variant="ghost"
            size="sm"
            @click="startLocationEdit(false)"
          >
            <Pencil class="size-3.5" />
            Bearbeiten
          </Button>
          <Button
            v-else
            type="button"
            variant="ghost"
            size="sm"
            @click="cancelLocationEdit"
          >
            Abbrechen
          </Button>
        </div>

        <!-- Inline Edit Mode (Autocomplete oder manuell) -->
        <div
          v-if="isEditingLocation"
          class="flex flex-col gap-2.5 rounded-xl border border-border bg-background p-3"
        >
          <template v-if="!isManualLocationMode">
            <div class="relative flex items-center">
              <Loader2
                v-if="isSearchingLocation"
                class="pointer-events-none absolute left-2.5 size-4 animate-spin text-muted-foreground"
              />
              <Search
                v-else
                class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
              />
              <Input
                ref="locationSearchInputRef"
                :model-value="locationQuery"
                type="text"
                role="combobox"
                aria-label="Ort oder Adresse suchen"
                aria-autocomplete="list"
                :aria-expanded="locationSuggestions.length > 0"
                placeholder="Ort oder Adresse suchen…"
                class="pr-8 pl-8"
                @update:model-value="handleLocationQueryInput"
                @keydown="handleLocationSearchKeydown"
              />
              <button
                v-if="locationQuery"
                type="button"
                aria-label="Suche leeren"
                class="absolute right-2 flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                @click="handleLocationQueryInput(''); focusInputRef(locationSearchInputRef)"
              >
                <X class="size-3.5" />
              </button>
            </div>

            <div
              v-if="locationSuggestions.length > 0"
              role="listbox"
              aria-label="Ortsvorschläge"
              class="flex flex-col gap-0.5 rounded-lg border border-border bg-muted/30 p-1"
            >
              <button
                v-for="(suggestion, index) in locationSuggestions"
                :key="suggestion.id"
                type="button"
                role="option"
                :aria-selected="index === activeSuggestionIndex"
                :class="cn(
                  'flex w-full items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors',
                  index === activeSuggestionIndex
                    ? 'bg-accent text-accent-foreground'
                    : 'hover:bg-accent/70',
                )"
                @mouseenter="activeSuggestionIndex = index"
                @mousedown.prevent="selectLocationSuggestion(suggestion)"
              >
                <MapPin class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="truncate text-sm font-medium leading-4 text-foreground">
                    {{ suggestion.name }}
                  </span>
                  <span
                    v-if="suggestion.address"
                    class="truncate text-xs leading-4 text-muted-foreground"
                  >
                    {{ suggestion.address }}
                  </span>
                </span>
              </button>
            </div>

            <p
              v-else-if="locationSearchError"
              class="px-0.5 text-xs text-muted-foreground"
            >
              {{ locationSearchError }}
            </p>
            <p
              v-else-if="hasSearchedLocation && !isSearchingLocation && locationQuery.trim().length >= 2"
              class="px-0.5 text-xs text-muted-foreground"
            >
              Keine Treffer gefunden.
            </p>

            <div class="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                class="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                @click="toggleManualLocationMode(true)"
              >
                Manuell bearbeiten
              </button>
              <Button
                v-if="locationQuery.trim() && locationQuery.trim() !== locationName"
                type="button"
                size="sm"
                @click="saveLocationFromQuery"
              >
                Übernehmen
              </Button>
            </div>
          </template>

          <form
            v-else
            class="flex flex-col gap-2.5"
            @submit.prevent="saveLocation"
            @keydown.escape.prevent="cancelLocationEdit"
          >
            <div class="flex flex-col gap-1">
              <label
                for="overview-location-name"
                class="text-xs font-medium text-muted-foreground"
              >
                Name
              </label>
              <Input
                id="overview-location-name"
                ref="locationNameInputRef"
                v-model="locationNameDraft"
                placeholder="z. B. Zeltplatz Fuchsbau"
              />
            </div>
            <div class="flex flex-col gap-1">
              <label
                for="overview-location-address"
                class="text-xs font-medium text-muted-foreground"
              >
                Adresse
              </label>
              <Input
                id="overview-location-address"
                v-model="locationAddressDraft"
                placeholder="Straße, PLZ Ort"
              />
            </div>
            <div class="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                class="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                @click="toggleManualLocationMode(false)"
              >
                Zur Suche
              </button>
              <Button
                type="submit"
                size="sm"
              >
                Speichern
              </Button>
            </div>
          </form>
        </div>

        <!-- View Mode -->
        <div
          v-else
          class="flex items-center justify-between gap-3 rounded-xl border border-border bg-background py-2.5 pr-2.5 pl-3.5"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-1.5">
            <button
              type="button"
              aria-label="Ort bearbeiten"
              class="group -mx-1 flex min-w-0 flex-col gap-0.5 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted/60"
              @click="startLocationEdit(false)"
            >
              <span class="truncate text-sm font-semibold leading-5 text-foreground">
                {{ locationName }}
              </span>
              <span
                v-if="locationAddress"
                class="truncate text-xs leading-4 text-muted-foreground"
              >
                {{ locationAddress }}
              </span>
            </button>

            <div class="flex items-center gap-3">
              <a
                :href="mapsUrl"
                target="_blank"
                rel="noopener noreferrer"
                class="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              >
                Route
                <ExternalLink class="size-3" />
              </a>
              <button
                type="button"
                class="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                @click="copyAddress"
              >
                <Copy class="size-3" />
                Kopieren
              </button>
            </div>
          </div>

          <!-- Kompaktes abstraktes Karten-Thumbnail (Link zu Google Maps) -->
          <a
            :href="mapsUrl"
            target="_blank"
            rel="noopener noreferrer"
            :aria-label="`Route zu ${locationName} auf Karte öffnen`"
            class="group relative flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-muted/60 transition-colors hover:bg-muted"
          >
            <span
              aria-hidden="true"
              class="pointer-events-none absolute size-14 rounded-full border border-border/70"
            />
            <span
              aria-hidden="true"
              class="pointer-events-none absolute size-9 rounded-full border border-border bg-background/60 transition-transform duration-200 group-hover:scale-105"
            />
            <span class="relative flex size-7 items-center justify-center rounded-full bg-foreground text-background shadow-xs transition-transform duration-200 group-hover:scale-105">
              <MapPin class="size-3.5" />
            </span>
          </a>
        </div>
      </section>

      <!-- ToDos -->
      <section class="flex flex-col gap-3">
        <div class="flex flex-col gap-2.5">
          <div class="flex items-center justify-between gap-2">
            <h2 class="text-sm font-medium leading-5 text-muted-foreground">
              ToDos
            </h2>
            <Badge
              variant="secondary"
              size="sm"
              class="bg-brand-mint text-brand-mint-foreground tabular-nums"
            >
              {{ completedTodoCount }} / {{ todos.length }} erledigt
            </Badge>
          </div>

          <Progress
            :model-value="todoProgressPercent"
            variant="success"
            size="sm"
            aria-label="Fortschritt der Aufgaben"
          />
        </div>

        <div class="flex flex-col gap-1.5">
          <div
            v-for="todo in todos"
            :key="todo.id"
            :class="cn(
              'group/todo flex h-10 items-center justify-between gap-3 rounded-[10px] px-3 transition-colors',
              todo.done ? 'bg-muted/35' : 'bg-muted/60',
            )"
          >
            <label
              :for="`overview-todo-${todo.id}`"
              class="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5"
            >
              <Checkbox
                :id="`overview-todo-${todo.id}`"
                :model-value="todo.done"
                @update:model-value="(val) => toggleTodo(todo.id, val)"
              />
              <span
                :class="cn(
                  'truncate text-[13px] font-medium leading-4.5',
                  todo.done ? 'text-muted-foreground line-through' : 'text-foreground',
                )"
              >
                {{ todo.title }}
              </span>
            </label>

            <button
              v-if="todo.targetTab && todo.targetLabel"
              type="button"
              class="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
              @click="emit('navigateTab', todo.targetTab)"
            >
              {{ todo.targetLabel }}
              <ArrowRight class="size-3" />
            </button>

            <Button
              v-else-if="!todo.isModule"
              type="button"
              variant="ghost"
              size="icon-xs"
              class="shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/todo:opacity-100 hover:text-destructive focus-visible:opacity-100"
              :aria-label="`${todo.title} löschen`"
              @click="removeTodo(todo.id)"
            >
              <Trash2 class="size-3.5" />
            </Button>
          </div>

          <!-- Inline neues ToDo eingeben (Enter oder Blur speichert, Escape bricht ab) -->
          <form
            v-if="isAddingTodo"
            class="flex h-10 items-center gap-2 rounded-[10px] bg-muted/60 px-3"
            @submit.prevent="submitNewTodo"
          >
            <Input
              ref="newTodoInputRef"
              v-model="newTodoDraft"
              placeholder="Aufgabe eingeben …"
              aria-label="Neue Aufgabe"
              class="h-full flex-1 rounded-none border-transparent bg-transparent px-0 py-0 text-[13px] font-medium shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
              @blur="submitNewTodo"
              @keydown.esc.prevent="cancelAddTodo"
            />
          </form>

          <button
            v-else
            type="button"
            class="flex h-10 items-center gap-2 rounded-[10px] border border-dashed border-border px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="startAddTodo"
          >
            <Plus class="size-3.5" />
            ToDo hinzufügen
          </button>
        </div>
      </section>
        </div>
      </ScrollArea>
    </aside>

    <!-- Floating Wiggle Drag-Preview (wie in ActionPlaner & DraggableRowList) -->
    <Teleport to="body">
      <div
        v-if="dragState"
        :class="cn(
          'pointer-events-none fixed z-50 flex items-center gap-1.5 rounded-lg border border-border bg-background py-1 pr-2 pl-1.5 shadow-lg',
          dragWiggle.transitionClass.value,
        )"
        :style="floatingCardStyle"
      >
        <Avatar class="size-5 shrink-0 border-0">
          <AvatarImage
            :src="dragState.person.avatar"
            :alt="dragState.person.name"
          />
          <AvatarFallback :class="cn('text-[9px]', dragState.person.avatarClass)">
            {{ dragState.person.initials }}
          </AvatarFallback>
        </Avatar>
        <span class="text-xs font-medium leading-4 text-foreground">
          {{ dragState.person.name }}
        </span>
      </div>
    </Teleport>

    <!-- Bestätigung: AK löschen (Personen -> Sonstige) -->
    <AlertDialog
      :open="Boolean(pendingDeleteAk)"
      @update:open="(open) => { if (!open) pendingDeleteAk = null }"
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{{ pendingDeleteAk?.name }} löschen?</AlertDialogTitle>
          <AlertDialogDescription v-if="pendingDeleteAk">
            Die {{ pendingDeleteAk.memberIds.length }} zugeordneten Personen bleiben in der Aktion und werden bei Bedarf automatisch nach <strong>Sonstige</strong> verschoben.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Abbrechen</AlertDialogCancel>
          <AlertDialogAction
            v-if="pendingDeleteAk"
            class="bg-destructive text-white hover:bg-destructive/90"
            @click="executeDeleteAk(pendingDeleteAk.id)"
          >
            AK löschen
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>
</template>

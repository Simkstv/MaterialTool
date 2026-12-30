<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { onClickOutside } from '@vueuse/core'
import {
  ArrowRight,
  Compass,
  Loader2,
  MapPin,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  UserMinus,
  X,
} from '@lucide/vue'
import { toast } from 'vue-sonner'
import PlanerAttachments, { type PlanerAttachment } from '@/components/aktionen/PlanerAttachments.vue'
import PlanerPeopleList from '@/components/aktionen/PlanerPeopleList.vue'
import ActionWorkgroupForm, { AK_ICON_OPTIONS, getAkIcon, type AkIconKey } from '@/components/aktionen/ActionWorkgroupForm.vue'
import { type PersonOption } from '@/components/aktionen/planerConfig'
import IconGridPicker from '@/components/common/IconGridPicker.vue'
import PersonTag from '@/components/common/PersonTag.vue'
import ResponsivePopover from '@/components/common/ResponsivePopover.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { useActionWorkgroups, type ActionWorkgroup } from '@/composables/useActionWorkgroups'
import { useDragWiggle } from '@/composables/useDragWiggle'
import { useLocationAutocomplete, type LocationSuggestion } from '@/composables/useLocationAutocomplete'
import { usePlanerPeoplePicker } from '@/composables/usePlanerPeoplePicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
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
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover'
import { Progress } from '@/components/ui/progress'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Separator } from '@/components/ui/separator'
import { Textarea } from '@/components/ui/textarea'
import { formatFileSize } from '@/lib/format'
import { cn } from '@/lib/utils'

export interface ActionOverviewTodo {
  id: string
  title: string
  done: boolean
  isModule?: boolean
  targetTab?: string
  targetLabel?: string
  dueDate?: string | null
}

export interface ActionOverviewNote {
  id: string
  title: string
  body: string
  authorName: string
  isPinned: boolean
}

const props = withDefaults(defineProps<{
  actionTitle: string
  initialLocation?: string
  live?: boolean
  dateLabel?: string
  scopeLabel?: string
  locationName?: string
  locationAddress?: string
  locationLat?: number | null
  locationLon?: number | null
  attachments?: PlanerAttachment[]
  acceptedAttachments?: string
  maxAttachmentBytes?: number
  isUploadingAttachment?: boolean
  todos?: ActionOverviewTodo[]
  notes?: ActionOverviewNote[]
  isMutating?: boolean
}>(), {
  initialLocation: 'Westerwald',
  live: false,
  dateLabel: '',
  scopeLabel: '',
  locationName: '',
  locationAddress: '',
  locationLat: null,
  locationLon: null,
  attachments: undefined,
  acceptedAttachments: '.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.png,.jpg,.jpeg,.webp,.gif',
  maxAttachmentBytes: 15 * 1024 * 1024,
  isUploadingAttachment: false,
  todos: undefined,
  notes: undefined,
  isMutating: false,
})

const emit = defineEmits<{
  navigateTab: [tab: string]
  updateLocation: [payload: { name: string, address: string, lat: number | null, lon: number | null }]
  createWorkgroup: [payload: { name: string, icon: AkIconKey }]
  updateWorkgroup: [payload: { groupId: string, name: string, icon: AkIconKey }]
  deleteWorkgroup: [groupId: string]
  toggleWorkgroupMember: [payload: { groupId: string, personId: string }]
  removePersonFromWorkgroup: [payload: { groupId: string, personId: string }]
  removePersonFromAction: [personId: string]
  movePersonBetweenWorkgroups: [payload: { personId: string, sourceGroupId: string, targetGroupId: string }]
  uploadFiles: [files: File[]]
  filesRejected: [files: File[]]
  removeAttachment: [attachmentId: string]
  createTodo: [title: string]
  toggleTodo: [payload: { id: string, done: boolean }]
  removeTodo: [id: string]
  createNote: [payload: { title: string, body: string }]
  togglePinNote: [noteId: string]
  removeNote: [noteId: string]
}>()

// ---------------------------------------------------------------------------
// Ort (Inline-Editor mit Autocomplete)
// ---------------------------------------------------------------------------
const mockLocationName = ref('Zeltplatz Fuchsbau')
const mockLocationAddress = ref(props.initialLocation ? `Waldstraße 12, 56457 ${props.initialLocation}` : 'Waldstraße 12, 56457 Westerwald')
const mockLocationCoords = ref<{ lat: number, lon: number } | null>(null)

const displayedLocationName = computed(() => (props.live ? props.locationName : mockLocationName.value))
const displayedLocationAddress = computed(() => (props.live ? props.locationAddress : mockLocationAddress.value))
const displayedLocationCoords = computed<{ lat: number, lon: number } | null>(() => {
  if (props.live) {
    return props.locationLat !== null && props.locationLon !== null
      ? { lat: props.locationLat, lon: props.locationLon }
      : null
  }
  return mockLocationCoords.value
})
const hasLocation = computed(() => Boolean(displayedLocationName.value.trim() || displayedLocationAddress.value.trim()))

const isEditingLocation = ref(false)
const locationQuery = ref('')
const isLocationDropdownOpen = ref(false)
const locationEditRef = ref<HTMLElement | null>(null)
const locationSearchInputRef = ref<{ $el?: HTMLInputElement } | HTMLInputElement | null>(null)

const {
  suggestions: locationSuggestions,
  isLoading: isSearchingLocation,
  hasSearched: hasSearchedLocation,
  error: locationSearchError,
  search: searchLocationSuggestions,
  clear: clearLocationSuggestions,
} = useLocationAutocomplete()

onClickOutside(
  locationEditRef,
  () => {
    if (isEditingLocation.value) cancelLocationEdit()
  },
  { ignore: ['[data-slot="combobox-list"]'] },
)

watch(
  [locationSuggestions, locationSearchError, hasSearchedLocation, isSearchingLocation, locationQuery],
  () => {
    if (!isEditingLocation.value) {
      isLocationDropdownOpen.value = false
      return
    }
    const query = locationQuery.value.trim()
    if (query.length < 2) {
      isLocationDropdownOpen.value = false
      return
    }
    isLocationDropdownOpen.value = (
      locationSuggestions.value.length > 0
      || Boolean(locationSearchError.value)
      || (hasSearchedLocation.value && !isSearchingLocation.value)
    )
  },
)

watch(
  () => props.initialLocation,
  (nextLocation) => {
    if (!props.live && nextLocation) {
      mockLocationAddress.value = `Waldstraße 12, 56457 ${nextLocation}`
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

async function startLocationEdit() {
  locationQuery.value = displayedLocationName.value
  isLocationDropdownOpen.value = false
  clearLocationSuggestions()
  isEditingLocation.value = true
  await nextTick()
  focusInputRef(locationSearchInputRef.value, true)
}

function cancelLocationEdit() {
  isEditingLocation.value = false
  isLocationDropdownOpen.value = false
  clearLocationSuggestions()
}

function handleLocationQueryInput(value: string | number) {
  const query = String(value)
  locationQuery.value = query
  searchLocationSuggestions(query)
}

function selectLocationSuggestion(suggestion: LocationSuggestion) {
  if (props.live) {
    emit('updateLocation', {
      name: suggestion.name,
      address: suggestion.address,
      lat: suggestion.lat,
      lon: suggestion.lon,
    })
  }
  else {
    mockLocationName.value = suggestion.name
    mockLocationAddress.value = suggestion.address
    mockLocationCoords.value = { lat: suggestion.lat, lon: suggestion.lon }
    toast.success('Ort aktualisiert')
  }
  cancelLocationEdit()
}

function saveLocationFromQuery() {
  const trimmed = locationQuery.value.trim()
  if (!trimmed) return
  if (trimmed !== displayedLocationName.value) {
    if (props.live) {
      emit('updateLocation', {
        name: trimmed,
        address: '',
        lat: null,
        lon: null,
      })
    }
    else {
      mockLocationName.value = trimmed
      mockLocationAddress.value = ''
      mockLocationCoords.value = null
      toast.success('Ort aktualisiert')
    }
  }
  cancelLocationEdit()
}

function handleLocationSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !isLocationDropdownOpen.value) {
    event.preventDefault()
    cancelLocationEdit()
    return
  }

  if (event.key === 'Enter' && !isLocationDropdownOpen.value) {
    event.preventDefault()
    saveLocationFromQuery()
  }
}

const mapsUrl = computed(() => {
  if (displayedLocationCoords.value) {
    return `https://www.google.com/maps/search/?api=1&query=${displayedLocationCoords.value.lat},${displayedLocationCoords.value.lon}`
  }
  const query = [displayedLocationName.value, displayedLocationAddress.value].filter(Boolean).join(', ')
  if (!query) return null
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`
})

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
  restoreWorkgroup,
} = useActionWorkgroups()

// "Nicht zugeteilt" nur anzeigen, wenn tatsächlich Personen darin liegen
const visibleWorkgroups = computed(() =>
  orderedWorkgroups.value.filter(group => group.kind !== 'other' || group.memberIds.length > 0),
)

// Personen-Aktionen per Klick-Popover (ruhige Chips, auch auf Touch sofort auffindbar)
const openPersonMenuKey = ref<string | null>(null)

function getPersonChipKey(groupId: string, personId: string) {
  return `${groupId}-${personId}`
}

function closePersonMenu() {
  openPersonMenuKey.value = null
}

// Personen aus AK entfernen (sofort, ohne Modal-Reibung) oder per Menü aus gesamter Aktion
function executeRemovePersonFromAction(personId: string, personName: string) {
  closePersonMenu()
  if (props.live) {
    emit('removePersonFromAction', personId)
    return
  }
  removePersonFromAction(personId)
  toast.success(`${personName} wurde aus der Aktion entfernt`)
}

function executeRemovePersonFromWorkgroup(personId: string, groupId: string) {
  closePersonMenu()
  if (props.live) {
    emit('removePersonFromWorkgroup', { groupId, personId })
    return
  }
  removePersonFromWorkgroup(personId, groupId)
}

// AK erstellen (oben rechts) & inline bearbeiten (Icon-Picker + unsichtbares Inline-Input)
const createAkPopoverOpen = ref(false)
const iconPickerAkId = ref<string | null>(null)
const editingAkNameId = ref<string | null>(null)
const editingAkNameDraft = ref('')

function getAkNameValue(group: ActionWorkgroup) {
  return editingAkNameId.value === group.id ? editingAkNameDraft.value : group.name
}

function handleCreateAk(payload: { name: string, icon: AkIconKey }) {
  createAkPopoverOpen.value = false
  if (props.live) {
    emit('createWorkgroup', payload)
    return
  }
  createWorkgroup(payload.name, payload.icon)
  toast.success(`${payload.name} angelegt`)
}

function handleSelectAkIcon(group: ActionWorkgroup, icon: AkIconKey) {
  iconPickerAkId.value = null
  if (props.live) {
    emit('updateWorkgroup', { groupId: group.id, name: group.name, icon })
    return
  }
  updateWorkgroup(group.id, group.name, icon)
}

function handleAkNameFocus(group: ActionWorkgroup) {
  editingAkNameId.value = group.id
  editingAkNameDraft.value = group.name
}

function handleAkNameInput(group: ActionWorkgroup, value: string | number) {
  if (editingAkNameId.value !== group.id) {
    editingAkNameId.value = group.id
  }
  editingAkNameDraft.value = String(value)
}

function commitEditAkName(group: ActionWorkgroup) {
  if (editingAkNameId.value !== group.id) return
  const trimmed = editingAkNameDraft.value.trim()
  editingAkNameId.value = null
  if (trimmed && trimmed !== group.name) {
    if (props.live) {
      emit('updateWorkgroup', { groupId: group.id, name: trimmed, icon: group.icon })
      return
    }
    updateWorkgroup(group.id, trimmed, group.icon)
  }
}

function handleAkNameEnter(event: KeyboardEvent) {
  if (event.target instanceof HTMLInputElement) {
    event.target.blur()
  }
}

function cancelEditAkName(event: KeyboardEvent) {
  editingAkNameId.value = null
  if (event.target instanceof HTMLInputElement) {
    event.target.blur()
  }
}

// AK löschen (sofort, ohne Dialog, mit Rückgängig-Toast im Mock-Modus)
function requestDeleteAk(group: ActionWorkgroup) {
  if (group.isProtected) return
  if (props.live) {
    emit('deleteWorkgroup', group.id)
    return
  }
  const snapshot = deleteWorkgroup(group.id)
  if (!snapshot) return
  toast.success(`${snapshot.group.name} gelöscht`, {
    action: {
      label: 'Rückgängig',
      onClick: () => restoreWorkgroup(snapshot),
    },
  })
}

function handleTogglePerson(personId: string, groupId: string) {
  if (props.live) {
    emit('toggleWorkgroupMember', { groupId, personId })
    return
  }
  togglePersonInWorkgroup(personId, groupId)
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
      handleTogglePerson(person.id, openPersonPopoverAkId.value)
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

function startEditAkName(group: ActionWorkgroup) {
  if (group.isProtected) return
  nextTick(() => {
    const input = document.querySelector<HTMLInputElement>(`[data-ak-drop-id="${group.id}"] input`)
    if (!input) return
    input.focus()
    input.select()
  })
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
    if (rect.width === 0 && rect.height === 0) continue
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
    openPersonMenuKey.value = null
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
  const clicked = pendingPointerDrag.value
  const active = dragState.value
  const targetGroupId = active ? findDropGroupId(event.clientX, event.clientY) : null
  const insertAt = targetGroupId ? computeInsertIndex(targetGroupId, event.clientX, event.clientY) : 0

  pendingPointerDrag.value = null
  dragState.value = null
  dragOverGroupId.value = null
  dragInsertIndex.value = null
  dragWiggle.reset()

  // Kurzer Klick ohne Drag -> Aktions-Popover für den Chip umschalten
  if (!active && clicked) {
    const key = getPersonChipKey(clicked.sourceGroupId, clicked.person.id)
    openPersonMenuKey.value = openPersonMenuKey.value === key ? null : key
    return
  }

  if (!active || !targetGroupId) return

  const sourceGroup = workgroups.value.find(group => group.id === active.sourceGroupId)
  const targetGroup = workgroups.value.find(group => group.id === targetGroupId)
  if (!sourceGroup || !targetGroup) return

  // Umsortieren innerhalb desselben AKs (im Live-Modus ohne Positionsspalte keine Änderung)
  if (targetGroupId === active.sourceGroupId) {
    if (props.live) return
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

  if (props.live) {
    emit('movePersonBetweenWorkgroups', {
      personId: active.person.id,
      sourceGroupId: active.sourceGroupId,
      targetGroupId,
    })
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
const mockAttachments = ref<PlanerAttachment[]>([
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

const displayedAttachments = computed<PlanerAttachment[]>(() =>
  props.live ? (props.attachments ?? []) : mockAttachments.value,
)

function handleAddFiles(files: File[]) {
  if (props.live) {
    emit('uploadFiles', files)
    return
  }
  for (const file of files) {
    const ext = file.name.split('.').pop()?.toLowerCase() || 'file'
    const isPreviewable = ext === 'pdf' || ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(ext)
    mockAttachments.value.push({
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

function handleFilesRejected(files: File[]) {
  if (props.live) {
    emit('filesRejected', files)
    return
  }
  toast.error(`${files[0]?.name || 'Datei'} ist größer als ${formatFileSize(props.maxAttachmentBytes)}.`)
}

function handleAddLink(attachment: PlanerAttachment) {
  if (props.live) return
  mockAttachments.value.push(attachment)
}

function handleRemoveAttachment(id: string) {
  if (props.live) {
    emit('removeAttachment', id)
    return
  }
  const target = mockAttachments.value.find(item => item.id === id)
  if (target?.isObjectUrl && target.url) {
    URL.revokeObjectURL(target.url)
  }
  mockAttachments.value = mockAttachments.value.filter(item => item.id !== id)
}

// ---------------------------------------------------------------------------
// Notizen
// ---------------------------------------------------------------------------
const mockNotes = ref<ActionOverviewNote[]>([])
const displayedNotes = computed<ActionOverviewNote[]>(() =>
  props.live ? (props.notes ?? []) : mockNotes.value,
)

const isAddingNote = ref(false)
const newNoteTitleDraft = ref('')
const newNoteBodyDraft = ref('')

function startAddNote() {
  newNoteTitleDraft.value = ''
  newNoteBodyDraft.value = ''
  isAddingNote.value = true
}

function cancelAddNote() {
  newNoteTitleDraft.value = ''
  newNoteBodyDraft.value = ''
  isAddingNote.value = false
}

function submitNewNote() {
  const body = newNoteBodyDraft.value.trim()
  if (!body) return
  const title = newNoteTitleDraft.value.trim()
  if (props.live) {
    emit('createNote', { title, body })
  }
  else {
    mockNotes.value.unshift({
      id: `note-${Date.now()}`,
      title,
      body,
      authorName: 'Du',
      isPinned: false,
    })
    toast.success('Notiz gespeichert')
  }
  cancelAddNote()
}

function handleTogglePinNote(noteId: string) {
  if (props.live) {
    emit('togglePinNote', noteId)
    return
  }
  const target = mockNotes.value.find(item => item.id === noteId)
  if (!target) return
  target.isPinned = !target.isPinned
  mockNotes.value.sort((a, b) => Number(b.isPinned) - Number(a.isPinned))
}

function handleRemoveNote(noteId: string) {
  if (props.live) {
    emit('removeNote', noteId)
    return
  }
  mockNotes.value = mockNotes.value.filter(item => item.id !== noteId)
}

// ---------------------------------------------------------------------------
// ToDos (selbst abhakbare Modul-ToDos + eigene ToDos ohne Tab-Link)
// ---------------------------------------------------------------------------
const mockTodos = ref<ActionOverviewTodo[]>([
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

const displayedTodos = computed<ActionOverviewTodo[]>(() =>
  props.live ? (props.todos ?? []) : mockTodos.value,
)

const completedTodoCount = computed(() => displayedTodos.value.filter(item => item.done).length)
const todoProgressPercent = computed(() =>
  displayedTodos.value.length === 0 ? 0 : Math.round((completedTodoCount.value / displayedTodos.value.length) * 100),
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
  if (props.live) {
    emit('createTodo', trimmed)
  }
  else {
    mockTodos.value.push({
      id: `todo-${Date.now()}`,
      title: trimmed,
      done: false,
      isModule: false,
    })
  }
  newTodoDraft.value = ''
  isAddingTodo.value = false
}

function cancelAddTodo() {
  newTodoDraft.value = ''
  isAddingTodo.value = false
}

function removeTodo(id: string) {
  if (props.live) {
    emit('removeTodo', id)
    return
  }
  mockTodos.value = mockTodos.value.filter(item => item.id !== id)
}

function toggleTodo(id: string, checked: boolean | 'indeterminate') {
  const done = checked === true
  if (props.live) {
    emit('toggleTodo', { id, done })
    return
  }
  const target = mockTodos.value.find(item => item.id === id)
  if (!target) return
  target.done = done
}
</script>

<template>
  <ScrollArea class="min-h-0 flex-1 lg:-mx-4">
    <div class="flex flex-col gap-6 pb-4 lg:flex-row lg:items-start lg:gap-0 lg:pr-4 lg:pb-10">
      <!-- Linke Spalte: zentrierter max-w-Container -->
      <div class="flex min-w-0 flex-1 flex-col items-center lg:px-10 lg:pt-6 xl:px-16">
        <div class="flex w-full max-w-[740px] flex-col gap-8">
        <!-- 2. Leitende & Helfende (AKs) -->
        <section class="flex flex-col gap-2.5">
          <div :class="cn('flex flex-wrap items-center justify-between gap-2', dragState && 'pointer-events-none select-none')">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-medium leading-5 text-muted-foreground">
                Leitende &amp; Helfende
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

          <!-- Ruhige AK-Blöcke: Heading oben, Chips mit voller Breite darunter -->
          <div
            v-if="visibleWorkgroups.length === 0"
            class="border-t border-border/70 py-6 text-center text-xs text-muted-foreground"
          >
            Noch keine Arbeitskreise angelegt.
          </div>
          <div
            v-else
            class="flex flex-col divide-y divide-border/70 border-t border-border/70"
          >
            <div
              v-for="group in visibleWorkgroups"
              :key="group.id"
              :data-ak-drop-id="group.id"
              class="group/ak flex flex-col gap-2.5 py-4"
            >
              <!-- AK Header (ruhiger: Icon ohne Box & Name links; Löschen + Zahl rechts) -->
              <div class="flex items-center justify-between gap-2">
                <div class="flex min-w-0 flex-1 items-center gap-2">
                  <ResponsivePopover
                    v-if="!group.isProtected"
                    :open="iconPickerAkId === group.id"
                    title="AK-Icon wählen"
                    align="start"
                    :side-offset="6"
                    content-class="w-[248px] rounded-xl p-3"
                    @update:open="(open) => { if (!open && iconPickerAkId === group.id) iconPickerAkId = null; else if (open) iconPickerAkId = group.id }"
                  >
                    <template #trigger>
                      <button
                        type="button"
                        :aria-label="`Icon für ${group.name} ändern`"
                        class="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary/70 hover:text-foreground"
                      >
                        <component
                          :is="getAkIcon(group.icon)"
                          class="size-4"
                        />
                      </button>
                    </template>

                    <IconGridPicker
                      :model-value="group.icon"
                      :options="AK_ICON_OPTIONS"
                      aria-label="AK-Icon wählen"
                      @update:model-value="(icon) => handleSelectAkIcon(group, icon as AkIconKey)"
                    />
                  </ResponsivePopover>
                  <span
                    v-else
                    class="flex size-6 shrink-0 items-center justify-center text-muted-foreground"
                    aria-hidden="true"
                  >
                    <component
                      :is="getAkIcon(group.icon)"
                      class="size-4"
                    />
                  </span>

                  <div
                    v-if="!group.isProtected"
                    class="inline-grid max-w-full min-w-0 items-center"
                  >
                    <span
                      aria-hidden="true"
                      class="invisible col-start-1 row-start-1 px-1.5 text-[13px] font-medium leading-5 whitespace-pre"
                    >{{ getAkNameValue(group) || 'AK-Name …' }}</span>
                    <Input
                      :model-value="getAkNameValue(group)"
                      size="1"
                      :aria-label="`Name für ${group.name}`"
                      placeholder="AK-Name …"
                      class="col-start-1 row-start-1 -ml-1.5 h-7 w-[calc(100%+0.75rem)] min-w-0 rounded-md border-transparent bg-transparent px-1.5 py-0 text-[13px] font-medium leading-5 text-muted-foreground shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border hover:text-foreground focus-visible:border-ring focus-visible:bg-background focus-visible:text-foreground focus-visible:shadow-xs md:h-7 md:border-transparent md:text-[13px] dark:bg-transparent dark:focus-visible:bg-input/30"
                      @focus="handleAkNameFocus(group)"
                      @update:model-value="(val) => handleAkNameInput(group, val)"
                      @blur="commitEditAkName(group)"
                      @keydown.enter.prevent="handleAkNameEnter"
                      @keydown.esc.prevent="cancelEditAkName"
                    />
                  </div>
                  <span
                    v-else
                    class="truncate text-[13px] font-medium leading-5 text-muted-foreground"
                  >
                    {{ group.name }}
                  </span>
                </div>

                <!-- Rechts: schneller + Button (Person hinzufügen) + ruhiges 3-Punkte-Menü (Bearbeiten / AK löschen) -->
                <div class="flex shrink-0 items-center gap-1">
                  <ResponsivePopover
                    :open="openPersonPopoverAkId === group.id"
                    :title="`Person zu ${group.name}`"
                    description="Suche und wähle eine oder mehrere Personen aus."
                    align="end"
                    :side-offset="6"
                    content-class="w-76 overflow-hidden p-0"
                    drawer-content-class="h-[75dvh]"
                    @update:open="(open) => setPersonPopoverOpen(group.id, open)"
                  >
                    <template #trigger>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        roundness="rounded"
                        :aria-label="`Person zu ${group.name} hinzufügen`"
                        :class="cn(
                          'text-muted-foreground hover:text-foreground',
                          dragState && 'pointer-events-none opacity-0',
                        )"
                      >
                        <Plus class="size-3.5" />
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
                        @toggle="(person) => handleTogglePerson(person.id, group.id)"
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
                          @toggle="(person) => handleTogglePerson(person.id, group.id)"
                        />
                      </div>
                    </template>
                  </ResponsivePopover>

                  <DropdownMenu v-if="!group.isProtected">
                    <DropdownMenuTrigger as-child>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-xs"
                        roundness="rounded"
                        :aria-label="`Optionen für ${group.name}`"
                        :class="cn(
                          'text-muted-foreground hover:text-foreground',
                          dragState && 'pointer-events-none opacity-0',
                        )"
                      >
                        <MoreHorizontal class="size-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                      align="end"
                      class="w-44"
                    >
                      <DropdownMenuItem @select="startEditAkName(group)">
                        <Pencil class="size-3.5" />
                        Bearbeiten
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        @select="requestDeleteAk(group)"
                      >
                        <Trash2 class="size-3.5" />
                        AK löschen
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <!-- Ziehbare PersonTags (volle Breite, mehr Whitespace) -->
              <div
                data-person-chips
                class="flex min-h-8 min-w-0 flex-wrap items-center gap-2.5"
              >
                <template
                  v-for="(person, personIndex) in getMembers(group)"
                  :key="`${group.id}-${person.id}`"
                >
                  <!-- Live Drop-Platzhalter an der genauen Einfügeposition -->
                  <div
                    v-if="shouldShowPlaceholder(group, personIndex)"
                    class="pointer-events-none shrink-0 rounded-full bg-foreground/10 transition-all duration-150"
                    :style="{ width: `${dragState!.width}px`, height: `${dragState!.height}px` }"
                    aria-hidden="true"
                  />

                  <Popover
                    :open="openPersonMenuKey === getPersonChipKey(group.id, person.id)"
                    @update:open="(open) => { if (!open && openPersonMenuKey === getPersonChipKey(group.id, person.id)) openPersonMenuKey = null }"
                  >
                    <ContextMenu>
                      <ContextMenuTrigger as-child>
                        <PopoverAnchor as-child>
                          <PersonTag
                            v-show="!(dragState?.person.id === person.id && dragState?.sourceGroupId === group.id)"
                            data-person-chip
                            :name="person.name"
                            :avatar="person.avatar"
                            :initials="person.initials"
                            :avatar-class="person.avatarClass"
                            variant="outline"
                            class="cursor-pointer touch-none select-none transition-[box-shadow,border-color,opacity] hover:border-foreground/25 hover:shadow-xs active:cursor-grabbing"
                            @pointerdown="handlePersonPointerDown($event, person, group.id)"
                          />
                        </PopoverAnchor>
                      </ContextMenuTrigger>
                      <ContextMenuContent class="w-44">
                        <ContextMenuItem @click="executeRemovePersonFromWorkgroup(person.id, group.id)">
                          <UserMinus class="size-3.5" />
                          Aus AK lösen
                        </ContextMenuItem>
                        <ContextMenuSeparator />
                        <ContextMenuItem
                          variant="destructive"
                          @click="executeRemovePersonFromAction(person.id, person.name)"
                        >
                          <Trash2 class="size-3.5" />
                          Entfernen
                        </ContextMenuItem>
                      </ContextMenuContent>
                    </ContextMenu>

                    <PopoverContent
                      align="start"
                      :side-offset="6"
                      class="w-44 p-1"
                    >
                      <div class="flex flex-col">
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:outline-none"
                          @click="executeRemovePersonFromWorkgroup(person.id, group.id)"
                        >
                          <UserMinus class="size-3.5 shrink-0 text-muted-foreground" />
                          Aus AK lösen
                        </button>
                        <Separator class="my-1" />
                        <button
                          type="button"
                          class="flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-left text-sm text-destructive transition-colors hover:bg-destructive/10 focus-visible:bg-destructive/10 focus-visible:outline-none"
                          @click="executeRemovePersonFromAction(person.id, person.name)"
                        >
                          <Trash2 class="size-3.5 shrink-0" />
                          Entfernen
                        </button>
                      </div>
                    </PopoverContent>
                  </Popover>
                </template>

                <!-- Live Drop-Platzhalter am Ende der AK-Zeile -->
                <div
                  v-if="shouldShowEndPlaceholder(group)"
                  class="pointer-events-none shrink-0 rounded-full bg-foreground/10 transition-all duration-150"
                  :style="{ width: `${dragState!.width}px`, height: `${dragState!.height}px` }"
                  aria-hidden="true"
                />

                <span
                  v-if="group.memberIds.length === 0 && !dragState"
                  class="text-xs text-muted-foreground"
                >
                  Noch keine Personen zugeteilt
                </span>
              </div>
            </div>
          </div>
        </section>

          <!-- 3. Anhänge (bestehende PlanerAttachments-Komponente) -->
          <div :class="cn(dragState && 'pointer-events-none select-none')">
            <PlanerAttachments
              :attachments="displayedAttachments"
              :accepted-files="props.acceptedAttachments"
              :max-file-size-bytes="props.maxAttachmentBytes"
              :show-link-action="!props.live"
              :is-uploading="props.isUploadingAttachment"
              :columns="3"
              @add-files="handleAddFiles"
              @files-rejected="handleFilesRejected"
              @add-link="handleAddLink"
              @remove="handleRemoveAttachment"
            />
          </div>

          <!-- 4. Notizen -->
          <section :class="cn('flex flex-col gap-3', dragState && 'pointer-events-none select-none')">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <h2 class="text-sm font-medium leading-5 text-muted-foreground">
                  Notizen
                </h2>
                <Badge
                  v-if="displayedNotes.length > 0"
                  variant="secondary"
                  size="sm"
                  class="text-muted-foreground tabular-nums"
                >
                  {{ displayedNotes.length }}
                </Badge>
              </div>

              <Button
                v-if="!isAddingNote"
                type="button"
                variant="ghost"
                size="sm"
                @click="startAddNote"
              >
                <Plus class="size-3.5" />
                Notiz
              </Button>
            </div>

            <Card
              v-if="isAddingNote"
              variant="tonal"
              class="gap-2.5 p-3.5"
            >
              <form
                class="flex flex-col gap-2.5"
                @submit.prevent="submitNewNote"
              >
                <Input
                  v-model="newNoteTitleDraft"
                  placeholder="Titel (optional)"
                  aria-label="Notiztitel"
                  maxlength="150"
                />
                <Textarea
                  v-model="newNoteBodyDraft"
                  placeholder="Wichtige Infos, Absprachen oder Hinweise …"
                  aria-label="Notiztext"
                  rows="3"
                />
                <div class="flex items-center justify-end gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    @click="cancelAddNote"
                  >
                    Abbrechen
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    :disabled="!newNoteBodyDraft.trim() || props.isMutating"
                  >
                    Speichern
                  </Button>
                </div>
              </form>
            </Card>

            <div
              v-if="displayedNotes.length > 0"
              class="flex flex-col gap-2.5"
            >
              <Card
                v-for="note in displayedNotes"
                :key="note.id"
                variant="tonal"
                class="group/note gap-1.5 p-3.5"
              >
                <div class="flex items-start justify-between gap-2">
                  <div class="min-w-0 flex-1">
                    <p
                      v-if="note.title"
                      class="truncate text-sm font-semibold leading-5 text-foreground"
                    >
                      {{ note.title }}
                    </p>
                    <p class="text-xs leading-4 text-muted-foreground">
                      {{ note.authorName }}
                    </p>
                  </div>

                  <div class="flex shrink-0 items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      :aria-label="note.isPinned ? 'Notiz lösen' : 'Notiz anheften'"
                      :class="cn(
                        note.isPinned
                          ? 'text-primary opacity-100'
                          : 'text-muted-foreground opacity-100 transition-opacity sm:opacity-0 sm:group-hover/note:opacity-100 sm:group-focus-within/note:opacity-100',
                      )"
                      @click="handleTogglePinNote(note.id)"
                    >
                      <Pin :class="cn('size-3.5', note.isPinned && 'fill-current')" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      class="text-muted-foreground opacity-100 transition-opacity hover:text-destructive sm:opacity-0 sm:group-hover/note:opacity-100 sm:group-focus-within/note:opacity-100"
                      aria-label="Notiz löschen"
                      @click="handleRemoveNote(note.id)"
                    >
                      <Trash2 class="size-3.5" />
                    </Button>
                  </div>
                </div>

                <p class="whitespace-pre-wrap text-sm leading-5 text-foreground">
                  {{ note.body }}
                </p>
              </Card>
            </div>

            <button
              v-else-if="!isAddingNote"
              type="button"
              class="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-transparent px-4 py-4 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
              @click="startAddNote"
            >
              <Plus class="size-4 shrink-0" />
              Notiz hinzufügen
            </button>
          </section>
          </div>
      </div>

    <!-- Rechte Spalte: sticky auf Desktop, scrollt über die gemeinsame Scrollbar ganz rechts -->
    <aside :class="cn('flex w-full shrink-0 flex-col gap-4 lg:sticky lg:top-6 lg:mt-6 lg:w-[360px] lg:pl-4', dragState && 'pointer-events-none select-none')">
      <!-- Ort (kompakt mit 72x72 Mini-Map + Inline-Autocomplete) -->
      <Card
        variant="tonal"
        class="gap-2.5 p-4"
      >
        <section class="flex flex-col gap-2.5">
        <!-- Inline Edit Mode (Autocomplete) -->
        <template v-if="isEditingLocation">
          <div class="flex min-h-8 items-center justify-between gap-2">
            <h2 class="text-sm font-medium leading-5 text-muted-foreground">
              Ort
            </h2>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              @click="cancelLocationEdit"
            >
              Abbrechen
            </Button>
          </div>

          <div
            ref="locationEditRef"
            class="flex flex-col gap-2.5"
          >
          <Combobox
            v-model:open="isLocationDropdownOpen"
            :ignore-filter="true"
            :reset-search-term-on-blur="false"
            :reset-search-term-on-select="false"
          >
            <ComboboxAnchor class="relative flex items-center">
              <Loader2
                v-if="isSearchingLocation"
                class="pointer-events-none absolute left-2.5 size-4 animate-spin text-muted-foreground"
              />
              <Search
                v-else
                class="pointer-events-none absolute left-2.5 size-4 text-muted-foreground"
              />
              <ComboboxInput
                ref="locationSearchInputRef"
                :model-value="locationQuery"
                aria-label="Ort oder Adresse suchen"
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
            </ComboboxAnchor>

            <ComboboxList>
              <ComboboxGroup
                v-if="locationSuggestions.length > 0"
                aria-label="Ortsvorschläge"
              >
                <ComboboxItem
                  v-for="suggestion in locationSuggestions"
                  :key="suggestion.id"
                  :value="suggestion"
                  @select.prevent="selectLocationSuggestion(suggestion)"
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
                </ComboboxItem>
              </ComboboxGroup>
              <ComboboxEmpty v-else-if="locationSearchError">
                {{ locationSearchError }}
              </ComboboxEmpty>
              <ComboboxEmpty v-else-if="hasSearchedLocation && !isSearchingLocation && locationQuery.trim().length >= 2">
                Keine Treffer gefunden.
              </ComboboxEmpty>
            </ComboboxList>
          </Combobox>

          <div
            v-if="locationQuery.trim() && locationQuery.trim() !== displayedLocationName"
            class="flex items-center justify-end pt-0.5"
          >
            <Button
              type="button"
              size="sm"
              @click="saveLocationFromQuery"
            >
              Übernehmen
            </Button>
          </div>
          </div>
        </template>

        <!-- View Mode -->
        <div
          v-else
          class="flex items-center justify-between gap-3"
        >
          <div class="flex min-w-0 flex-1 flex-col gap-0.5">
            <div class="flex items-center gap-2">
              <h2 class="text-sm font-medium leading-5 text-muted-foreground">
                Ort
              </h2>
              <span
                v-if="props.dateLabel || props.scopeLabel"
                class="truncate text-xs leading-4 text-muted-foreground/80"
              >
                {{ [props.dateLabel, props.scopeLabel].filter(Boolean).join(' · ') }}
              </span>
            </div>
            <button
              type="button"
              aria-label="Ort bearbeiten"
              class="group flex w-full min-w-0 items-center justify-between gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              @click="startLocationEdit"
            >
              <span class="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  :class="cn(
                    'truncate text-sm font-semibold leading-5',
                    hasLocation ? 'text-foreground' : 'text-muted-foreground',
                  )"
                >
                  {{ displayedLocationName || 'Ort festlegen' }}
                </span>
                <span
                  v-if="displayedLocationAddress"
                  class="truncate text-xs leading-4 text-muted-foreground"
                >
                  {{ displayedLocationAddress }}
                </span>
                <span
                  v-else-if="!hasLocation"
                  class="truncate text-xs leading-4 text-muted-foreground/80"
                >
                  Klicken, um einen Ort zu suchen
                </span>
              </span>
              <Pencil
                aria-hidden="true"
                class="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
              />
            </button>
          </div>

          <!-- Kompaktes abstraktes Karten-Thumbnail (Link zu Google Maps) -->
          <component
            :is="mapsUrl ? 'a' : 'button'"
            :href="mapsUrl || undefined"
            :target="mapsUrl ? '_blank' : undefined"
            :rel="mapsUrl ? 'noopener noreferrer' : undefined"
            :type="mapsUrl ? undefined : 'button'"
            :aria-label="mapsUrl ? `Route zu ${displayedLocationName} auf Karte öffnen` : 'Ort festlegen'"
            class="group relative flex size-18 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/60 bg-background/80 transition-colors hover:bg-background"
            @click="!mapsUrl && startLocationEdit()"
          >
            <span
              aria-hidden="true"
              class="pointer-events-none absolute size-14 rounded-full border border-border/70"
            />
            <span
              aria-hidden="true"
              class="pointer-events-none absolute size-9 rounded-full border border-border bg-background/60 transition-transform duration-200 group-hover:scale-105"
            />
            <span
              :class="cn(
                'relative flex size-7 items-center justify-center rounded-full shadow-xs transition-transform duration-200 group-hover:scale-105',
                mapsUrl ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground',
              )"
            >
              <MapPin class="size-3.5" />
            </span>
          </component>
        </div>
        </section>
      </Card>

      <!-- ToDos -->
      <Card
        variant="tonal"
        class="gap-3 p-4"
      >
        <section class="flex flex-col gap-3">
        <div class="flex items-center gap-3">
          <h2 class="shrink-0 text-sm font-medium leading-5 text-muted-foreground">
            ToDos
          </h2>

          <Progress
            :model-value="todoProgressPercent"
            variant="success"
            size="xs"
            class="min-w-0 flex-1"
            :aria-label="`${completedTodoCount} von ${displayedTodos.length} ToDos erledigt`"
          />

          <span class="shrink-0 text-xs font-medium leading-4 text-muted-foreground tabular-nums">
            {{ completedTodoCount }}/{{ displayedTodos.length }}
          </span>
        </div>

        <div class="flex flex-col">
          <div class="flex flex-col divide-y divide-border/70">
            <div
              v-if="displayedTodos.length === 0 && !isAddingTodo"
              class="py-3 text-center text-xs text-muted-foreground"
            >
              Noch keine Aufgaben angelegt.
            </div>
            <div
              v-for="todo in displayedTodos"
              :key="todo.id"
              class="group/todo flex min-h-10 items-center justify-between gap-3 py-1.5"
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
                <span class="flex min-w-0 flex-1 flex-col">
                  <span
                    :class="cn(
                      'truncate text-[13px] font-medium leading-4.5',
                      todo.done ? 'text-muted-foreground line-through' : 'text-foreground',
                    )"
                  >
                    {{ todo.title }}
                  </span>
                  <span
                    v-if="todo.dueDate"
                    class="text-[11px] leading-3.5 text-muted-foreground tabular-nums"
                  >
                    Fällig: {{ todo.dueDate }}
                  </span>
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
              class="flex h-10 items-center gap-2"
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
          </div>

          <div
            v-if="!isAddingTodo"
            class="mt-1.5"
          >
            <Button
              type="button"
              variant="ghost"
              size="sm"
              class="w-fit"
              @click="startAddTodo"
            >
              <Plus class="size-4" />
              ToDo hinzufügen
            </Button>
          </div>
        </div>
        </section>
      </Card>
    </aside>

    <!-- Floating Wiggle Drag-Preview (wie in ActionPlaner & DraggableRowList) -->
    <Teleport to="body">
      <PersonTag
        v-if="dragState"
        :name="dragState.person.name"
        :avatar="dragState.person.avatar"
        :initials="dragState.person.initials"
        :avatar-class="dragState.person.avatarClass"
        variant="outline"
        :class="cn(
          'pointer-events-none fixed z-50 shadow-lg',
          dragWiggle.transitionClass.value,
        )"
        :style="floatingCardStyle"
      />
    </Teleport>
    </div>
  </ScrollArea>
</template>

<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { parseDate, type DateValue } from '@internationalized/date'
import type { DateRange } from 'reka-ui'
import {
  CalendarDays,
  CalendarRange,
  Loader2,
  MapPin,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
  X,
} from '@lucide/vue'

import ActionCardEditor from '@/components/aktionen/ActionCardEditor.vue'
import { getAkIcon } from '@/components/aktionen/ActionWorkgroupForm.vue'
import AppModal from '@/components/common/AppModal.vue'
import OptionCard from '@/components/common/OptionCard.vue'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxAnchor,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { RangeCalendar } from '@/components/ui/range-calendar'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { TASK_TARGET_DELAY_MS } from '@/composables/useActionTaskList'
import { useLocationAutocomplete, type LocationSuggestion } from '@/composables/useLocationAutocomplete'
import {
  DEFAULT_ACTION_APPEARANCE,
  type ActionColorKey,
  type ActionIconKey,
} from '@/lib/actionAppearance'
import {
  ACTION_SCOPES,
  formatDateRange,
  type ActionItem,
  type ActionScope,
} from '@/lib/actionsData'
import { defaultActionModules } from '@/lib/actionModules'
import type { ActionModuleKey, ActionNewWorkgroup, ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'
import { buildNewWorkgroups, STANDARD_WORKGROUPS, type OwnWorkgroupDraft } from '@/lib/actionWorkgroupDefaults'
import type { ActionSticker } from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

export interface ActionFormInitialValues {
  id?: string
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  locationName?: string
  locationAddress?: string
  locationLat?: number | null
  locationLon?: number | null
  icon: ActionIconKey
  color: ActionColorKey
  stickers?: ActionSticker[]
  modules?: ActionModuleKey[]
  participantsLabel?: string
}

export interface ActionFormSubmitPayload {
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  locationName: string
  locationAddress: string
  locationLat: number | null
  locationLon: number | null
  icon: ActionIconKey
  color: ActionColorKey
  stickers: ActionSticker[]
  modules: ActionModuleKey[]
  /** Nur beim Anlegen */
  workgroups?: ActionNewWorkgroup[]
}

const open = defineModel<boolean>('open', { required: true })

const props = withDefaults(defineProps<{
  mode: 'create' | 'edit'
  initialValues: ActionFormInitialValues
  canArchive?: boolean
  loading?: boolean
  error?: string
  /** Feld, das beim Öffnen aktiv ist */
  initialFocus?: 'location'
}>(), {
  canArchive: true,
  loading: false,
  error: '',
  initialFocus: undefined,
})

const emit = defineEmits<{
  submit: [payload: ActionFormSubmitPayload]
  archive: []
}>()

const ACTION_MODULES = [
  {
    key: 'planner' as ActionModuleKey,
    label: 'Planer',
    description: 'Programm & Tagesablauf',
    icon: CalendarDays,
  },
  {
    key: 'shopping' as ActionModuleKey,
    label: 'Einkaufsliste',
    description: 'Zutaten & Rezepte',
    icon: ShoppingCart,
  },
  {
    key: 'material' as ActionModuleKey,
    label: 'Materialliste',
    description: 'Zelte, Kisten & Pakete',
    icon: Package,
  },
] as const

const form = reactive({
  title: '',
  startDate: '',
  endDate: '',
  scope: 'Stamm' as ActionScope,
  locationName: '',
  locationAddress: '',
  locationLat: null as number | null,
  locationLon: null as number | null,
  icon: DEFAULT_ACTION_APPEARANCE.icon as ActionIconKey,
  color: DEFAULT_ACTION_APPEARANCE.color as ActionColorKey,
  stickers: [] as ActionSticker[],
  modules: defaultActionModules(),
  standardWorkgroups: [] as ActionWorkgroupResponsibility[],
  ownWorkgroups: [] as OwnWorkgroupDraft[],
})

const MAX_OWN_WORKGROUPS = 10
const newWorkgroups = computed(() => buildNewWorkgroups(form.standardWorkgroups, form.ownWorkgroups))

function toggleStandardWorkgroup(key: ActionWorkgroupResponsibility) {
  form.standardWorkgroups = form.standardWorkgroups.includes(key)
    ? form.standardWorkgroups.filter(item => item !== key)
    : [...form.standardWorkgroups, key]
}

function addOwnWorkgroup() {
  form.ownWorkgroups.push({ name: '', responsibility: '' })
  const index = form.ownWorkgroups.length - 1
  void nextTick(() => document.getElementById(`action-form-ak-name-${index}`)?.focus())
}

const stickersOpen = ref(false)
const datePopoverOpen = ref(false)
const confirmArchive = ref(false)
const validationError = ref('')
const displayError = computed(() => props.error || validationError.value)

const isLocationDropdownOpen = ref(false)
const {
  suggestions: locationSuggestions,
  isLoading: isSearchingLocation,
  hasSearched: hasSearchedLocation,
  error: locationSearchError,
  search: searchLocationSuggestions,
  clear: clearLocationSuggestions,
} = useLocationAutocomplete()

watch(
  [locationSuggestions, locationSearchError, hasSearchedLocation, isSearchingLocation, () => form.locationName],
  () => {
    const query = form.locationName.trim()
    if (query.length < 2) {
      isLocationDropdownOpen.value = false
      return
    }
    if (form.locationLat !== null && form.locationLon !== null) {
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

function handleLocationQueryInput(value: string | number) {
  const query = String(value)
  form.locationName = query
  form.locationAddress = ''
  form.locationLat = null
  form.locationLon = null
  searchLocationSuggestions(query)
}

function selectLocationSuggestion(suggestion: LocationSuggestion) {
  form.locationName = suggestion.name
  form.locationAddress = suggestion.address
  form.locationLat = suggestion.lat
  form.locationLon = suggestion.lon
  isLocationDropdownOpen.value = false
  clearLocationSuggestions()
}

function clearLocation() {
  form.locationName = ''
  form.locationAddress = ''
  form.locationLat = null
  form.locationLon = null
  isLocationDropdownOpen.value = false
  clearLocationSuggestions()
}

function safeParseDate(iso: string): DateValue | undefined {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return undefined
  try {
    return parseDate(iso)
  }
  catch {
    return undefined
  }
}

const dateRangeModel = computed<DateRange>({
  get: () => ({
    start: safeParseDate(form.startDate),
    end: safeParseDate(form.endDate),
  }),
  set: (range) => {
    if (range.start) {
      form.startDate = range.start.toString()
      validationError.value = ''
      if (range.end) {
        form.endDate = range.end.toString()
        datePopoverOpen.value = false
      }
      else {
        form.endDate = ''
      }
    }
  },
})

const dayCount = computed(() => {
  if (!form.startDate || !form.endDate) return 0
  const start = new Date(`${form.startDate}T00:00:00Z`)
  const end = new Date(`${form.endDate}T00:00:00Z`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0
  return Math.round((end.getTime() - start.getTime()) / 86_400_000) + 1
})

const formattedRangeLabel = computed(() => {
  if (!form.startDate) return 'Zeitraum wählen'
  return formatDateRange({
    id: 'preview',
    title: '',
    startDate: form.startDate,
    endDate: form.endDate || form.startDate,
    location: '',
    scope: form.scope,
    participantsLabel: '',
    icon: form.icon,
    color: form.color,
    hasContent: false,
  })
})

const previewAction = computed<ActionItem>(() => ({
  id: props.initialValues.id ?? 'preview',
  title: form.title.trim() || 'Neue Aktion',
  startDate: form.startDate || '2027-07-12',
  endDate: form.endDate || form.startDate || '2027-07-12',
  location: form.locationName.trim(),
  scope: form.scope,
  participantsLabel: '',
  icon: form.icon,
  color: form.color,
  stickers: form.stickers,
  hasContent: false,
}))

watch(
  open,
  (isOpen) => {
    if (!isOpen) {
      datePopoverOpen.value = false
      isLocationDropdownOpen.value = false
      clearLocationSuggestions()
      confirmArchive.value = false
      return
    }
    form.title = props.initialValues.title
    form.startDate = props.initialValues.startDate
    form.endDate = props.initialValues.endDate
    form.scope = props.initialValues.scope
    form.locationName = props.initialValues.locationName ?? ''
    form.locationAddress = props.initialValues.locationAddress ?? ''
    form.locationLat = props.initialValues.locationLat ?? null
    form.locationLon = props.initialValues.locationLon ?? null
    form.icon = props.initialValues.icon
    form.color = props.initialValues.color
    form.stickers = (props.initialValues.stickers ?? []).map(s => ({ ...s }))
    form.modules = props.initialValues.modules ? [...props.initialValues.modules] : defaultActionModules()
    form.standardWorkgroups = STANDARD_WORKGROUPS.map(group => group.responsibility)
    form.ownWorkgroups = []
    stickersOpen.value = false
    datePopoverOpen.value = false
    isLocationDropdownOpen.value = false
    clearLocationSuggestions()
    confirmArchive.value = false
    validationError.value = ''
    if (props.initialFocus === 'location') {
      setTimeout(() => {
        const input = document.getElementById('action-form-location')
        input?.focus({ preventScroll: true })
        input?.scrollIntoView({ block: 'center' })
      }, TASK_TARGET_DELAY_MS)
    }
  },
  { immediate: true },
)

function toggleModule(key: ActionModuleKey) {
  if (form.modules.includes(key)) {
    form.modules = form.modules.filter(m => m !== key)
  }
  else {
    form.modules = [...form.modules, key]
  }
}

function handleSubmit() {
  validationError.value = ''
  if (!form.title.trim()) {
    validationError.value = 'Bitte einen Aktionsnamen eingeben.'
    return
  }
  if (!form.startDate) {
    validationError.value = 'Bitte einen Zeitraum auswählen.'
    return
  }

  emit('submit', {
    title: form.title.trim(),
    startDate: form.startDate,
    endDate: form.endDate || form.startDate,
    scope: form.scope,
    locationName: form.locationName.trim(),
    locationAddress: form.locationAddress.trim(),
    locationLat: form.locationLat,
    locationLon: form.locationLon,
    icon: form.icon,
    color: form.color,
    stickers: form.stickers.map(s => ({ ...s })),
    modules: [...form.modules],
    ...(props.mode === 'create' ? { workgroups: newWorkgroups.value } : {}),
  })
}

function handleCancel() {
  if (props.loading) return
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="props.mode === 'create' ? 'Neue Aktion anlegen' : 'Aktion bearbeiten'"
    size="xl"
    :loading="props.loading"
    :prevent-close="props.loading"
    dialog-class="md:max-w-[957px] md:h-[758px]"
    content-class="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden p-0 md:p-0"
    @save="handleSubmit"
    @cancel="handleCancel"
  >
    <div class="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto md:overflow-visible md:grid-cols-[minmax(0,566px)_minmax(0,390px)]">
      <!-- Left Column: Live ActionCard + Bottom-Docked Toolbar & Inline Sticker Panel -->
      <div class="border-b border-border md:min-h-0 md:border-r md:border-b-0">
        <ActionCardEditor
          v-model:color="form.color"
          v-model:stickers="form.stickers"
          v-model:stickers-open="stickersOpen"
          :action="previewAction"
          :active="open"
          :saving="props.loading"
          mode="collapsible"
        />
      </div>

      <!-- Right Column: Compact Infos Form -->
      <form
        class="flex flex-col gap-5 p-6 md:min-h-0 md:overflow-y-auto"
        @submit.prevent="handleSubmit"
      >
        <div
          v-if="displayError"
          role="alert"
          class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {{ displayError }}
        </div>

        <!-- Aktionsname (Pflicht) -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-title">
            <span>Aktionsname <span class="text-destructive" aria-hidden="true">*</span></span>
          </Label>
          <Input
            id="action-form-title"
            v-model="form.title"
            placeholder="z. B. Sommerlager 2027"
            maxlength="150"
            required
            @update:model-value="validationError = ''"
          />
        </div>

        <!-- Zeitraum (Pflicht, Unified Range Calendar Trigger) -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-date-range">
            <span>Zeitraum <span class="text-destructive" aria-hidden="true">*</span></span>
          </Label>
          <Popover v-model:open="datePopoverOpen">
            <PopoverTrigger as-child>
              <button
                id="action-form-date-range"
                type="button"
                aria-required="true"
                class="flex h-10 w-full items-center gap-2 rounded-lg border border-input bg-background px-3 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CalendarRange class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span class="flex-1 truncate tabular-nums">{{ formattedRangeLabel }}</span>
                <span
                  v-if="dayCount > 0"
                  class="shrink-0 rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground tabular-nums"
                >
                  {{ dayCount === 1 ? '1 Tag' : `${dayCount} Tage` }}
                </span>
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" class="w-auto p-0">
              <RangeCalendar
                v-model="dateRangeModel"
                :number-of-months="1"
                :initial-focus="true"
              />
            </PopoverContent>
          </Popover>
        </div>

        <!-- Ort (mit Autocomplete) -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-location">Ort</Label>
          <Combobox
            v-model:open="isLocationDropdownOpen"
            :ignore-filter="true"
            :reset-search-term-on-blur="false"
            :reset-search-term-on-select="false"
          >
            <ComboboxAnchor class="relative flex items-center">
              <Loader2
                v-if="isSearchingLocation"
                class="pointer-events-none absolute left-3 size-4 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
              <MapPin
                v-else
                class="pointer-events-none absolute left-3 size-4 text-muted-foreground"
                aria-hidden="true"
              />
              <ComboboxInput
                id="action-form-location"
                :model-value="form.locationName"
                placeholder="Ort oder Adresse suchen …"
                maxlength="200"
                class="h-10 w-full pr-8 pl-9"
                @update:model-value="handleLocationQueryInput"
              />
              <button
                v-if="form.locationName"
                type="button"
                aria-label="Ort leeren"
                class="absolute right-2 flex size-5 items-center justify-center rounded-sm text-muted-foreground transition-colors hover:text-foreground"
                @click="clearLocation"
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
              <ComboboxEmpty v-else-if="hasSearchedLocation && !isSearchingLocation && form.locationName.trim().length >= 2">
                Keine Treffer gefunden.
              </ComboboxEmpty>
            </ComboboxList>
          </Combobox>
        </div>

        <!-- Ebene / Stufe -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-scope">Ebene / Stufe</Label>
          <Select v-model="form.scope">
            <SelectTrigger id="action-form-scope" class="w-full">
              <SelectValue placeholder="Stufe" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem v-for="scope in ACTION_SCOPES" :key="scope" :value="scope">
                {{ scope }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <!-- Module auswählen (Asana-inspired, subtle bg-muted + foreground outline) -->
        <div class="flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <Label>{{ props.mode === 'create' ? 'Module auswählen' : 'Module' }}</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {{ form.modules.length }} von {{ ACTION_MODULES.length }} aktiv
            </span>
          </div>

          <div class="flex flex-col gap-2">
            <OptionCard
              v-for="mod in ACTION_MODULES"
              :key="mod.key"
              :label="mod.label"
              :description="mod.description"
              :icon="mod.icon"
              :selected="form.modules.includes(mod.key)"
              @update:selected="toggleModule(mod.key)"
            />
          </div>
        </div>

        <!-- AKs auswählen -->
        <div v-if="props.mode === 'create'" class="flex flex-col gap-2">
          <div class="flex items-center justify-between gap-2">
            <Label>AKs auswählen</Label>
            <span class="text-xs text-muted-foreground tabular-nums">
              {{ newWorkgroups.length }} ausgewählt
            </span>
          </div>

          <OptionCard
            v-for="group in STANDARD_WORKGROUPS"
            :key="group.responsibility"
            :label="group.label"
            :icon="getAkIcon(group.icon)"
            :selected="form.standardWorkgroups.includes(group.responsibility)"
            @update:selected="toggleStandardWorkgroup(group.responsibility)"
          />

          <div
            v-for="(group, index) in form.ownWorkgroups"
            :key="index"
            class="grid grid-cols-2 gap-2 pt-2"
          >
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label :for="`action-form-ak-name-${index}`">Name</Label>
              <Input
                :id="`action-form-ak-name-${index}`"
                v-model="group.name"
                maxlength="97"
              />
            </div>
            <div class="flex min-w-0 flex-col gap-1.5">
              <Label :for="`action-form-ak-responsibility-${index}`">Zuständig für</Label>
              <Select v-model="group.responsibility">
                <SelectTrigger :id="`action-form-ak-responsibility-${index}`" class="w-full">
                  <SelectValue placeholder="Optional" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem v-for="item in STANDARD_WORKGROUPS" :key="item.responsibility" :value="item.responsibility">
                    {{ item.label }}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            class="w-fit"
            :disabled="form.ownWorkgroups.length >= MAX_OWN_WORKGROUPS"
            @click="addOwnWorkgroup"
          >
            <Plus class="size-4" />
            Eigener AK
          </Button>
        </div>
      </form>
    </div>

    <template #footer>
      <div
        :class="cn(
          'flex w-full items-center gap-2',
          props.mode === 'edit' && props.canArchive ? 'justify-between' : 'justify-end',
        )"
      >
        <template v-if="props.mode === 'edit' && props.canArchive">
          <Button
            v-if="!confirmArchive"
            type="button"
            variant="ghost-destructive"
            size="sm"
            @click="confirmArchive = true"
          >
            <Trash2 class="size-4" />
            Archivieren
          </Button>
          <div v-else class="flex items-center gap-1.5">
            <Button type="button" variant="ghost" size="sm" @click="confirmArchive = false">
              Abbrechen
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              :disabled="props.loading"
              @click="emit('archive')"
            >
              Endgültig archivieren
            </Button>
          </div>
        </template>

        <div class="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            :disabled="props.loading"
            @click="handleCancel"
          >
            Abbrechen
          </Button>
          <Button
            type="button"
            :disabled="props.loading"
            @click="handleSubmit"
          >
            {{ props.loading ? 'Wird gespeichert …' : (props.mode === 'create' ? 'Aktion anlegen' : 'Speichern') }}
          </Button>
        </div>
      </div>
    </template>
  </AppModal>
</template>

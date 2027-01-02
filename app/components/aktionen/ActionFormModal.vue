<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import {
  CalendarDays,
  Loader2,
  MapPin,
  Package,
  ShoppingCart,
  Trash2,
  X,
} from '@lucide/vue'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import ActionCardEditor from '@/components/aktionen/ActionCardEditor.vue'
import ActionColorPicker from '@/components/aktionen/ActionColorPicker.vue'
import ActionDateRangeField from '@/components/aktionen/ActionDateRangeField.vue'
import { getAkIcon } from '@/components/aktionen/ActionWorkgroupForm.vue'
import AppModal from '@/components/common/AppModal.vue'
import HorizontalScrollFade from '@/components/common/HorizontalScrollFade.vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileModalHeader from '@/components/common/MobileModalHeader.vue'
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
  type ActionItem,
  type ActionScope,
} from '@/lib/actionsData'
import { defaultActionModules } from '@/lib/actionModules'
import type { ActionModuleKey, ActionNewWorkgroup } from '@/lib/actionsApiModel'
import { buildNewWorkgroups, preselectedWorkgroups, WORKGROUP_PRESETS } from '@/lib/actionWorkgroupDefaults'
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
  workgroups: [] as string[],
})

function toggleWorkgroup(label: string) {
  form.workgroups = form.workgroups.includes(label)
    ? form.workgroups.filter(item => item !== label)
    : [...form.workgroups, label]
}

// Mobile füllt das Formular den Bildschirm. Sticker klebt man dort erst danach über „Card gestalten“.
const isMobile = useMediaQuery('(max-width: 767px)')
const [DefineArchiveActions, ReuseArchiveActions] = createReusableTemplate()

const stickersOpen = ref(false)
const confirmArchive = ref(false)
const validationError = ref('')
const displayError = computed(() => props.error || validationError.value)
const errorRef = ref<HTMLElement | null>(null)

// „Anlegen“ bleibt oben stehen: Beim Absenden kann die Meldung außerhalb des sichtbaren Bereichs liegen
function revealError() {
  void nextTick(() => errorRef.value?.scrollIntoView({ block: 'center' }))
}
watch(() => props.error, (message) => {
  if (message) revealError()
})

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

onBeforeUnmount(() => clearTimeout(locationSpaceTimer))

watch(() => form.startDate, () => {
  validationError.value = ''
})

// Mobile: Beim Antippen rutscht „Ort“ unter die Kopfzeile, damit die Vorschläge über die Tastatur passen.
// Der Platz am Formularende macht das auch möglich, wenn darunter wenig Inhalt steht.
const locationFieldRef = ref<HTMLElement | null>(null)
const hasLocationSpace = ref(false)
let locationSpaceTimer: ReturnType<typeof setTimeout> | undefined

function handleLocationFocus() {
  if (!isMobile.value) return
  clearTimeout(locationSpaceTimer)
  hasLocationSpace.value = true
  void nextTick(() => locationFieldRef.value?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
}

// Verzögert, damit ein Tippen auf ein anderes Feld sein Ziel noch trifft
function handleLocationBlur() {
  clearTimeout(locationSpaceTimer)
  locationSpaceTimer = setTimeout(() => {
    hasLocationSpace.value = false
  }, 300)
}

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
    form.workgroups = preselectedWorkgroups()
    stickersOpen.value = false
    isLocationDropdownOpen.value = false
    clearLocationSuggestions()
    confirmArchive.value = false
    validationError.value = ''
    if (props.initialFocus === 'location') {
      setTimeout(() => {
        const input = document.getElementById('action-form-location')
        input?.focus({ preventScroll: true })
        if (!isMobile.value) input?.scrollIntoView({ block: 'center' })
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
    revealError()
    return
  }
  if (!form.startDate) {
    validationError.value = 'Bitte einen Zeitraum auswählen.'
    revealError()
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
    ...(props.mode === 'create' ? { workgroups: buildNewWorkgroups(form.workgroups) } : {}),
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
    mobile-fullscreen
    :show-header="!isMobile"
    :show-footer="!isMobile"
    :loading="props.loading"
    :prevent-close="props.loading"
    dialog-class="md:max-w-[957px] md:h-[758px]"
    content-class="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden p-0 md:p-0"
    @save="handleSubmit"
    @cancel="handleCancel"
  >
    <DefineArchiveActions>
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
    </DefineArchiveActions>

    <MobileModalHeader
      v-if="isMobile"
      :title="props.mode === 'create' ? 'Neue Aktion' : 'Aktion bearbeiten'"
      :save-label="props.mode === 'create' ? 'Anlegen' : 'Speichern'"
      :loading="props.loading"
      @close="handleCancel"
      @save="handleSubmit"
    />

    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto md:grid md:overflow-visible md:grid-cols-[minmax(0,566px)_minmax(0,390px)]">
      <!-- Mobile: Karte als Vorschau und Farben -->
      <div v-if="isMobile" class="flex shrink-0 flex-col items-center gap-3 pt-4">
        <div class="aspect-[1.68/1] w-60">
          <ActionCard
            :action="previewAction"
            :stickers="form.stickers"
            size="compact"
            :interactive="false"
            disable-transition
            :enable-tilt="false"
            elevated
          />
        </div>
        <HorizontalScrollFade class="w-full" content-class="px-4 py-1">
          <ActionColorPicker v-model="form.color" layout="touch" />
        </HorizontalScrollFade>
      </div>

      <!-- Left Column: Live ActionCard + Bottom-Docked Toolbar & Inline Sticker Panel -->
      <div v-else class="min-h-0 border-r border-border">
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
        class="flex grow flex-col gap-5 px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] md:min-h-0 md:overflow-y-auto md:p-6"
        @submit.prevent="handleSubmit"
      >
        <div
          v-if="displayError"
          ref="errorRef"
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
          <ActionDateRangeField
            id="action-form-date-range"
            v-model:start-date="form.startDate"
            v-model:end-date="form.endDate"
          />
        </div>

        <!-- Ort (mit Autocomplete) -->
        <div ref="locationFieldRef" class="flex scroll-mt-4 flex-col gap-1.5">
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
                class="h-12 w-full pr-8 pl-9 md:h-10"
                @update:model-value="handleLocationQueryInput"
                @focus="handleLocationFocus"
                @blur="handleLocationBlur"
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

        <!-- Module auswählen -->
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
              {{ form.workgroups.length }} ausgewählt
            </span>
          </div>

          <div class="flex flex-wrap gap-2">
            <MobileChip
              v-for="preset in WORKGROUP_PRESETS"
              :key="preset.label"
              :label="preset.label"
              :icon="getAkIcon(preset.icon)"
              :selected="form.workgroups.includes(preset.label)"
              @click="toggleWorkgroup(preset.label)"
            />
          </div>
        </div>

        <div
          v-if="isMobile && props.mode === 'edit' && props.canArchive"
          class="mt-auto flex justify-center pt-4"
        >
          <ReuseArchiveActions />
        </div>

        <div v-if="hasLocationSpace" class="h-[50dvh] shrink-0" aria-hidden="true" />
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
          <ReuseArchiveActions />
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

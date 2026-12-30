<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { parseDate, type DateValue } from '@internationalized/date'
import type { DateRange } from 'reka-ui'
import {
  CalendarDays,
  CalendarRange,
  MapPin,
  Package,
  ShoppingCart,
  Trash2,
} from '@lucide/vue'

import ActionCardEditor from '@/components/aktionen/ActionCardEditor.vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import type { ActionSticker } from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

export type ActionModuleKey = 'planner' | 'shopping' | 'material'

export interface ActionFormInitialValues {
  id?: string
  title: string
  startDate: string
  endDate: string
  scope: ActionScope
  locationName?: string
  locationAddress?: string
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
  icon: ActionIconKey
  color: ActionColorKey
  stickers: ActionSticker[]
  modules: ActionModuleKey[]
}

const open = defineModel<boolean>('open', { required: true })

const props = withDefaults(defineProps<{
  mode: 'create' | 'edit'
  initialValues: ActionFormInitialValues
  loading?: boolean
  error?: string
}>(), {
  loading: false,
  error: '',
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
  icon: DEFAULT_ACTION_APPEARANCE.icon as ActionIconKey,
  color: DEFAULT_ACTION_APPEARANCE.color as ActionColorKey,
  stickers: [] as ActionSticker[],
  modules: ['planner', 'shopping'] as ActionModuleKey[],
})

const stickersOpen = ref(false)
const datePopoverOpen = ref(false)
const confirmArchive = ref(false)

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
  const start = new Date(`${form.startDate}T00:00:00`)
  const end = new Date(`${form.endDate}T00:00:00`)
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
      confirmArchive.value = false
      return
    }
    form.title = props.initialValues.title
    form.startDate = props.initialValues.startDate
    form.endDate = props.initialValues.endDate
    form.scope = props.initialValues.scope
    form.locationName = props.initialValues.locationName ?? ''
    form.icon = props.initialValues.icon
    form.color = props.initialValues.color
    form.stickers = (props.initialValues.stickers ?? []).map(s => ({ ...s }))
    form.modules = props.initialValues.modules ? [...props.initialValues.modules] : ['planner', 'shopping']
    stickersOpen.value = false
    datePopoverOpen.value = false
    confirmArchive.value = false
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
  emit('submit', {
    title: form.title.trim(),
    startDate: form.startDate,
    endDate: form.endDate || form.startDate,
    scope: form.scope,
    locationName: form.locationName.trim(),
    icon: form.icon,
    color: form.color,
    stickers: form.stickers.map(s => ({ ...s })),
    modules: [...form.modules],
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
    <div class="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,566px)_minmax(0,390px)]">
      <!-- Left Column: Live ActionCard + Bottom-Docked Toolbar & Inline Sticker Panel -->
      <div class="min-h-0 border-b border-border md:border-r md:border-b-0">
        <ActionCardEditor
          v-model:icon="form.icon"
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
        class="flex min-h-0 flex-col gap-5 overflow-y-auto p-6"
        @submit.prevent="handleSubmit"
      >
        <div
          v-if="props.error"
          role="alert"
          class="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          {{ props.error }}
        </div>

        <!-- Aktionsname -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-title">Aktionsname</Label>
          <Input
            id="action-form-title"
            v-model="form.title"
            placeholder="z. B. Sommerlager 2027"
            maxlength="150"
            required
          />
        </div>

        <!-- Zeitraum (Unified Range Calendar Trigger) -->
        <div class="flex flex-col gap-1.5">
          <Label for="action-form-date-range">Zeitraum</Label>
          <Popover v-model:open="datePopoverOpen">
            <PopoverTrigger as-child>
              <button
                id="action-form-date-range"
                type="button"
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

        <!-- Ebene / Stufe (+ Ort in edit mode) -->
        <div
          v-if="props.mode === 'edit'"
          class="grid grid-cols-[130px_minmax(0,1fr)] gap-3"
        >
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
          <div class="flex flex-col gap-1.5">
            <Label for="action-form-location">Ort</Label>
            <div class="relative flex items-center">
              <MapPin class="pointer-events-none absolute left-3 size-4 text-muted-foreground" aria-hidden="true" />
              <Input
                id="action-form-location"
                v-model="form.locationName"
                placeholder="Ort offen"
                maxlength="200"
                class="pl-9"
              />
            </div>
          </div>
        </div>

        <div v-else class="flex flex-col gap-1.5">
          <Label for="action-form-scope">Ebene / Stufe</Label>
          <Select v-model="form.scope">
            <SelectTrigger id="action-form-scope" class="w-full">
              <SelectValue placeholder="Stufe wählen" />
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
            <button
              v-for="mod in ACTION_MODULES"
              :key="mod.key"
              type="button"
              role="checkbox"
              :aria-checked="form.modules.includes(mod.key)"
              :class="cn(
                'flex w-full items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                form.modules.includes(mod.key)
                  ? 'border-foreground bg-muted text-foreground'
                  : 'border-border bg-background text-foreground hover:bg-muted/50',
              )"
              @click="toggleModule(mod.key)"
            >
              <Checkbox
                :model-value="form.modules.includes(mod.key)"
                class="pointer-events-none"
                tabindex="-1"
              />
              <div class="flex min-w-0 flex-1 flex-col">
                <span class="text-sm font-semibold leading-5 text-foreground">
                  {{ mod.label }}
                </span>
                <span class="truncate text-xs leading-4 text-muted-foreground">
                  {{ mod.description }}
                </span>
              </div>
              <component
                :is="mod.icon"
                :class="cn(
                  'size-4 shrink-0',
                  form.modules.includes(mod.key) ? 'text-foreground' : 'text-muted-foreground',
                )"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </form>
    </div>

    <template #footer>
      <div
        :class="cn(
          'flex w-full items-center gap-2',
          props.mode === 'edit' ? 'justify-between' : 'justify-end',
        )"
      >
        <template v-if="props.mode === 'edit'">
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

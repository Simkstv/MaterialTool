<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  type MaterialCategory,
  type MaterialStatus,
} from './materialConfig'
import { MATERIAL_GROUP_CATEGORIES } from './materialGroupsConfig'

export interface MaterialCreatePayload {
  name: string
  category: MaterialCategory
  location: string
  quantity: number
  status: MaterialStatus
  belongsTo?: string
  copies: number
  isContainer: boolean
  inventoryNumber?: string
}

const props = withDefaults(defineProps<{
  defaultCategory?: MaterialCategory
  defaultLocation?: string
  containerOptions?: string[]
}>(), {
  defaultCategory: 'zelt',
  defaultLocation: 'Materialkeller / vorne',
  containerOptions: () => [],
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: MaterialCreatePayload]
}>()

const LOCATION_OPTIONS = [
  'Materialkeller / vorne',
  'Materialkeller / hinten',
  'Materialkeller / Stangenlager',
  'Gruppenraum',
]

const STATUS_OPTIONS: Array<{ label: MaterialStatus; dotClass: string }> = [
  { label: 'Im Lager', dotClass: 'bg-status-in-stock-dot' },
  { label: 'Außer Haus', dotClass: 'bg-status-out-dot' },
  { label: 'In Reparatur', dotClass: 'bg-status-repair-dot' },
  { label: 'Überprüfen', dotClass: 'bg-status-check-dot' },
  { label: 'Beschädigt', dotClass: 'bg-status-damaged-dot' },
  { label: 'Defekt', dotClass: 'bg-status-defect-dot' },
  { label: 'Verbraucht', dotClass: 'bg-muted-foreground' },
  { label: 'Leer', dotClass: 'bg-status-empty-dot' },
]

const NONE_BELONGS_TO = '__none__'

const name = ref('')
const category = ref<MaterialCategory>(props.defaultCategory)
const location = ref(props.defaultLocation)
const quantity = ref(1)
const status = ref<MaterialStatus>('Im Lager')
const belongsTo = ref(NONE_BELONGS_TO)
const copies = ref(1)
const isContainer = ref(false)
const inventoryNumber = ref('')

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = ''
  category.value = props.defaultCategory
  location.value = LOCATION_OPTIONS.includes(props.defaultLocation)
    ? props.defaultLocation
    : LOCATION_OPTIONS[0]!
  quantity.value = 1
  status.value = 'Im Lager'
  belongsTo.value = NONE_BELONGS_TO
  copies.value = 1
  isContainer.value = false
  inventoryNumber.value = ''
}, { immediate: true })

const canSave = computed(() => name.value.trim().length > 0)

const normalizedCopies = computed(() =>
  Math.min(50, Math.max(1, Number.parseInt(String(copies.value), 10) || 1)),
)

const saveLabel = computed(() =>
  normalizedCopies.value > 1
    ? `${normalizedCopies.value} Exemplare anlegen`
    : 'Material anlegen',
)

const copiesPreview = computed(() => {
  const trimmed = name.value.trim()
  if (!trimmed || normalizedCopies.value <= 1) return ''
  if (normalizedCopies.value === 2) return `Erzeugt „${trimmed} 1“ und „${trimmed} 2“`
  return `Erzeugt „${trimmed} 1“ bis „${trimmed} ${normalizedCopies.value}“ mit eigenen IDs`
})

function updateQuantity(raw: string | number) {
  quantity.value = Math.max(1, Number.parseInt(String(raw), 10) || 1)
}

function updateCopies(raw: string | number) {
  copies.value = Math.min(50, Math.max(1, Number.parseInt(String(raw), 10) || 1))
}

function handleSave() {
  if (!canSave.value) return

  emit('save', {
    name: name.value.trim(),
    category: category.value,
    location: location.value,
    quantity: Math.max(1, Number.parseInt(String(quantity.value), 10) || 1),
    status: status.value,
    belongsTo: belongsTo.value === NONE_BELONGS_TO ? undefined : belongsTo.value,
    copies: normalizedCopies.value,
    isContainer: isContainer.value,
    inventoryNumber: normalizedCopies.value === 1
      ? inventoryNumber.value.trim() || undefined
      : undefined,
  })
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Neues Material anlegen"
    description="Lege ein Einzelteil, einen Container oder direkt mehrere Exemplare mit eigenen Inventar-IDs an."
    :save-label="saveLabel"
    :disabled="!canSave"
    size="md"
    @save="handleSave"
  >
    <form
      class="flex flex-col gap-4"
      @submit.prevent="handleSave"
    >
      <!-- Name -->
      <div class="flex flex-col gap-2">
        <Label for="create-material-name">Bezeichnung</Label>
        <Input
          id="create-material-name"
          v-model="name"
          placeholder="z. B. Kothenblatt oder Gummihammer"
          autofocus
        />
      </div>

      <!-- Kategorie & Lagerort -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-2">
          <Label for="create-material-category">Kategorie</Label>
          <Select v-model="category">
            <SelectTrigger
              id="create-material-category"
              class="w-full"
            >
              <SelectValue placeholder="Kategorie wählen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="cat in MATERIAL_GROUP_CATEGORIES"
                :key="cat.key"
                :value="cat.key"
              >
                <div class="flex items-center gap-2">
                  <component
                    :is="cat.icon"
                    class="size-4 text-muted-foreground"
                  />
                  <span>{{ cat.label }}</span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="flex flex-col gap-2">
          <Label for="create-material-location">Lagerort</Label>
          <Select v-model="location">
            <SelectTrigger
              id="create-material-location"
              class="w-full"
            >
              <SelectValue placeholder="Lagerort wählen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="loc in LOCATION_OPTIONS"
                :key="loc"
                :value="loc"
              >
                {{ loc }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <!-- Menge, Exemplare & Status -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div class="flex flex-col gap-2">
          <Label for="create-material-quantity">Menge je Eintrag</Label>
          <Input
            id="create-material-quantity"
            :model-value="quantity"
            type="number"
            min="1"
            class="tabular-nums"
            @update:model-value="updateQuantity"
          />
        </div>

        <div class="flex flex-col gap-2">
          <Label for="create-material-copies">Exemplare</Label>
          <Input
            id="create-material-copies"
            :model-value="copies"
            type="number"
            min="1"
            max="50"
            class="tabular-nums"
            @update:model-value="updateCopies"
          />
        </div>

        <div class="flex flex-col gap-2">
          <Label for="create-material-status">Status</Label>
          <Select v-model="status">
            <SelectTrigger
              id="create-material-status"
              class="w-full"
            >
              <SelectValue placeholder="Status wählen" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                v-for="opt in STATUS_OPTIONS"
                :key="opt.label"
                :value="opt.label"
              >
                <div class="flex items-center gap-2">
                  <span
                    class="size-2 shrink-0 rounded-full"
                    :class="opt.dotClass"
                  />
                  <span>{{ opt.label }}</span>
                </div>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <p
        v-if="copiesPreview"
        class="-mt-2 text-xs leading-4 text-muted-foreground"
      >
        {{ copiesPreview }}
      </p>

      <!-- Gehört zu & Inventarnummer -->
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div class="flex flex-col gap-2">
          <Label for="create-material-belongs-to">Gehört zu (optional)</Label>
          <Select v-model="belongsTo">
            <SelectTrigger
              id="create-material-belongs-to"
              class="w-full"
            >
              <SelectValue placeholder="Keine Zuordnung" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem :value="NONE_BELONGS_TO">
                Keine Zuordnung
              </SelectItem>
              <SelectItem
                v-for="container in containerOptions"
                :key="container"
                :value="container"
              >
                {{ container }}
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div class="flex flex-col gap-2">
          <Label for="create-material-inventory">Inventarnummer (optional)</Label>
          <Input
            id="create-material-inventory"
            v-model="inventoryNumber"
            :disabled="normalizedCopies > 1"
            :placeholder="normalizedCopies > 1 ? 'Wird automatisch vergeben' : 'Automatisch vergeben'"
            class="tabular-nums"
          />
        </div>
      </div>

      <!-- Container / Set Checkbox -->
      <label class="flex cursor-pointer items-start gap-2.5 pt-1">
        <Checkbox
          v-model="isContainer"
          class="mt-0.5"
        />
        <span class="flex flex-col gap-0.5">
          <span class="text-sm font-medium leading-5 text-foreground">
            Als Set / Container anlegen
          </span>
          <span class="text-xs leading-4 text-muted-foreground">
            Kann weitere Einzelteile enthalten (z. B. Kothe, Kiste oder Stangensack).
          </span>
        </span>
      </label>
    </form>
  </AppModal>
</template>

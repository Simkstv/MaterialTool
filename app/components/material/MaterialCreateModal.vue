<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { validMaterialWrite } from '@/lib/materialWrite'
import { Check, ChevronDown, X } from '@lucide/vue'
import AppModal from '@/components/common/AppModal.vue'
import QuantityStepper from '@/components/common/QuantityStepper.vue'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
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
  type Material,
  type MaterialCategory,
  type MaterialStatus,
} from './materialConfig'
import {
  MATERIAL_GROUP_CATEGORIES,
  getGroupCategoryMeta,
} from './materialGroupsConfig'

export interface MaterialCreatePayload {
  name: string
  category: MaterialCategory
  location: string
  quantity: number
  status: MaterialStatus
}

const props = withDefaults(defineProps<{
  material?: Material | null
  defaultCategory?: MaterialCategory
  defaultLocation?: string
  loading?: boolean
  controlledSave?: boolean
  lockQuantity?: boolean
}>(), {
  material: null,
  defaultCategory: 'zelt',
  defaultLocation: 'Materialkeller / vorne',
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

const name = ref('')
const category = ref<MaterialCategory>(props.defaultCategory)
const location = ref(props.defaultLocation)
const quantity = ref(1)
const status = ref<MaterialStatus>('Im Lager')
const nameInputRef = ref<{ $el?: HTMLElement } | HTMLInputElement | null>(null)

const activeCategoryMeta = computed(() => getGroupCategoryMeta(category.value))

const isEditMode = computed(() => Boolean(props.material))

const locationOptions = computed(() => {
  const custom = props.material?.location?.trim()
  if (custom && !LOCATION_OPTIONS.includes(custom)) {
    return [custom, ...LOCATION_OPTIONS]
  }
  return LOCATION_OPTIONS
})

const canSave = computed(() => validMaterialWrite({
  name: name.value, category: category.value, location: location.value,
  quantity: quantity.value, status: status.value,
}))

function focusNameInput() {
  nextTick(() => {
    const raw = nameInputRef.value
    const el = raw instanceof HTMLInputElement
      ? raw
      : raw?.$el instanceof HTMLInputElement
        ? raw.$el
        : raw?.$el?.querySelector?.('input')
    el?.focus()
  })
}

watch(open, (isOpen) => {
  if (!isOpen) return
  if (props.material) {
    name.value = props.material.name
    category.value = props.material.category
    location.value = props.controlledSave ? props.material.location : (props.material.location || LOCATION_OPTIONS[0]!)
    quantity.value = props.material.quantity
    status.value = props.material.status
  }
  else {
    name.value = ''
    category.value = props.defaultCategory
    location.value = props.controlledSave ? props.defaultLocation : (LOCATION_OPTIONS.includes(props.defaultLocation)
      ? props.defaultLocation
      : LOCATION_OPTIONS[0]!)
    quantity.value = 1
    status.value = 'Im Lager'
  }
  focusNameInput()
}, { immediate: true })

function handleSave() {
  if (!canSave.value || props.loading) return

  emit('save', {
    name: name.value.trim(),
    category: category.value,
    location: location.value,
    quantity: quantity.value,
    status: status.value,
  })
  if (!props.controlledSave) open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="isEditMode ? 'Material bearbeiten' : 'Neues Material anlegen'"
    :description="isEditMode
      ? 'Bearbeite Name, Kategorie, Menge, Lagerort und Status des Materials.'
      : 'Lege ein neues Einzelmaterial mit Menge, Lagerort und Status an.'"
    :show-header="false"
    :save-label="isEditMode ? 'Speichern' : 'Anlegen'"
    :disabled="!canSave"
    :loading="loading"
    size="md"
    content-class="p-0 md:p-0"
    @save="handleSave"
  >
    <form
      class="flex flex-col"
      @submit.prevent="handleSave"
    >
      <!-- Kompakter Header: Kategorie-Icon + Materialname inline -->
      <div class="flex items-center gap-2.5 border-b border-border px-5 py-4 md:p-4">
        <DropdownMenu>
          <DropdownMenuTrigger as-child>
            <button
              type="button"
              aria-label="Kategorie wählen"
              :title="`Kategorie: ${activeCategoryMeta.label}`"
              class="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-transparent bg-secondary px-2 text-foreground transition-colors hover:border-border hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <component
                :is="activeCategoryMeta.icon"
                class="size-4"
              />
              <ChevronDown class="size-3 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="start"
            class="w-52"
          >
            <DropdownMenuLabel>Kategorie</DropdownMenuLabel>
            <DropdownMenuItem
              v-for="cat in MATERIAL_GROUP_CATEGORIES"
              :key="cat.key"
              @select="category = cat.key"
            >
              <component
                :is="cat.icon"
                class="size-4 text-muted-foreground"
              />
              <span class="flex-1">{{ cat.label }}</span>
              <Check
                v-if="category === cat.key"
                class="size-4"
              />
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Input
          ref="nameInputRef"
          v-model="name"
          aria-label="Materialname"
          placeholder="Materialname …"
          class="-ml-1 h-9 min-w-0 flex-1 rounded-md border-transparent bg-transparent px-2 text-lg font-semibold leading-7 shadow-none transition-[color,box-shadow,background-color,border-color] hover:border-border focus-visible:border-ring focus-visible:bg-background focus-visible:shadow-xs md:text-lg dark:bg-transparent dark:focus-visible:bg-input/30"
        />

        <Button
          type="button"
          variant="ghost"
          size="icon"
          class="size-9 shrink-0 rounded-lg"
          aria-label="Schließen"
          :disabled="loading"
          @click="open = false"
        >
          <X class="size-4" />
        </Button>
      </div>

      <!-- Hauptbereich: Menge, Lagerort & Status direkt sichtbar -->
      <div class="flex flex-col gap-4 px-5 py-5 md:px-4">
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div class="flex flex-col gap-2">
            <Label for="create-material-quantity">Menge</Label>
            <p v-if="lockQuantity" class="text-sm text-muted-foreground">{{ quantity }} (keine Bestandsberechtigung)</p>
            <QuantityStepper
              v-else
              id="create-material-quantity"
              v-model="quantity"
              :min="controlledSave ? 0 : 1"
              :max="4294967295"
              aria-label="Menge"
              full-width
            />
          </div>

          <div class="flex flex-col gap-2">
            <Label for="create-material-location">Lagerort</Label>
            <Input v-if="controlledSave" id="create-material-location" v-model="location" maxlength="255" placeholder="Lagerort eingeben" />
            <Select v-else v-model="location">
              <SelectTrigger
                id="create-material-location"
                class="w-full"
              >
                <SelectValue placeholder="Lagerort wählen" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem
                  v-for="loc in locationOptions"
                  :key="loc"
                  :value="loc"
                >
                  {{ loc }}
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
      </div>
    </form>
  </AppModal>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue'
import { ChevronDown, ChevronUp } from '@lucide/vue'

import Asterisk from '~/assets/img/materialIcons/asterisk.svg?url'

import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { FieldLabel } from '@/components/ui/field'
import { NativeSelect } from '@/components/ui/native-select'
import { Separator } from '@/components/ui/separator'

import {
  categories,
  statusStyles,
  conditionStyles,
  type MaterialCategory,
  type MaterialStatus,
  type MaterialCondition,
} from './materialConfig'

const props = withDefaults(defineProps<{
  locations?: string[]
  parentMaterials?: string[]
  loading?: boolean
}>(), {
  locations: () => [],
  parentMaterials: () => [],
  loading: false,
})

interface MaterialDraft {
  name: string
  category: MaterialCategory
  isReusable: boolean
  quantity: number
  isMultiple: boolean
  belongsTo?: string
  location: string
  status: MaterialStatus
  condition: MaterialCondition
}

const emit = defineEmits<{
  submit: [material: MaterialDraft]
}>()

const form = reactive({
  name: '',
  category: '' as MaterialCategory | '',
  isReusable: false,
  quantity: 1,
  belongsTo: '',
  location: '',
  status: 'Im Lager' as MaterialStatus,
  condition: 'Intakt' as MaterialCondition,
})

// Automatischer Mehrfachartikel
const isMultiple = computed(() => form.quantity > 1)

// Mengensteuerung
function increaseQuantity() {
  form.quantity++
}

function decreaseQuantity() {
  form.quantity = Math.max(1, form.quantity - 1)
}

function updateQuantity(value: string | number) {
  const quantity = Number(value)

  if (Number.isSafeInteger(quantity) && quantity >= 1) {
    form.quantity = quantity
  }
}

// Validierung
const isValid = computed(() =>
  form.name.trim().length > 0 &&
  form.category !== '' &&
  form.location !== '' &&
  Number.isSafeInteger(form.quantity) &&
  form.quantity >= 1,
)

function submitMaterial() {
  if (!isValid.value || !form.category || props.loading) return

  emit('submit', {
    name: form.name.trim(),
    category: form.category,
    isReusable: form.isReusable,
    quantity: form.quantity,
    isMultiple: isMultiple.value,
    belongsTo: form.belongsTo || undefined,
    location: form.location,
    status: form.status,
    condition: form.condition,
  })
}
</script>

<template>
  <form
    class="flex h-full min-h-0 w-[340px] max-w-full shrink-0
           flex-col overflow-hidden rounded-[10px] bg-sidebar
           text-sidebar-foreground"
    @submit.prevent="submitMaterial"
  >
    <!-- Sidebar Header -->
    <header class="shrink-0 px-4 pb-4 pt-5">
      <h2 class="text-lg font-semibold leading-7">
        Material hinzufügen
      </h2>
    </header>

    <Separator class="bg-sidebar-border" />

    <!-- Sidebar Content -->
    <div
      class="flex min-h-0 flex-1 flex-col gap-4
             overflow-y-auto px-4 py-5
             [&_[data-slot=native-select-wrapper]]:w-full"
    >
      <!-- Name -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-name" class="leading-5">
          Name
          <img :src="Asterisk" alt="" />
        </FieldLabel>

        <Input
          id="material-name"
          v-model="form.name"
          placeholder="z. B. Kothenblatt"
          class="h-9 rounded-lg bg-background px-2.5"
          required
        />
      </div>

      <!-- Kategorie -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-category" class="leading-5">
          Kategorie
          <img :src="Asterisk" alt="" />
        </FieldLabel>

        <NativeSelect
          id="material-category"
          v-model="form.category"
          class="w-full bg-background"
          required
        >
          <option value="" disabled>
            Kategorie auswählen
          </option>

          <option
            v-for="(category, key) in categories"
            :key="key"
            :value="key"
          >
            {{ category.label }}
          </option>
        </NativeSelect>
      </div>

      <!-- Wiederverwendbar und Menge -->
      <div class="grid grid-cols-2 gap-1">

        <!-- Wiederverwendbar -->
        <div class="flex min-w-0 flex-col gap-1.5">
          <FieldLabel
            for="material-reusable"
            class="whitespace-nowrap leading-5"
          >
            Wiederverwendbar?
            <img :src="Asterisk" alt="" />
          </FieldLabel>

          <div class="flex h-9 items-center justify-center">
            <Checkbox
              id="material-reusable"
              v-model="form.isReusable"
              class="bg-background"
            />
          </div>
        </div>

        <!-- Menge -->
        <div class="flex min-w-0 flex-col gap-1.5">
          <FieldLabel for="material-quantity" class="leading-5">
            Menge
            <img :src="Asterisk" alt="" />
          </FieldLabel>

          <div class="flex h-9 w-full">
            <Input
              id="material-quantity"
              :model-value="form.quantity"
              type="number"
              :min="1"
              :step="1"
              class="rounded-r-none rounded-l-lg bg-background
                     px-2.5 text-right font-medium
                     [appearance:textfield]
                     [&::-webkit-inner-spin-button]:appearance-none
                     [&::-webkit-outer-spin-button]:appearance-none"
              @update:model-value="updateQuantity"
            />

            <!-- Mengensteuerung -->
            <div
              class="flex w-8 shrink-0 flex-col overflow-hidden
                     rounded-r-lg border border-l-0 bg-background"
            >
              <button
                type="button"
                aria-label="Menge erhöhen"
                class="flex flex-1 items-end justify-center
                       pb-px hover:bg-accent"
                @click="increaseQuantity"
              >
                <ChevronUp class="size-3" />
              </button>

              <button
                type="button"
                aria-label="Menge reduzieren"
                class="flex flex-1 items-start justify-center
                       pt-px hover:bg-accent disabled:opacity-40"
                :disabled="form.quantity <= 1"
                @click="decreaseQuantity"
              >
                <ChevronDown class="size-3" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Gehört zu -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-parent" class="leading-5">
          Gehört zu
        </FieldLabel>

        <NativeSelect
          id="material-parent"
          v-model="form.belongsTo"
          class="w-full bg-background"
        >
          <option value="">
            Keine Zuordnung
          </option>

          <option
            v-for="material in parentMaterials"
            :key="material"
            :value="material"
          >
            {{ material }}
          </option>
        </NativeSelect>
      </div>

      <!-- Lagerort -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-location" class="leading-5">
          Lagerort
          <img :src="Asterisk" alt="" />
        </FieldLabel>

        <NativeSelect
          id="material-location"
          v-model="form.location"
          class="w-full bg-background"
          required
        >
          <option value="" disabled>
            Lagerort auswählen
          </option>

          <option
            v-for="location in locations"
            :key="location"
            :value="location"
          >
            {{ location }}
          </option>
        </NativeSelect>
      </div>

      <!-- Status -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-status" class="leading-5">
          Status
          <img :src="Asterisk" alt="" />
        </FieldLabel>

        <NativeSelect
          id="material-status"
          v-model="form.status"
          class="w-full bg-background"
        >
          <option
            v-for="(_, status) in statusStyles"
            :key="status"
            :value="status"
          >
            {{ status }}
          </option>
        </NativeSelect>
      </div>

      <!-- Zustand -->
      <div class="flex flex-col gap-1.5">
        <FieldLabel for="material-condition" class="leading-5">
          Zustand
          <img :src="Asterisk" alt="" />
        </FieldLabel>

        <NativeSelect
          id="material-condition"
          v-model="form.condition"
          class="w-full bg-background"
        >
          <option
            v-for="(_, condition) in conditionStyles"
            :key="condition"
            :value="condition"
          >
            {{ condition }}
          </option>
        </NativeSelect>
      </div>
    </div>

    <Separator class="bg-sidebar-border" />

    <!-- Sidebar Footer -->
    <footer class="shrink-0 p-4">
      <Button
        type="submit"
        class="h-9 w-full rounded-lg"
        :disabled="!isValid || loading"
      >
        {{ loading ? 'Wird hinzugefügt …' : 'Material hinzufügen' }}
      </Button>
    </footer>
  </form>
</template>
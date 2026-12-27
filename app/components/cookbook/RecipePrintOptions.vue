<script setup lang="ts">
import { CheckSquare, Contrast, Image as ImageIcon, Minimize2 } from '@lucide/vue'
import RecipePortionsStepper from '@/components/cookbook/RecipePortionsStepper.vue'
import { Label } from '@/components/ui/label'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'

const portions = defineModel<number>('portions', { required: true })
const showImage = defineModel<boolean>('showImage', { required: true })
const showCheckboxes = defineModel<boolean>('showCheckboxes', { required: true })
const compact = defineModel<boolean>('compact', { required: true })
const inkSaver = defineModel<boolean>('inkSaver', { required: true })

withDefaults(defineProps<{
  hasImage?: boolean
  idPrefix?: string
  basePortions?: number
}>(), {
  hasImage: true,
  idPrefix: 'print-opt',
  basePortions: undefined,
})
</script>

<template>
  <div class="flex flex-col gap-5">
    <!-- Portions -->
    <div class="flex flex-col gap-2">
      <div class="flex items-center justify-between gap-2">
        <Label
          :for="`${idPrefix}-portions`"
          class="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Portionen
        </Label>
        <span
          v-if="basePortions && basePortions !== portions"
          class="text-xs text-muted-foreground tabular-nums"
        >
          Basis: {{ basePortions }}
        </span>
      </div>

      <RecipePortionsStepper
        :id="`${idPrefix}-portions`"
        v-model="portions"
        :min="1"
        :max="500"
      />
    </div>

    <Separator />

    <!-- Layout & Print Toggles -->
    <div class="flex flex-col gap-1">
      <p class="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Darstellung
      </p>

      <div
        v-if="hasImage"
        class="flex items-center justify-between gap-3 rounded-lg py-2"
      >
        <Label
          :for="`${idPrefix}-image`"
          class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
        >
          <ImageIcon class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="text-sm font-medium leading-tight text-foreground">
              Foto anzeigen
            </span>
            <span class="text-xs leading-snug text-muted-foreground">
              Rezeptbild im Kopfbereich
            </span>
          </span>
        </Label>
        <Switch
          :id="`${idPrefix}-image`"
          v-model="showImage"
        />
      </div>

      <div class="flex items-center justify-between gap-3 rounded-lg py-2">
        <Label
          :for="`${idPrefix}-checkboxes`"
          class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
        >
          <CheckSquare class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="text-sm font-medium leading-tight text-foreground">
              Abhak-Kästchen
            </span>
            <span class="text-xs leading-snug text-muted-foreground">
              Checkboxen statt Zutaten-Icons
            </span>
          </span>
        </Label>
        <Switch
          :id="`${idPrefix}-checkboxes`"
          v-model="showCheckboxes"
        />
      </div>

      <div class="flex items-center justify-between gap-3 rounded-lg py-2">
        <Label
          :for="`${idPrefix}-compact`"
          class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
        >
          <Minimize2 class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="text-sm font-medium leading-tight text-foreground">
              Kompaktmodus
            </span>
            <span class="text-xs leading-snug text-muted-foreground">
              Dichter, ideal für 1 A4-Seite
            </span>
          </span>
        </Label>
        <Switch
          :id="`${idPrefix}-compact`"
          v-model="compact"
        />
      </div>

      <div class="flex items-center justify-between gap-3 rounded-lg py-2">
        <Label
          :for="`${idPrefix}-ink`"
          class="flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 font-normal"
        >
          <Contrast class="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <span class="flex min-w-0 flex-col gap-0.5">
            <span class="text-sm font-medium leading-tight text-foreground">
              Tintensparend (S/W)
            </span>
            <span class="text-xs leading-snug text-muted-foreground">
              Umrisse statt Farbflächen
            </span>
          </span>
        </Label>
        <Switch
          :id="`${idPrefix}-ink`"
          v-model="inkSaver"
        />
      </div>
    </div>
  </div>
</template>

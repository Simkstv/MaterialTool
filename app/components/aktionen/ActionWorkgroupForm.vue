<script lang="ts">
import type { Component } from 'vue'
import {
  Camera,
  Car,
  Compass,
  HeartPulse,
  Megaphone,
  Music,
  Package,
  Shield,
  Tent,
  Users,
  Utensils,
  Wrench,
} from '@lucide/vue'

export type AkIconKey =
  | 'shield'
  | 'utensils'
  | 'compass'
  | 'package'
  | 'wrench'
  | 'camera'
  | 'music'
  | 'car'
  | 'heartPulse'
  | 'tent'
  | 'users'
  | 'megaphone'

export interface AkIconOption {
  key: AkIconKey
  label: string
  icon: Component
}

export const AK_ICON_OPTIONS: AkIconOption[] = [
  { key: 'shield', label: 'Leitung', icon: Shield },
  { key: 'utensils', label: 'Küche', icon: Utensils },
  { key: 'compass', label: 'Programm', icon: Compass },
  { key: 'package', label: 'Material', icon: Package },
  { key: 'wrench', label: 'Technik', icon: Wrench },
  { key: 'camera', label: 'Foto & Medien', icon: Camera },
  { key: 'music', label: 'Musik', icon: Music },
  { key: 'car', label: 'Fahrt & Logistik', icon: Car },
  { key: 'heartPulse', label: 'Erste Hilfe', icon: HeartPulse },
  { key: 'tent', label: 'Lager', icon: Tent },
  { key: 'users', label: 'Team', icon: Users },
  { key: 'megaphone', label: 'Kommunikation', icon: Megaphone },
]

export function getAkIcon(key: AkIconKey): Component {
  return AK_ICON_OPTIONS.find(option => option.key === key)?.icon ?? Users
}
</script>

<script setup lang="ts">
import { nextTick, onMounted, ref } from 'vue'
import IconGridPicker from '@/components/common/IconGridPicker.vue'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Separator } from '@/components/ui/separator'

const props = withDefaults(defineProps<{
  initialName?: string
  initialIcon?: AkIconKey
  submitLabel?: string
}>(), {
  initialName: '',
  initialIcon: 'wrench',
  submitLabel: 'Erstellen',
})

const emit = defineEmits<{
  submit: [payload: { name: string, icon: AkIconKey }]
  cancel: []
}>()

const nameDraft = ref(props.initialName)
const iconDraft = ref<AkIconKey>(props.initialIcon)
const inputRef = ref<{ $el?: HTMLElement } | null>(null)

function handleSubmit() {
  const trimmed = nameDraft.value.trim()
  if (!trimmed) return
  emit('submit', { name: trimmed, icon: iconDraft.value })
}

onMounted(() => {
  nextTick(() => {
    const input = inputRef.value?.$el?.querySelector('input') ?? inputRef.value?.$el
    if (input instanceof HTMLInputElement) input.focus()
  })
})
</script>

<template>
  <form
    class="flex flex-col gap-3"
    @submit.prevent="handleSubmit"
  >
    <div class="flex items-center gap-2">
      <div
        class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary text-foreground ring-1 ring-inset ring-current/20"
        aria-hidden="true"
      >
        <component
          :is="getAkIcon(iconDraft)"
          class="size-4 shrink-0"
        />
      </div>
      <Input
        ref="inputRef"
        v-model="nameDraft"
        placeholder="z. B. AK Technik"
        aria-label="Name des Arbeitskreises"
        class="h-9 flex-1"
      />
    </div>

    <Separator />

    <IconGridPicker
      v-model="iconDraft"
      :options="AK_ICON_OPTIONS"
      aria-label="AK-Icon wählen"
    />

    <div class="flex items-center justify-end gap-1.5">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        @click="emit('cancel')"
      >
        Abbrechen
      </Button>
      <Button
        type="submit"
        size="sm"
        :disabled="!nameDraft.trim()"
      >
        {{ props.submitLabel }}
      </Button>
    </div>
  </form>
</template>

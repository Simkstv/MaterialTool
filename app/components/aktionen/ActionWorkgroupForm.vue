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
import type { ActionWorkgroupResponsibility } from '@/lib/actionsApiModel'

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

export interface WorkgroupDraft {
  name: string
  icon: AkIconKey
  responsibility: ActionWorkgroupResponsibility | null
}

export function getAkIcon(key: AkIconKey): Component {
  return AK_ICON_OPTIONS.find(option => option.key === key)?.icon ?? Users
}
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import IconGridPicker from '@/components/common/IconGridPicker.vue'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { matchReadyWorkgroup, RESPONSIBILITY_TASKS } from '@/lib/actionWorkgroupDefaults'

/** Name, Icon und Zuständigkeit eines AKs. Die Knöpfe zum Speichern liefert der umgebende Dialog. */
const props = withDefaults(defineProps<{
  /** `create` schlägt Icon und Zuständigkeit passend zum Namen vor */
  mode: 'create' | 'edit'
  /** Zuständigkeiten, die schon bei einem anderen AK liegen */
  takenResponsibilities?: readonly ActionWorkgroupResponsibility[]
}>(), {
  takenResponsibilities: () => [],
})

const draft = defineModel<WorkgroupDraft>({ required: true })

const emit = defineEmits<{
  submit: []
}>()

const inputRef = ref<{ $el?: HTMLElement } | null>(null)
const isPickingIcon = ref(false)
let hasChosenIcon = props.mode === 'edit'

const initialResponsibility = draft.value.responsibility
/** Vorgeschlagen wird nur, was noch kein anderer AK übernimmt. */
const suggestedResponsibility = computed(() => {
  const suggestion = initialResponsibility ?? matchReadyWorkgroup(draft.value.name)?.responsibility ?? null
  return suggestion && !props.takenResponsibilities.includes(suggestion) ? suggestion : null
})
const responsibilityTasks = computed(() => suggestedResponsibility.value && RESPONSIBILITY_TASKS[suggestedResponsibility.value])
const takesTasks = ref(props.mode === 'create' || initialResponsibility !== null)

watch(() => draft.value.name, (name) => {
  if (!hasChosenIcon) draft.value.icon = matchReadyWorkgroup(name)?.icon ?? 'users'
})
watch([suggestedResponsibility, takesTasks], () => {
  draft.value.responsibility = takesTasks.value ? suggestedResponsibility.value : null
}, { immediate: true })

function selectIcon(icon: AkIconKey) {
  hasChosenIcon = true
  draft.value.icon = icon
  isPickingIcon.value = false
}

onMounted(() => {
  if (props.mode !== 'create') return
  void nextTick(() => {
    const element = inputRef.value?.$el
    const input = element instanceof HTMLInputElement ? element : element?.querySelector('input')
    input?.focus()
  })
})
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="emit('submit')">
    <div class="flex items-center gap-2">
      <button
        type="button"
        aria-label="Icon ändern"
        :aria-expanded="isPickingIcon"
        class="flex size-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-foreground transition-colors hover:bg-secondary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-expanded:ring-2 aria-expanded:ring-ring aria-expanded:ring-inset"
        @click="isPickingIcon = !isPickingIcon"
      >
        <component :is="getAkIcon(draft.icon)" class="size-5" aria-hidden="true" />
      </button>
      <Input
        ref="inputRef"
        v-model="draft.name"
        placeholder="z. B. AK Technik"
        aria-label="Name des Arbeitskreises"
        maxlength="97"
        class="h-12 flex-1 rounded-xl md:h-12"
      />
    </div>

    <IconGridPicker
      v-if="isPickingIcon"
      :model-value="draft.icon"
      :options="AK_ICON_OPTIONS"
      label=""
      aria-label="AK-Icon wählen"
      active-class="bg-primary text-primary-foreground"
      @update:model-value="selectIcon"
    />

    <label v-if="responsibilityTasks" class="flex cursor-pointer items-center gap-3 rounded-xl bg-secondary p-3">
      <span class="flex min-w-0 flex-1 flex-col gap-0.5">
        <span class="text-sm font-medium leading-5 text-foreground">{{ responsibilityTasks.title }}</span>
        <span class="text-xs leading-4 text-muted-foreground">
          {{ takesTasks ? responsibilityTasks.description : 'Bleiben bei der AK Leitung' }}
        </span>
      </span>
      <Switch v-model="takesTasks" :aria-label="responsibilityTasks.title" />
    </label>
  </form>
</template>

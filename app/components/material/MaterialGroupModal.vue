<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/common/AppModal.vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MaterialCategory } from './materialConfig'
import { MATERIAL_GROUP_CATEGORIES } from './materialGroupsConfig'

export interface MaterialGroupFormPayload {
  name: string
  category: MaterialCategory
  location: string
}

const props = withDefaults(defineProps<{
  mode: 'create' | 'edit'
  initialValues?: Partial<MaterialGroupFormPayload> | null
}>(), {
  initialValues: null,
})

const open = defineModel<boolean>('open', { default: false })

const emit = defineEmits<{
  save: [payload: MaterialGroupFormPayload]
}>()

const name = ref('')
const category = ref<MaterialCategory>('zelt')
const location = ref('')

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = props.initialValues?.name ?? ''
  category.value = props.initialValues?.category ?? 'zelt'
  location.value = props.initialValues?.location ?? ''
}, { immediate: true })

const canSave = computed(() => name.value.trim().length > 0)

function handleSave() {
  if (!canSave.value) return
  emit('save', {
    name: name.value.trim(),
    category: category.value,
    location: location.value.trim(),
  })
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    :title="props.mode === 'create' ? 'Neue Materialgruppe' : 'Materialgruppe bearbeiten'"
    :description="props.mode === 'create'
      ? 'Lege eine neue Gruppe an, um Material gemeinsam für Aktionen zu planen.'
      : 'Passe Name, Kategorie oder Lagerort der Gruppe an.'"
    :save-label="props.mode === 'create' ? 'Gruppe anlegen' : 'Speichern'"
    :disabled="!canSave"
    size="sm"
    @save="handleSave"
  >
    <form
      class="flex flex-col gap-4"
      @submit.prevent="handleSave"
    >
      <div class="flex flex-col gap-2">
        <Label for="material-group-name">Name</Label>
        <Input
          id="material-group-name"
          v-model="name"
          placeholder="z. B. Kothe 2"
          autofocus
        />
      </div>

      <div class="flex flex-col gap-2">
        <Label for="material-group-category">Kategorie</Label>
        <Select v-model="category">
          <SelectTrigger
            id="material-group-category"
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
        <Label for="material-group-location">Lagerort (optional)</Label>
        <Input
          id="material-group-location"
          v-model="location"
          placeholder="z. B. Materialkeller / vorne"
        />
      </div>
    </form>
  </AppModal>
</template>

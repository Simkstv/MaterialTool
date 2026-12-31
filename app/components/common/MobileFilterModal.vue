<script setup lang="ts">
import { computed } from 'vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import type { FilterMenuGroup } from '@/components/common/FilterMenu.vue'
import { Button } from '@/components/ui/button'

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  groups: FilterMenuGroup[]
  /** Beschriftung des Abschluss-Buttons, z. B. „12 Rezepte anzeigen“ */
  submitLabel: string
  description?: string
}>()

const emit = defineEmits<{
  toggle: [payload: { groupKey: string, value: string }]
  reset: []
}>()

const visibleGroups = computed(() => props.groups.filter(group => group.options.length > 0))
const hasSelection = computed(() => props.groups.some(group => group.values.length > 0))
</script>

<template>
  <MobileModal
    v-model:open="open"
    title="Filter"
    :description="props.description"
  >
    <div class="flex flex-col gap-5">
      <div
        v-for="group in visibleGroups"
        :key="group.key"
        class="flex flex-col gap-3"
      >
        <h3 class="text-[13px] font-medium leading-[18px] text-muted-foreground">
          {{ group.label }}
        </h3>
        <div class="flex flex-wrap gap-2.5">
          <MobileChip
            v-for="option in group.options"
            :key="option.value"
            :label="option.label"
            :selected="group.values.includes(option.value)"
            @click="emit('toggle', { groupKey: group.key, value: option.value })"
          />
        </div>
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        variant="secondary"
        class="h-12 flex-1 rounded-xl text-sm font-semibold"
        :disabled="!hasSelection"
        @click="emit('reset')"
      >
        Zurücksetzen
      </Button>
      <Button
        type="button"
        class="h-12 flex-1 rounded-xl text-sm font-semibold"
        @click="open = false"
      >
        {{ props.submitLabel }}
      </Button>
    </template>
  </MobileModal>
</template>

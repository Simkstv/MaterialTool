<script setup lang="ts">
import { computed } from 'vue'
import MobileChip from '@/components/common/MobileChip.vue'
import MobileFilterRow from '@/components/common/MobileFilterRow.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import type { FilterMenuGroup, FilterMenuOption } from '@/components/common/FilterMenu.vue'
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

/** Das Sheet kennt keine Untermenüs: Unterpunkte stehen als „Oberpunkt / Unterpunkt“ in der Liste. */
function flattenOptions(options: FilterMenuOption[]): FilterMenuOption[] {
  return options.flatMap(option => option.children?.length
    ? flattenOptions(option.children).map(child => ({ ...child, label: `${option.label} / ${child.label}` }))
    : [option])
}

const visibleGroups = computed(() =>
  props.groups
    .filter(group => group.options.length > 0)
    .map(group => ({ ...group, options: flattenOptions(group.options) })),
)

/** Mit Trefferzahlen erscheinen die Optionen als Zeilen, sonst als Chips. */
function hasCounts(group: FilterMenuGroup): boolean {
  return group.options.some(option => option.count !== undefined)
}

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
        role="group"
        :aria-label="group.label"
        :class="hasCounts(group) ? 'flex flex-col gap-1' : 'flex flex-col gap-3'"
      >
        <h3
          v-if="!group.hideLabelOnMobile"
          class="text-[13px] font-medium leading-[18px] text-muted-foreground"
        >
          {{ group.label }}
        </h3>
        <div v-if="hasCounts(group)">
          <MobileFilterRow
            v-for="option in group.options"
            :key="option.value"
            :label="option.label"
            :count="option.count"
            :dot-class="option.dotClass"
            :selected="group.values.includes(option.value)"
            :disabled="option.count === 0 && !group.values.includes(option.value)"
            @click="emit('toggle', { groupKey: group.key, value: option.value })"
          />
        </div>
        <div
          v-else
          class="flex flex-wrap gap-2.5"
        >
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
        class="h-12 rounded-xl px-4 text-sm font-semibold"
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

<script setup lang="ts">
import { ChevronDown, ChevronUp } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import GroupLine, { type GroupLinePosition } from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'
import MaterialIconWrapper from './MaterialIconWrapper.vue'

export type TableCellMaterialVariante =
  | 'Item'
  | 'Group'
  | 'Nested Item'
  | 'Nested Group'
  | 'Nested Nested Item'

export type TableCellMaterialState = 'Default' | 'Open'

const props = withDefaults(
  defineProps<{
    name?: string
    kategorie?: string
    icon?: MaterialIconName
    variante?: TableCellMaterialVariante
    state?: TableCellMaterialState
    linePosition?: GroupLinePosition
    nestedLinePosition?: GroupLinePosition
    parentIsLast?: boolean
    expandDisabled?: boolean
    class?: string
  }>(),
  {
    name: 'Name',
    kategorie: 'Kategorie',
    icon: 'Kothe',
    variante: 'Item',
    state: 'Default',
    linePosition: 'First',
    nestedLinePosition: 'First',
    parentIsLast: false,
    expandDisabled: false,
  },
)

const emit = defineEmits<{
  toggle: []
}>()

const isGroup = computed(() => props.variante === 'Group')
const isNestedGroup = computed(() => props.variante === 'Nested Group')
const isExpandable = computed(() => isGroup.value || isNestedGroup.value)
const hasOuterLine = computed(() =>
  props.variante === 'Nested Item' ||
  props.variante === 'Nested Group' ||
  props.variante === 'Nested Nested Item',
)
</script>

<template>
  <div
    :class="cn(
      'flex h-14 w-full min-w-0 items-center',
      props.variante === 'Item' && 'gap-2 pl-12',
      props.variante === 'Group' && 'gap-2 pl-2',
      props.class,
    )"
  >
    <GroupLine
      v-if="hasOuterLine && !(props.variante === 'Nested Nested Item' && props.parentIsLast)"
      variant="Group"
      :position="props.variante === 'Nested Nested Item' ? 'Middle' : props.linePosition"
      :show-branch="props.variante !== 'Nested Nested Item'"
    />
    <div
      v-else-if="props.variante === 'Nested Nested Item' && props.parentIsLast"
      class="h-14 w-12 shrink-0"
      aria-hidden="true"
    />

    <GroupLine
      v-if="props.variante === 'Nested Nested Item'"
      variant="Nested Group"
      :position="props.nestedLinePosition"
    />

    <div
      class="flex h-full min-w-0 flex-1 items-center gap-2"
    >
      <Button
        v-if="isExpandable"
        variant="ghost"
        size="icon"
        class="size-8 shrink-0 rounded-md"
        :aria-expanded="props.state === 'Open'"
        :aria-label="`${props.name} ein- oder ausklappen`"
        :disabled="props.expandDisabled"
        @click="emit('toggle')"
      >
        <ChevronUp
          v-if="props.state === 'Open'"
          class="size-4"
        />
        <ChevronDown
          v-else
          class="size-4"
        />
      </Button>

      <MaterialIconWrapper :icon="props.icon" />

      <div class="flex min-w-0 flex-1 flex-col items-start justify-center">
        <p
          class="w-full truncate text-sm font-semibold leading-5 text-foreground"
          :title="props.name"
        >
          {{ props.name }}
        </p>
        <p
          class="w-full truncate text-xs font-normal leading-4 text-muted-foreground"
          :title="props.kategorie"
        >
          {{ props.kategorie }}
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ChevronDown, ChevronUp } from '@lucide/vue'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import GroupLine, {
  type GroupLinePosition,
  type GroupLineVariant,
} from './GroupLine.vue'
import { type MaterialIconName } from './MaterialIcons.vue'
import MaterialIconWrapper from './MaterialIconWrapper.vue'

export type TableCellMaterialState = 'Default' | 'Open'

export interface TableCellMaterialLine {
  variant: GroupLineVariant
  position: GroupLinePosition
  showBranch: boolean
  hidden?: boolean
}

const props = withDefaults(
  defineProps<{
    name?: string
    kategorie?: string
    icon?: MaterialIconName
    isGroup?: boolean
    state?: TableCellMaterialState
    lines?: TableCellMaterialLine[]
    expandDisabled?: boolean
    compactLeft?: boolean
    class?: string
  }>(),
  {
    name: 'Name',
    kategorie: 'Kategorie',
    icon: 'Kothe',
    isGroup: false,
    state: 'Default',
    lines: () => [],
    expandDisabled: false,
    compactLeft: false,
  },
)

const emit = defineEmits<{
  toggle: []
}>()
</script>

<template>
  <div
    :class="cn(
      'flex h-14 w-full min-w-0 items-center',
      props.lines.length === 0 && !props.isGroup && (props.compactLeft ? 'gap-2 pl-3' : 'gap-2 pl-12'),
      props.lines.length === 0 && props.isGroup && 'gap-2 pl-2',
      props.class,
    )"
  >
    <template
      v-for="(line, index) in props.lines"
      :key="index"
    >
      <div
        v-if="line.hidden"
        :class="line.variant === 'Group' ? 'h-14 w-12 shrink-0' : 'h-14 w-10 shrink-0'"
        aria-hidden="true"
      />
      <GroupLine
        v-else
        :variant="line.variant"
        :position="line.position"
        :show-branch="line.showBranch"
      />
    </template>

    <div
      class="flex h-full min-w-0 flex-1 items-center gap-2"
    >
      <Button
        v-if="props.isGroup"
        variant="ghost"
        size="icon-sm"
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

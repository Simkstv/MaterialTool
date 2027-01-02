<script setup lang="ts">
import { computed } from 'vue'
import { MoreHorizontal } from '@lucide/vue'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import TaskRing from '@/components/inbox/TaskRing.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { formatTaskStatusLine, type ActionTask } from '@/lib/actionTasks'
import { cn } from '@/lib/utils'

const props = defineProps<{
  task: ActionTask
  variant: InboxVariant
  /** Nur ansehen: weder abhaken noch öffnen */
  readonly?: boolean
}>()

const emit = defineEmits<{
  /** Dorthin gehen, wo man die Aufgabe erledigt */
  open: []
  'update:done': [done: boolean]
  remove: []
  notNeeded: []
  /** Das System entscheidet wieder selbst */
  automatic: []
}>()

const isCustom = computed(() => props.task.kind === 'custom')
const isLink = computed(() => !isCustom.value && !props.readonly)
const canToggle = computed(() => props.task.canEdit && !props.readonly)
const isDone = computed(() => props.task.status === 'done')
const isMobile = computed(() => props.variant === 'mobile')
const statusLine = computed(() => formatTaskStatusLine(props.task))
interface TaskMenuItem {
  label: string
  select: () => void
  destructive?: boolean
}

const menuItems = computed<TaskMenuItem[]>(() => {
  if (props.readonly) return []
  if (isCustom.value) {
    return props.task.canDelete ? [{ label: 'Löschen', select: () => emit('remove'), destructive: true }] : []
  }
  return [
    isDone.value
      ? { label: 'Wieder öffnen', select: () => emit('update:done', false) }
      : { label: 'Als erledigt markieren', select: () => emit('update:done', true) },
    ...(props.task.isManual ? [{ label: 'Automatisch', select: () => emit('automatic') }] : []),
    ...(isDone.value ? [] : [{ label: 'Nicht nötig', select: () => emit('notNeeded') }]),
  ]
})
</script>

<template>
  <div
    :class="cn(
      'flex min-h-15 items-center transition-colors duration-150',
      isMobile ? 'rounded-[4px] bg-secondary pr-1' : 'pr-2',
      isLink && (isMobile ? 'active:bg-secondary/70' : 'hover:bg-muted/50'),
    )"
  >
    <component
      :is="isCustom ? 'label' : isLink ? 'button' : 'div'"
      :type="isLink ? 'button' : undefined"
      :class="cn(
        'flex min-w-0 flex-1 items-center gap-3 self-stretch py-3 pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        (isLink || (isCustom && canToggle)) && 'cursor-pointer',
      )"
      @click="isLink ? emit('open') : undefined"
    >
      <span v-if="isCustom" class="flex size-9 shrink-0 items-center justify-center">
        <Checkbox
          :model-value="isDone"
          :disabled="!canToggle"
          :aria-label="`${props.task.title} erledigt`"
          :class="cn('bg-background', isMobile && 'size-5')"
          @update:model-value="emit('update:done', $event === true)"
        />
      </span>
      <TaskRing v-else :task="props.task" />

      <span class="flex min-w-0 flex-1 flex-col">
        <span
          :class="cn(
            'truncate text-sm font-medium leading-5',
            isDone ? 'text-muted-foreground' : 'text-foreground',
          )"
        >{{ props.task.title }}</span>
        <span v-if="statusLine" class="truncate text-xs leading-4 text-muted-foreground">{{ statusLine }}</span>
      </span>
    </component>

    <DropdownMenu v-if="menuItems.length > 0">
      <DropdownMenuTrigger as-child>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="shrink-0 text-muted-foreground"
          :aria-label="`Optionen für ${props.task.title}`"
        >
          <MoreHorizontal class="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <MobileMenu v-if="isMobile">
        <MobileMenuItem
          v-for="item in menuItems"
          :key="item.label"
          :state="item.destructive ? 'destructive' : 'default'"
          @select="item.select()"
        >
          {{ item.label }}
        </MobileMenuItem>
      </MobileMenu>
      <DropdownMenuContent v-else align="end" class="w-52">
        <DropdownMenuItem
          v-for="item in menuItems"
          :key="item.label"
          :variant="item.destructive ? 'destructive' : 'default'"
          @select="item.select()"
        >
          {{ item.label }}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>

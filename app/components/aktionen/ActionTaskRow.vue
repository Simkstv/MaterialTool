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
}>()

const emit = defineEmits<{
  /** Dorthin gehen, wo man die Aufgabe erledigt */
  open: []
  'update:done': [done: boolean]
  remove: []
  notNeeded: []
}>()

const isCustom = computed(() => props.task.kind === 'custom')
const isDone = computed(() => props.task.status === 'done')
const isMobile = computed(() => props.variant === 'mobile')
const statusLine = computed(() => formatTaskStatusLine(props.task))
// „Nicht nötig“ geht bei jeder offenen automatischen Aufgabe; `canEdit` meint dort nur das Abhaken von Hand.
const hasMenu = computed(() => isCustom.value ? props.task.canEdit : !isDone.value)
</script>

<template>
  <div
    :class="cn(
      'flex min-h-15 items-center transition-colors duration-150',
      isMobile ? 'rounded-[4px] bg-secondary pr-1' : 'pr-2',
      !isCustom && (isMobile ? 'active:bg-secondary/70' : 'hover:bg-muted/50'),
    )"
  >
    <component
      :is="isCustom ? 'label' : 'button'"
      :type="isCustom ? undefined : 'button'"
      :class="cn(
        'flex min-w-0 flex-1 items-center gap-3 self-stretch py-3 pl-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
        (!isCustom || props.task.canEdit) && 'cursor-pointer',
      )"
      @click="isCustom ? undefined : emit('open')"
    >
      <span v-if="isCustom" class="flex size-9 shrink-0 items-center justify-center">
        <Checkbox
          :model-value="isDone"
          :disabled="!props.task.canEdit"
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

    <DropdownMenu v-if="hasMenu">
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
        <MobileMenuItem v-if="isCustom" state="destructive" @select="emit('remove')">
          Löschen
        </MobileMenuItem>
        <MobileMenuItem v-else @select="emit('notNeeded')">
          Nicht nötig
        </MobileMenuItem>
      </MobileMenu>
      <DropdownMenuContent v-else align="end" class="w-44">
        <DropdownMenuItem v-if="isCustom" variant="destructive" @select="emit('remove')">
          Löschen
        </DropdownMenuItem>
        <DropdownMenuItem v-else @select="emit('notNeeded')">
          Nicht nötig
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  </div>
</template>

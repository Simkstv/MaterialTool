<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import {
  CalendarDays,
  Check,
  CookingPot,
  ListTodo,
  MapPin,
  Package,
  PackageCheck,
  Printer,
  ShoppingCart,
  UserRoundCheck,
  UsersRound,
} from '@lucide/vue'
import InboxListItem, { type InboxVariant } from '@/components/inbox/InboxListItem.vue'
import ProgressRing from '@/components/inbox/ProgressRing.vue'
import { Checkbox } from '@/components/ui/checkbox'
import { formatTaskHint, type ActionTask } from '@/lib/actionTasks'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  task: ActionTask
  variant: InboxVariant
  /** AK hinter der Aktion nennen */
  showWorkgroup?: boolean
}>(), {
  showWorkgroup: false,
})

const emit = defineEmits<{
  navigate: []
  'update:done': [done: boolean]
}>()

const taskIcons: Record<string, Component> = {
  team: UsersRound,
  location: MapPin,
  participants: UserRoundCheck,
  schedule: CalendarDays,
  recipes: CookingPot,
  shopping: ShoppingCart,
  print: Printer,
  material: Package,
  return: PackageCheck,
}

const isDone = computed(() => props.task.status === 'done')
const details = computed(() =>
  [props.task.actionTitle, props.showWorkgroup && props.task.workgroupName].filter(Boolean).join(' · '),
)
</script>

<template>
  <div class="relative">
    <!-- Liegt neben dem Link statt darin, damit Abhaken nicht die Aktion öffnet -->
    <label
      v-if="props.task.kind === 'custom'"
      class="absolute inset-y-0 left-0 z-10 flex w-15 cursor-pointer items-center justify-center"
    >
      <Checkbox
        :model-value="isDone"
        :disabled="!props.task.canEdit"
        :aria-label="`${props.task.title} erledigt`"
        :class="cn('bg-background', props.variant === 'mobile' && 'size-5')"
        @update:model-value="emit('update:done', $event === true)"
      />
    </label>

    <InboxListItem
      :variant="props.variant"
      :label="props.task.title"
      :description="details"
      :value="formatTaskHint(props.task)"
      :to="props.task.link"
      :muted="isDone"
      @navigate="emit('navigate')"
    >
      <template #leading>
        <span v-if="props.task.kind === 'custom'" class="size-9 shrink-0" aria-hidden="true" />
        <span
          v-else-if="isDone"
          class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
          aria-hidden="true"
        >
          <Check class="size-4" />
        </span>
        <ProgressRing v-else :current="props.task.progress?.current" :total="props.task.progress?.total">
          <component :is="taskIcons[props.task.taskKey ?? ''] ?? ListTodo" class="size-4" />
        </ProgressRing>
      </template>
    </InboxListItem>
  </div>
</template>

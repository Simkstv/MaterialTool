<script setup lang="ts">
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
import ProgressRing from '@/components/inbox/ProgressRing.vue'
import type { ActionTask } from '@/lib/actionTasks'

/** Ring einer automatischen Aufgabe: Fortschritt mit Icon oder grüner Haken */
const props = defineProps<{
  task: ActionTask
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
</script>

<template>
  <span
    v-if="props.task.status === 'done'"
    class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background"
    aria-hidden="true"
  >
    <Check class="size-4" />
  </span>
  <ProgressRing v-else :current="props.task.progress?.current" :total="props.task.progress?.total">
    <component :is="taskIcons[props.task.taskKey ?? ''] ?? ListTodo" class="size-4" />
  </ProgressRing>
</template>

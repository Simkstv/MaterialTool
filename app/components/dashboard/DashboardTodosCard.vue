<script setup lang="ts">
import { computed } from 'vue'
import { ArrowRight, CheckCircle2 } from '@lucide/vue'
import { Checkbox } from '@/components/ui/checkbox'
import { Separator } from '@/components/ui/separator'
import ScrollFadeArea from '@/components/common/ScrollFadeArea.vue'

export interface DashboardTodoItem {
  id: string
  actionId: string
  actionTitle: string
  title: string
  done: boolean
  dueDate?: string | null
  targetLabel?: string
  targetTab?: string
}

const props = defineProps<{
  todos: DashboardTodoItem[]
  totalCount?: number
  doneCount?: number
}>()

const emit = defineEmits<{
  toggle: [payload: { id: string, done: boolean }]
}>()

const openTodos = computed(() => props.todos.filter(t => !t.done))
const resolvedTotal = computed(() => props.totalCount ?? props.todos.length)
const resolvedDone = computed(() => props.doneCount ?? props.todos.filter(t => t.done).length)
const progressPercent = computed(() =>
  resolvedTotal.value === 0 ? 0 : Math.round((resolvedDone.value / resolvedTotal.value) * 100),
)

const nextDueDate = computed(() => openTodos.value.find(t => t.dueDate)?.dueDate ?? null)

// Single-color SVG donut ring (56x56)
const ringRadius = 23
const ringCircumference = 2 * Math.PI * ringRadius
const ringOffset = computed(() => ringCircumference * (1 - progressPercent.value / 100))
</script>

<template>
  <section class="flex h-full min-h-[280px] flex-col overflow-hidden rounded-xl border border-border bg-background pt-5">
    <!-- Fixed progress summary & calm single-color ring (external header sits above card in dashboard) -->
    <div class="flex shrink-0 items-center justify-between gap-4 px-5 pb-3">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <p class="text-sm font-medium leading-5 text-foreground tabular-nums">
          {{ resolvedDone }} von {{ resolvedTotal }} erledigt
        </p>

        <p class="truncate text-xs leading-4 text-muted-foreground tabular-nums">
          {{ nextDueDate ? `Nächste Frist: ${nextDueDate}` : (resolvedTotal === 0 ? 'Keine offenen Aufgaben' : 'Alle Aufgaben im Blick') }}
        </p>
      </div>

      <!-- 56x56 Progress Ring -->
      <div
        class="relative flex size-14 shrink-0 items-center justify-center"
        role="progressbar"
        :aria-valuenow="progressPercent"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="`${resolvedDone} von ${resolvedTotal} To-Dos erledigt`"
      >
        <svg class="size-14 -rotate-90" viewBox="0 0 56 56" aria-hidden="true">
          <circle
            cx="28"
            cy="28"
            :r="ringRadius"
            fill="none"
            class="stroke-border"
            stroke-width="6"
          />
          <circle
            v-if="progressPercent > 0"
            cx="28"
            cy="28"
            :r="ringRadius"
            fill="none"
            class="stroke-brand-mint-solid transition-[stroke-dashoffset] duration-300 ease-out"
            stroke-width="6"
            stroke-linecap="round"
            :stroke-dasharray="ringCircumference"
            :stroke-dashoffset="ringOffset"
          />
        </svg>
        <span class="absolute text-[13px] font-semibold leading-4 text-foreground tabular-nums">
          {{ progressPercent }}%
        </span>
      </div>
    </div>

    <!-- Scrollable todo rows with top/bottom scroll fade and scrollbar flush on right edge -->
    <ScrollFadeArea
      v-if="openTodos.length > 0"
      content-class="px-5 pb-4 pt-1"
    >
      <template
        v-for="(todo, idx) in openTodos"
        :key="todo.id"
      >
        <Separator v-if="idx > 0" class="shrink-0" />

        <div class="flex min-h-[68px] items-center justify-between gap-3 py-4">
          <label
            :for="`dash-todo-${todo.id}`"
            class="flex min-w-0 flex-1 cursor-pointer items-center gap-3.5"
          >
            <Checkbox
              :id="`dash-todo-${todo.id}`"
              :model-value="todo.done"
              @update:model-value="(val) => emit('toggle', { id: todo.id, done: Boolean(val) })"
            />
            <span class="flex min-w-0 flex-1 flex-col gap-1">
              <span class="truncate text-sm font-medium leading-5 text-foreground">
                {{ todo.title }}
              </span>
              <span class="truncate text-xs leading-4 text-muted-foreground tabular-nums">
                {{ todo.actionTitle }}<template v-if="todo.dueDate"> · Fällig: {{ todo.dueDate }}</template>
              </span>
            </span>
          </label>

          <NuxtLink
            :to="todo.targetTab ? `/actions/${todo.actionId}?tab=${todo.targetTab}` : `/actions/${todo.actionId}`"
            class="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            {{ todo.targetLabel || 'Öffnen' }}
            <ArrowRight class="size-3.5" />
          </NuxtLink>
        </div>
      </template>
    </ScrollFadeArea>

    <!-- Calm empty state -->
    <div
      v-else
      class="flex flex-1 flex-col items-center justify-center gap-1.5 py-6 text-center"
    >
      <CheckCircle2 class="size-5 text-muted-foreground/70" />
      <p class="text-[13px] font-medium text-foreground">
        Alles erledigt
      </p>
      <p class="text-xs text-muted-foreground">
        Keine offenen To-Dos aus deinen Aktionen.
      </p>
    </div>
  </section>
</template>

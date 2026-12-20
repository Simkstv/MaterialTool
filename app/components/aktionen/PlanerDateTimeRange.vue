<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { ButtonGroup } from '@/components/ui/button-group'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { PlanerDayOption } from './PlanerBlockModal.vue'

const props = withDefaults(defineProps<{
  days: PlanerDayOption[]
  minMinutes?: number
  maxMinutes?: number
  stepMinutes?: number
}>(), {
  minMinutes: 6 * 60,
  maxMinutes: 24 * 60,
  stepMinutes: 15,
})

const dayId = defineModel<string>('dayId', { required: true })
const startMinutes = defineModel<number>('startMinutes', { required: true })
const endMinutes = defineModel<number>('endMinutes', { required: true })
const dayPickerOpen = defineModel<boolean>('dayPickerOpen', { default: false })

const emit = defineEmits<{
  change: []
}>()

const startEditingText = ref<string | null>(null)
const endEditingText = ref<string | null>(null)

watch(startMinutes, () => {
  startEditingText.value = null
})

watch(endMinutes, () => {
  endEditingText.value = null
})

const currentDayIndex = computed(() =>
  Math.max(0, props.days.findIndex(day => day.id === dayId.value)),
)

const currentDayLabel = computed(() => {
  const day = props.days[currentDayIndex.value]
  return day ? `${day.label}, ${day.date}` : ''
})

function stepDay(delta: number) {
  const nextIndex = Math.max(0, Math.min(props.days.length - 1, currentDayIndex.value + delta))
  const nextDay = props.days[nextIndex]
  if (nextDay && nextDay.id !== dayId.value) {
    dayId.value = nextDay.id
    emit('change')
  }
}

function handleDaySelect(value: unknown) {
  const nextId = String(value)
  if (nextId !== dayId.value) {
    dayId.value = nextId
    emit('change')
  }
}

function formatMinutes(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60)
  const mins = totalMinutes % 60
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

function parseTimeInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null

  const normalized = trimmed.replace(/[.,\s]+/g, ':')
  const colonMatch = normalized.match(/^(\d{1,2}):(\d{0,2})$/)
  if (colonMatch) {
    const hours = Number(colonMatch[1])
    const mins = colonMatch[2] ? Number(colonMatch[2].padEnd(2, '0')) : 0
    if (hours >= 0 && hours <= 24 && mins >= 0 && mins < 60) {
      return hours * 60 + mins
    }
    return null
  }

  if (/^\d{1,4}$/.test(trimmed)) {
    const hours = trimmed.length <= 2
      ? Number(trimmed)
      : trimmed.length === 3
        ? Number(trimmed.slice(0, 1))
        : Number(trimmed.slice(0, 2))
    const mins = trimmed.length <= 2
      ? 0
      : trimmed.length === 3
        ? Number(trimmed.slice(1))
        : Number(trimmed.slice(2))
    if (hours >= 0 && hours <= 24 && mins >= 0 && mins < 60) {
      return hours * 60 + mins
    }
  }

  return null
}

function stepStartTime(delta: number) {
  const snapped = Math.round(startMinutes.value / props.stepMinutes) * props.stepMinutes
  const next = Math.max(
    props.minMinutes,
    Math.min(endMinutes.value - props.stepMinutes, snapped + delta),
  )
  if (next !== startMinutes.value) {
    startMinutes.value = next
    emit('change')
  }
}

function stepEndTime(delta: number) {
  const snapped = Math.round(endMinutes.value / props.stepMinutes) * props.stepMinutes
  const next = Math.min(
    props.maxMinutes,
    Math.max(startMinutes.value + props.stepMinutes, snapped + delta),
  )
  if (next !== endMinutes.value) {
    endMinutes.value = next
    emit('change')
  }
}

function handleStartBlur() {
  if (startEditingText.value !== null && startEditingText.value.trim() !== '') {
    const parsed = parseTimeInput(startEditingText.value)
    if (parsed !== null) {
      const next = Math.max(
        props.minMinutes,
        Math.min(endMinutes.value - props.stepMinutes, parsed),
      )
      if (next !== startMinutes.value) {
        startMinutes.value = next
        emit('change')
      }
    }
  }
  startEditingText.value = null
}

function handleEndBlur() {
  if (endEditingText.value !== null && endEditingText.value.trim() !== '') {
    const parsed = parseTimeInput(endEditingText.value)
    if (parsed !== null) {
      const next = Math.min(
        props.maxMinutes,
        Math.max(startMinutes.value + props.stepMinutes, parsed),
      )
      if (next !== endMinutes.value) {
        endMinutes.value = next
        emit('change')
      }
    }
  }
  endEditingText.value = null
}
</script>

<template>
  <div class="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
    <ButtonGroup class="min-w-[205px] flex-1">
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        :disabled="currentDayIndex <= 0"
        aria-label="Vorheriger Tag"
        @click="stepDay(-1)"
      >
        <ChevronLeft class="size-4" />
      </Button>
      <DropdownMenu v-model:open="dayPickerOpen">
        <DropdownMenuTrigger as-child>
          <Button
            type="button"
            variant="outline"
            size="sm"
            class="flex-1 justify-center font-medium"
          >
            {{ currentDayLabel }}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="center"
          side="bottom"
          :side-offset="6"
          class="w-56"
        >
          <DropdownMenuRadioGroup
            :model-value="dayId"
            @update:model-value="handleDaySelect"
          >
            <DropdownMenuRadioItem
              v-for="day in props.days"
              :key="day.id"
              :value="day.id"
            >
              <template #indicator-icon>
                <Check class="size-4" />
              </template>
              <span class="flex items-baseline gap-1.5 truncate">
                <span class="font-medium">{{ day.label }}</span>
                <span class="text-xs text-muted-foreground">{{ day.date }}</span>
              </span>
            </DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <Button
        type="button"
        variant="outline"
        size="icon-sm"
        :disabled="currentDayIndex >= props.days.length - 1"
        aria-label="Nächster Tag"
        @click="stepDay(1)"
      >
        <ChevronRight class="size-4" />
      </Button>
    </ButtonGroup>

    <div class="flex items-center gap-2">
      <!-- Startzeit -->
      <div class="flex h-8 w-24 overflow-hidden rounded-md border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <input
          :value="startEditingText ?? formatMinutes(startMinutes)"
          :placeholder="formatMinutes(startMinutes)"
          type="text"
          aria-label="Startzeit"
          class="h-full w-16 bg-transparent text-center text-sm font-medium tabular-nums outline-none placeholder:text-muted-foreground/50"
          @focus="startEditingText = ''"
          @input="startEditingText = ($event.target as HTMLInputElement).value"
          @blur="handleStartBlur"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        >
        <div class="flex w-8 shrink-0 flex-col border-l border-border">
          <button
            type="button"
            aria-label="Startzeit erhöhen"
            class="flex flex-1 items-center justify-center hover:bg-muted"
            @click="stepStartTime(props.stepMinutes)"
          >
            <ChevronUp class="size-3" />
          </button>
          <button
            type="button"
            aria-label="Startzeit verringern"
            class="flex flex-1 items-center justify-center hover:bg-muted"
            @click="stepStartTime(-props.stepMinutes)"
          >
            <ChevronDown class="size-3" />
          </button>
        </div>
      </div>

      <span class="text-sm text-muted-foreground">–</span>

      <!-- Endzeit -->
      <div class="flex h-8 w-24 overflow-hidden rounded-md border border-input bg-background shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
        <input
          :value="endEditingText ?? formatMinutes(endMinutes)"
          :placeholder="formatMinutes(endMinutes)"
          type="text"
          aria-label="Endzeit"
          class="h-full w-16 bg-transparent text-center text-sm font-medium tabular-nums outline-none placeholder:text-muted-foreground/50"
          @focus="endEditingText = ''"
          @input="endEditingText = ($event.target as HTMLInputElement).value"
          @blur="handleEndBlur"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        >
        <div class="flex w-8 shrink-0 flex-col border-l border-border">
          <button
            type="button"
            aria-label="Endzeit erhöhen"
            class="flex flex-1 items-center justify-center hover:bg-muted"
            @click="stepEndTime(props.stepMinutes)"
          >
            <ChevronUp class="size-3" />
          </button>
          <button
            type="button"
            aria-label="Endzeit verringern"
            class="flex flex-1 items-center justify-center hover:bg-muted"
            @click="stepEndTime(-props.stepMinutes)"
          >
            <ChevronDown class="size-3" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

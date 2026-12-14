<script setup lang="ts">
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
} from '@lucide/vue'

import {
  today,
  startOfWeek,
  parseDate,
  type CalendarDate,
} from '@internationalized/date'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type BlockType = 'program' | 'meal' | 'organization'
type CalendarView = 'day' | 'week'

interface CalendarBlock {
  id: string
  title: string
  date: string
  start: string
  end: string
  responsible: string
  type: BlockType
}

const timezone = 'Europe/Berlin'

const view = ref<CalendarView>('week')
const selectedDate = shallowRef<CalendarDate>(
  parseDate('2027-04-17')
)

const actionStart = '2027-04-17'
const actionEnd = '2027-04-17'

const startHour = 8
const endHour = 20
const hourHeight = 80

const calendarHeight = (endHour - startHour) * hourHeight

const hours = Array.from(
  { length: endHour - startHour },
  (_, index) => startHour + index,
)

const blockTypes = {
  program: {
    label: 'Programm',
    class: 'bg-violet-50 border-violet-200 dark:bg-violet-950/40 dark:border-violet-800',
    dot: 'bg-violet-300',
  },
  meal: {
    label: 'Mahlzeit',
    class: 'bg-yellow-50 border-yellow-200 dark:bg-yellow-950/40 dark:border-yellow-800',
    dot: 'bg-yellow-300',
  },
  organization: {
    label: 'Start & Abschluss',
    class: 'bg-green-50 border-green-200 dark:bg-green-950/40 dark:border-green-800',
    dot: 'bg-green-300',
  },
}

const blocks = ref<CalendarBlock[]>([
  {
    id: '1',
    title: 'Ankommen & Begrüßung',
    date: '2027-04-17',
    start: '09:30',
    end: '10:00',
    responsible: 'Lea Hoffmann',
    type: 'organization',
  },
  {
    id: '2',
    title: 'Geländespiel',
    date: '2027-04-17',
    start: '10:00',
    end: '11:00',
    responsible: 'Jonas Weber',
    type: 'program',
  },
  {
    id: '3',
    title: 'Bastelwerkstatt',
    date: '2027-04-17',
    start: '11:00',
    end: '12:00',
    responsible: 'Mira Klein',
    type: 'program',
  },
  {
    id: '4',
    title: 'Abschlussrunde',
    date: '2027-04-17',
    start: '12:00',
    end: '12:30',
    responsible: 'Noah Bauer',
    type: 'organization',
  },
])

// Kalenderdaten

const days = computed(() => {
  if (view.value === 'day') {
    return [selectedDate.value]
  }

  const monday = startOfWeek(
    selectedDate.value,
    'de-DE',
  )

  return Array.from(
    { length: 7 },
    (_, index) => monday.add({ days: index }),
  )
})

function isActionDay(date: CalendarDate) {
  const value = date.toString()

  return value >= actionStart && value <= actionEnd
}

function isToday(date: CalendarDate) {
  return date.compare(today(timezone)) === 0
}

const gridColumns = computed(() => {
  const columns = days.value.map(day =>
    isActionDay(day)
      ? 'minmax(160px, 2.4fr)'
      : 'minmax(100px, 1fr)',
  )

  return ['80px', ...columns].join(' ')
})

function formatDate(
  date: CalendarDate,
  options: Intl.DateTimeFormatOptions,
) {
  return new Intl.DateTimeFormat('de-DE', {
    ...options,
    timeZone: timezone,
  }).format(date.toDate(timezone))
}

const periodLabel = computed(() => {
  const first = days.value[0]!
  const last = days.value[days.value.length - 1]!

  const options = {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  } as const

  if (view.value === 'day') {
    return formatDate(first, options)
  }

  return `${formatDate(first, options)} – ${formatDate(last, options)}`
})

function navigate(direction: number) {
  selectedDate.value = selectedDate.value.add({
    days: direction * (view.value === 'week' ? 7 : 1),
  })
}

// Zeitberechnung

function toMinutes(time: string) {
  const [hours = 0, minutes = 0] = time
    .split(':')
    .map(Number)

  return hours * 60 + minutes
}

function toTime(minutes: number) {
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60

  return `${String(hours).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
}

function getBlockStyle(block: CalendarBlock) {
  const start = toMinutes(block.start)
  const end = toMinutes(block.end)

  return {
    top: `${((start - startHour * 60) / 60) * hourHeight}px`,
    height: `${((end - start) / 60) * hourHeight}px`,
  }
}

function getDayBlocks(date: CalendarDate) {
  return blocks.value
    .filter(block => block.date === date.toString())
    .sort((a, b) => a.start.localeCompare(b.start))
}

// Drag-and-drop

function startDrag(
  event: DragEvent,
  block: CalendarBlock,
) {
  event.dataTransfer?.setData('text/plain', block.id)

  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'move'
  }
}

function dropBlock(
  event: DragEvent,
  date: CalendarDate,
) {
  const id = event.dataTransfer?.getData('text/plain')
  const block = blocks.value.find(item => item.id === id)

  if (!block) return

  const element = event.currentTarget as HTMLElement
  const rect = element.getBoundingClientRect()
  const offset = event.clientY - rect.top

  const duration =
    toMinutes(block.end) - toMinutes(block.start)

  const minutes =
    startHour * 60 + (offset / hourHeight) * 60

  const rounded = Math.round(minutes / 15) * 15

  const start = Math.max(
    startHour * 60,
    Math.min(rounded, endHour * 60 - duration),
  )

  block.date = date.toString()
  block.start = toTime(start)
  block.end = toTime(start + duration)
}

// Block hinzufügen / bearbeiten

const formOpen = ref(false)
const formError = ref('')
const draft = ref<CalendarBlock | null>(null)

function openBlock(block?: CalendarBlock) {
  formError.value = ''

  draft.value = block
    ? { ...block }
    : {
        id: '',
        title: '',
        date: selectedDate.value.toString(),
        start: '10:00',
        end: '11:00',
        responsible: '',
        type: 'program',
      }

  formOpen.value = true
}

function saveBlock() {
  if (!draft.value) return

  const block = draft.value

  if (!block.title.trim() || !block.date) {
    formError.value = 'Bitte Titel und Datum eingeben.'
    return
  }

  if (
    !block.start ||
    !block.end ||
    toMinutes(block.end) <= toMinutes(block.start) ||
    toMinutes(block.start) < startHour * 60 ||
    toMinutes(block.end) > endHour * 60
  ) {
    formError.value = 'Bitte einen gültigen Zeitraum zwischen 08:00 und 20:00 eingeben.'
    return
  }

  const index = blocks.value.findIndex(
    item => item.id === block.id,
  )

  if (index >= 0) {
    blocks.value[index] = { ...block }
  } else {
    blocks.value.push({
      ...block,
      id: crypto.randomUUID(),
    })
  }

  formOpen.value = false
}

function deleteBlock() {
  if (!draft.value) return

  blocks.value = blocks.value.filter(
    block => block.id !== draft.value?.id,
  )

  formOpen.value = false
}
</script>

<template>
  <div class="flex min-w-0 flex-col gap-4">

    <!-- Calendar Header -->

    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <h2 class="text-xl font-semibold">
          {{ view === 'week' ? 'Wochenplan' : 'Tagesplan' }}
        </h2>

        <p class="text-sm text-muted-foreground">
          Ziehe einen Block am Griff oder öffne ihn,
          um Details zu bearbeiten.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2">
        <div class="flex rounded-md bg-muted p-1">
          <Button
            size="sm"
            :variant="view === 'day' ? 'secondary' : 'ghost'"
            @click="view = 'day'"
          >
            Tag
          </Button>

          <Button
            size="sm"
            :variant="view === 'week' ? 'secondary' : 'ghost'"
            @click="view = 'week'"
          >
            Woche
          </Button>
        </div>

        <Button size="sm" @click="openBlock()">
          <Plus class="size-4" />
          Block hinzufügen
        </Button>
      </div>
    </div>

    <!-- Navigation und Legende -->

    <div class="flex flex-wrap items-center justify-between gap-4">

      <div class="flex items-center gap-2">
        <Button
          variant="outline"
          size="icon"
          class="size-8"
          aria-label="Vorheriger Zeitraum"
          @click="navigate(-1)"
        >
          <ChevronLeft class="size-4" />
        </Button>

        <Button
          variant="outline"
          size="icon"
          class="size-8"
          aria-label="Nächster Zeitraum"
          @click="navigate(1)"
        >
          <ChevronRight class="size-4" />
        </Button>

        <Button
          variant="ghost"
          size="sm"
          @click="selectedDate = today(timezone)"
        >
          Heute
        </Button>

        <CalendarDays class="ml-1 size-4" />

        <span class="text-sm font-medium">
          {{ periodLabel }}
        </span>
      </div>

      <div class="flex flex-wrap items-center gap-4">
        <div
          v-for="(type, key) in blockTypes"
          :key="key"
          class="flex items-center gap-1.5 text-xs text-muted-foreground"
        >
          <span
            class="size-2.5 rounded-full"
            :class="type.dot"
          />

          {{ type.label }}
        </div>
      </div>
    </div>

    <!-- Kalender -->

    <div class="overflow-auto rounded-xl border bg-card">

      <div
        :style="{
          minWidth: view === 'week' ? '850px' : '320px',
        }"
      >

        <!-- Wochentage -->

        <div
          class="grid border-b"
          :style="{ gridTemplateColumns: gridColumns }"
        >
          <div class="p-3 text-xs text-muted-foreground">
            ZEIT
          </div>

          <div
            v-for="day in days"
            :key="day.toString()"
            class="flex min-h-14 flex-col gap-1 border-l p-3"
            :class="{
              'bg-muted/50': !isActionDay(day),
              'bg-primary/5': isToday(day),
            }"
          >
            <span class="text-sm font-medium">
              {{ formatDate(day, { weekday: 'short' }) }}
              ·
              {{ formatDate(day, {
                day: '2-digit',
                month: '2-digit',
              }) }}
            </span>

            <span
              v-if="isActionDay(day)"
              class="text-xs text-muted-foreground"
            >
              Aktionstag
            </span>
          </div>
        </div>

        <!-- Zeitraster -->

        <div
          class="grid"
          :style="{ gridTemplateColumns: gridColumns }"
        >

          <!-- Uhrzeiten -->

          <div>
            <div
              v-for="hour in hours"
              :key="hour"
              class="border-b px-3 py-2 text-xs text-muted-foreground last:border-b-0"
              :style="{ height: `${hourHeight}px` }"
            >
              {{ String(hour).padStart(2, '0') }}:00
            </div>
          </div>

          <!-- Tagesspalten -->

          <div
            v-for="day in days"
            :key="day.toString()"
            class="relative border-l"
            :class="{
              'bg-muted/50': !isActionDay(day),
            }"
            :style="{ height: `${calendarHeight}px` }"
            @dragover.prevent
            @drop.prevent="dropBlock($event, day)"
          >

            <!-- Horizontale Linien -->

            <div
              v-for="hour in hours"
              :key="hour"
              class="pointer-events-none border-b last:border-b-0"
              :style="{ height: `${hourHeight}px` }"
            />

            <!-- Terminblöcke -->

            <div
              v-for="block in getDayBlocks(day)"
              :key="block.id"
              class="absolute inset-x-2 z-10"
              :style="getBlockStyle(block)"
            >
              <div
                class="flex h-full cursor-pointer items-center gap-2 overflow-hidden rounded-md border px-2 py-1 transition-colors hover:brightness-95"
                :class="blockTypes[block.type].class"
              >
                <div
                  draggable="true"
                  class="cursor-grab active:cursor-grabbing"
                  @dragstart="startDrag($event, block)"
                >
                  <GripVertical
                    class="size-4 text-muted-foreground"
                  />
                </div>

                <button
                  type="button"
                  class="flex h-full min-w-0 flex-1 flex-col justify-center text-left"
                  @click="openBlock(block)"
                >
                  <span class="text-[10px] text-muted-foreground">
                    {{ block.start }}–{{ block.end }}
                  </span>

                  <span class="truncate text-xs font-semibold">
                    {{ block.title }}
                  </span>

                  <span class="truncate text-[10px] text-muted-foreground">
                    {{ block.responsible }}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <p class="text-xs text-muted-foreground">
      Graue Spalten liegen außerhalb des Aktionszeitraums.
    </p>

    <!-- Temporäres Bearbeitungsformular -->

    <div
      v-if="formOpen && draft"
      class="flex flex-col gap-4 rounded-xl border bg-card p-4"
    >
      <h3 class="font-semibold">
        {{ draft.id ? 'Block bearbeiten' : 'Block hinzufügen' }}
      </h3>

      <Input
        v-model="draft.title"
        placeholder="Bezeichnung"
        aria-label="Bezeichnung"
      />

      <div class="grid gap-2 sm:grid-cols-3">
        <Input
          v-model="draft.date"
          type="date"
          aria-label="Datum"
        />

        <Input
          v-model="draft.start"
          type="time"
          aria-label="Startzeit"
        />

        <Input
          v-model="draft.end"
          type="time"
          aria-label="Endzeit"
        />
      </div>

      <select
        v-model="draft.type"
        aria-label="Blocktyp"
        class="h-9 rounded-md border bg-background px-3 text-sm"
      >
        <option
          v-for="(type, key) in blockTypes"
          :key="key"
          :value="key"
        >
          {{ type.label }}
        </option>
      </select>

      <Input
        v-model="draft.responsible"
        placeholder="Verantwortliche Person"
        aria-label="Verantwortliche Person"
      />

      <p v-if="formError" class="text-sm text-destructive">
        {{ formError }}
      </p>

      <div class="flex justify-end gap-2">
        <Button
          v-if="draft.id"
          variant="destructive"
          class="mr-auto"
          @click="deleteBlock"
        >
          Löschen
        </Button>

        <Button
          variant="outline"
          @click="formOpen = false"
        >
          Abbrechen
        </Button>

        <Button @click="saveBlock">
          Speichern
        </Button>
      </div>
    </div>
  </div>
</template>
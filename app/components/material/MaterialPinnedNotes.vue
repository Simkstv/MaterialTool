<script setup lang="ts">
import { AlertTriangle, Check, Pin, PinOff } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { isDefectEntry, type MaterialLogEntry } from './materialConfig'

withDefaults(defineProps<{
  entries: MaterialLogEntry[]
  clickableSources?: boolean
}>(), {
  clickableSources: false,
})

const emit = defineEmits<{
  'toggle-pin': [entry: MaterialLogEntry]
  'resolve-entry': [entry: MaterialLogEntry]
  'source-click': [entry: MaterialLogEntry]
}>()

function isOpenDamage(entry: MaterialLogEntry): boolean {
  return entry.type === 'damage' && !entry.resolved
}

function isOpenDefect(entry: MaterialLogEntry): boolean {
  return isOpenDamage(entry) && isDefectEntry(entry)
}

function displayTitle(entry: MaterialLogEntry): string {
  if (entry.type === 'note' && entry.text) {
    return entry.text
  }
  return entry.title.replace(/^Status:\s*/i, '')
}

function displayBody(entry: MaterialLogEntry): string | null {
  if (entry.type === 'note' && entry.text) {
    return null
  }
  return entry.text || null
}

function displayDate(entry: MaterialLogEntry): string {
  return entry.date.replace(/\s+\d{4}$/, '')
}
</script>

<template>
  <div
    v-if="entries.length > 0"
    class="flex flex-col gap-2"
  >
    <div
      v-for="entry in entries"
      :key="entry.id"
      class="flex overflow-hidden rounded-lg"
      :class="isOpenDefect(entry)
        ? 'bg-status-defect/45 dark:bg-status-defect'
        : isOpenDamage(entry)
          ? 'bg-status-damaged/55 dark:bg-status-damaged'
          : 'bg-muted/60'"
    >
      <!-- 3px Akzentkante links (Variante B1) -->
      <span
        class="w-[3px] shrink-0"
        :class="isOpenDefect(entry)
          ? 'bg-status-defect-dot'
          : isOpenDamage(entry)
            ? 'bg-status-damaged-dot'
            : 'bg-muted-foreground/40'"
        aria-hidden="true"
      />

      <div class="flex min-w-0 flex-1 items-start justify-between gap-3 px-3.5 py-2.5">
        <div class="flex min-w-0 flex-1 flex-col gap-0.5">
          <!-- Kopfzeile: Icon + Titel · Quelle -->
          <div class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <AlertTriangle
              v-if="isOpenDamage(entry)"
              class="size-3.5 shrink-0"
              :class="isOpenDefect(entry)
                ? 'text-status-defect-foreground'
                : 'text-status-damaged-foreground'"
              aria-hidden="true"
            />
            <Pin
              v-else
              class="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />

            <span
              class="whitespace-pre-line break-words text-sm font-semibold leading-5"
              :class="isOpenDefect(entry)
                ? 'text-status-defect-foreground'
                : isOpenDamage(entry)
                  ? 'text-status-damaged-foreground'
                  : 'text-foreground'"
            >
              {{ displayTitle(entry) }}
            </span>

            <template v-if="entry.sourceLabel">
              <span
                class="text-sm text-muted-foreground/60"
                aria-hidden="true"
              >·</span>
              <button
                v-if="clickableSources"
                type="button"
                class="cursor-pointer rounded-sm text-sm font-medium leading-5 text-foreground/75 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                :aria-label="`${entry.sourceLabel} öffnen`"
                @click="emit('source-click', entry)"
              >
                {{ entry.sourceLabel }}
              </button>
              <span
                v-else
                class="text-sm font-medium leading-5 text-foreground/75"
              >
                {{ entry.sourceLabel }}
              </span>
            </template>
          </div>

          <p
            v-if="displayBody(entry)"
            class="whitespace-pre-line break-words text-sm leading-5 text-foreground/85"
          >
            {{ displayBody(entry) }}
          </p>

          <p class="pt-0.5 text-xs tabular-nums text-muted-foreground">
            <template v-if="entry.author">{{ entry.author }} · </template>{{ displayDate(entry) }}
          </p>
        </div>

        <div class="flex shrink-0 items-center gap-0.5">
          <Button
            v-if="isOpenDamage(entry)"
            type="button"
            variant="ghost"
            size="sm"
            class="text-foreground/70 hover:bg-foreground/8 hover:text-foreground"
            @click="emit('resolve-entry', entry)"
          >
            <Check class="size-3.5" />
            Behoben
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="text-foreground/70 hover:bg-foreground/8 hover:text-foreground"
            aria-label="Hinweis lösen"
            @click="emit('toggle-pin', entry)"
          >
            <PinOff class="size-4" />
          </Button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { AlertTriangle, Check, Pin, PinOff } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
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
      class="flex items-start gap-3 rounded-lg border-2 px-3.5 py-2.5"
      :class="isOpenDefect(entry)
        ? 'border-status-defect-dot/35'
        : isOpenDamage(entry)
          ? 'border-status-damaged-dot/35'
          : 'border-border'"
    >
      <!-- Icon-Badge analog zum Logbuch -->
      <span
        v-if="isOpenDamage(entry)"
        class="mt-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full"
        :class="isOpenDefect(entry)
          ? 'bg-status-defect text-status-defect-foreground'
          : 'bg-status-damaged text-status-damaged-foreground'"
        aria-hidden="true"
      >
        <AlertTriangle class="size-3.5 -translate-y-px" />
      </span>
      <span
        v-else
        class="mt-1 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground"
        aria-hidden="true"
      >
        <Pin class="size-3" />
      </span>

      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <!-- Kopfzeile: Titel + Item-Badge | Aktionen -->
        <div class="flex min-h-8 min-w-0 items-center justify-between gap-3">
          <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
            <span
              class="whitespace-pre-line break-words text-sm font-medium leading-5"
              :class="isOpenDefect(entry)
                ? 'text-status-defect-foreground'
                : isOpenDamage(entry)
                  ? 'text-status-damaged-foreground'
                  : 'text-foreground'"
            >
              {{ displayTitle(entry) }}
            </span>

            <button
              v-if="entry.sourceLabel && clickableSources"
              type="button"
              class="inline-flex shrink-0 cursor-pointer items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="`${entry.sourceLabel} öffnen`"
              @click="emit('source-click', entry)"
            >
              <Badge
                variant="outline"
                size="sm"
                class="transition-colors hover:bg-foreground/8 hover:text-foreground"
              >
                {{ entry.sourceLabel }}
              </Badge>
            </button>
            <Badge
              v-else-if="entry.sourceLabel"
              variant="outline"
              size="sm"
              class="shrink-0"
            >
              {{ entry.sourceLabel }}
            </Badge>
          </div>

          <div class="flex shrink-0 items-center gap-1">
            <Button
              v-if="isOpenDamage(entry)"
              type="button"
              variant="ghost"
              size="sm"
              class="text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
              @click="emit('resolve-entry', entry)"
            >
              <Check class="size-3.5" />
              Behoben
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              class="text-muted-foreground hover:bg-foreground/8 hover:text-foreground"
              aria-label="Hinweis lösen"
              @click="emit('toggle-pin', entry)"
            >
              <PinOff class="size-4" />
            </Button>
          </div>
        </div>

        <p
          v-if="displayBody(entry)"
          class="whitespace-pre-line break-words text-sm leading-5 text-foreground/85"
        >
          {{ displayBody(entry) }}
        </p>

        <p class="pt-0.5 text-xs text-muted-foreground tabular-nums">
          <template v-if="entry.author">{{ entry.author }} · </template>{{ displayDate(entry) }}
        </p>
      </div>
    </div>
  </div>
</template>

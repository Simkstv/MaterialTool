<script setup lang="ts">
import { AlertTriangle, Check, Pin, PinOff } from '@lucide/vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { MaterialLogEntry } from './materialConfig'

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
    class="flex flex-col gap-2.5"
  >
    <div
      v-for="entry in entries"
      :key="entry.id"
      class="flex flex-col gap-2.5 rounded-lg border px-4 py-3.5"
      :class="isOpenDamage(entry)
        ? 'border-status-damaged-border bg-status-damaged/40'
        : 'border-border bg-muted/35'"
    >
      <!-- Kopfzeile: Icon + Status/Titel + Item-Badge | Lösen -->
      <div class="flex items-start justify-between gap-3">
        <div class="flex min-w-0 flex-1 items-start gap-2.5">
          <AlertTriangle
            v-if="isOpenDamage(entry)"
            class="mt-0.5 size-4 shrink-0 text-status-damaged-foreground"
            aria-hidden="true"
          />
          <Pin
            v-else
            class="mt-0.5 size-4 shrink-0 text-foreground"
            aria-hidden="true"
          />

          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
              <span
                class="text-sm font-semibold leading-5"
                :class="isOpenDamage(entry) ? 'text-status-damaged-foreground' : 'text-foreground'"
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
                  :variant="isOpenDamage(entry) ? 'outline' : 'secondary'"
                  size="sm"
                  :class="isOpenDamage(entry)
                    ? 'border-status-damaged-border bg-status-damaged text-status-damaged-foreground transition-colors hover:bg-status-damaged/80'
                    : 'transition-colors hover:bg-secondary/80'"
                >
                  {{ entry.sourceLabel }}
                </Badge>
              </button>
              <Badge
                v-else-if="entry.sourceLabel"
                :variant="isOpenDamage(entry) ? 'outline' : 'secondary'"
                size="sm"
                :class="isOpenDamage(entry)
                  ? 'shrink-0 border-status-damaged-border bg-status-damaged text-status-damaged-foreground'
                  : 'shrink-0'"
              >
                {{ entry.sourceLabel }}
              </Badge>
            </div>

            <p
              v-if="displayBody(entry)"
              class="text-sm leading-5"
              :class="isOpenDamage(entry) ? 'text-status-damaged-foreground/90' : 'text-foreground/85'"
            >
              {{ displayBody(entry) }}
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          class="-mr-1.5 -mt-1 shrink-0"
          :class="isOpenDamage(entry)
            ? 'text-status-damaged-foreground/70 hover:bg-status-damaged hover:text-status-damaged-foreground'
            : 'text-muted-foreground hover:text-foreground'"
          aria-label="Hinweis lösen"
          @click="emit('toggle-pin', entry)"
        >
          <PinOff class="size-4" />
        </Button>
      </div>

      <!-- Fußzeile: Meta links | Primäraktion rechts -->
      <div
        class="flex items-center justify-between gap-3 border-t pt-2.5 pl-[26px]"
        :class="isOpenDamage(entry) ? 'border-status-damaged-border/60' : 'border-border/70'"
      >
        <p
          class="text-xs tabular-nums"
          :class="isOpenDamage(entry) ? 'text-status-damaged-foreground/75' : 'text-muted-foreground'"
        >
          <template v-if="entry.author">{{ entry.author }} · </template>{{ displayDate(entry) }}
        </p>

        <Button
          v-if="isOpenDamage(entry)"
          type="button"
          variant="outline"
          size="sm"
          class="border-status-damaged-border bg-background/80 text-status-damaged-foreground hover:bg-status-damaged hover:text-status-damaged-foreground"
          @click="emit('resolve-entry', entry)"
        >
          <Check class="size-3.5" />
          Behoben
        </Button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  CircleCheck,
  Pin,
  PinOff,
} from '@lucide/vue'
import type { Component } from 'vue'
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

type BannerVariant = 'defect' | 'damaged' | 'checked' | 'resolved' | 'booking' | 'note'

interface BannerStyle {
  label: string
  icon: Component
  cardClass: string
  badgeClass: string
}

const bannerStyles: Record<BannerVariant, BannerStyle> = {
  defect: {
    label: 'Defekt',
    icon: AlertCircle,
    cardClass: 'border-status-defect-dot/20 bg-status-defect/30 dark:border-status-defect-dot/30 dark:bg-status-defect',
    badgeClass: 'bg-status-defect-dot text-white',
  },
  damaged: {
    label: 'Beschädigt',
    icon: AlertTriangle,
    cardClass: 'border-status-damaged-dot/25 bg-status-damaged/35 dark:border-status-damaged-dot/30 dark:bg-status-damaged',
    badgeClass: 'bg-status-damaged-dot text-white',
  },
  resolved: {
    label: 'Behoben',
    icon: CircleCheck,
    cardClass: 'border-status-in-stock-dot/25 bg-brand-mint/30 dark:border-status-in-stock-dot/30 dark:bg-brand-mint',
    badgeClass: 'bg-status-in-stock-dot text-white',
  },
  checked: {
    label: 'Geprüft',
    icon: CircleCheck,
    cardClass: 'border-status-in-stock-dot/25 bg-brand-mint/30 dark:border-status-in-stock-dot/30 dark:bg-brand-mint',
    badgeClass: 'bg-status-in-stock-dot text-white',
  },
  booking: {
    label: 'Buchung',
    icon: Calendar,
    cardClass: 'border-status-out-dot/25 bg-status-out/40 dark:border-status-out-dot/30 dark:bg-status-out',
    badgeClass: 'bg-status-out-dot text-white',
  },
  note: {
    label: 'Hinweis',
    icon: Pin,
    cardClass: 'border-border bg-muted/40 dark:bg-muted/50',
    badgeClass: 'bg-foreground/80 text-background',
  },
}

function isOpenDamage(entry: MaterialLogEntry): boolean {
  return entry.type === 'damage' && !entry.resolved
}

function resolveBannerVariant(entry: MaterialLogEntry): BannerVariant {
  if (entry.type === 'damage') {
    if (entry.resolved) return 'resolved'
    return isDefectEntry(entry) ? 'defect' : 'damaged'
  }
  if (entry.type === 'checked') return 'checked'
  if (entry.type === 'booking') return 'booking'
  return 'note'
}

function getBannerStyle(entry: MaterialLogEntry): BannerStyle {
  return bannerStyles[resolveBannerVariant(entry)]
}

function displayTitle(entry: MaterialLogEntry): string {
  if (entry.type === 'note' && entry.text) {
    return entry.text
  }
  const cleanedTitle = entry.title.replace(/^Status:\s*/i, '').trim()
  const badgeLabel = getBannerStyle(entry).label
  if (cleanedTitle.toLowerCase() === badgeLabel.toLowerCase() && entry.text) {
    return entry.text
  }
  return cleanedTitle
}

function displayBody(entry: MaterialLogEntry): string | null {
  if (entry.type === 'note' && entry.text) {
    return null
  }
  const cleanedTitle = entry.title.replace(/^Status:\s*/i, '').trim()
  const badgeLabel = getBannerStyle(entry).label
  if (cleanedTitle.toLowerCase() === badgeLabel.toLowerCase()) {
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
      class="flex flex-col gap-2 rounded-xl border px-4 py-3.5"
      :class="getBannerStyle(entry).cardClass"
    >
      <!-- Kopfzeile: Status-Pill-Badge + Material links, Aktionen rechts -->
      <div class="flex items-start justify-between gap-3">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <span
            class="inline-flex w-fit shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide leading-4"
            :class="getBannerStyle(entry).badgeClass"
          >
            <component
              :is="getBannerStyle(entry).icon"
              class="size-3 shrink-0"
              aria-hidden="true"
            />
            {{ getBannerStyle(entry).label }}
          </span>

          <template v-if="entry.sourceLabel">
            <button
              v-if="clickableSources"
              type="button"
              class="cursor-pointer truncate rounded-sm text-xs font-medium leading-4 text-muted-foreground transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              :aria-label="`${entry.sourceLabel} öffnen`"
              @click="emit('source-click', entry)"
            >
              {{ entry.sourceLabel }}
            </button>
            <span
              v-else
              class="truncate text-xs font-medium leading-4 text-muted-foreground"
            >
              {{ entry.sourceLabel }}
            </span>
          </template>
        </div>

        <div class="flex shrink-0 items-center gap-0.5 -my-1 -mr-1.5">
          <Button
            v-if="isOpenDamage(entry)"
            type="button"
            variant="ghost"
            size="sm"
            class="h-7 px-2 text-xs text-foreground/70 hover:bg-foreground/8 hover:text-foreground"
            @click="emit('resolve-entry', entry)"
          >
            <Check class="size-3.5" />
            Behoben
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            class="size-7 text-foreground/70 hover:bg-foreground/8 hover:text-foreground"
            aria-label="Hinweis lösen"
            @click="emit('toggle-pin', entry)"
          >
            <PinOff class="size-3.5" />
          </Button>
        </div>
      </div>

      <!-- Inhalt: Titel/Text, optionaler Zweittext, Metadaten -->
      <div class="flex min-w-0 flex-col gap-0.5">
        <span class="whitespace-pre-line break-words text-sm font-semibold leading-5 text-foreground">
          {{ displayTitle(entry) }}
        </span>

        <p
          v-if="displayBody(entry)"
          class="whitespace-pre-line break-words text-sm leading-5 text-muted-foreground"
        >
          {{ displayBody(entry) }}
        </p>

        <p class="text-xs tabular-nums text-muted-foreground">
          <template v-if="entry.author">{{ entry.author }} · </template>{{ displayDate(entry) }}
        </p>
      </div>
    </div>
  </div>
</template>

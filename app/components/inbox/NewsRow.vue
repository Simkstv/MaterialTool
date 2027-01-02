<script setup lang="ts">
import { computed, type Component } from 'vue'
import { ChevronDown, X } from '@lucide/vue'
import { cva, type VariantProps } from 'class-variance-authority'
import InboxListItem, { type InboxVariant } from '@/components/inbox/InboxListItem.vue'
import { Button } from '@/components/ui/button'
import { formatNewsTime } from '@/lib/news'
import { cn } from '@/lib/utils'

const iconVariants = cva('flex size-9 shrink-0 items-center justify-center rounded-md', {
  variants: {
    tone: {
      personal: 'bg-brand-indigo text-brand-indigo-foreground',
      notice: 'bg-brand-amber text-brand-amber-foreground',
      damage: 'bg-status-defect text-status-defect-foreground',
      neutral: 'text-foreground',
      /** Zeile in einem aufgeklappten Bündel */
      plain: 'text-muted-foreground',
    },
  },
})

/** Zeile der Neuigkeiten: einzelner Eintrag oder Kopf eines Bündels. */
const props = withDefaults(defineProps<{
  variant: InboxVariant
  icon: Component
  tone: NonNullable<VariantProps<typeof iconVariants>['tone']>
  label: string
  description?: string
  createdAt: string
  to?: string
  /** Anzahl neuer Einträge; bei einer einzelnen Zeile genügt 1 */
  newCount?: number
  /** Gesetzt: Kopf eines Bündels, auf- oder zugeklappt */
  expanded?: boolean
  /** Ohne Angabe lässt sich die Zeile nicht löschen */
  dismissLabel?: string
}>(), {
  description: '',
  to: undefined,
  newCount: 0,
  // Ohne das würde Vue die fehlende Angabe zu `false` machen
  expanded: undefined,
  dismissLabel: undefined,
})

const emit = defineEmits<{
  navigate: []
  toggle: []
  dismiss: []
}>()

const isMobile = computed(() => props.variant === 'mobile')
const isBundle = computed(() => props.expanded !== undefined)
const time = computed(() => formatNewsTime(props.createdAt))
/** Mobil steht die Zeit in der zweiten Zeile, auf dem Desktop am rechten Rand */
const details = computed(() => isMobile.value
  ? [props.description, time.value].filter(Boolean).join(' · ')
  : props.description)
</script>

<template>
  <div class="group/news relative">
    <InboxListItem
      :variant="props.variant"
      :label="props.label"
      :description="details"
      :to="props.to"
      :interactive="isBundle"
      :aria-expanded="isBundle ? props.expanded : undefined"
      @navigate="emit('navigate')"
      @toggle="emit('toggle')"
    >
      <template #leading>
        <span
          :class="cn(
            iconVariants({ tone: props.tone }),
            props.tone === 'neutral' && (isMobile ? 'bg-background' : 'bg-secondary'),
          )"
          aria-hidden="true"
        >
          <component :is="props.icon" class="size-[18px]" />
        </span>
      </template>

      <template #trailing>
        <span class="flex shrink-0 items-center gap-3">
          <template v-if="props.newCount > 0">
            <span class="sr-only">{{ isBundle ? `${props.newCount} neu` : 'Neu' }}</span>
            <span
              v-if="isBundle"
              class="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-foreground px-1 text-[11px] font-semibold leading-none tabular-nums text-background"
              aria-hidden="true"
            >{{ props.newCount > 99 ? '99+' : props.newCount }}</span>
            <span v-else class="size-2 rounded-full bg-foreground" aria-hidden="true" />
          </template>
          <span
            v-if="!isMobile"
            :class="cn(
              'text-xs leading-4 tabular-nums text-muted-foreground',
              // Platz für das X; im Bündel steht es anstelle der Zeit, neben dem Pfeil
              isBundle
                ? 'group-focus-within/news:invisible group-hover/news:invisible [@media(hover:none)]:invisible'
                : 'mr-7',
            )"
          >{{ time }}</span>
          <ChevronDown
            v-if="isBundle"
            :class="cn(
              'size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
              props.expanded && 'rotate-180',
            )"
            aria-hidden="true"
          />
        </span>
      </template>
    </InboxListItem>

    <!-- Mobil wird gewischt; der Knopf bleibt für Screenreader und Tastatur erreichbar -->
    <button
      v-if="isMobile && props.dismissLabel"
      type="button"
      class="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:inset-y-2 focus-visible:right-2 focus-visible:flex focus-visible:items-center focus-visible:rounded-md focus-visible:bg-background focus-visible:px-3 focus-visible:text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      :aria-label="props.dismissLabel"
      @click="emit('dismiss')"
    >
      Löschen
    </button>
    <div
      v-else-if="props.dismissLabel"
      :class="cn(
        'absolute inset-y-0 flex items-center opacity-0 transition-opacity group-focus-within/news:opacity-100 group-hover/news:opacity-100 [@media(hover:none)]:opacity-100',
        isBundle ? 'right-9' : 'right-1',
      )"
    >
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        :aria-label="props.dismissLabel"
        @click="emit('dismiss')"
      >
        <X class="size-4" />
      </Button>
    </div>
  </div>
</template>

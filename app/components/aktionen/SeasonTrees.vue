<script setup lang="ts">
import type { ActionSeason } from '@/lib/actionsData'

const props = defineProps<{
  season: ActionSeason
}>()

const ACCENT_COLORS: Record<ActionSeason, string> = {
  spring: 'color-mix(in srgb, var(--brand-mint-solid) 65%, white)',
  summer: 'color-mix(in srgb, var(--brand-indigo-foreground) 55%, var(--brand-indigo))',
  autumn: 'color-mix(in srgb, var(--status-damaged-dot) 65%, white)',
  winter: 'color-mix(in srgb, var(--status-out-dot) 50%, white)',
}
</script>

<template>
  <svg
    viewBox="0 0 64 30"
    fill="none"
    aria-hidden="true"
  >
    <!-- Ruhige Bäume im Hintergrund; die Gruppen-Deckkraft verhindert dunkle Überlappungen -->
    <g class="fill-foreground opacity-10 dark:opacity-15">
      <template v-if="props.season === 'spring'">
        <rect x="21.2" y="20.4" width="1.6" height="9.6" />
        <circle cx="22" cy="16.4" r="6.4" />
        <rect x="40.2" y="19.8" width="1.6" height="10.2" />
      </template>
      <template v-else-if="props.season === 'summer'">
        <path d="M10 7.9 17.65 30H2.35Z" />
        <path d="M48 5.3 56.55 30h-17.1Z" />
      </template>
      <template v-else-if="props.season === 'autumn'">
        <rect x="10.2" y="21" width="1.6" height="9" />
        <circle cx="11" cy="17.25" r="6" />
        <rect x="44.2" y="19.8" width="1.6" height="10.2" />
        <circle cx="45" cy="15.55" r="6.8" />
        <rect x="27.2" y="19.8" width="1.6" height="10.2" />
      </template>
      <template v-else>
        <path d="M14 9.2 21.2 30H6.8Z" />
        <path d="M43 10.5 49.75 30h-13.5Z" />
      </template>
    </g>

    <!-- Farbiger Akzent der Jahreszeit -->
    <g :style="{ fill: ACCENT_COLORS[props.season] }">
      <circle
        v-if="props.season === 'spring'"
        cx="41"
        cy="11.3"
        r="8.8"
      />
      <path
        v-else-if="props.season === 'summer'"
        d="M30 10 45 30H15Z"
      />
      <circle
        v-else-if="props.season === 'autumn'"
        cx="28"
        cy="11.3"
        r="8.8"
      />
      <path
        v-else
        d="M29 2.7 38.45 30h-18.9Z"
      />
    </g>
    <path
      v-if="props.season === 'summer'"
      d="M30 17 35 30H25Z"
      class="fill-background opacity-55"
    />
  </svg>
</template>

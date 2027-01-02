<script lang="ts" setup>
import type { ToasterProps } from "vue-sonner"
import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon, XIcon } from "@lucide/vue"
import { cn } from "@/lib/utils"
import { Toaster as Sonner } from "vue-sonner"

const props = defineProps<ToasterProps>()
</script>

<template>
  <Sonner
    :class="cn('toaster group', props.class)"
    :style="{
      '--normal-bg': 'var(--popover)',
      '--normal-text': 'var(--popover-foreground)',
      '--normal-border': 'var(--border)',
      '--border-radius': 'var(--radius)',
    }"
    v-bind="props"
  >
    <template #success-icon>
      <CircleCheckIcon class="size-4" />
    </template>
    <template #info-icon>
      <InfoIcon class="size-4" />
    </template>
    <template #warning-icon>
      <TriangleAlertIcon class="size-4" />
    </template>
    <template #error-icon>
      <OctagonXIcon class="size-4" />
    </template>
    <template #loading-icon>
      <div>
        <Loader2Icon class="size-4 animate-spin" />
      </div>
    </template>
    <template #close-icon>
      <XIcon class="size-4" />
    </template>
  </Sonner>
</template>

<style>
[data-sonner-toast] {
  pointer-events: auto;
}

[data-sonner-toast][data-styled='true'] {
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
}

/* Mit Toaster davor, damit die Regeln unabhängig von der Ladereihenfolge vor denen der Bibliothek gelten */
[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-description] {
  color: var(--muted-foreground);
}

[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-button] {
  height: 36px;
  padding: 0 14px;
  border-radius: calc(var(--radius) * 0.8);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1;
  background-color: var(--secondary);
  color: var(--secondary-foreground);
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 150ms ease, transform 120ms ease;
}

[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-button]:hover {
  background-color: color-mix(in oklch, var(--secondary) 80%, var(--foreground) 6%);
}

[data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-button]:active {
  transform: scale(0.97);
}

@media (min-width: 768px) {
  [data-sonner-toaster] [data-sonner-toast][data-styled='true'] [data-button] {
    height: 32px;
    padding: 0 12px;
  }
}
</style>

<script setup lang="ts">
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'

const props = withDefaults(defineProps<{
  src: string | null
  alt?: string
  title?: string
  meta?: string
  description?: string
}>(), {
  alt: 'Angehängtes Foto',
  title: 'Angehängtes Foto',
  meta: undefined,
  description: undefined,
})

const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent class="max-h-[90svh] gap-3 overflow-hidden sm:max-w-2xl">
      <DialogHeader class="text-left">
        <DialogTitle class="truncate pr-8 text-base">
          {{ props.title }}
        </DialogTitle>
        <DialogDescription :class="props.meta || props.description ? 'text-xs' : 'sr-only'">
          <template v-if="props.meta">
            {{ props.meta }}
          </template>
          <template v-else-if="props.description">
            {{ props.description }}
          </template>
          <template v-else>
            Vergrößerte Vorschau des angehängten Fotos.
          </template>
        </DialogDescription>
      </DialogHeader>

      <div
        v-if="props.src"
        class="flex items-center justify-center overflow-hidden rounded-lg border border-border bg-muted/40"
      >
        <img
          :src="props.src"
          :alt="props.alt"
          class="max-h-[68svh] w-auto max-w-full object-contain"
        >
      </div>

      <p
        v-if="props.meta && props.description"
        class="rounded-md bg-muted/40 px-3 py-2 text-xs leading-5 text-muted-foreground"
      >
        {{ props.description }}
      </p>
    </DialogContent>
  </Dialog>
</template>

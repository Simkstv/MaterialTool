<script setup lang="ts">
import { X } from '@lucide/vue'
import { Button } from '@/components/ui/button'

/** Kopfzeile für bildschirmfüllende Modals auf Mobile: Schließen links, Hauptaktion rechts */
const props = withDefaults(defineProps<{
  title: string
  saveLabel?: string
  loadingLabel?: string
  loading?: boolean
  disabled?: boolean
}>(), {
  saveLabel: 'Speichern',
  loadingLabel: 'Speichert…',
  loading: false,
  disabled: false,
})

const emit = defineEmits<{
  close: []
  save: []
}>()
</script>

<template>
  <header class="flex h-16 shrink-0 items-center justify-between gap-2 bg-background pr-4 pl-3 pt-[max(0.25rem,env(safe-area-inset-top))]">
    <div class="flex min-w-0 items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        class="size-10 shrink-0 rounded-xl"
        aria-label="Schließen"
        :disabled="props.loading"
        @click="emit('close')"
      >
        <X class="size-5" />
      </Button>

      <h2 class="truncate text-lg font-semibold leading-6 text-foreground">
        {{ props.title }}
      </h2>
    </div>

    <Button
      type="button"
      class="h-10 shrink-0 rounded-xl px-4 text-sm font-medium"
      :disabled="props.disabled || props.loading"
      @click="emit('save')"
    >
      {{ props.loading ? props.loadingLabel : props.saveLabel }}
    </Button>
  </header>
</template>

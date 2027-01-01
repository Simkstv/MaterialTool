<script setup lang="ts">
import { Check, X } from '@lucide/vue'
import { Button } from '@/components/ui/button'

const props = defineProps<{
  title: string
}>()

const emit = defineEmits<{
  dismiss: []
}>()
</script>

<template>
  <div role="status" class="flex min-h-15 items-center gap-3 rounded-lg bg-brand-mint py-3 pr-2 pl-3 text-brand-mint-foreground">
    <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-mint-solid text-background" aria-hidden="true">
      <Check class="size-4" />
    </span>
    <p class="min-w-0 flex-1 text-sm font-semibold leading-5">
      {{ props.title }}
    </p>
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      class="-my-2 shrink-0"
      aria-label="Hinweis schließen"
      @click="emit('dismiss')"
    >
      <X class="size-4" />
    </Button>
  </div>
</template>

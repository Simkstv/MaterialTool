<script setup lang="ts">
import { TriangleAlert } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import { Skeleton } from '@/components/ui/skeleton'

/** Lade- und Fehlerzustand der Listen in Drawer und mobiler Seite. */
const props = withDefaults(defineProps<{
  loadingLabel: string
  /** Gesetzt: Fehler statt Ladezustand */
  error?: string
}>(), {
  error: '',
})

const emit = defineEmits<{
  retry: []
}>()
</script>

<template>
  <div v-if="props.error" class="py-12" role="alert">
    <EmptyState
      compact
      title="Das hat nicht geklappt"
      :description="props.error"
      action-label="Erneut versuchen"
      @action="emit('retry')"
    >
      <template #media>
        <span class="flex size-9 items-center justify-center rounded-md bg-secondary" aria-hidden="true">
          <TriangleAlert class="size-[18px]" />
        </span>
      </template>
    </EmptyState>
  </div>

  <div
    v-else
    class="flex flex-col gap-2"
    role="status"
    :aria-label="props.loadingLabel"
  >
    <Skeleton class="h-[18px] w-40" />
    <Skeleton v-for="index in 4" :key="index" class="h-15 w-full rounded-lg" />
  </div>
</template>

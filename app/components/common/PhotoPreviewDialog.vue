<script setup lang="ts">
import AppModal from '@/components/common/AppModal.vue'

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
  <AppModal
    v-model:open="open"
    :title="props.title"
    :description="props.meta || props.description || 'Vergrößerte Vorschau des angehängten Fotos.'"
    :show-footer="false"
    mobile-fullscreen
    size="lg"
    content-class="flex flex-col p-0 md:p-0"
  >
    <img
      v-if="props.src"
      :src="props.src"
      :alt="props.alt"
      class="block max-h-[68svh] w-full flex-1 object-contain"
    >

    <p
      v-if="props.meta && props.description"
      class="border-t border-border px-6 py-3.5 text-sm leading-5 text-muted-foreground md:px-4"
    >
      {{ props.description }}
    </p>
  </AppModal>
</template>

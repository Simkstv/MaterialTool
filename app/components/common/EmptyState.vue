<script setup lang="ts">
import { Button } from '@/components/ui/button'

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  image?: string
  actionLabel?: string
  imageSize?: number
}>(), {
  title: 'Hier ist noch nichts',
  description: 'Aktuell sind keine Einträge vorhanden.',
  imageSize: 160,
})

const emit = defineEmits<{
  action: []
}>()

const { getRandomImage } = useEmptyState()

const randomImage = ref<string>()

onMounted(() => {
  randomImage.value = getRandomImage()
})

const displayImage = computed(() =>
  props.image || randomImage.value
)
</script>

<template>
  <div
    class="flex w-full flex-col items-center
           justify-center gap-6 px-6 py-12 text-center"
  >
    <!-- Illustration -->
    <div
      class="flex items-center justify-center"
      :style="{
        width: `${imageSize}px`,
        height: `${imageSize}px`,
      }"
    >
      <img
        v-if="displayImage"
        :src="displayImage"
        alt=""
        class="size-full object-contain"
      />
    </div>

    <!-- Text -->
    <div class="flex max-w-sm flex-col gap-2">
      <h3 class="text-lg font-semibold">
        {{ title }}
      </h3>

      <p class="text-sm text-muted-foreground">
        {{ description }}
      </p>
    </div>

    <!-- Optional action -->
    <slot name="actions">
      <Button
        v-if="actionLabel"
        @click="emit('action')"
      >
        {{ actionLabel }}
      </Button>
    </slot>
  </div>
</template>
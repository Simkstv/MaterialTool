<script setup lang="ts">
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  title?: string
  description?: string
  image?: string
  actionLabel?: string
  imageSize?: number
  compact?: boolean
}>(), {
  title: 'Hier ist noch nichts',
  description: 'Aktuell sind keine Einträge vorhanden.',
  imageSize: 160,
  compact: false,
})

const emit = defineEmits<{
  action: []
}>()

const { getRandomImage } = useEmptyState()

const randomImage = ref<string>()

onMounted(() => {
  if (!props.compact) {
    randomImage.value = getRandomImage()
  }
})

const displayImage = computed(() =>
  props.image || randomImage.value,
)
</script>

<template>
  <div
    :class="cn(
      'flex w-full flex-col items-center justify-center text-center',
      props.compact ? 'gap-3 p-6' : 'gap-6 px-6 py-12',
    )"
  >
    <!-- Optional custom media (e.g. icon in compact mode) -->
    <slot name="media">
      <div
        v-if="!props.compact"
        class="flex items-center justify-center"
        :style="{
          width: `${props.imageSize}px`,
          height: `${props.imageSize}px`,
        }"
      >
        <img
          v-if="displayImage"
          :src="displayImage"
          alt=""
          loading="lazy"
          decoding="async"
          class="size-full rounded-xl object-cover"
        >
      </div>
    </slot>

    <!-- Text -->
    <div :class="cn('flex max-w-sm flex-col', props.compact ? 'gap-1' : 'gap-2')">
      <h3 :class="cn('font-semibold', props.compact ? 'text-sm' : 'text-lg')">
        {{ props.title }}
      </h3>

      <p class="text-sm text-muted-foreground">
        {{ props.description }}
      </p>
    </div>

    <!-- Optional action -->
    <slot name="actions">
      <Button
        v-if="props.actionLabel"
        @click="emit('action')"
      >
        {{ props.actionLabel }}
      </Button>
    </slot>
  </div>
</template>

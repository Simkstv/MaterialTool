<script setup lang="ts">
import { ref, watch } from 'vue'
import { X } from '@lucide/vue'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'

const props = withDefaults(defineProps<{
  name: string
  avatar?: string
  initials?: string
  avatarClass?: string
  variant?: 'secondary' | 'outline'
  bordered?: boolean
  removable?: boolean
  size?: 'sm' | 'md'
}>(), {
  variant: 'secondary',
  bordered: false,
  removable: false,
  size: 'md',
})

const emit = defineEmits<{
  remove: []
}>()

const avatarLoadError = ref(false)

watch(
  () => props.avatar,
  () => {
    avatarLoadError.value = false
  },
)
</script>

<template>
  <span
    :class="cn(
      'inline-flex shrink-0 items-center rounded-full font-medium text-foreground',
      props.variant === 'outline'
        ? 'border border-border bg-background'
        : 'bg-secondary',
      props.size === 'md' ? 'h-8 gap-1.5 pl-1 pr-2.5 text-sm' : 'h-6 gap-1 pl-0.5 pr-2 text-xs',
      props.variant !== 'outline' && props.bordered && 'border border-border',
      props.removable && (props.size === 'md' ? 'pr-1' : 'pr-0.5'),
    )"
  >
    <Avatar
      :class="cn(
        'shrink-0 border-0',
        props.size === 'md' ? 'size-6' : 'size-5',
      )"
    >
      <img
        v-if="props.avatar && !avatarLoadError"
        :src="props.avatar"
        :alt="props.name"
        class="aspect-square size-full object-cover"
        @error="avatarLoadError = true"
      >
      <AvatarFallback
        v-else
        :class="cn('text-[10px] font-semibold border-0', props.avatarClass)"
      >
        {{ props.initials ?? props.name.slice(0, 2).toUpperCase() }}
      </AvatarFallback>
    </Avatar>

    <span class="truncate">{{ props.name }}</span>

    <button
      v-if="props.removable"
      type="button"
      :aria-label="`${props.name} entfernen`"
      :class="cn(
        'inline-flex shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
        props.variant === 'outline' ? 'hover:bg-secondary' : 'hover:bg-foreground/10',
        props.size === 'md' ? 'size-6' : 'size-5',
      )"
      @click.stop="emit('remove')"
    >
      <X class="size-3" />
    </button>
  </span>
</template>

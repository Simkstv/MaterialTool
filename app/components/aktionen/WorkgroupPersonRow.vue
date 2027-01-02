<script setup lang="ts">
import { Check } from '@lucide/vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import type { PersonOption } from '@/components/aktionen/planerConfig'
import { cn } from '@/lib/utils'

/** Person in einem AK. Mit `selected` ist die ganze Zeile zum Auswählen da, sonst sitzt rechts der Slot. */
const props = withDefaults(defineProps<{
  person: PersonOption
  variant: InboxVariant
  description?: string
  selected?: boolean
}>(), {
  description: undefined,
  selected: undefined,
})

const emit = defineEmits<{
  toggle: []
}>()
</script>

<template>
  <component
    :is="props.selected === undefined ? 'div' : 'button'"
    :type="props.selected === undefined ? undefined : 'button'"
    :aria-pressed="props.selected"
    :class="cn(
      'flex min-h-15 w-full items-center gap-3 p-3 text-left transition-colors duration-150',
      props.variant === 'mobile' && 'rounded-[4px] bg-secondary',
      props.selected !== undefined && 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
      props.selected !== undefined && (props.variant === 'mobile' ? 'active:bg-secondary/70' : 'hover:bg-muted/50'),
    )"
    @click="props.selected === undefined ? undefined : emit('toggle')"
  >
    <Avatar class="size-9 shrink-0 border-0">
      <AvatarImage :src="props.person.avatar" alt="" />
      <AvatarFallback :class="props.person.avatarClass">
        {{ props.person.initials }}
      </AvatarFallback>
    </Avatar>
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium leading-5 text-foreground">{{ props.person.name }}</span>
      <span v-if="props.description" class="truncate text-xs leading-4 text-muted-foreground">{{ props.description }}</span>
    </span>
    <span
      v-if="props.selected !== undefined"
      :class="cn(
        'flex size-6 shrink-0 items-center justify-center rounded-full border',
        props.selected ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground/60',
      )"
      aria-hidden="true"
    >
      <Check v-if="props.selected" class="size-3.5" />
    </span>
    <slot v-else />
  </component>
</template>

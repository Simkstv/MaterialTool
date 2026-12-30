<script setup lang="ts">
import { computed } from 'vue'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { memberToPersonOption } from '@/composables/useActionWorkgroups'
import type { ActionOrganizationMemberApiDto } from '@/lib/actionsApiModel'

const props = defineProps<{
  member: ActionOrganizationMemberApiDto
  suffix?: string
}>()

const person = computed(() => memberToPersonOption(props.member))
</script>

<template>
  <li class="flex min-h-13 items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-muted/50">
    <Avatar class="size-9 shrink-0 border-0">
      <AvatarImage :src="person.avatar" alt="" />
      <AvatarFallback :class="person.avatarClass">
        {{ person.initials }}
      </AvatarFallback>
    </Avatar>
    <div class="flex min-w-0 flex-1 flex-col">
      <span class="truncate text-sm font-medium text-foreground">
        {{ person.name }}<span v-if="suffix" class="text-muted-foreground"> ({{ suffix }})</span>
      </span>
      <span class="truncate text-xs text-muted-foreground">{{ member.email }}</span>
    </div>
    <div class="shrink-0">
      <slot />
    </div>
  </li>
</template>

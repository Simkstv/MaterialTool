<script setup lang="ts">
import { computed } from 'vue'
import { Building2 } from '@lucide/vue'
import { getOrganizationLogo } from '@/lib/commonVariables'

const props = defineProps<{
  name?: string
  logoKey?: string | null
  /** Nennt Screenreadern die Bedeutung, wenn der Name für die ausgewählte Organisation steht. */
  selected?: boolean
}>()
const logo = computed(() => getOrganizationLogo(props.logoKey))
</script>

<template>
  <span class="flex min-w-0 items-center gap-2 text-sm leading-5">
    <span class="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border/40 bg-background">
      <img v-if="logo" :src="logo" alt="" class="size-full object-cover">
      <Building2 v-else class="size-4 text-muted-foreground" aria-hidden="true" />
    </span>
    <span class="truncate font-medium text-foreground">
      <span v-if="selected" class="sr-only">Ausgewählte Organisation: </span>{{ name ?? 'Keine Organisation ausgewählt' }}
    </span>
  </span>
</template>

<script setup lang="ts">
import icon from '~/assets/img/logo/vatiplani-icon.svg?url'
import logoLight from '~/assets/img/logo/vatiplani-logo-light.svg?url'
import logoDark from '~/assets/img/logo/vatiplani-logo-dark.svg?url'
import { programData } from '@/lib/commonVariables'

const props = withDefaults(defineProps<{
  name: string
  appearance?: 'auto' | 'on-dark'
  collapseInSidebar?: boolean
}>(), {
  appearance: 'auto',
  collapseInSidebar: false,
})

const isDefaultName = computed(() => props.name === programData.programName)
</script>

<template>
  <div class="flex min-w-0 items-center justify-center">
    <img
      v-if="props.collapseInSidebar"
      :src="icon"
      :alt="props.name"
      class="hidden size-8 shrink-0 group-data-[collapsible=icon]:block"
    />
    <div
      class="flex min-w-0 items-center gap-2"
      :class="{ 'group-data-[collapsible=icon]:hidden': props.collapseInSidebar }"
    >
      <template v-if="isDefaultName">
        <img
          v-if="props.appearance === 'auto'"
          :src="logoLight"
          :alt="props.name"
          class="h-8 w-auto max-w-full object-contain dark:hidden"
        />
        <img
          :src="logoDark"
          :alt="props.name"
          class="h-8 w-auto max-w-full object-contain"
          :class="{ 'hidden dark:block': props.appearance === 'auto' }"
        />
      </template>
      <template v-else>
        <img :src="icon" alt="" class="size-8 shrink-0" />
        <span
          class="truncate text-sm font-medium"
          :class="props.appearance === 'on-dark' ? 'text-white' : 'text-foreground'"
        >{{ props.name }}</span>
      </template>
    </div>
  </div>
</template>

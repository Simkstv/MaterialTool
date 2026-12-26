<script setup lang="ts">
import type { HTMLAttributes } from "vue"
import { cn } from "cn"
import { Textarea } from '@/components/ui/textarea'

const props = defineProps<{
  class?: HTMLAttributes["class"]
}>()
</script>

<template>
  <Textarea
    data-slot="input-group-control"
    :class="cn(
      'flex-1 resize-none rounded-none border-0 bg-transparent py-3 shadow-none focus-visible:border-0 focus-visible:ring-0 md:rounded-none md:border-0 md:focus-visible:border-0 md:focus-visible:ring-0 dark:bg-transparent',
      props.class,
    )"
  />
</template>

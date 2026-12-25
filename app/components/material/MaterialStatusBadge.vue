<script setup lang="ts">
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { statusStyles, type MaterialStatus } from './materialConfig'

const props = defineProps<{
  status: MaterialStatus
}>()
</script>

<template>
  <Badge
    :class="cn(
      'border-transparent',
      statusStyles[props.status].badge,
    )"
  >
    <span
      :class="cn(
        'size-2.5 shrink-0 rounded-full md:size-2',
        statusStyles[props.status].dot,
      )"
    />
    {{ props.status }}
  </Badge>
</template>

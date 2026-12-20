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
      'h-5.5 gap-1 border-transparent',
      statusStyles[props.status].badge,
    )"
  >
    <span
      :class="cn(
        'size-2 shrink-0 rounded-full',
        statusStyles[props.status].dot,
      )"
    />
    {{ props.status }}
  </Badge>
</template>

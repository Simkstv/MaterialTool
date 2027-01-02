<script setup lang="ts">
import { computed } from 'vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import ProgressRing from '@/components/inbox/ProgressRing.vue'
import ScannerActionIcon from '@/components/scanner/ScannerActionIcon.vue'
import { openItemsText, type LiveScannerAction } from '@/lib/scannerDamagesModel'

const props = defineProps<{
  action: LiveScannerAction
}>()

const emit = defineEmits<{
  click: []
}>()

const total = computed(() => props.action.total ?? 0)
const returned = computed(() => props.action.returned ?? 0)
</script>

<template>
  <MobileListWrapper>
    <MobileListItem
      :label="props.action.title"
      :description="openItemsText(props.action)"
      :interactive="returned < total"
      @click="emit('click')"
    >
      <template #leading>
        <ScannerActionIcon :icon="props.action.icon" :color="props.action.color" />
      </template>
      <template #trailing>
        <span class="text-sm font-medium leading-5 tabular-nums text-foreground">{{ returned }}/{{ total }}</span>
        <ProgressRing size="sm" :current="returned" :total="total" />
      </template>
    </MobileListItem>
  </MobileListWrapper>
</template>

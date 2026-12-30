<script setup lang="ts">
import { computed } from 'vue'
import LegalInlineText from '@/components/legal/LegalInlineText.vue'
import { parseLegalMarkup } from '@/lib/legalMarkup'
import type { ProgramData } from '@/services/platformContentApi'

const props = defineProps<{
  source: string
  programData: ProgramData
}>()

const blocks = computed(() => parseLegalMarkup(props.source, props.programData))
</script>

<template>
  <div class="flex flex-col gap-3 text-sm leading-relaxed wrap-anywhere">
    <template v-for="(block, index) in blocks" :key="index">
      <h2 v-if="block.type === 'heading'" class="mt-5 text-lg font-semibold first:mt-0">
        <LegalInlineText :content="block.content" />
      </h2>
      <ul v-else-if="block.type === 'list'" class="list-disc space-y-1 pl-6">
        <li v-for="(item, itemIndex) in block.items" :key="itemIndex">
          <LegalInlineText :content="item" />
        </li>
      </ul>
      <p v-else :class="block.type === 'notice' && 'rounded-lg border bg-muted p-3'">
        <LegalInlineText :content="block.content" />
      </p>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { cn } from '@/lib/utils'
import {
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export interface DataTableColumn {
  key: string
  label: string
  colClass?: HTMLAttributes['class']
  headerClass?: HTMLAttributes['class']
}

const props = withDefaults(
  defineProps<{
    columns: DataTableColumn[]
    empty?: boolean
    tableClass?: HTMLAttributes['class']
    class?: HTMLAttributes['class']
  }>(),
  {
    empty: false,
    tableClass: '',
    class: '',
  },
)

const headerScrollRef = ref<HTMLElement | null>(null)
const bodyScrollRef = ref<HTMLElement | null>(null)
const scrollbarWidth = ref(0)

let resizeObserver: ResizeObserver | null = null
let mutationObserver: MutationObserver | null = null

function syncMeasurements() {
  const body = bodyScrollRef.value
  if (!body) return

  scrollbarWidth.value = Math.max(0, body.offsetWidth - body.clientWidth)
}

function handleBodyScroll() {
  const body = bodyScrollRef.value
  const header = headerScrollRef.value
  if (!body || !header) return

  header.scrollLeft = body.scrollLeft
}

onMounted(async () => {
  await nextTick()
  syncMeasurements()

  const body = bodyScrollRef.value
  if (!body) return

  resizeObserver = new ResizeObserver(syncMeasurements)
  resizeObserver.observe(body)

  mutationObserver = new MutationObserver(syncMeasurements)
  mutationObserver.observe(body, { childList: true, subtree: true })
})

onBeforeUnmount(() => {
  resizeObserver?.disconnect()
  mutationObserver?.disconnect()
})
</script>

<template>
  <div
    :class="cn(
      'flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background',
      props.class,
    )"
  >
    <!-- Fixed Table Header (scrollbar starts below this) -->
    <div
      class="shrink-0 border-b border-border bg-background"
      :style="{ paddingRight: `${scrollbarWidth}px` }"
    >
      <div
        ref="headerScrollRef"
        class="overflow-hidden"
      >
        <table
          data-slot="table"
          :class="cn('w-full table-fixed border-separate border-spacing-0 caption-bottom text-sm', props.tableClass)"
        >
          <colgroup>
            <col
              v-for="column in props.columns"
              :key="column.key"
              :class="column.colClass"
            >
          </colgroup>

          <slot name="header">
            <TableHeader class="static [&_tr]:border-b-0">
              <TableRow class="h-10 hover:bg-transparent">
                <TableHead
                  v-for="column in props.columns"
                  :key="column.key"
                  :class="cn('shadow-none', column.headerClass)"
                >
                  {{ column.label }}
                </TableHead>
              </TableRow>
            </TableHeader>
          </slot>
        </table>
      </div>
    </div>

    <!-- Scrollable Table Body -->
    <div
      ref="bodyScrollRef"
      data-slot="table-container"
      :class="cn(
        'min-h-0 flex-1 overflow-auto',
        props.empty && $slots.empty && 'flex flex-col',
      )"
      @scroll="handleBodyScroll"
    >
      <slot
        v-if="props.empty && $slots.empty"
        name="empty"
      />

      <table
        v-else
        data-slot="table"
        :class="cn('w-full table-fixed border-separate border-spacing-0 caption-bottom text-sm', props.tableClass)"
      >
        <colgroup>
          <col
            v-for="column in props.columns"
            :key="column.key"
            :class="column.colClass"
          >
        </colgroup>

        <slot />
      </table>
    </div>
  </div>
</template>

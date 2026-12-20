<script setup lang="ts">
import type { HTMLAttributes } from 'vue'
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
</script>

<template>
  <div
    :class="cn(
      'flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border bg-background',
      props.class,
    )"
  >
    <template v-if="props.empty && $slots.empty">
      <div class="shrink-0 overflow-hidden border-b border-border bg-background">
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

      <div
        data-slot="table-container"
        class="flex min-h-0 flex-1 flex-col overflow-auto"
      >
        <slot name="empty" />
      </div>
    </template>

    <!-- Single Scroll Container with sticky Table Header -->
    <div
      v-else
      data-slot="table-container"
      class="min-h-0 flex-1 overflow-auto"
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
          <TableHeader class="[&_tr]:border-b-0">
            <TableRow class="h-10 hover:bg-transparent">
              <TableHead
                v-for="column in props.columns"
                :key="column.key"
                :class="column.headerClass"
              >
                {{ column.label }}
              </TableHead>
            </TableRow>
          </TableHeader>
        </slot>

        <slot />
      </table>
    </div>
  </div>
</template>

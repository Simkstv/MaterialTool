<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight } from '@lucide/vue'

import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

const currentPage = defineModel<number>('currentPage', { required: true })
const pageSize = defineModel<string>('pageSize', { required: true })

const props = withDefaults(defineProps<{
  totalItems: number
  pageSizeOptions?: number[]
  itemLabel?: string
}>(), {
  pageSizeOptions: () => [10, 20, 30, 50, 100],
  itemLabel: 'Items',
})

const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.totalItems / Number(pageSize.value))),
)

const visiblePages = computed<(number | string)[]>(() => {
  const total = totalPages.value
  const page = currentPage.value

  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  if (page <= 3) {
    return [1, 2, 3, '...', total]
  }

  if (page >= total - 2) {
    return [1, '...', total - 2, total - 1, total]
  }

  return [1, 'left', page, 'right', total]
})

function changePage(page: number) {
  currentPage.value = Math.min(
    totalPages.value,
    Math.max(1, page),
  )
}
</script>

<template>
  <div class="flex shrink-0 flex-wrap items-center justify-between gap-4">
    <!-- Page navigation -->
    <div class="flex items-center gap-0.5">
      <Button
        variant="ghost"
        size="icon"
        aria-label="Vorherige Seite"
        :disabled="currentPage === 1"
        @click="changePage(currentPage - 1)"
      >
        <ChevronLeft class="size-4" />
      </Button>

      <div class="flex h-9 items-center rounded-lg bg-secondary p-1">
        <template
          v-for="page in visiblePages"
          :key="page"
        >
          <Button
            v-if="typeof page === 'number'"
            variant="ghost"
            size="icon"
            class="size-7 font-medium"
            :class="currentPage === page
              ? 'bg-background text-foreground hover:bg-background'
              : 'text-muted-foreground'"
            :aria-current="currentPage === page ? 'page' : undefined"
            @click="changePage(page)"
          >
            {{ page }}
          </Button>

          <span
            v-else
            class="flex size-7 items-center justify-center text-sm text-muted-foreground"
          >
            ...
          </span>
        </template>
      </div>

      <Button
        variant="ghost"
        size="icon"
        aria-label="Nächste Seite"
        :disabled="currentPage === totalPages"
        @click="changePage(currentPage + 1)"
      >
        <ChevronRight class="size-4" />
      </Button>
    </div>

    <!-- Items per page -->
    <div class="flex items-center gap-2 text-sm text-muted-foreground">
      <span>Pro Seite</span>

      <Select v-model="pageSize">
        <SelectTrigger
          class="w-auto min-w-15 text-foreground"
          aria-label="Einträge pro Seite"
        >
          <SelectValue />
        </SelectTrigger>

        <SelectContent>
          <SelectItem
            v-for="size in props.pageSizeOptions"
            :key="size"
            :value="String(size)"
          >
            {{ size }}
          </SelectItem>
        </SelectContent>
      </Select>

      <span>von {{ props.totalItems }} {{ props.itemLabel }}</span>
    </div>
  </div>
</template>

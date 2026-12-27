<script setup lang="ts">
import { computed } from 'vue'
import { ChevronLeft, ChevronRight, MoreHorizontal } from '@lucide/vue'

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
  itemLabelSingular?: string
  itemLabelDative?: string
}>(), {
  pageSizeOptions: () => [10, 20, 30, 50, 100],
  itemLabel: 'Einträge',
  itemLabelSingular: 'Eintrag',
  itemLabelDative: 'Einträgen',
})

const numericPageSize = computed(() => Math.max(1, Number(pageSize.value) || 1))

const minPageSize = computed(() =>
  props.pageSizeOptions.length ? Math.min(...props.pageSizeOptions) : numericPageSize.value,
)

const totalPages = computed(() =>
  Math.max(1, Math.ceil(props.totalItems / numericPageSize.value)),
)

const showPagination = computed(() => totalPages.value > 1)
const showPageSizeSelect = computed(() => props.totalItems > minPageSize.value)

const rangeStart = computed(() =>
  props.totalItems === 0 ? 0 : (currentPage.value - 1) * numericPageSize.value + 1,
)

const rangeEnd = computed(() =>
  Math.min(props.totalItems, currentPage.value * numericPageSize.value),
)

const summaryText = computed(() => {
  if (!showPagination.value) {
    const unit = props.totalItems === 1 ? props.itemLabelSingular : props.itemLabel
    return `${props.totalItems} ${unit}`
  }
  const dativeUnit = props.itemLabelDative ?? props.itemLabel
  return `${rangeStart.value}–${rangeEnd.value} von ${props.totalItems} ${dativeUnit}`
})

type PageToken = number | 'ellipsis-start' | 'ellipsis-end'

const visiblePages = computed<PageToken[]>(() => {
  const total = totalPages.value
  const page = currentPage.value

  if (total <= 5) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  if (page <= 3) {
    return [1, 2, 3, 'ellipsis-end', total]
  }

  if (page >= total - 2) {
    return [1, 'ellipsis-start', total - 2, total - 1, total]
  }

  return [1, 'ellipsis-start', page, 'ellipsis-end', total]
})

function changePage(page: number) {
  currentPage.value = Math.min(
    totalPages.value,
    Math.max(1, page),
  )
}
</script>

<template>
  <div
    v-if="props.totalItems > 0"
    class="flex shrink-0 flex-wrap items-center justify-between gap-3 pt-1"
  >
    <!-- Result summary -->
    <p class="text-sm text-muted-foreground tabular-nums">
      {{ summaryText }}
    </p>

    <!-- Controls -->
    <div
      v-if="showPageSizeSelect || showPagination"
      class="flex flex-wrap items-center gap-4"
    >
      <!-- Items per page -->
      <div
        v-if="showPageSizeSelect"
        class="flex items-center gap-2 text-sm text-muted-foreground"
      >
        <span class="whitespace-nowrap">Pro Seite</span>

        <Select v-model="pageSize">
          <SelectTrigger
            size="sm"
            class="min-w-16 text-foreground tabular-nums"
            aria-label="Einträge pro Seite"
          >
            <SelectValue />
          </SelectTrigger>

          <SelectContent>
            <SelectItem
              v-for="size in props.pageSizeOptions"
              :key="size"
              :value="String(size)"
              class="tabular-nums"
            >
              {{ size }}
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      <!-- Page navigation -->
      <nav
        v-if="showPagination"
        aria-label="Seitennavigation"
        class="flex items-center gap-1"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Vorherige Seite"
          :disabled="currentPage === 1"
          @click="changePage(currentPage - 1)"
        >
          <ChevronLeft />
        </Button>

        <!-- Compact mobile indicator -->
        <span class="px-2 text-sm font-medium text-foreground tabular-nums sm:hidden">
          {{ currentPage }} / {{ totalPages }}
        </span>

        <!-- Desktop page buttons -->
        <div class="hidden items-center gap-1 sm:flex">
          <template
            v-for="token in visiblePages"
            :key="token"
          >
            <Button
              v-if="typeof token === 'number'"
              :variant="currentPage === token ? 'secondary' : 'ghost'"
              size="icon-sm"
              class="tabular-nums"
              :aria-label="`Seite ${token}`"
              :aria-current="currentPage === token ? 'page' : undefined"
              @click="changePage(token)"
            >
              {{ token }}
            </Button>

            <span
              v-else
              aria-hidden="true"
              class="flex size-8 items-center justify-center text-muted-foreground"
            >
              <MoreHorizontal class="size-4" />
            </span>
          </template>
        </div>

        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Nächste Seite"
          :disabled="currentPage === totalPages"
          @click="changePage(currentPage + 1)"
        >
          <ChevronRight />
        </Button>
      </nav>
    </div>
  </div>
</template>

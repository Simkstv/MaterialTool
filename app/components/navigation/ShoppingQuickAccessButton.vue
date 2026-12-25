<script setup lang="ts">
import { computed, ref } from 'vue'
import { CalendarRange, ChevronRight, ShoppingCart } from '@lucide/vue'
import { useActiveShoppingAccess } from '@/composables/useActiveShoppingAccess'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'

const {
  activeShoppingActions,
  hasActiveShoppingActions,
  totalOpenListsCount,
} = useActiveShoppingAccess()

const pickerOpen = ref(false)

const singleAction = computed(() =>
  activeShoppingActions.value.length === 1
    ? activeShoppingActions.value[0]
    : null,
)

const buttonAriaLabel = computed(() => {
  if (singleAction.value) {
    return `Zur Einkaufsliste für ${singleAction.value.title}`
  }
  return `Einkaufsliste öffnen (${activeShoppingActions.value.length} aktive Aktionen)`
})
</script>

<template>
  <template v-if="hasActiveShoppingActions">
    <!-- 1 aktive Aktion: direkter 1-Tap-Einstieg in die Einkaufsliste -->
    <Button
      v-if="singleAction"
      as-child
      variant="default"
      size="lg"
      roundness="rounded"
      class="fixed right-5 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+4.5rem)] z-30 shadow-lg md:hidden"
    >
      <NuxtLink
        :to="singleAction.url"
        :aria-label="buttonAriaLabel"
      >
        <ShoppingCart class="size-4" />
        <span>Einkaufen</span>
        <Badge
          v-if="singleAction.openListsCount > 0"
          variant="secondary"
          size="sm"
          class="tabular-nums"
        >
          {{ singleAction.openListsCount }}
        </Badge>
      </NuxtLink>
    </Button>

    <!-- Mehrere parallele Aktionen: Auswahl-Sheet öffnen -->
    <Button
      v-else
      type="button"
      variant="default"
      size="lg"
      roundness="rounded"
      :aria-label="buttonAriaLabel"
      class="fixed right-5 bottom-[calc(max(1.25rem,env(safe-area-inset-bottom))+4.5rem)] z-30 shadow-lg md:hidden"
      @click="pickerOpen = true"
    >
      <ShoppingCart class="size-4" />
      <span>Einkaufen</span>
      <Badge
        v-if="totalOpenListsCount > 0"
        variant="secondary"
        size="sm"
        class="tabular-nums"
      >
        {{ totalOpenListsCount }}
      </Badge>
    </Button>

    <Sheet
      v-if="!singleAction"
      v-model:open="pickerOpen"
    >
      <SheetContent
        side="bottom"
        class="rounded-t-2xl pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        <SheetHeader class="text-left">
          <SheetTitle>Für welche Aktion einkaufen?</SheetTitle>
          <SheetDescription>
            Aktuell sind mehrere Aktionen in deinem Einkaufszeitraum aktiv.
          </SheetDescription>
        </SheetHeader>

        <div class="mt-4 flex flex-col gap-2 px-4">
          <NuxtLink
            v-for="action in activeShoppingActions"
            :key="action.id"
            :to="action.url"
            class="flex items-center justify-between gap-3 rounded-xl border border-border/10 bg-muted/60 p-3.5 text-left transition-colors hover:bg-muted active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            @click="pickerOpen = false"
          >
            <div class="min-w-0 flex-1">
              <div class="truncate text-sm font-semibold text-foreground">
                {{ action.title }}
              </div>
              <div class="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                <CalendarRange class="size-3.5 shrink-0" />
                <span class="truncate">{{ action.dateLabel }}</span>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <Badge
                v-if="action.openListsCount > 0"
                variant="secondary"
                class="tabular-nums"
              >
                {{ action.openListsCount }} {{ action.openListsCount === 1 ? 'Liste' : 'Listen' }}
              </Badge>
              <ChevronRight class="size-4 text-muted-foreground" />
            </div>
          </NuxtLink>
        </div>
      </SheetContent>
    </Sheet>
  </template>
</template>

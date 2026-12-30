<script setup lang="ts">
import { computed } from 'vue'
import { Tent } from '@lucide/vue'
import ActionCard from '@/components/aktionen/ActionCard.vue'
import { Badge } from '@/components/ui/badge'
import { type ActionItem } from '@/lib/actionsData'
import { cn } from '@/lib/utils'

const props = defineProps<{
  actions: ActionItem[]
}>()

const emit = defineEmits<{
  open: []
}>()

const previewCards = computed(() => {
  return [...props.actions]
    .sort((a, b) => b.startDate.localeCompare(a.startDate))
    .slice(0, 4)
})

// Match Figma node 1198:33705 fan geometry (index 0 = front card, index 3 = back-most card)
const deckTransforms = [
  'translate-x-0 translate-y-0 rotate-[1deg] z-40 group-hover/stack:rotate-[0deg] group-hover/stack:-translate-y-1.5',
  'translate-x-5 -translate-y-1.5 rotate-[-5deg] z-30 group-hover/stack:translate-x-8 group-hover/stack:rotate-[-8deg]',
  '-translate-x-3.5 translate-y-2 rotate-[5.5deg] z-20 group-hover/stack:-translate-x-7 group-hover/stack:rotate-[9deg]',
  '-translate-x-7 translate-y-3.5 rotate-[10.5deg] z-10 group-hover/stack:-translate-x-11 group-hover/stack:rotate-[14deg]',
]
</script>

<template>
  <!-- Has past actions: whole card opens PastActionsSwiperModal, real scaled ActionCards in Figma 1198:33705 fan -->
  <button
    v-if="props.actions.length > 0"
    type="button"
    class="group/stack flex h-full min-h-[280px] w-full cursor-pointer flex-col items-center justify-center gap-9 rounded-xl border border-border bg-background p-6 text-center transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label="Vergangene Aktionen öffnen"
    @click="emit('open')"
  >
    <!-- Prominent fanned deck using REAL scaled ActionCard components -->
    <div
      class="relative h-[160px] w-[278px] shrink-0"
      aria-hidden="true"
    >
      <div
        v-for="(card, idx) in [...previewCards].reverse()"
        :key="card.id"
        :class="cn(
          'pointer-events-none absolute left-[38px] top-[19px] h-[120px] w-[202px] origin-center transition-transform duration-300 ease-out motion-reduce:transition-none',
          deckTransforms[previewCards.length - 1 - idx],
          idx === previewCards.length - 1 ? 'drop-shadow-[0_10px_20px_rgb(0_0_0/14%)]' : 'drop-shadow-[0_4px_10px_rgb(0_0_0/10%)]',
        )"
      >
        <div class="h-[236px] w-[396px] origin-top-left scale-[0.51] text-left">
          <ActionCard
            :action="card"
            :interactive="false"
            :enable-tilt="false"
            :disable-transition="true"
            :sheen-strength="0"
            class="h-full w-full"
          />
        </div>
      </div>
    </div>

    <!-- Centered title + count badge + calm copy (no button) -->
    <div class="flex flex-col items-center gap-2">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-medium leading-5 text-foreground">
          Vergangene Aktionen
        </h2>
        <Badge variant="secondary" size="sm" class="tabular-nums">
          {{ props.actions.length }}
        </Badge>
      </div>

      <p class="max-w-[260px] text-[12.5px] leading-[18px] text-muted-foreground">
        Alle Aktionen, bei denen du dabei warst — zum Durchblättern und Erinnern.
      </p>
    </div>
  </button>

  <!-- Empty state: 0 past actions -->
  <div
    v-else
    class="flex h-full min-h-[280px] w-full flex-col items-center justify-center gap-9 rounded-xl border border-border bg-background p-6 text-center"
  >
    <div
      class="relative h-[160px] w-[278px] shrink-0"
      aria-hidden="true"
    >
      <div class="absolute left-[22px] top-[25px] h-[120px] w-[202px] rotate-[10deg] rounded-xl border border-dashed border-border bg-background opacity-50" />
      <div class="absolute left-[52px] top-[19px] h-[120px] w-[202px] -rotate-[4.5deg] rounded-xl border border-dashed border-border bg-background opacity-70" />
      <div class="absolute left-[38px] top-[19px] flex h-[120px] w-[202px] rotate-[1deg] items-center justify-center rounded-xl border border-dashed border-border bg-background">
        <Tent class="size-6 text-muted-foreground/60" />
      </div>
    </div>

    <div class="flex flex-col items-center gap-2">
      <div class="flex items-center gap-2">
        <h2 class="text-sm font-medium leading-5 text-foreground">
          Vergangene Aktionen
        </h2>
        <Badge variant="secondary" size="sm" class="tabular-nums">
          0
        </Badge>
      </div>

      <p class="max-w-[260px] text-[12.5px] leading-[18px] text-muted-foreground">
        Sobald deine erste Aktion vorbei ist, wird sie hier automatisch gesammelt.
      </p>
    </div>
  </div>
</template>

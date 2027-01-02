<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { Bell, CookingPot, ListTodo, Package, ShieldAlert, Tent, TriangleAlert } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import InboxListItem, { type InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import { formatNewsTime, type NewsItem, type NewsKind, type NewsState } from '@/lib/news'
import { cn } from '@/lib/utils'

const props = defineProps<{
  state: NewsState
  variant: InboxVariant
}>()

const emit = defineEmits<{
  retry: []
  /** Ein Eintrag mit Ziel wurde angeklickt */
  navigate: []
}>()

const kindIcons: Record<NewsKind, Component> = {
  recipe: CookingPot,
  material: Package,
  action: Tent,
  damage: TriangleAlert,
  task: ListTodo,
  access: ShieldAlert,
}

const groups = computed(() => [
  { title: 'Neu seit deinem letzten Besuch', items: props.state.newItems, highlighted: true },
  { title: 'Früher', items: props.state.earlierItems, highlighted: false },
].filter(group => group.items.length > 0))

const headline = (item: NewsItem) => `${item.actor} ${item.text}`.trim()

/** Mobil steht die Zeit in der zweiten Zeile, auf dem Desktop am rechten Rand */
function details(item: NewsItem) {
  const time = formatNewsTime(item.createdAt)
  return props.variant === 'mobile'
    ? { description: [item.subject, time].filter(Boolean).join(' · ') }
    : { description: item.subject, value: time }
}
</script>

<template>
  <InboxStatus
    v-if="props.state.status !== 'ready'"
    loading-label="Neuigkeiten werden geladen"
    :error="props.state.error"
    @retry="emit('retry')"
  />

  <div v-else-if="groups.length === 0" class="py-12">
    <EmptyState
      compact
      title="Noch keine Neuigkeiten"
      description="Hier siehst du, was andere in deinem Stamm ändern."
    >
      <template #media>
        <span class="flex size-9 items-center justify-center rounded-md bg-secondary" aria-hidden="true">
          <Bell class="size-[18px]" />
        </span>
      </template>
    </EmptyState>
  </div>

  <div v-else class="flex flex-col gap-6">
    <InboxGroup
      v-for="group in groups"
      :key="group.title"
      :variant="props.variant"
      :title="group.title"
      :highlighted="group.highlighted"
    >
      <InboxListItem
        v-for="item in group.items"
        :key="item.id"
        :variant="props.variant"
        :label="headline(item)"
        v-bind="details(item)"
        :to="item.link ?? undefined"
        @navigate="emit('navigate')"
      >
        <template #leading>
          <span
            :class="cn(
              'flex size-9 shrink-0 items-center justify-center rounded-md',
              props.variant === 'mobile' ? 'bg-background' : 'bg-secondary',
            )"
            aria-hidden="true"
          >
            <component :is="kindIcons[item.kind]" class="size-[18px]" />
          </span>
        </template>
      </InboxListItem>
    </InboxGroup>
  </div>
</template>

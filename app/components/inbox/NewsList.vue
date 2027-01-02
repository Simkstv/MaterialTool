<script setup lang="ts">
import { computed, ref } from 'vue'
import type { Component } from 'vue'
import {
  Archive, Bell, CalendarDays, CookingPot, ListTodo, Package, ShieldAlert, ShoppingCart, Tent, Trash2, TriangleAlert, UserPlus,
  Users,
} from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import SwipeToDismiss from '@/components/common/SwipeToDismiss.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import type { InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import NewsRow from '@/components/inbox/NewsRow.vue'
import { Button } from '@/components/ui/button'
import { groupNews, type NewsBundle, type NewsItem, type NewsKind, type NewsState } from '@/lib/news'
import { cn } from '@/lib/utils'

const props = defineProps<{
  state: NewsState
  variant: InboxVariant
}>()

const emit = defineEmits<{
  retry: []
  /** Ein Eintrag mit Ziel wurde angeklickt */
  navigate: []
  dismiss: [sourceIds: string[], message?: string]
}>()

const kindIcons: Record<NewsKind, Component> = {
  task: ListTodo,
  membership: UserPlus,
  schedule: CalendarDays,
  archive: Archive,
  damage: TriangleAlert,
  material: Package,
  team: Users,
  action: Tent,
  recipe: CookingPot,
  shopping: ShoppingCart,
  access: ShieldAlert,
}

const isMobile = computed(() => props.variant === 'mobile')
const groups = computed(() => groupNews(props.state.items))
const openBundles = ref(new Set<string>())

const headline = (item: NewsItem) => `${item.actor} ${item.text}`.trim()
const sourceIds = (items: NewsItem[]) => items.flatMap(item => item.sourceIds)

function tone(item: NewsItem) {
  if (item.kind === 'damage') return 'damage'
  return item.kind === 'schedule' || item.kind === 'archive' || item.kind === 'access' ? 'notice' : 'personal'
}

function toggle(bundle: NewsBundle) {
  if (!openBundles.value.delete(bundle.id)) openBundles.value.add(bundle.id)
}

const bundleDescription = (bundle: NewsBundle) => isMobile.value && openBundles.value.has(bundle.id)
  ? bundle.items.length === 1 ? '1 Änderung' : `${bundle.items.length} Änderungen`
  : bundle.summary

/**
 * Mobil runden die Zeilen sich selbst statt von der Liste beschnitten zu werden,
 * damit sie beim Wischen als ganze Karte aus dem Bildschirm gleiten.
 */
const rowClass = (first: boolean, last: boolean) => isMobile.value
  ? cn('overflow-hidden rounded-[4px]', first && 'rounded-t-xl', last && 'rounded-b-xl')
  : undefined
const listClass = computed(() => isMobile.value
  ? 'flex flex-col gap-0.5'
  : 'flex flex-col divide-y divide-border overflow-hidden rounded-lg border border-border')
</script>

<template>
  <InboxStatus
    v-if="props.state.status !== 'ready'"
    loading-label="Neuigkeiten werden geladen"
    :error="props.state.error"
    @retry="emit('retry')"
  />

  <div v-else-if="props.state.items.length === 0" class="py-12">
    <EmptyState
      compact
      title="Keine Neuigkeiten"
      description="Hier siehst du, was dich betrifft und was in deinen Aktionen passiert."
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
      v-if="groups.personal.length"
      :variant="props.variant"
      title="Für dich"
      highlighted
      bare
    >
      <div :class="listClass">
        <SwipeToDismiss
          v-for="(item, index) in groups.personal"
          :key="item.id"
          v-slot="{ moving }"
          :disabled="!isMobile || !item.sourceIds.length"
          @dismiss="emit('dismiss', item.sourceIds)"
        >
          <NewsRow
            :class="rowClass(moving || index === 0, moving || index === groups.personal.length - 1)"
            :variant="props.variant"
            :icon="kindIcons[item.kind]"
            :tone="tone(item)"
            :label="headline(item)"
            :description="item.subject"
            :created-at="item.createdAt"
            :to="item.link ?? undefined"
            :new-count="item.isNew ? 1 : 0"
            :dismiss-label="item.sourceIds.length ? `„${headline(item)}“ löschen` : undefined"
            @navigate="emit('navigate')"
            @dismiss="emit('dismiss', item.sourceIds)"
          />
        </SwipeToDismiss>
      </div>
    </InboxGroup>

    <InboxGroup
      v-if="groups.bundles.length"
      :variant="props.variant"
      title="Aktionen und Stamm"
      bare
    >
      <SwipeToDismiss
        v-for="bundle in groups.bundles"
        :key="bundle.id"
        :disabled="!isMobile"
        @dismiss="emit('dismiss', sourceIds(bundle.items))"
      >
        <div :class="listClass">
          <NewsRow
            :class="rowClass(true, !openBundles.has(bundle.id))"
            :variant="props.variant"
            :icon="bundle.scope === 'action' ? Tent : Users"
            tone="neutral"
            :label="bundle.title"
            :description="bundleDescription(bundle)"
            :created-at="bundle.createdAt"
            :new-count="bundle.newCount"
            :expanded="openBundles.has(bundle.id)"
            :dismiss-label="`Alles zu „${bundle.title}“ löschen`"
            @toggle="toggle(bundle)"
            @dismiss="emit('dismiss', sourceIds(bundle.items))"
          />
          <template v-if="openBundles.has(bundle.id)">
            <SwipeToDismiss
              v-for="(item, index) in bundle.items"
              :key="item.id"
              v-slot="{ moving }"
              :disabled="!isMobile"
              @dismiss="emit('dismiss', item.sourceIds)"
            >
              <NewsRow
                :class="rowClass(moving, moving || index === bundle.items.length - 1)"
                :variant="props.variant"
                :icon="kindIcons[item.kind]"
                tone="plain"
                :label="headline(item)"
                :description="item.subject"
                :created-at="item.createdAt"
                :to="item.link ?? undefined"
                :new-count="item.isNew ? 1 : 0"
                :dismiss-label="`„${headline(item)}“ löschen`"
                @navigate="emit('navigate')"
                @dismiss="emit('dismiss', item.sourceIds)"
              />
            </SwipeToDismiss>
          </template>
        </div>
      </SwipeToDismiss>
    </InboxGroup>

    <div v-if="sourceIds(props.state.items).length" class="flex justify-center">
      <Button
        type="button"
        variant="secondary"
        @click="emit('dismiss', sourceIds(props.state.items), 'Alle Neuigkeiten gelöscht')"
      >
        <Trash2 class="size-4" />
        Alle löschen
      </Button>
    </div>
  </div>
</template>

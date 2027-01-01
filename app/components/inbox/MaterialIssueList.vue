<script setup lang="ts">
import { computed } from 'vue'
import { Check } from '@lucide/vue'
import EmptyState from '@/components/common/EmptyState.vue'
import InboxGroup from '@/components/inbox/InboxGroup.vue'
import InboxListItem, { type InboxVariant } from '@/components/inbox/InboxListItem.vue'
import InboxStatus from '@/components/inbox/InboxStatus.vue'
import { resolveMaterialIcon, type Material } from '@/components/material/materialConfig'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import { useMaterialInventory } from '@/composables/useMaterialInventory'
import { useScopedFeatureState } from '@/composables/useScopedFeatureState'
import { formatMaterialIssueDetails, groupMaterialIssues } from '@/lib/materialIssues'

/** Defektes und beschädigtes Material des Stamms */
const props = defineProps<{
  variant: InboxVariant
}>()

const emit = defineEmits<{
  /** Ein Material wurde angeklickt */
  navigate: []
}>()

const { state, reload, frontendOnly } = useMaterialInventory()

// Ohne Backend liegt der Bestand im selben Zustand, den auch MaterialTable verwendet
const demoMaterials = useScopedFeatureState<Material[]>('materials', () => [])
if (import.meta.dev && frontendOnly && demoMaterials.value.length === 0) {
  void import('@/components/material/materialMockData').then(({ exampleMaterials }) => {
    if (demoMaterials.value.length === 0) demoMaterials.value = structuredClone(exampleMaterials)
  })
}

const isReady = computed(() => frontendOnly || state.value.status === 'ready')
const groups = computed(() => groupMaterialIssues(frontendOnly ? demoMaterials.value : state.value.items))
</script>

<template>
  <InboxStatus
    v-if="!isReady"
    loading-label="Material wird geladen"
    :error="state.error"
    @retry="reload()"
  />

  <div v-else-if="groups.length === 0" class="py-12">
    <EmptyState
      compact
      title="Alles in Ordnung!"
      description="Beschädigtes und defektes Material erscheint hier."
    >
      <template #media>
        <span class="flex size-9 items-center justify-center rounded-full bg-brand-mint-solid text-background" aria-hidden="true">
          <Check class="size-4" />
        </span>
      </template>
    </EmptyState>
  </div>

  <div v-else class="flex flex-col gap-6">
    <InboxGroup
      v-for="group in groups"
      :key="group.status"
      :variant="props.variant"
      :title="`${group.status} · ${group.materials.length}`"
      title-size="md"
      highlighted
    >
      <InboxListItem
        v-for="material in group.materials"
        :key="material.id"
        :variant="props.variant"
        :label="material.name"
        :description="formatMaterialIssueDetails(material)"
        :to="`/material?status=${encodeURIComponent(group.status)}`"
        @navigate="emit('navigate')"
      >
        <template #leading>
          <MaterialIconWrapper
            :icon="resolveMaterialIcon(material)"
            :class="props.variant === 'mobile' ? 'bg-background' : undefined"
          />
        </template>
      </InboxListItem>
    </InboxGroup>
  </div>
</template>

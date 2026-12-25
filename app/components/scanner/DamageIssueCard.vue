<script setup lang="ts">
import { Check, Wrench } from '@lucide/vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import MaterialStatusBadge from '@/components/material/MaterialStatusBadge.vue'
import { resolveMaterialIcon, type MaterialStatus } from '@/components/material/materialConfig'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  RETURN_ISSUE_TAG_LABELS,
  type MaterialReturnRecord,
  type ReturnableMaterial,
} from '@/composables/useMaterialReturn'
import { formatDateTimeShort } from '@/lib/format'

const props = defineProps<{
  material: ReturnableMaterial
  latestRecord?: MaterialReturnRecord
}>()

const emit = defineEmits<{
  openPhoto: [record: MaterialReturnRecord]
  changeStatus: [nextStatus: Extract<MaterialStatus, 'Im Lager' | 'In Reparatur'>]
}>()
</script>

<template>
  <div class="flex flex-col gap-3 rounded-xl border border-border/10 bg-muted/60 p-4 sm:flex-row sm:items-start">
    <div class="flex min-w-0 flex-1 items-start gap-3">
      <button
        v-if="props.latestRecord?.photoPreviewUrl"
        type="button"
        class="shrink-0 cursor-pointer overflow-hidden rounded-lg transition-opacity hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        :aria-label="`Schadensfoto zu ${props.material.name} vergrößern`"
        @click="emit('openPhoto', props.latestRecord)"
      >
        <img
          :src="props.latestRecord.photoPreviewUrl"
          :alt="props.latestRecord.photoName || `Schadensfoto zu ${props.material.name}`"
          class="size-14 object-cover"
        >
      </button>
      <MaterialIconWrapper
        v-else
        :icon="resolveMaterialIcon(props.material)"
        class="size-11"
      />

      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-sm font-semibold text-foreground">
            {{ props.material.name }}
          </p>
          <MaterialStatusBadge :status="props.material.status" />
        </div>

        <p class="mt-0.5 text-xs text-muted-foreground">
          <span v-if="props.material.inventoryNumber" class="font-mono">{{ props.material.inventoryNumber }} · </span>
          {{ props.material.location }}
          <template v-if="props.latestRecord?.returnedBy">
            · Gemeldet von {{ props.latestRecord.returnedBy }} ({{ formatDateTimeShort(props.latestRecord.returnedAt) }})
          </template>
        </p>

        <p
          v-if="props.material.lastReturnNote || props.latestRecord?.note"
          class="mt-2 rounded-md bg-background/70 px-2.5 py-1.5 text-sm text-foreground"
        >
          {{ props.material.lastReturnNote || props.latestRecord?.note }}
        </p>

        <div
          v-if="props.latestRecord?.issueTags?.length"
          class="mt-2 flex flex-wrap gap-1.5"
        >
          <Badge
            v-for="tag in props.latestRecord.issueTags"
            :key="tag"
            variant="outline"
          >
            {{ RETURN_ISSUE_TAG_LABELS[tag] }}
          </Badge>
        </div>
      </div>
    </div>

    <div class="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
      <Button
        v-if="props.material.status !== 'In Reparatur'"
        variant="outline"
        size="sm"
        @click="emit('changeStatus', 'In Reparatur')"
      >
        <Wrench class="size-3.5" />
        In Reparatur
      </Button>
      <Button
        size="sm"
        @click="emit('changeStatus', 'Im Lager')"
      >
        <Check class="size-3.5" />
        Wieder okay
      </Button>
    </div>
  </div>
</template>

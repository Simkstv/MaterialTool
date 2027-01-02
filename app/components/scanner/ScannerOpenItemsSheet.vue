<script setup lang="ts">
import { RefreshCw } from '@lucide/vue'
import { computed, ref, watch } from 'vue'
import EmptyState from '@/components/common/EmptyState.vue'
import MobileListItem from '@/components/common/MobileListItem.vue'
import MobileListWrapper from '@/components/common/MobileListWrapper.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import MaterialIconWrapper from '@/components/material/MaterialIconWrapper.vue'
import { resolveMaterialIcon } from '@/components/material/materialConfig'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { openItemsText, type LiveScannerAction, type LiveScannerOpenItem } from '@/lib/scannerDamagesModel'

const props = defineProps<{
  action: LiveScannerAction | null
  load: (actionId: string) => Promise<LiveScannerOpenItem[]>
}>()

const open = defineModel<boolean>('open', { required: true })

const items = ref<LiveScannerOpenItem[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')
const errorText = ref('')
let ticket = 0

const title = computed(() => props.action ? `${props.action.title} · ${openItemsText(props.action)}` : 'Noch offen')

async function refresh(silent = false) {
  const actionId = props.action?.id
  if (!actionId) return
  const current = ++ticket
  if (!silent) {
    items.value = []
    status.value = 'loading'
  }
  try {
    const next = await props.load(actionId)
    if (current !== ticket) return
    items.value = next
    status.value = 'ready'
  }
  catch (error) {
    if (current !== ticket || silent) return
    errorText.value = error instanceof Error ? error.message : 'Bitte versuche es erneut.'
    status.value = 'error'
  }
}

watch(open, (isOpen) => {
  if (isOpen) void refresh()
  else ticket += 1
})

// Scannt jemand anderes ein Teil, verschwindet es auch hier
watch(() => [props.action?.returned, props.action?.total], () => {
  if (open.value) void refresh(true)
})

function focusSheet(event: Event) {
  event.preventDefault()
  ;(event.target as HTMLElement | null)?.focus()
}
</script>

<template>
  <MobileModal
    v-model:open="open"
    :title="title"
    description="Material, das noch zurückgegeben werden muss"
    @open-auto-focus="focusSheet"
  >
    <MobileListWrapper v-if="status === 'loading'" role="status" aria-label="Offenes Material wird geladen">
      <div v-for="index in 3" :key="index" class="flex h-15 items-center gap-3 bg-secondary p-3">
        <Skeleton class="size-9" />
        <Skeleton class="h-4 w-32" />
      </div>
    </MobileListWrapper>

    <div v-else-if="status === 'error'" class="rounded-xl bg-secondary">
      <EmptyState compact title="Nicht geladen" :description="errorText">
        <template #actions>
          <Button variant="outline" size="sm" @click="refresh()">
            <RefreshCw />
            Erneut laden
          </Button>
        </template>
      </EmptyState>
    </div>

    <!-- Die Liste scrollt im Sheet, deshalb darf der Wrapper nicht schrumpfen -->
    <MobileListWrapper v-else-if="items.length" class="shrink-0">
      <MobileListItem
        v-for="item in items"
        :key="item.materialId"
        :label="item.name"
        :description="item.location || 'Kein Lagerort'"
      >
        <template #leading>
          <MaterialIconWrapper :icon="resolveMaterialIcon(item)" class="size-9 bg-background" />
        </template>
      </MobileListItem>
    </MobileListWrapper>

    <div v-else class="rounded-xl bg-secondary">
      <EmptyState compact title="Alles zurück" description="Bei dieser Aktion fehlt nichts mehr." />
    </div>
  </MobileModal>
</template>

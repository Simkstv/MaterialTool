<script setup lang="ts">
import { ref, watch } from 'vue'
import { toast } from 'vue-sonner'

import ActionCardEditor from '@/components/aktionen/ActionCardEditor.vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { useActionStickers } from '@/composables/useActionStickers'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  normalizeActionStickersForApi,
  validateActionStickers,
} from '@/lib/actionsApiModel'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import type { ActionItem } from '@/lib/actionsData'
import type { ActionSticker } from '@/lib/actionStickers'

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  action: ActionItem | null
  saveStickers?: (
    actionId: string,
    stickers: ActionSticker[],
    appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
  ) => Promise<{ status: 'success' | 'error' | 'stale', error?: string }>
}>()

const { frontendOnly } = useCurrentUser()
const { getStickers, setStickers, getAppearance, setAppearance } = useActionStickers()
const saving = ref(false)
const saveError = ref('')

const draftStickers = ref<ActionSticker[]>([])
const draftIcon = ref<ActionIconKey>('tent')
const draftColor = ref<ActionColorKey>('indigo')
const stickersOpen = ref(true)

watch(
  [open, () => props.action?.id],
  ([isOpen, actionId]) => {
    if (isOpen && actionId && props.action) {
      const source = frontendOnly ? getStickers(actionId) : (props.action.stickers ?? [])
      const savedAppearance = frontendOnly ? getAppearance(actionId) : null
      draftStickers.value = source.map(s => ({ ...s }))
      draftIcon.value = savedAppearance?.icon ?? props.action.icon
      draftColor.value = savedAppearance?.color ?? props.action.color
      stickersOpen.value = true
      saveError.value = ''
    }
    else if (!isOpen) {
      saveError.value = ''
    }
  },
  { immediate: true },
)

async function handleSave() {
  if (!props.action || saving.value) return
  saveError.value = ''
  const normalized = normalizeActionStickersForApi(draftStickers.value)
  const validationError = validateActionStickers(normalized)
  if (validationError) {
    saveError.value = validationError
    toast.error(validationError)
    return
  }

  if (frontendOnly || !props.saveStickers) {
    setStickers(props.action.id, normalized)
    setAppearance(props.action.id, {
      icon: draftIcon.value,
      color: draftColor.value,
    })
    toast.success('Card gespeichert.')
    open.value = false
    return
  }

  saving.value = true
  try {
    const result = await props.saveStickers(props.action.id, normalized, {
      icon: draftIcon.value,
      color: draftColor.value,
    })
    if (result.status === 'success') {
      toast.success('Card gespeichert.')
      open.value = false
    }
    else if (result.status === 'error') {
      saveError.value = result.error || 'Die Änderungen konnten nicht gespeichert werden.'
      toast.error(saveError.value)
    }
    else {
      open.value = false
    }
  }
  finally {
    saving.value = false
  }
}

function handleCancel() {
  if (saving.value) return
  open.value = false
}
</script>

<template>
  <AppModal
    v-model:open="open"
    title="Card gestalten"
    size="lg"
    :loading="saving"
    :prevent-close="saving"
    dialog-class="md:max-w-[620px] md:h-[758px]"
    content-class="flex min-h-0 flex-1 flex-col gap-0 overflow-hidden p-0 md:p-0"
    @save="handleSave"
    @cancel="handleCancel"
  >
    <p
      v-if="saveError"
      role="alert"
      class="bg-destructive/10 px-6 py-2 text-center text-sm text-destructive"
    >
      {{ saveError }}
    </p>

    <ActionCardEditor
      v-if="props.action"
      v-model:icon="draftIcon"
      v-model:color="draftColor"
      v-model:stickers="draftStickers"
      v-model:stickers-open="stickersOpen"
      :action="props.action"
      :active="open"
      :saving="saving"
      mode="standalone"
      card-width-class="w-[300px] sm:w-[376px]"
      sticker-grid-cols-class="grid-cols-6 sm:grid-cols-8"
      sticker-list-max-height-class="max-h-[210px]"
    />

    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          :disabled="saving"
          @click="handleCancel"
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          :disabled="saving"
          @click="handleSave"
        >
          {{ saving ? 'Wird gespeichert …' : 'Speichern' }}
        </Button>
      </div>
    </template>
  </AppModal>
</template>

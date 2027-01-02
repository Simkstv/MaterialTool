<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useMediaQuery } from '@vueuse/core'
import { toast } from 'vue-sonner'

import ActionCard from '@/components/aktionen/ActionCard.vue'
import ActionIconMenu from '@/components/aktionen/ActionIconMenu.vue'
import ActionCardEditor from '@/components/aktionen/ActionCardEditor.vue'
import AppModal from '@/components/common/AppModal.vue'
import MobileModal from '@/components/common/MobileModal.vue'
import { Button } from '@/components/ui/button'
import { useActionStickers } from '@/composables/useActionStickers'
import { useCardFlight } from '@/composables/useCardFlight'
import { useCurrentUser } from '@/composables/useCurrentUser'
import {
  normalizeActionStickersForApi,
  validateActionStickers,
} from '@/lib/actionsApiModel'
import type { ActionColorKey, ActionIconKey } from '@/lib/actionAppearance'
import type { ActionItem } from '@/lib/actionsData'
import type { ActionSticker } from '@/lib/actionStickers'
import { cn } from '@/lib/utils'

const open = defineModel<boolean>('open', { required: true })

const props = defineProps<{
  action: ActionItem | null
  /** Mobile: Karte in der Liste, die in den Editor gleitet (1,68:1). Ohne sie öffnet das Sheet normal. */
  origin?: HTMLElement | null
  saveStickers?: (
    actionId: string,
    stickers: ActionSticker[],
    appearance?: { icon?: ActionIconKey, color?: ActionColorKey },
  ) => Promise<{ status: 'success' | 'error' | 'stale', error?: string }>
}>()

const { frontendOnly } = useCurrentUser()
const { getStickers, setStickers, getAppearance, setAppearance } = useActionStickers()
const accessible = useOrganizationAccessible()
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

// ---------------------------------------------------------------------------
// Mobile: Das Sheet schiebt sich hinter die Karte, die Karte gleitet an ihren Platz
// ---------------------------------------------------------------------------
const MOBILE_CARD_WIDTH = 310
const MOBILE_SHEET_PADDING = 40

const isMobile = useMediaQuery('(max-width: 767px)')
const editorRef = ref<InstanceType<typeof ActionCardEditor> | null>(null)
const flyingCardRef = ref<HTMLElement | null>(null)
const flight = useCardFlight({
  getTargetElement: () => editorRef.value?.getCardElement() ?? null,
  flyingElement: flyingCardRef,
})
const {
  sheetOpen,
  isActive: isFlightActive,
  isFlying,
  scrimVisible,
  flyingStyle,
} = flight

watch(open, (isOpen) => {
  if (!isOpen) {
    void flight.close()
    return
  }
  if (!isMobile.value) return
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (props.origin && !reducedMotion) {
    void flight.open(props.origin, Math.min(MOBILE_CARD_WIDTH, window.innerWidth - MOBILE_SHEET_PADDING))
  }
  else {
    sheetOpen.value = true
  }
})

const mobileContentClass = computed(() => cn(
  'h-[calc(100dvh-40px)] data-[swipe-direction=down]:max-h-[calc(100dvh-40px)]',
  isFlightActive.value && '[--drawer-enter-duration:500ms] [--drawer-leave-duration:400ms]',
))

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
  <template v-if="isMobile">
    <MobileModal
      :open="sheetOpen"
      title="Card gestalten"
      :show-overlay="!isFlightActive"
      :content-class="mobileContentClass"
      @update:open="(isOpen) => !isOpen && handleCancel()"
    >
      <template #header-action>
        <ActionIconMenu
          v-model="draftIcon"
          :color="draftColor"
          :disabled="saving"
        />
      </template>

      <p
        v-if="saveError"
        role="alert"
        class="shrink-0 rounded-lg bg-destructive/10 px-4 py-2 text-center text-sm text-destructive"
      >
        {{ saveError }}
      </p>

      <ActionCardEditor
        v-if="props.action"
        ref="editorRef"
        v-model:icon="draftIcon"
        v-model:color="draftColor"
        v-model:stickers="draftStickers"
        v-model:stickers-open="stickersOpen"
        :action="props.action"
        :active="open"
        :saving="saving"
        :hide-card="isFlying"
        mode="standalone"
        layout="sheet"
        card-width-class="w-[310px] max-w-full"
      />

      <template #footer>
        <Button
          type="button"
          variant="secondary"
          class="h-12 flex-1 rounded-xl text-sm font-semibold"
          :disabled="saving"
          @click="handleCancel"
        >
          Abbrechen
        </Button>
        <Button
          type="button"
          class="h-12 flex-1 rounded-xl text-sm font-semibold"
          :disabled="saving"
          @click="handleSave"
        >
          {{ saving ? 'Wird gespeichert …' : 'Speichern' }}
        </Button>
      </template>
    </MobileModal>

    <Teleport to="body">
      <Transition
        appear
        enter-active-class="transition-opacity duration-200 ease-out"
        enter-from-class="opacity-0"
        leave-active-class="transition-opacity duration-300 ease-in"
        leave-to-class="opacity-0"
      >
        <div
          v-if="scrimVisible"
          v-show="accessible"
          class="fixed inset-0 z-50 bg-black/32"
          aria-hidden="true"
        />
      </Transition>
      <div
        v-if="isFlying && props.action"
        v-show="accessible"
        ref="flyingCardRef"
        class="pointer-events-none fixed top-0 left-0 z-[60] aspect-[1.68/1] origin-top-left will-change-transform"
        :style="flyingStyle"
        aria-hidden="true"
      >
        <ActionCard
          :action="props.action"
          size="compact"
          :interactive="false"
          disable-transition
          :enable-tilt="false"
          elevated
        />
      </div>
    </Teleport>
  </template>

  <AppModal
    v-else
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
      sticker-grid-cols-class="grid-cols-6"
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

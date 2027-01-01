<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import LegalDocumentForm from '@/components/administration/LegalDocumentForm.vue'
import BrandingForm from '@/components/administration/BrandingForm.vue'
import { platformBrandingApi, type PlatformBranding } from '@/services/platformBrandingApi'
import ProgramDataForm from '@/components/administration/ProgramDataForm.vue'
import { Button } from '@/components/ui/button'
import { accountApiError } from '@/services/accountApi'
import { platformContentApi, type PlatformContent } from '@/services/platformContentApi'

const props = defineProps<{ section: string }>()
const emit = defineEmits<{ unsaved: [sections: string[]] }>()

const { user, frontendOnly } = useCurrentUser()
const { hasPermission } = usePermissions()
const canView = computed(() => !frontendOnly && hasPermission('Platform.settings.view', 'platform'))
const canEdit = computed(() => canView.value && hasPermission('Platform.settings.edit', 'platform'))
const context = computed(() => canView.value ? user.value.id : null)

const programDataTab = 'programmdaten'
const activeTab = computed(() => props.section)
const content = ref<PlatformContent | null>(null)
const branding = ref<PlatformBranding | null>(null)
const loading = ref(false)
const error = ref('')
const dirtyTabs = reactive<Record<string, boolean>>({})
const dirty = computed(() => Object.values(dirtyTabs).some(Boolean))
watch(() => Object.keys(dirtyTabs).filter(key => dirtyTabs[key]), sections => emit('unsaved', sections))
let controller: AbortController | undefined

async function load() {
  controller?.abort()
  content.value = null
  branding.value = null
  error.value = ''
  for (const key of Object.keys(dirtyTabs)) dirtyTabs[key] = false
  loading.value = false
  if (!context.value) return
  const current = controller = new AbortController()
  loading.value = true
  try {
    const [result, brand] = await Promise.all([platformContentApi.get(current.signal), platformBrandingApi.get(current.signal)])
    if (current === controller) {
      content.value = result
      branding.value = brand
    }
  }
  catch (e) {
    if (current === controller) error.value = accountApiError(e, 'Die Inhalte konnten nicht geladen werden.')
  }
  finally { if (current === controller) loading.value = false }
}

// Ungespeicherte Texte vor dem Verlassen und Neuladen schützen.
const confirmOpen = ref(false)
let pendingAction: (() => void) | null = null
let leaving = false
function guard(action: () => void) {
  if (!dirty.value) return action()
  pendingAction = action
  confirmOpen.value = true
}
function confirmDiscard() {
  const action = pendingAction
  pendingAction = null
  action?.()
}
function guardNavigation(to: { fullPath: string }) {
  if (leaving || !dirty.value || !context.value) return true
  guard(() => {
    leaving = true
    void navigateTo(to.fullPath)
  })
  return false
}
onBeforeRouteLeave(guardNavigation)
// Bereiche von „Inhalte“ behalten ihre Entwürfe, ein anderer Tab verwirft sie.
onBeforeRouteUpdate(to => to.query.tab === 'inhalte' || guardNavigation(to))
function warnBeforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) event.preventDefault()
}

onMounted(() => {
  window.addEventListener('beforeunload', warnBeforeUnload)
  void load()
})
watch(context, () => { void load() })
onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', warnBeforeUnload)
  controller?.abort()
  controller = undefined
  emit('unsaved', [])
})
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <div v-if="canView">
      <Button variant="outline" size="sm" :disabled="loading" @click="guard(load)">Neu laden</Button>
    </div>

    <div>
      <p v-if="!canView" role="status" class="text-sm text-muted-foreground">Die Inhalte benötigen eine Backend-Verbindung und Leserechte.</p>
      <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Inhalte werden geladen …</p>
      <p v-else-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
      <template v-else-if="content">
        <!-- v-show statt v-if, damit Entwürfe beim Tabwechsel erhalten bleiben. -->
        <ProgramDataForm
          v-show="activeTab === programDataTab"
          v-model="content.programData"
          :can-edit="canEdit"
          @dirty="dirtyTabs[programDataTab] = $event"
        />
        <BrandingForm
          v-if="branding"
          v-show="activeTab === 'branding'"
          v-model="branding"
          :can-edit="canEdit"
          @dirty="dirtyTabs.branding = $event"
        />
        <LegalDocumentForm
          v-for="(document, index) in content.documents"
          v-show="activeTab === document.key"
          :key="document.key"
          v-model="content.documents[index]!"
          :can-edit="canEdit"
          :program-data="content.programData"
          @dirty="dirtyTabs[document.key] = $event"
        />
      </template>
    </div>

    <ConfirmDialog
      v-model:open="confirmOpen"
      title="Änderungen verwerfen?"
      description="Deine ungespeicherten Änderungen gehen verloren."
      confirm-label="Verwerfen"
      @confirm="confirmDiscard"
    />
  </div>
</template>

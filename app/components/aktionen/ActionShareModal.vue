<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { Copy, KeyRound, RefreshCw } from '@lucide/vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { formatActionApiError, formatActionJoinCode } from '@/lib/actionsApiModel'
import { actionApi } from '@/services/actionApi'

const props = defineProps<{
  actionId: string
}>()

const open = defineModel<boolean>('open', { required: true })

const { activeOrganization } = useCurrentUser()
const code = ref<string | null>(null)
const status = ref<'loading' | 'ready' | 'error'>('loading')
const error = ref('')
const busy = ref(false)
const confirmDisableOpen = ref(false)
const displayCode = computed(() => (code.value ? formatActionJoinCode(code.value) : ''))

async function load() {
  const organizationId = activeOrganization.value?.id
  if (!organizationId) return
  status.value = 'loading'
  code.value = null
  try {
    code.value = (await actionApi.getJoinCode(organizationId, props.actionId)).code
    status.value = 'ready'
  }
  catch (failure) {
    error.value = formatActionApiError(failure, 'Der Code konnte nicht geladen werden.')
    status.value = 'error'
  }
}

watch(open, (isOpen) => {
  if (isOpen) void load()
}, { immediate: true })

async function run(request: (organizationId: string) => Promise<string | null>, message: string) {
  const organizationId = activeOrganization.value?.id
  if (!organizationId || busy.value) return
  busy.value = true
  try {
    code.value = await request(organizationId)
    toast.success(message)
  }
  catch (failure) {
    toast.error(formatActionApiError(failure, 'Der Code konnte nicht geändert werden.'))
  }
  finally {
    busy.value = false
  }
}

function renew() {
  const message = code.value ? 'Neuer Code erstellt, der alte gilt nicht mehr' : 'Code erstellt'
  return run(async organizationId => (await actionApi.renewJoinCode(organizationId, props.actionId)).code, message)
}

function disable() {
  return run(async (organizationId) => {
    await actionApi.disableJoinCode(organizationId, props.actionId)
    return null
  }, 'Code abgeschaltet')
}

async function copy() {
  try {
    await navigator.clipboard.writeText(displayCode.value)
    toast.success('Code kopiert')
  }
  catch {
    toast.error('Kopieren nicht möglich')
  }
}
</script>

<template>
  <AppModal
    v-model:open="open"
    size="sm"
    title="Aktion teilen"
    :show-footer="false"
  >
    <Skeleton v-if="status === 'loading'" class="h-24 w-full rounded-lg" aria-label="Code wird geladen" />

    <div v-else-if="status === 'error'" class="flex flex-col items-start gap-3">
      <p class="text-sm text-destructive" role="alert">
        {{ error }}
      </p>
      <Button variant="outline" size="sm" @click="load">
        Erneut versuchen
      </Button>
    </div>

    <div v-else class="flex flex-col gap-4">
      <template v-if="code">
        <div class="flex items-center justify-between gap-3 rounded-lg bg-muted/60 px-4 py-3">
          <span class="font-mono text-xl font-semibold tracking-widest text-foreground select-all">{{ displayCode }}</span>
          <Button size="sm" @click="copy">
            <Copy class="size-4" />
            Kopieren
          </Button>
        </div>
        <p class="text-sm text-muted-foreground">
          Wer den Code in deiner Organisation eingibt, kommt in die Aktion und steht zuerst unter „Nicht zugeteilt“.
        </p>
        <div class="flex flex-wrap justify-between gap-2">
          <Button variant="outline" size="sm" :disabled="busy" @click="renew">
            <RefreshCw class="size-4" />
            Neuer Code
          </Button>
          <Button variant="destructive" size="sm" :disabled="busy" @click="confirmDisableOpen = true">
            Abschalten
          </Button>
        </div>
      </template>

      <template v-else>
        <p class="text-sm text-muted-foreground">
          Erstelle einen Code und gib ihn an Personen aus deiner Organisation weiter. Damit können sie der Aktion beitreten.
        </p>
        <Button class="w-full" :disabled="busy" @click="renew">
          <KeyRound class="size-4" />
          Code erstellen
        </Button>
      </template>
    </div>

    <ConfirmDialog
      v-model:open="confirmDisableOpen"
      title="Code abschalten?"
      description="Mit diesem Code kann danach niemand mehr beitreten. Wer schon dabei ist, bleibt in der Aktion."
      confirm-label="Abschalten"
      @confirm="disable"
    />
  </AppModal>
</template>

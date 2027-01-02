<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import AuthShell from '@/components/auth/AuthShell.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  clearPendingActionJoin,
  parseActionJoinFragment,
  readPendingActionJoin,
  storePendingActionJoin,
  type ActionJoinLink,
} from '@/lib/actionJoinLink'
import { formatActionApiError, mapActionSummary } from '@/lib/actionsApiModel'
import { formatDateDe } from '@/lib/format'
import { memberOrganizations } from '@/lib/organizationAccess'
import { HOME_ROUTE } from '@/lib/homePath'
import { actionApi } from '@/services/actionApi'

definePageMeta({
  layout: 'auth',
})

const route = useRoute()
const { authenticated, organizations, selectOrganization } = useCurrentUser()

const link = ref<ActionJoinLink | null>(null)
const status = ref<'loading' | 'ready' | 'member' | 'unavailable'>('loading')
const message = ref('')
const error = ref('')
const joining = ref(false)
const action = ref<{ title: string, startDate: string, endDate: string } | null>(null)
const organizationName = computed(() =>
  organizations.value.find(organization => organization.id === link.value?.organizationId)?.name ?? '',
)
const heading = computed(() => {
  if (status.value === 'loading') return 'Aktion beitreten'
  if (status.value === 'unavailable') return 'Beitritt nicht möglich'
  return status.value === 'member' ? 'Du bist schon dabei' : 'Dieser Aktion beitreten?'
})

function fail(text: string) {
  message.value = text
  status.value = 'unavailable'
}

async function openLink(fragment: string) {
  status.value = 'loading'
  error.value = ''
  action.value = null
  if (fragment) {
    // Der Code soll nicht in der Adresszeile und im Verlauf stehen bleiben
    window.history.replaceState(window.history.state, '', route.path)
    link.value = parseActionJoinFragment(fragment)
    if (link.value) storePendingActionJoin(fragment)
    else clearPendingActionJoin()
  }
  else {
    link.value = readPendingActionJoin()
  }

  const target = link.value
  if (!target) return fail('Der Link ist unvollständig. Bitte die AK-Leitung um einen neuen Link.')
  if (!authenticated.value) {
    await navigateTo('/auth/login', { replace: true })
    return
  }
  // Mit temporärem Zugriff kann niemand beitreten.
  if (!memberOrganizations(organizations.value).some(organization => organization.id === target.organizationId)) {
    return fail('Diese Aktion gehört zu einer Organisation, in der du kein Mitglied bist. Der Link gilt nur für Mitglieder dieser Organisation.')
  }

  try {
    const rows = await actionApi.getAll(target.organizationId)
    if (link.value !== target) return
    const row = Array.isArray(rows) ? rows.find(entry => String(entry?.id) === target.actionId) : null
    if (!row) return fail('Diese Aktion gibt es nicht mehr.')
    const summary = mapActionSummary(row, target.organizationId)
    action.value = summary
    status.value = summary.isAssigned ? 'member' : 'ready'
  }
  catch (failure) {
    if (link.value === target) fail(formatActionApiError(failure, 'Die Aktion konnte nicht geladen werden. Bitte öffne den Link erneut.'))
  }
}

async function openAction(target: ActionJoinLink) {
  if (!selectOrganization(target.organizationId)) return fail('Diese Organisation ist für dein Konto nicht mehr verfügbar.')
  await navigateTo(`/actions/${target.actionId}`, { replace: true })
}

async function join() {
  const target = link.value
  if (!target || joining.value) return
  joining.value = true
  error.value = ''
  try {
    await actionApi.join(target.organizationId, target.actionId, target.code)
    await openAction(target)
    toast.success('Du bist jetzt Teil der Aktion')
  }
  catch (failure) {
    error.value = formatActionApiError(failure, 'Der Beitritt hat nicht geklappt. Bitte versuche es erneut.')
  }
  finally {
    joining.value = false
  }
}

onMounted(() => openLink(window.location.hash))
// Ein weiterer Link im selben Tab ändert nur den Teil hinter dem #
watch(() => route.hash, (hash) => {
  if (hash) void openLink(hash)
})
// Auf dem Weg zum Login bleibt der Link gemerkt, sonst ist er erledigt
onBeforeUnmount(() => {
  if (authenticated.value) clearPendingActionJoin()
})
</script>

<template>
  <AuthShell>
    <Card>
      <CardHeader>
        <CardTitle>{{ heading }}</CardTitle>
      </CardHeader>
      <CardContent>
        <Skeleton v-if="status === 'loading'" class="h-16 w-full rounded-lg" aria-label="Aktion wird geladen" />
        <p v-else-if="status === 'unavailable'" class="text-sm text-muted-foreground" role="alert">
          {{ message }}
        </p>
        <div v-else-if="action" class="flex flex-col gap-3">
          <div class="flex flex-col gap-1 rounded-lg bg-muted/60 px-4 py-3">
            <span class="text-sm font-semibold break-words text-foreground">{{ action.title }}</span>
            <span class="text-xs text-muted-foreground">
              {{ formatDateDe(action.startDate) }} bis {{ formatDateDe(action.endDate) }}
            </span>
            <span class="text-xs text-muted-foreground">{{ organizationName }}</span>
          </div>
          <p v-if="error" class="text-sm text-destructive" role="alert">
            {{ error }}
          </p>
        </div>
      </CardContent>
      <CardFooter v-if="status !== 'loading'" class="justify-end gap-2">
        <Button variant="ghost" :disabled="joining" @click="navigateTo(HOME_ROUTE)">
          {{ status === 'ready' ? 'Abbrechen' : 'Zur Startseite' }}
        </Button>
        <Button v-if="status === 'ready'" :disabled="joining" @click="join">
          {{ joining ? 'Wird geprüft ...' : 'Beitreten' }}
        </Button>
        <Button v-else-if="status === 'member' && link" @click="openAction(link)">
          Aktion öffnen
        </Button>
      </CardFooter>
    </Card>
  </AuthShell>
</template>

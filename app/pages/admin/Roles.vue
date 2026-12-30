<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { RefreshCw } from '@lucide/vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { organizationRoleApi, type OrganizationRole } from '@/services/organizationRoleApi'

const { activeOrganization, user, frontendOnly } = useCurrentUser()
const { canAccessRoute } = usePermissions()
const organizationId = computed(() => activeOrganization.value?.id ?? null)
const allowed = computed(() => !frontendOnly && !!organizationId.value && canAccessRoute('/admin/Roles'))
const context = computed(() => allowed.value ? JSON.stringify([user.value.id, organizationId.value]) : null)
const roles = ref<OrganizationRole[]>([])
const name = ref('')
const error = ref('')
const notice = ref('')
const loading = ref(false)
const saving = ref(false)
let generation = 0
let contextEpoch = 0
let controller: AbortController | undefined

function reset() {
  contextEpoch++
  generation++
  controller?.abort()
  roles.value = []
  name.value = ''
  error.value = ''
  notice.value = ''
  loading.value = false
  saving.value = false
}

function message(error: unknown, fallback: string) {
  const data = (error as { data?: { message?: unknown } })?.data
  return typeof data?.message === 'string' ? data.message : fallback
}

async function load() {
  const org = organizationId.value
  const key = context.value
  if (!org || !key) return
  const ticket = ++generation
  controller?.abort()
  controller = new AbortController()
  loading.value = true
  error.value = ''
  try {
    const result = await organizationRoleApi.list(org, controller.signal)
    if (ticket === generation && key === context.value) roles.value = result
  }
  catch (e) {
    if (ticket === generation && key === context.value) {
      roles.value = []
      error.value = message(e, 'Die Rollen konnten nicht geladen werden.')
    }
  }
  finally {
    if (ticket === generation && key === context.value) loading.value = false
  }
}

async function create() {
  const org = organizationId.value
  const key = context.value
  const ticket = generation
  const epoch = contextEpoch
  const value = name.value.trim()
  if (!org || !key || saving.value || loading.value || !value || value.length > 100) return
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    await organizationRoleApi.create(org, value)
    if (ticket !== generation || key !== context.value) return
    name.value = ''
    notice.value = 'Die Rolle wurde erstellt.'
    await load()
  }
  catch (e) {
    if (ticket === generation && key === context.value)
      error.value = message(e, 'Die Rolle konnte nicht erstellt werden.')
  }
  finally {
    if (epoch === contextEpoch && key === context.value) saving.value = false
  }
}

onMounted(load)
watch(context, () => { reset(); void load() }, { flush: 'sync' })
onBeforeUnmount(reset)
</script>

<template>
  <PageHeader title="Rollenverwaltung" :meta="activeOrganization?.name">
    <template #actions>
      <Button v-if="allowed" variant="outline" size="sm" :disabled="loading || saving" @click="load">
        <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
      </Button>
    </template>
    <div class="flex flex-col gap-4 py-4">
      <p v-if="!allowed" role="status" class="text-sm text-muted-foreground">
        {{ frontendOnly ? 'Die Rollenverwaltung benötigt eine Backend-Verbindung.' : 'Wähle eine Organisation aus, für die du Administratorrechte hast.' }}
      </p>
      <template v-else>
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        <p v-if="notice" role="status" class="text-sm text-muted-foreground">{{ notice }}</p>
        <Card variant="tonal">
          <CardHeader><CardTitle>Individuelle Rolle erstellen</CardTitle></CardHeader>
          <CardContent>
            <form class="flex flex-col gap-3" @submit.prevent="create">
              <Label for="role-name">Rollenname</Label>
              <Input id="role-name" v-model="name" maxlength="100" required :disabled="saving" />
              <p class="text-sm text-muted-foreground">Neue Rollen besitzen noch keine Berechtigungen oder Mitglieder.</p>
              <div><Button type="submit" :disabled="loading || saving || !name.trim()">{{ saving ? 'Wird erstellt …' : 'Rolle erstellen' }}</Button></div>
            </form>
          </CardContent>
        </Card>
        <Card variant="tonal">
          <CardHeader><CardTitle>Vorhandene Rollen</CardTitle></CardHeader>
          <CardContent>
            <p v-if="loading" role="status" class="text-sm text-muted-foreground">Rollen werden geladen …</p>
            <p v-else-if="!roles.length && !error" class="text-sm text-muted-foreground">Keine Rollen vorhanden.</p>
            <ul v-else class="flex flex-col gap-3">
              <li v-for="role in roles" :key="role.id" class="flex items-center justify-between gap-3">
                <span class="min-w-0 break-words text-sm font-medium">{{ role.name }}</span>
                <Badge variant="secondary">{{ role.isSystem ? 'Systemrolle' : role.roleKey.startsWith('custom-') ? 'Individuelle Rolle' : 'Weitere Rolle' }}</Badge>
              </li>
            </ul>
          </CardContent>
        </Card>
      </template>
    </div>
  </PageHeader>
</template>

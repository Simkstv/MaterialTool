<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import AdminNoticeGate from '@/components/administration/AdminNoticeGate.vue'
import AdministrationPage from '@/components/administration/AdministrationPage.vue'
import AuditLogView from '@/components/administration/AuditLogView.vue'
import OrganizationAccessStatus from '@/components/administration/OrganizationAccessStatus.vue'
import PlatformOrganizationDetailsPanel from '@/components/administration/PlatformOrganizationDetailsPanel.vue'
import PlatformOrganizationModulesPanel from '@/components/administration/PlatformOrganizationModulesPanel.vue'
import PageHeader from '@/components/common/PageHeader.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import UserManagementView from '@/components/user-management/UserManagementView.vue'
import { organizationStatusLabels, platformOrganizationAdministration, platformOrganizationsPath as organizationsPath } from '@/lib/administrationTabs'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'
import type { PlatformOrganization } from '@/types/dto/organizationCreation'

const accessRequired = 'Diese Organisation siehst du nur mit laufendem Zugriff.'

const route = useRoute()
const router = useRouter()
const { user, frontendOnly } = useCurrentUser()
const { cleared } = useAdminNotice()
const { reloadGrants } = useOrganizationAccess()
const { organization: temporaryOrganization } = useTemporaryOrganization()
const { switching, openOrganization, leaveTemporaryOrganization } = useOrganizationSwitch()
const organizationId = computed(() => String(route.params.id))

const organization = ref<PlatformOrganization | null>(null)
const loading = ref(true)
const error = ref('')
let generation = 0

// Nach Ablauf oder Ablehnung: Inhalt ausblenden, aber nicht abbauen, damit Entwürfe erhalten bleiben.
const { accessible, ending, enter, resume, end, askDrafts, withReleasedDrafts } = useOrganizationAccessGate(organization, async () => {
  // Wer die Seite inzwischen selbst verlassen hat, bleibt auf der neuen.
  if (router.currentRoute.value.path !== route.path) return
  // Ist sie gerade ausgewählt, geht es zurück in die eigene Organisation.
  if (temporaryOrganization.value?.id === organizationId.value) await leaveTemporaryOrganization()
  else await navigateTo(organizationsPath)
})
async function open() {
  if (!organization.value || !await askDrafts()) return
  const { id } = organization.value
  await withReleasedDrafts(() => openOrganization(id))
}
async function endAccess() {
  try { await end() }
  catch (e) { toast.error(accountApiError(e, 'Der Zugriff konnte nicht beendet werden. Bitte versuche es erneut.')) }
}

// Der Name kommt aus der freien Liste, alles Weitere erst mit Zugriff.
// The list also covers suspended and archived organizations.
async function load() {
  const ticket = ++generation
  organization.value = null
  error.value = ''
  loading.value = true
  // Erst nach dem Sicherheitshinweis; AdminNoticeGate zeigt ihn.
  if (!cleared.value) return
  try {
    if (frontendOnly) throw new Error('Backend erforderlich')
    const [organizations] = await Promise.all([organizationApi.list(), reloadGrants()])
    if (ticket !== generation) return
    const found = organizations.find(item => item.id === organizationId.value)
    if (!found) error.value = 'Diese Organisation gibt es nicht.'
    else {
      const allowed = await enter(found)
      if (ticket !== generation) return
      if (allowed) organization.value = found
      else error.value = accessRequired
    }
  }
  catch (e) {
    if (ticket === generation) error.value = accountApiError(e, 'Die Organisation konnte nicht geladen werden.')
  }
  finally { if (ticket === generation) loading.value = false }
}
onMounted(load)
watch([organizationId, () => user.value.id], load)
// Eine schon geladene Organisation bleibt stehen, damit Eingaben nicht verloren gehen.
watch(cleared, (value) => { if (value && !organization.value) void load() })
onBeforeUnmount(() => { generation++ })

const area = computed(() => platformOrganizationAdministration(organization.value?.status === 'active'))
</script>

<template>
  <AdministrationPage
    v-if="organization"
    :key="organization.id"
    :title="organization.name"
    :area="area"
    show-back
    parent-label="Organisationen"
    :parent-to="organizationsPath"
  >
    <template #meta>
      <Badge :variant="organization.status === 'suspended' ? 'destructive' : 'secondary'">
        {{ organizationStatusLabels[organization.status] }}
      </Badge>
    </template>
    <template #actions>
      <OrganizationAccessStatus class="hidden md:flex" :organization-id="organization.id" :ending="ending" @end="endAccess">
        <Button v-if="organization.status === 'active'" size="sm" :disabled="ending || switching" @click="open">Organisation öffnen</Button>
      </OrganizationAccessStatus>
    </template>
    <!-- Im schmalen Seitenkopf ist auf dem Handy kein Platz. -->
    <template #context>
      <OrganizationAccessStatus class="flex-wrap justify-between pt-3 md:hidden" :organization-id="organization.id" :ending="ending" @end="endAccess">
        <Button v-if="organization.status === 'active'" size="sm" :disabled="ending || switching" @click="open">Organisation öffnen</Button>
      </OrganizationAccessStatus>
    </template>
    <template #default="{ tab }">
      <div v-show="accessible" class="flex min-h-0 min-w-0 flex-1 flex-col">
        <PlatformOrganizationDetailsPanel v-if="tab === 'daten'" v-model="organization" />
        <PlatformOrganizationModulesPanel v-else-if="tab === 'module'" :organization-id="organization.id" />
        <UserManagementView v-else-if="tab === 'mitglieder'" scope="organization" :organization="organization" />
        <AuditLogView
          v-else-if="tab === 'protokoll'" :platform="true"
          :organization-id="organization.id" :organization-name="organization.name"
        />
      </div>
      <div v-if="!accessible" class="flex flex-wrap items-center gap-2 py-4">
        <p role="status" class="text-sm text-muted-foreground">{{ accessRequired }}</p>
        <Button variant="outline" size="sm" :disabled="ending" @click="resume">Zugriff starten</Button>
      </div>
    </template>
  </AdministrationPage>

  <PageHeader
    v-else title="Organisation" show-back parent-label="Organisationen" :parent-to="organizationsPath"
    @back="navigateTo(organizationsPath)"
  >
    <AdminNoticeGate>
      <p v-if="loading" role="status" class="py-4 text-sm text-muted-foreground">Organisation wird geladen …</p>
      <div v-else class="flex flex-wrap items-center gap-2 py-4">
        <p role="alert" class="text-sm text-destructive">{{ error }}</p>
        <Button variant="outline" size="sm" @click="load">Erneut versuchen</Button>
      </div>
    </AdminNoticeGate>
  </PageHeader>
</template>

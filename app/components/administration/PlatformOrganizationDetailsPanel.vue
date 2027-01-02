<script setup lang="ts">
import { computed, ref } from 'vue'
import { Archive, Lock, Unlock } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import OrganizationDetailsForm from '@/components/administration/OrganizationDetailsForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'
import type { OrganizationStatus, PlatformOrganization } from '@/types/dto/organizationCreation'

const organization = defineModel<PlatformOrganization>({ required: true })
const { user, fetchUser } = useCurrentUser()
const canEdit = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const editable = computed(() => canEdit.value && organization.value.status === 'active')

const busy = ref(false)
const saving = ref(false)
const error = ref('')

const statusOpen = ref(false)
const visibleStatus = useAccessibleDialog(statusOpen)
const nextStatus = ref<OrganizationStatus>('active')
const statusAction = computed(() => nextStatus.value === 'active' ? 'Reaktivieren'
  : nextStatus.value === 'suspended' ? 'Sperren' : 'Archivieren')
function openStatus(status: OrganizationStatus) {
  nextStatus.value = status
  statusOpen.value = true
}
async function saveStatus() {
  if (!canEdit.value || saving.value) return
  const current = organization.value
  saving.value = true
  error.value = ''
  try {
    const result = await organizationApi.updateStatus(current.id, nextStatus.value, current.status)
    organization.value = { ...current, status: result.status }
    toast.success('Der Organisationsstatus wurde geändert.')
    // Refresh server-confirmed memberships; never grant a local membership on reactivation.
    try { await fetchUser() }
    catch { toast.warning('Bitte melde dich erneut an, um deine Organisationen zu aktualisieren.') }
  }
  catch (e) {
    error.value = accountApiError(e, 'Der Organisationsstatus konnte nicht geändert werden.')
  }
  finally { saving.value = false }
}
</script>

<template>
  <div class="flex flex-col gap-4 py-4">
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <OrganizationDetailsForm
      v-model:busy="busy" :organization="organization" scope="platform" :editable="editable"
      :hint="canEdit && !editable ? 'Gesperrte und archivierte Organisationen lassen sich erst nach dem Reaktivieren bearbeiten.' : undefined"
      @saved="changes => organization = { ...organization, ...changes }"
    />

    <Card v-if="canEdit" variant="tonal">
      <CardHeader>
        <CardTitle>Zugang</CardTitle>
        <CardDescription>Beim Sperren oder Archivieren verlieren Mitglieder den Zugriff. Daten und Mitgliedschaften bleiben erhalten.</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-wrap gap-2">
        <Button v-if="organization.status !== 'active'" variant="outline" :disabled="saving || busy" @click="openStatus('active')">
          <Unlock class="size-4" aria-hidden="true" /> Reaktivieren
        </Button>
        <Button v-if="organization.status === 'active'" variant="destructive" :disabled="saving || busy" @click="openStatus('suspended')">
          <Lock class="size-4" aria-hidden="true" /> Sperren
        </Button>
        <Button v-if="organization.status !== 'archived'" variant="outline" :disabled="saving || busy" @click="openStatus('archived')">
          <Archive class="size-4" aria-hidden="true" /> Archivieren
        </Button>
      </CardContent>
    </Card>

    <ConfirmDialog
      v-model:open="visibleStatus"
      :title="`Organisation ${statusAction.toLowerCase()}?`"
      :description="nextStatus === 'active'
        ? `„${organization.name}“ wird wieder für ihre aktiven Mitglieder verfügbar.`
        : `„${organization.name}“ wird für Mitglieder unzugänglich. Alle Daten und Mitgliedschaften bleiben erhalten. Du kannst die Organisation später reaktivieren.`"
      :confirm-label="statusAction"
      :destructive="nextStatus !== 'active'"
      @confirm="saveStatus"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { Archive, Lock, Unlock } from '@lucide/vue'
import { toast } from 'vue-sonner'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import OrganizationLogoPicker from '@/components/administration/OrganizationLogoPicker.vue'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { isValidOrganizationName, isValidOrganizationSlug } from '@/lib/organizationSlug'
import { accountApiError } from '@/services/accountApi'
import { organizationApi } from '@/services/organizationApi'
import type { OrganizationStatus, PlatformOrganization } from '@/types/dto/organizationCreation'

const organization = defineModel<PlatformOrganization>({ required: true })
const { user, activeOrganizationId, fetchUser } = useCurrentUser()
const canEdit = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const editable = computed(() => canEdit.value && organization.value.status === 'active')

const name = ref(organization.value.name)
const slug = ref(organization.value.slug)
const description = ref(organization.value.description ?? '')
const logo = ref('')
const logoValid = ref(true)
const logoPicker = ref(0)
const saving = ref(false)
const error = ref('')

const detailsDirty = computed(() => name.value.trim() !== organization.value.name
  || slug.value.trim() !== organization.value.slug
  || (description.value.trim() || null) !== organization.value.description)
const dirty = computed(() => editable.value && (detailsDirty.value || !!logo.value))
const valid = computed(() => isValidOrganizationName(name.value.trim()) && isValidOrganizationSlug(slug.value.trim())
  && description.value.trim().length <= 2000 && logoValid.value)

function reset() {
  name.value = organization.value.name
  slug.value = organization.value.slug
  description.value = organization.value.description ?? ''
  clearLogo()
  error.value = ''
}
function clearLogo() {
  logo.value = ''
  logoValid.value = true
  logoPicker.value++
}

async function save() {
  if (!dirty.value || !valid.value || saving.value) return
  const current = organization.value
  const membership = user.value.organizations.find(item => item.id === current.id)
  saving.value = true
  error.value = ''
  try {
    if (detailsDirty.value) {
      const result = await organizationApi.updateDetails(current.id, {
        name: name.value.trim(), slug: slug.value.trim(), description: description.value.trim() || null,
        expected: { name: current.name, slug: current.slug, description: current.description },
      })
      organization.value = { ...current, name: result.name, slug: result.slug, description: result.description }
      if (membership) {
        Object.assign(membership, { name: result.name, slug: result.slug, description: result.description })
        if (activeOrganizationId.value === current.id) user.value.organization = result.name
      }
    }
    if (logo.value) {
      const { logoKey } = await organizationApi.updateLogo(current.id, logo.value.split(',')[1]!)
      organization.value = { ...organization.value, logoKey }
      if (membership) membership.logoKey = logoKey
      clearLogo()
    }
    toast.success('Die Organisationsdaten wurden gespeichert.')
  }
  catch (e) {
    error.value = accountApiError(e, 'Die Organisationsdaten konnten nicht gespeichert werden.')
  }
  finally { saving.value = false }
}

const statusOpen = ref(false)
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
    reset()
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
    <Card variant="tonal">
      <CardHeader>
        <CardTitle>Organisationsdaten</CardTitle>
        <CardDescription v-if="canEdit && !editable">Gesperrte und archivierte Organisationen lassen sich erst nach dem Reaktivieren bearbeiten.</CardDescription>
      </CardHeader>
      <CardContent>
        <form class="flex max-w-xl flex-col gap-4" @submit.prevent="save">
          <OrganizationLogoPicker
            v-if="editable" id="organization-logo" :key="logoPicker" v-model="logo" label="Organisationsbild"
            :logo-key="organization.logoKey" :disabled="saving" @valid="logoValid = $event"
          />
          <div class="flex flex-col gap-2">
            <Label for="organization-name">Name</Label>
            <Input id="organization-name" v-model="name" maxlength="150" required :disabled="!editable || saving" />
          </div>
          <div class="flex flex-col gap-2">
            <Label for="organization-slug">Eindeutige Kennung</Label>
            <Input id="organization-slug" v-model="slug" maxlength="100" required :disabled="!editable || saving" aria-describedby="organization-slug-help" />
            <p id="organization-slug-help" class="text-xs text-muted-foreground">Kleinbuchstaben, Zahlen und Bindestriche. Die Kennung bleibt bei einer Namensänderung erhalten.</p>
          </div>
          <div class="flex flex-col gap-2">
            <Label for="organization-description">Beschreibung (optional)</Label>
            <Textarea id="organization-description" v-model="description" maxlength="2000" :disabled="!editable || saving" />
          </div>
          <div v-if="editable" class="flex flex-wrap gap-2">
            <Button type="submit" :disabled="saving || !dirty || !valid">{{ saving ? 'Wird gespeichert …' : 'Speichern' }}</Button>
            <Button type="button" variant="outline" :disabled="saving || !dirty" @click="reset">Verwerfen</Button>
          </div>
        </form>
      </CardContent>
    </Card>

    <Card v-if="canEdit" variant="tonal">
      <CardHeader>
        <CardTitle>Zugang</CardTitle>
        <CardDescription>Beim Sperren oder Archivieren verlieren Mitglieder den Zugriff. Daten und Mitgliedschaften bleiben erhalten.</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-wrap gap-2">
        <Button v-if="organization.status !== 'active'" variant="outline" :disabled="saving || dirty" @click="openStatus('active')">
          <Unlock class="size-4" aria-hidden="true" /> Reaktivieren
        </Button>
        <Button v-if="organization.status === 'active'" variant="destructive" :disabled="saving || dirty" @click="openStatus('suspended')">
          <Lock class="size-4" aria-hidden="true" /> Sperren
        </Button>
        <Button v-if="organization.status !== 'archived'" variant="outline" :disabled="saving || dirty" @click="openStatus('archived')">
          <Archive class="size-4" aria-hidden="true" /> Archivieren
        </Button>
      </CardContent>
    </Card>

    <ConfirmDialog
      v-model:open="statusOpen"
      :title="`Organisation ${statusAction.toLowerCase()}?`"
      :description="nextStatus === 'active'
        ? `„${organization.name}“ wird wieder für ihre aktiven Mitglieder verfügbar.`
        : `„${organization.name}“ wird für Mitglieder unzugänglich. Alle Daten und Mitgliedschaften bleiben erhalten. Du kannst die Organisation später reaktivieren.`"
      :confirm-label="statusAction"
      :destructive="nextStatus !== 'active'"
      @confirm="saveStatus"
    />
    <UnsavedChangesGuard :dirty="dirty" />
  </div>
</template>

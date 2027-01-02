<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import OrganizationLogoPicker from '@/components/administration/OrganizationLogoPicker.vue'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { isValidOrganizationName, isValidOrganizationSlug } from '@/lib/organizationSlug'
import { accountApiError } from '@/services/accountApi'
import { isTemporaryOrganization } from '@/lib/organizationAccess'
import { organizationApi } from '@/services/organizationApi'
import type { OrganizationDetailsRequest } from '@/types/dto/organizationCreation'

type Details = OrganizationDetailsRequest & { id: string; logoKey: string | null; inventoryCodeLocked?: boolean }

const props = defineProps<{
  organization: Details
  /** `platform` darf auch die Kennung ändern, `organization` speichert als Admin der eigenen Organisation. */
  scope: 'platform' | 'organization'
  editable: boolean
  hint?: string
}>()
const emit = defineEmits<{ saved: [changes: Partial<Details>] }>()
/** Meldet ungespeicherte oder gerade laufende Änderungen an die umgebende Ansicht. */
const busy = defineModel<boolean>('busy', { default: false })

const { user, activeOrganizationId } = useCurrentUser()
const baseline = ref<Details>({ ...props.organization })
const name = ref('')
const slug = ref('')
const description = ref('')
const inventoryCode = ref('')
const inventoryCodeEditable = computed(() => props.editable && !baseline.value.inventoryCodeLocked)
const suggestedCode = computed(() => (name.value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().match(/[A-Z0-9]+/g) ?? []).map(word => word.slice(0, 3)).join('').slice(0, 6))
const logo = ref('')
const logoValid = ref(true)
const logoPicker = ref(0)
const saving = ref(false)
const error = ref('')

const slugEditable = computed(() => props.scope === 'platform' && props.editable)
const detailsDirty = computed(() => name.value.trim() !== baseline.value.name
  || slug.value.trim() !== baseline.value.slug
  || (inventoryCode.value.trim().toUpperCase() || null) !== (baseline.value.inventoryCode ?? null)
  || (description.value.trim() || null) !== baseline.value.description)
const dirty = computed(() => props.editable && (detailsDirty.value || !!logo.value))
const valid = computed(() => isValidOrganizationName(name.value.trim()) && isValidOrganizationSlug(slug.value.trim())
  && (!inventoryCode.value || /^[A-Z0-9]{2,6}$/.test(inventoryCode.value.trim().toUpperCase()))
  && (!baseline.value.inventoryCode || !!inventoryCode.value.trim())
  && description.value.trim().length <= 2000 && logoValid.value)

function clearLogo() {
  logo.value = ''
  logoValid.value = true
  logoPicker.value++
}
function reset() {
  baseline.value = { ...props.organization, description: props.organization.description || null }
  name.value = baseline.value.name
  slug.value = baseline.value.slug
  inventoryCode.value = baseline.value.inventoryCode ?? ''
  description.value = baseline.value.description ?? ''
  clearLogo()
  error.value = ''
}
reset()
// Live-Aktualisierungen übernehmen, aber nie einen Entwurf überschreiben.
watch(() => props.organization, () => { if (!dirty.value && !saving.value) reset() }, { deep: true })
watch(() => dirty.value || saving.value, value => { busy.value = value })

function apply(changes: Partial<Details>) {
  Object.assign(baseline.value, changes)
  const membership = user.value.organizations.find(item => item.id === baseline.value.id)
  if (membership) {
    Object.assign(membership, changes)
    if (activeOrganizationId.value === membership.id && !isTemporaryOrganization(membership)) user.value.organization = membership.name
  }
  emit('saved', changes)
}

async function save() {
  if (!dirty.value || !valid.value || saving.value) return
  const { id, name: previousName, slug: previousSlug, description: previousDescription } = baseline.value
  saving.value = true
  error.value = ''
  try {
    if (detailsDirty.value) {
      const result = await organizationApi.updateDetails(id, {
        name: name.value.trim(), slug: slug.value.trim(), description: description.value.trim() || null,
        inventoryCode: inventoryCode.value.trim().toUpperCase() || null,
        expected: { name: previousName, slug: previousSlug, description: previousDescription, inventoryCode: baseline.value.inventoryCode ?? null },
      }, props.scope)
      apply({ name: result.name, slug: result.slug, description: result.description, inventoryCode: result.inventoryCode, inventoryCodeLocked: result.inventoryCodeLocked })
    }
    if (logo.value) {
      const { logoKey } = await organizationApi.updateLogo(id, logo.value.split(',')[1]!, props.scope)
      apply({ logoKey })
      clearLogo()
    }
    toast.success('Die Organisationsdaten wurden gespeichert.')
  }
  catch (e) {
    error.value = accountApiError(e, 'Die Organisationsdaten konnten nicht gespeichert werden.')
  }
  finally { saving.value = false }
}
</script>

<template>
  <Card variant="tonal">
    <CardHeader>
      <CardTitle>Organisationsdaten</CardTitle>
      <CardDescription v-if="hint">{{ hint }}</CardDescription>
    </CardHeader>
    <CardContent>
      <form class="flex max-w-xl flex-col gap-4" @submit.prevent="save">
        <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
        <OrganizationLogoPicker
          v-if="editable" id="organization-logo" :key="logoPicker" v-model="logo" label="Organisationsbild"
          :logo-key="baseline.logoKey" :disabled="saving" @valid="logoValid = $event"
        />
        <div class="flex flex-col gap-2">
          <Label for="organization-name">Name</Label>
          <Input id="organization-name" v-model="name" maxlength="150" required :disabled="!editable || saving" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="organization-slug">Eindeutige Kennung</Label>
          <Input id="organization-slug" v-model="slug" maxlength="100" required :disabled="!slugEditable || saving" aria-describedby="organization-slug-help" />
          <p id="organization-slug-help" class="text-xs text-muted-foreground">
            {{ scope === 'platform'
              ? 'Kleinbuchstaben, Zahlen und Bindestriche. Die Kennung bleibt bei einer Namensänderung erhalten.'
              : 'Die Kennung ändert nur die Tool-Verwaltung.' }}
          </p>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="organization-inventory-code">Inventarkürzel</Label>
          <Input id="organization-inventory-code" v-model="inventoryCode" maxlength="6" :placeholder="suggestedCode" :disabled="!inventoryCodeEditable || saving" aria-describedby="organization-inventory-code-help" />
          <p id="organization-inventory-code-help" class="text-xs text-muted-foreground">{{ baseline.inventoryCodeLocked ? 'Nach der ersten Nummernvergabe ist das Kürzel unveränderlich.' : '2 bis 6 Buchstaben oder Zahlen. Beispiel: DBS-000001. Lege das Kürzel vor der nächsten Materialerstellung fest.' }}</p>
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
      <UnsavedChangesGuard :dirty="dirty" />
    </CardContent>
  </Card>
</template>

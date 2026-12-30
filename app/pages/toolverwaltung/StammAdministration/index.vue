<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { ArrowRight, Archive, Building2, ImagePlus, Lock, Pencil, Plus, RefreshCw, Settings2, Unlock } from '@lucide/vue'

import PageHeader from '@/components/common/PageHeader.vue'
import AppModal from '@/components/common/AppModal.vue'
import ConfirmDialog from '@/components/common/ConfirmDialog.vue'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Separator } from '@/components/ui/separator'
import {
  Card, CardHeader, CardTitle, CardDescription, CardContent,
} from '@/components/ui/card'
import { getOrganizationLogo } from '@/lib/commonVariables'
import { organizationModules, isModuleSettings, type OrganizationModuleKey, type OrganizationModuleSettings } from '@/lib/organizationModules'
import { organizationApi } from '@/services/organizationApi'
import type { ManagedOrganization } from '@/types/dto/userManagement'
import type { CreatedOrganization, OrganizationStatus, PlatformOrganization } from '@/types/dto/organizationCreation'

const { user, activeOrganizationId, fetchUser } = useCurrentUser()
const { hasPermission } = usePermissions()
const platformAdmin = computed(() => user.value.platformRoles.includes('PlatformAdmin'))
const canRead = computed(() => !!user.value.id && hasPermission('Organization.view', 'platform'))
const organizationContext = computed(() => canRead.value ? JSON.stringify([user.value.id, platformAdmin.value]) : null)
let contextEpoch = 0
const organizations = ref<PlatformOrganization[]>([])
const search = ref('')
const statusFilter = ref<'all' | OrganizationStatus>('all')
const statusLabels: Record<OrganizationStatus, string> = {
  active: 'Aktiv', suspended: 'Gesperrt', archived: 'Archiviert',
}
const statusFilters = [
  { value: 'all', label: 'Alle' },
  { value: 'active', label: 'Aktiv' },
  { value: 'suspended', label: 'Gesperrt' },
  { value: 'archived', label: 'Archiviert' },
] as const
const statusOpen = ref(false)
const statusTarget = ref<PlatformOrganization | null>(null)
const nextStatus = ref<OrganizationStatus>('active')
const statusSaving = ref(false)
const statusError = ref('')
const statusNotice = ref('')
const activeCount = computed(() => organizations.value.filter(org => org.status === 'active').length)
const statusAction = computed(() => nextStatus.value === 'active' ? 'Reaktivieren'
  : nextStatus.value === 'suspended' ? 'Sperren' : 'Archivieren')

function openStatus(org: PlatformOrganization, status: OrganizationStatus) {
  if (!platformAdmin.value || loading.value || saving.value || statusSaving.value || org.status === status) return
  statusTarget.value = org
  nextStatus.value = status
  statusError.value = ''
  statusNotice.value = ''
  statusOpen.value = true
}

async function saveStatus() {
  const epoch = contextEpoch
  const org = statusTarget.value
  const status = nextStatus.value
  const actor = user.value.id
  if (!org || !platformAdmin.value || statusSaving.value) return
  statusSaving.value = true
  statusError.value = ''
  try {
    const result = await organizationApi.updateStatus(org.id, status, org.status)
    if (epoch !== contextEpoch || actor !== user.value.id || !platformAdmin.value) return
    if (result.id !== org.id || result.status !== status) throw new Error('Unerwartete API-Antwort')
    organizations.value = organizations.value.map(item => item.id === org.id ? result : item)
    if (created.value?.id === org.id && status !== 'active') created.value = null
    statusNotice.value = `Organisation „${org.name}“: ${statusLabels[status]}.`
    // Refresh server-confirmed memberships; never grant a local membership on reactivation.
    try { await fetchUser() } catch { statusNotice.value += ' Bitte melde dich erneut an, um den Organisationskontext zu aktualisieren.' }
  } catch (e) {
    if (epoch !== contextEpoch) return
    if (epoch !== contextEpoch || actor !== user.value.id) return
    const response = e as { statusCode?: number; data?: { detail?: string } }
    statusError.value = response.data?.detail || (response.statusCode === 409
      ? 'Der Status wurde zwischenzeitlich geändert. Aktualisiere die Liste.'
      : 'Der Organisationsstatus konnte nicht geändert werden.')
  } finally {
    if (epoch === contextEpoch) statusSaving.value = false
  }
}
const loading = ref(false)
const error = ref('')
const loaded = ref(false)
const createOpen = ref(false)
const editingLogo = ref<ManagedOrganization | null>(null)
const editingDetails = ref<CreatedOrganization | null>(null)
const detailsLoading = ref(false)
const detailsError = ref('')
const detailsNotice = ref('')
const logoNotice = ref('')
const saving = ref(false)
const createError = ref('')
const created = ref<ManagedOrganization | null>(null)
const name = ref('')
const slug = ref('')
const description = ref('')
const slugEdited = ref(false)
const logoInput = ref<HTMLInputElement | null>(null)
const logoPreview = ref('')
const logoError = ref('')
const logoProcessing = ref(false)
let logoSelection = 0

function clearLogo() {
  logoSelection++
  logoPreview.value = ''
  logoError.value = ''
  logoProcessing.value = false
  if (logoInput.value) logoInput.value.value = ''
}

async function selectLogo(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  clearLogo()
  const selection = logoSelection
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    logoError.value = 'Bitte wähle ein PNG-, JPG- oder WebP-Bild mit maximal 5 MB.'
    return
  }
  logoProcessing.value = true
  let bitmap: ImageBitmap | undefined
  try {
    bitmap = await createImageBitmap(file)
    if (!bitmap.width || !bitmap.height || bitmap.width * bitmap.height > 20_000_000) {
      throw new Error('Das Bild darf höchstens 20 Megapixel groß sein.')
    }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Das Bild konnte nicht verarbeitet werden.')
    const scale = Math.min(256 / bitmap.width, 256 / bitmap.height)
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    context.drawImage(bitmap, Math.floor((256 - width) / 2), Math.floor((256 - height) / 2), width, height)
    const preview = canvas.toDataURL('image/png')
    if (!preview.startsWith('data:image/png;base64,') || preview.length > 400_022) {
      throw new Error('Das Bild konnte nicht als kompaktes PNG gespeichert werden.')
    }
    if (selection === logoSelection) logoPreview.value = preview
  } catch (e) {
    if (selection === logoSelection) {
      logoError.value = e instanceof Error ? e.message : 'Das Bild konnte nicht geöffnet werden.'
    }
  } finally {
    bitmap?.close()
    if (selection === logoSelection) logoProcessing.value = false
  }
}

watch(createOpen, open => { if (!open) { clearLogo(); editingLogo.value = null; editingDetails.value = null } })

function suggestSlug(value: string) {
  return value.trim().toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 100).replace(/-+$/g, '')
}

watch(name, value => {
  if (!slugEdited.value) slug.value = suggestSlug(value)
})

const validCreate = computed(() => {
  const trimmedName = name.value.trim()
  return platformAdmin.value && trimmedName.length > 0 && trimmedName.length <= 150
    && !/[\x00-\x1f\x7f-\x9f]/.test(trimmedName)
    && slug.value.length <= 100 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.value)
    && description.value.trim().length <= 2000
    && !logoProcessing.value && !logoError.value
})

function openCreate() {
  if (!platformAdmin.value || saving.value || detailsLoading.value) return
  editingDetails.value = null
  editingLogo.value = null
  name.value = ''
  slug.value = ''
  slugEdited.value = false
  description.value = ''
  clearLogo()
  createError.value = ''
  createOpen.value = true
}

const detailsDirty = computed(() => !!editingDetails.value && (name.value.trim() !== editingDetails.value.name
  || slug.value.trim() !== editingDetails.value.slug
  || (description.value.trim() || null) !== editingDetails.value.description))
const validSave = computed(() => editingLogo.value
  ? platformAdmin.value && !!logoPreview.value && !logoProcessing.value && !logoError.value
  : validCreate.value && (!editingDetails.value || detailsDirty.value))

function openLogo(org: ManagedOrganization) {
  if (!platformAdmin.value || saving.value || detailsLoading.value) return
  editingDetails.value = null
  clearLogo()
  createError.value = ''
  logoNotice.value = ''
  editingLogo.value = org
  createOpen.value = true
}

async function openDetails(org: ManagedOrganization) {
  const epoch = contextEpoch
  if (!platformAdmin.value || saving.value || loading.value || detailsLoading.value) return
  const actor = user.value.id
  detailsLoading.value = true
  detailsError.value = ''
  detailsNotice.value = ''
  try {
    const result = await organizationApi.getDetails(org.id)
    if (epoch !== contextEpoch || actor !== user.value.id || !platformAdmin.value) return
    if (result.id !== org.id || result.status !== 'active' || typeof result.name !== 'string'
      || typeof result.slug !== 'string' || (result.description !== null && typeof result.description !== 'string')) {
      throw new Error('Unerwartete API-Antwort')
    }
    editingLogo.value = null
    clearLogo()
    editingDetails.value = result
    slugEdited.value = true
    name.value = result.name
    slug.value = result.slug
    description.value = result.description ?? ''
    createError.value = ''
    createOpen.value = true
  } catch (e) {
    if (epoch !== contextEpoch) return
    if (epoch !== contextEpoch || actor !== user.value.id) return
    const response = e as { data?: { detail?: string } }
    detailsError.value = response.data?.detail || 'Die Organisationsdaten konnten nicht geladen werden.'
  } finally {
    if (epoch === contextEpoch) detailsLoading.value = false
  }
}

async function saveDetails() {
  const epoch = contextEpoch
  const org = editingDetails.value
  if (!org || !validSave.value || saving.value) return
  const actor = user.value.id
  saving.value = true
  createError.value = ''
  try {
    const result = await organizationApi.updateDetails(org.id, {
      name: name.value.trim(), slug: slug.value.trim(), description: description.value.trim() || null,
      expected: { name: org.name, slug: org.slug, description: org.description },
    })
    if (epoch !== contextEpoch || actor !== user.value.id || !platformAdmin.value) return
    if (result.id !== org.id || result.status !== 'active' || typeof result.name !== 'string'
      || typeof result.slug !== 'string' || (result.description !== null && typeof result.description !== 'string')) {
      throw new Error('Unerwartete API-Antwort')
    }
    organizations.value = organizations.value.map(item => item.id === org.id ? result : item)
    if (created.value?.id === org.id) created.value = { ...created.value, name: result.name }
    const membership = user.value.organizations.find(item => item.id === org.id)
    if (membership) {
      Object.assign(membership, { name: result.name, slug: result.slug, description: result.description })
      if (activeOrganizationId.value === org.id) user.value.organization = result.name
    }
    createOpen.value = false
    detailsNotice.value = 'Die Organisationsdaten wurden gespeichert.'
  } catch (e) {
    if (epoch !== contextEpoch) return
    if (epoch !== contextEpoch || actor !== user.value.id) return
    const response = e as { statusCode?: number; data?: { detail?: string } }
    createError.value = response.data?.detail || (response.statusCode === 409
      ? 'Die Organisationsdaten wurden geändert oder die Kennung ist bereits vergeben. Öffne den Dialog erneut.'
      : 'Die Organisationsdaten konnten nicht gespeichert werden.')
  } finally {
    if (epoch === contextEpoch) saving.value = false
  }
}

async function saveOrganization() {
  const epoch = contextEpoch
  if (editingDetails.value) return saveDetails()
  if (!editingLogo.value) return createOrganization()
  if (!validSave.value || saving.value) return
  const org = editingLogo.value
  saving.value = true
  createError.value = ''
  try {
    const { logoKey } = await organizationApi.updateLogo(org.id, logoPreview.value.split(',')[1]!)
    if (epoch !== contextEpoch || !platformAdmin.value) return
    organizations.value = organizations.value.map(item => item.id === org.id ? { ...item, logoKey } : item)
    const membership = user.value.organizations.find(item => item.id === org.id)
    if (membership) membership.logoKey = logoKey
    createOpen.value = false
    logoNotice.value = 'Das Organisationsbild wurde gespeichert.'
  } catch (e) {
    if (epoch !== contextEpoch) return
    const response = e as { statusCode?: number; data?: { detail?: string } }
    createError.value = response.data?.detail || 'Das Organisationsbild konnte nicht gespeichert werden.'
  } finally {
    if (epoch === contextEpoch) saving.value = false
  }
}

async function createOrganization() {
  const epoch = contextEpoch
  if (!validCreate.value || saving.value) return
  saving.value = true
  createError.value = ''
  try {
    const result = await organizationApi.create({
      name: name.value.trim(), slug: slug.value, description: description.value.trim() || null,
      logoPngBase64: logoPreview.value ? logoPreview.value.split(',')[1] : null,
    })
    if (epoch !== contextEpoch || !platformAdmin.value) return
    created.value = { id: result.id, name: result.name, logoKey: result.logoKey }
    createOpen.value = false
    search.value = ''
    await loadOrganizations()
  } catch (e) {
    if (epoch !== contextEpoch) return
    const response = e as { statusCode?: number; data?: { detail?: string } }
    createError.value = response.data?.detail || (response.statusCode === 403
      ? 'Nur Plattformadministratoren dürfen Organisationen anlegen.'
      : 'Die Organisation konnte nicht angelegt werden. Prüfe vor einem erneuten Versuch die Organisationsliste.')
  } finally {
    if (epoch === contextEpoch) saving.value = false
  }
}

const filteredOrganizations = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('de-DE')
  return organizations.value.filter(org => (statusFilter.value === 'all' || org.status === statusFilter.value)
    && org.name.toLocaleLowerCase('de-DE').includes(query))
})

async function loadOrganizations() {
  const epoch = contextEpoch
  if (loading.value || !canRead.value) return
  loading.value = true
  error.value = ''
  try {
    const actor = user.value.id
    const result = await organizationApi.list()
    if (epoch !== contextEpoch || actor !== user.value.id || !canRead.value) return
    if (!Array.isArray(result) || !result.every(org => typeof org.id === 'string' && typeof org.name === 'string'
      && ['active', 'suspended', 'archived'].includes(org.status))) throw new Error('Unerwartete API-Antwort')
    organizations.value = result
    loaded.value = true
  } catch {
    if (epoch !== contextEpoch) return
    organizations.value = []
    loaded.value = false
    error.value = 'Die Organisationen konnten nicht geladen werden.'
  } finally {
    if (epoch === contextEpoch) loading.value = false
  }
}

onMounted(loadOrganizations)

const modulesOpen = ref(false)
const moduleTarget = ref<ManagedOrganization | null>(null)
const moduleDraft = ref<OrganizationModuleSettings | null>(null)
const moduleBaseline = ref<OrganizationModuleSettings | null>(null)
const modulesLoading = ref(false)
const modulesSaving = ref(false)
const moduleError = ref('')
const moduleNotice = ref('')
let moduleRequest = 0
const groups = computed(() => [...new Set(organizationModules.map(module => module.group))]
  .map(group => ({ title: group, items: organizationModules.filter(module => module.group === group) })))
const activeModuleCount = computed(() => Object.values(moduleDraft.value ?? {}).filter(Boolean).length)
const modulesDirty = computed(() => !!moduleDraft.value && !!moduleBaseline.value &&
  organizationModules.some(({ key }) => moduleDraft.value?.[key] !== moduleBaseline.value?.[key]))
const canSaveModules = computed(() => platformAdmin.value && !!moduleTarget.value && !!moduleDraft.value &&
  modulesDirty.value && !modulesLoading.value && !modulesSaving.value)

watch(modulesOpen, open => {
  if (!open) {
    moduleRequest++
    moduleTarget.value = null
    moduleDraft.value = null
    moduleBaseline.value = null
    modulesLoading.value = false
    moduleError.value = ''
  }
})

async function loadModules() {
  const epoch = contextEpoch
  const target = moduleTarget.value
  if (!target || !platformAdmin.value || modulesSaving.value) return
  const actor = user.value.id
  const request = ++moduleRequest
  modulesLoading.value = true
  moduleError.value = ''
  moduleDraft.value = null
  moduleBaseline.value = null
  try {
    const result = await organizationApi.getModules(target.id)
    if (epoch !== contextEpoch || request !== moduleRequest || !modulesOpen.value || actor !== user.value.id) return
    if (!isModuleSettings(result)) throw new Error('Unerwartete API-Antwort')
    moduleDraft.value = { ...result }
    moduleBaseline.value = { ...result }
  } catch (e) {
    if (epoch !== contextEpoch) return
    if (epoch !== contextEpoch || request !== moduleRequest) return
    const response = e as { data?: { detail?: string } }
    moduleError.value = response.data?.detail || 'Die Moduleinstellungen konnten nicht geladen werden.'
  } finally {
    if (request === moduleRequest) modulesLoading.value = false
  }
}

function openModules(org: ManagedOrganization) {
  if (!platformAdmin.value || loading.value || saving.value || modulesSaving.value) return
  moduleNotice.value = ''
  moduleTarget.value = org
  modulesOpen.value = true
  void loadModules()
}

function setModuleEnabled(key: OrganizationModuleKey, value: boolean) {
  if (!platformAdmin.value || modulesLoading.value || modulesSaving.value || !moduleDraft.value) return
  moduleDraft.value[key] = value
}

async function saveModules() {
  const epoch = contextEpoch
  const target = moduleTarget.value
  const draft = moduleDraft.value
  const baseline = moduleBaseline.value
  if (!canSaveModules.value || !target || !draft || !baseline) return
  const actor = user.value.id
  modulesSaving.value = true
  moduleError.value = ''
  try {
    const result = await organizationApi.updateModules(target.id, { ...draft }, { ...baseline })
    if (epoch !== contextEpoch || actor !== user.value.id || !platformAdmin.value) return
    if (!isModuleSettings(result)) throw new Error('Unerwartete API-Antwort')
    // Update only the matching member context after the server confirms the save.
    const membership = user.value.organizations.find(item => item.id === target.id)
    if (membership) membership.modules = { ...result }
    modulesOpen.value = false
    moduleNotice.value = `Moduleinstellungen für „${target.name}“ gespeichert.`
  } catch (e) {
    if (epoch !== contextEpoch) return
    const response = e as { data?: { detail?: string } }
    moduleError.value = response.data?.detail || 'Die Moduleinstellungen konnten nicht gespeichert werden. Prüfe sie vor einem erneuten Versuch.'
  } finally {
    if (epoch === contextEpoch) modulesSaving.value = false
  }
}
function resetOrganizationContext() {
  contextEpoch++
  moduleRequest++
  organizations.value = []
  loaded.value = false
  loading.value = false
  saving.value = false
  statusSaving.value = false
  detailsLoading.value = false
  modulesLoading.value = false
  modulesSaving.value = false
  createOpen.value = false
  statusOpen.value = false
  modulesOpen.value = false
  created.value = null
  editingDetails.value = null
  editingLogo.value = null
  statusTarget.value = null
  moduleTarget.value = null
  moduleDraft.value = null
  moduleBaseline.value = null
  name.value = ''
  slug.value = ''
  description.value = ''
  clearLogo()
  for (const state of [error, statusError, statusNotice, detailsError, detailsNotice, logoNotice, createError, moduleError, moduleNotice]) state.value = ''
}
watch(organizationContext, () => { resetOrganizationContext(); void loadOrganizations() }, { flush: 'sync' })
onBeforeUnmount(resetOrganizationContext)
</script>

<template>
  <PageHeader
    title="Organisationsverwaltung"
    meta="Stämme und ihre Benutzerverwaltung."
    show-back
    parent-label="Administration"
    parent-to="/toolverwaltung"
    @back="navigateTo('/toolverwaltung')"
  >
    <template #actions>
      <Button v-if="platformAdmin" :disabled="saving || loading || detailsLoading || statusSaving" @click="openCreate">
        <Plus class="size-4" aria-hidden="true" /> Organisation anlegen
      </Button>
    </template>
    <div class="flex flex-col gap-4 py-4">
      <p v-if="statusNotice" role="status" class="text-sm text-muted-foreground">{{ statusNotice }}</p>
      <p v-if="statusError" role="alert" class="text-sm text-destructive">{{ statusError }}</p>
      <p v-if="statusSaving" role="status" class="text-sm text-muted-foreground">Organisationsstatus wird gespeichert …</p>
      <p v-if="detailsNotice" role="status" class="text-sm text-muted-foreground">{{ detailsNotice }}</p>
      <p v-if="detailsError" role="alert" class="text-sm text-destructive">{{ detailsError }}</p>
      <p v-if="detailsLoading" role="status" class="text-sm text-muted-foreground">Organisationsdaten werden geladen …</p>
      <p v-if="logoNotice" role="status" class="text-sm text-muted-foreground">{{ logoNotice }}</p>
      <p v-if="moduleNotice" role="status" class="text-sm text-muted-foreground">{{ moduleNotice }}</p>
      <Card v-if="created && platformAdmin" variant="tonal">
        <CardContent class="flex flex-wrap items-center justify-between gap-3" role="status">
          <span class="text-sm">Organisation „{{ created.name }}“ wurde angelegt.</span>
          <Button as-child variant="outline" size="sm">
            <NuxtLink :to="{ path: '/admin', query: { tab: 'mitglieder', organizationId: created.id } }">
              Mitglieder verwalten <ArrowRight class="size-4" aria-hidden="true" />
            </NuxtLink>
          </Button>
        </CardContent>
      </Card>
      <Card variant="tonal">
        <CardHeader>
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex flex-col gap-1">
              <CardTitle>Organisationen</CardTitle>
              <CardDescription>Aktive, gesperrte und archivierte Organisationen.</CardDescription>
            </div>
            <Badge v-if="loaded" variant="secondary">{{ activeCount }} aktiv</Badge>
          </div>
        </CardHeader>
        <CardContent class="flex flex-col gap-4">
          <p v-if="!canRead" class="text-sm text-muted-foreground">
            Du hast keine Leserechte für die Organisationsliste.
          </p>
          <template v-else>
            <div class="flex flex-wrap items-center gap-2">
              <SearchInput v-model="search" placeholder="Organisation suchen …" clearable wrapper-class="min-w-0 flex-1" />
              <Button variant="outline" :disabled="loading || saving || statusSaving" @click="loadOrganizations">
                <RefreshCw class="size-4" aria-hidden="true" /> Aktualisieren
              </Button>
            </div>
            <div class="flex flex-wrap gap-2" role="group" aria-label="Organisationsstatus filtern">
              <Button v-for="filter in statusFilters" :key="filter.value" size="sm"
                :variant="statusFilter === filter.value ? 'secondary' : 'ghost'"
                :aria-pressed="statusFilter === filter.value" @click="statusFilter = filter.value">
                {{ filter.label }}
              </Button>
            </div>
            <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
            <p v-else-if="loading" role="status" class="text-sm text-muted-foreground">Organisationen werden geladen …</p>
            <p v-else-if="loaded && !filteredOrganizations.length" class="text-sm text-muted-foreground">
              {{ organizations.length ? 'Keine passenden Organisationen gefunden.' : 'Keine Organisationen vorhanden.' }}
            </p>
            <div v-if="!error && filteredOrganizations.length" class="rounded-lg border bg-background">
              <template v-for="(org, index) in filteredOrganizations" :key="org.id">
                <Separator v-if="index > 0" />
                <div class="flex flex-wrap items-center gap-3 p-4">
                  <div class="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background">
                    <img v-if="org.status === 'active' && getOrganizationLogo(org.logoKey)" :src="getOrganizationLogo(org.logoKey) ?? undefined" alt="" class="size-full object-contain" />
                    <Building2 v-else class="size-5 text-muted-foreground" aria-hidden="true" />
                  </div>
                  <div class="min-w-0 flex-1">
                    <span class="break-words text-sm font-medium">{{ org.name }}</span>
                    <div class="mt-1">
                      <Badge :variant="org.status === 'suspended' ? 'destructive' : 'secondary'">{{ statusLabels[org.status] }}</Badge>
                    </div>
                  </div>
                  <template v-if="platformAdmin && org.status === 'active'">
                  <Button variant="outline" size="sm" :disabled="saving || loading || detailsLoading || statusSaving" @click="openDetails(org)">
                     <Pencil class="size-4" aria-hidden="true" /> Bearbeiten
                   </Button>
                   <Button variant="outline" size="sm" :disabled="saving || loading || detailsLoading || statusSaving" @click="openLogo(org)">
                    <ImagePlus class="size-4" aria-hidden="true" /> {{ org.logoKey ? 'Bild ändern' : 'Bild hochladen' }}
                  </Button>
                  <Button variant="outline" size="sm" :disabled="saving || loading || modulesSaving || statusSaving" @click="openModules(org)">
                    <Settings2 class="size-4" aria-hidden="true" /> Module
                  </Button>
                  <Button as-child variant="outline" size="sm">
                    <NuxtLink :to="{ path: '/admin', query: { tab: 'mitglieder', organizationId: org.id } }">
                      Mitglieder <ArrowRight class="size-4" aria-hidden="true" />
                    </NuxtLink>
                  </Button>
                  <Button variant="destructive" size="sm" :disabled="loading || saving || statusSaving || detailsLoading || modulesSaving" @click="openStatus(org, 'suspended')">
                    <Lock class="size-4" aria-hidden="true" /> Sperren
                  </Button>
                  </template>
                  <Button v-if="platformAdmin && org.status !== 'archived'" variant="outline" size="sm" :disabled="loading || saving || statusSaving || detailsLoading || modulesSaving" @click="openStatus(org, 'archived')">
                    <Archive class="size-4" aria-hidden="true" /> Archivieren
                  </Button>
                  <Button v-if="platformAdmin && org.status !== 'active'" variant="outline" size="sm" :disabled="loading || saving || statusSaving" @click="openStatus(org, 'active')">
                    <Unlock class="size-4" aria-hidden="true" /> Reaktivieren
                  </Button>
                </div>
              </template>
            </div>
          </template>
        </CardContent>
      </Card>

    </div>
    <ConfirmDialog
      v-if="platformAdmin"
      v-model:open="statusOpen"
      :title="`Organisation ${statusAction.toLowerCase()}?`"
      :description="nextStatus === 'active'
        ? `„${statusTarget?.name ?? ''}“ wird wieder für ihre aktiven Mitglieder verfügbar.`
        : `„${statusTarget?.name ?? ''}“ wird für Mitglieder unzugänglich. Alle Daten und Mitgliedschaften bleiben erhalten. Du kannst die Organisation später reaktivieren.`"
      :confirm-label="statusAction"
      :destructive="nextStatus !== 'active'"
      @confirm="saveStatus"
    />
    <AppModal
      v-if="platformAdmin"
      v-model:open="modulesOpen"
      title="Module verwalten"
      :description="moduleTarget?.name ?? ''"
      save-label="Module speichern"
      :loading="modulesSaving"
      :prevent-close="modulesSaving"
      :disabled="!canSaveModules"
      @save="saveModules"
    >
      <div class="flex flex-col gap-4">
        <p v-if="modulesLoading" role="status" class="text-sm text-muted-foreground">Moduleinstellungen werden geladen …</p>
        <div v-if="moduleError" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-destructive">
          {{ moduleError }}
          <Button v-if="!moduleDraft" variant="outline" size="sm" :disabled="modulesLoading" @click="loadModules">Erneut versuchen</Button>
        </div>
        <template v-if="moduleDraft">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class="text-sm text-muted-foreground">Die Einstellungen gelten für diesen Stamm. Berechtigungen bleiben zusätzlich erforderlich.</p>
            <Badge variant="secondary">{{ activeModuleCount }} / {{ organizationModules.length }} aktiv</Badge>
          </div>
          <section v-for="group in groups" :key="group.title" class="flex flex-col gap-2">
            <h3 class="text-sm font-medium text-muted-foreground">{{ group.title }}</h3>
            <div class="rounded-lg border">
              <template v-for="(module, index) in group.items" :key="module.key">
                <Separator v-if="index > 0" />
                <div class="flex items-center gap-3 p-4">
                  <div class="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <component :is="module.icon" class="size-5" aria-hidden="true" />
                  </div>
                  <div class="flex min-w-0 flex-1 flex-col gap-1">
                    <span class="text-sm font-medium">{{ module.title }}</span>
                    <span class="text-xs text-muted-foreground">{{ module.description }}</span>
                  </div>
                  <Switch :model-value="moduleDraft[module.key]" :disabled="modulesSaving"
                    :aria-label="`${module.title} aktivieren`" @update:model-value="setModuleEnabled(module.key, $event)" />
                </div>
              </template>
            </div>
          </section>
        </template>
      </div>
    </AppModal>
    <AppModal
      v-if="platformAdmin"
      v-model:open="createOpen"
      :title="editingDetails ? 'Organisation bearbeiten' : editingLogo ? 'Organisationsbild ändern' : 'Organisation anlegen'"
      :description="editingDetails ? 'Ändere die Stammdaten der Organisation.' : editingLogo ? editingLogo.name : 'Erstelle einen neuen Stamm mit den vorhandenen Standardrollen.'"
      :save-label="editingDetails ? 'Speichern' : editingLogo ? 'Bild speichern' : 'Organisation anlegen'"
      :loading="saving"
      :prevent-close="saving"
      :disabled="!validSave"
      @save="saveOrganization"
    >
      <div class="flex flex-col gap-4">
        <p v-if="createError" role="alert" class="text-sm text-destructive">{{ createError }}</p>
        <div v-if="!editingDetails" class="flex flex-col gap-2">
          <Label for="org-logo-picker">{{ editingLogo ? 'Organisationsbild' : 'Organisationsbild (optional)' }}</Label>
          <div class="flex flex-wrap items-center gap-3">
            <div class="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-background">
              <img v-if="logoPreview || getOrganizationLogo(editingLogo?.logoKey)" :src="logoPreview || getOrganizationLogo(editingLogo?.logoKey) || undefined" alt="Vorschau des Organisationsbildes" class="size-full object-contain" />
              <Building2 v-else class="size-8 text-muted-foreground" aria-hidden="true" />
            </div>
            <div class="flex flex-1 flex-col items-start gap-2">
              <input ref="logoInput" type="file" accept="image/png,image/jpeg,image/webp" class="hidden" tabindex="-1"
                :disabled="saving || logoProcessing" @change="selectLogo" />
              <Button id="org-logo-picker" type="button" variant="outline" :disabled="saving || logoProcessing" @click="logoInput?.click()">
                <ImagePlus class="size-4" aria-hidden="true" /> {{ logoPreview || editingLogo?.logoKey ? 'Bild ändern' : 'Bild auswählen' }}
              </Button>
              <Button v-if="logoPreview || logoError || logoProcessing" type="button" size="sm" variant="ghost" :disabled="saving" @click="clearLogo">
                {{ editingLogo ? 'Auswahl zurücksetzen' : 'Bild entfernen' }}
              </Button>
            </div>
          </div>
          <p class="text-xs text-muted-foreground">PNG, JPG oder WebP, maximal 5 MB. Das Bild wird ohne Zuschnitt quadratisch aufbereitet.</p>
          <p v-if="logoProcessing" role="status" class="text-sm text-muted-foreground">Bild wird vorbereitet …</p>
          <p v-if="logoError" role="alert" class="text-sm text-destructive">{{ logoError }}</p>
        </div>
        <template v-if="!editingLogo">
        <div class="flex flex-col gap-2">
          <Label for="org-name">Name der Organisation</Label>
          <Input id="org-name" v-model="name" placeholder="DPSG Stamm Don Bosco" maxlength="150" required :disabled="saving" />
        </div>
        <div class="flex flex-col gap-2">
          <Label for="org-slug">Eindeutige Kennung</Label>
          <Input id="org-slug" :model-value="slug" placeholder="dpsg-stamm-don-bosco" maxlength="100"
            required :disabled="saving" aria-describedby="org-slug-help"
            @update:model-value="value => { slugEdited = true; slug = String(value) }" />
          <p id="org-slug-help" class="text-xs text-muted-foreground">
            Kleinbuchstaben, Zahlen und Bindestriche. {{ editingDetails ? 'Die vorhandene Kennung bleibt bei einer Namensänderung erhalten.' : 'Die Kennung wird aus dem Namen vorgeschlagen.' }}
          </p>
        </div>
        <div class="flex flex-col gap-2">
          <Label for="org-description">Beschreibung (optional)</Label>
          <Textarea id="org-description" v-model="description" maxlength="2000" :disabled="saving" />
        </div>
        <p v-if="!editingDetails" class="text-sm text-muted-foreground">
          Der Stamm wird aktiv angelegt. Standardrollen und ihre Berechtigungen werden automatisch übernommen.
          Anschließend kannst du Mitglieder und Organisationsadministratoren zuordnen.
        </p>
        </template>
      </div>
    </AppModal>
  </PageHeader>
</template>

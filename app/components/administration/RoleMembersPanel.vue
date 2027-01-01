<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import SearchInput from '@/components/common/SearchInput.vue'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { accountApiError } from '@/services/accountApi'
import { organizationRoleApi, type OrganizationRole, type OrganizationRoleMember } from '@/services/organizationRoleApi'

/** Mitglieder einer Rolle; je Rolle neu einbinden (`:key`). */
const props = defineProps<{ organizationId: string; role: OrganizationRole }>()
const emit = defineEmits<{ changed: [] }>()

const { user } = useCurrentUser()
const members = ref<OrganizationRoleMember[]>([])
const search = ref('')
const appliedSearch = ref('')
const cursor = ref<string | null>(null)
const loading = ref(false)
const saving = ref(false)
const error = ref('')
let controller: AbortController | undefined

async function load(append = false) {
  controller?.abort()
  const current = controller = new AbortController()
  loading.value = true
  if (!append) { members.value = []; cursor.value = null }
  try {
    const page = await organizationRoleApi.members(props.organizationId, props.role.id, appliedSearch.value,
      append ? cursor.value ?? undefined : undefined, current.signal)
    if (current !== controller) return
    members.value = append ? [...members.value, ...page.items] : page.items
    cursor.value = page.nextCursor
  }
  catch (e) {
    if (current === controller) error.value = accountApiError(e, 'Die Mitglieder konnten nicht geladen werden.')
  }
  finally { if (current === controller) loading.value = false }
}
function runSearch() {
  error.value = ''
  appliedSearch.value = search.value.trim()
  void load()
}
async function change(member: OrganizationRoleMember) {
  if (saving.value || loading.value) return
  saving.value = true
  error.value = ''
  try {
    await organizationRoleApi.setMember(props.organizationId, props.role.id, member.id, !member.assigned)
    member.assigned = !member.assigned
    emit('changed')
  }
  catch (e) { error.value = accountApiError(e, 'Die Rollenzuweisung konnte nicht geändert werden.') }
  finally { saving.value = false }
}
onMounted(() => load())
onBeforeUnmount(() => { controller?.abort(); controller = undefined })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-center gap-2">
      <SearchInput
        v-model="search" aria-label="Mitglieder suchen" placeholder="Name suchen …" clearable
        wrapper-class="min-w-0 flex-1" :disabled="saving || loading" @keydown.enter="runSearch" @clear="runSearch"
      />
      <Button variant="outline" :disabled="saving || loading" @click="runSearch">Suchen</Button>
    </div>
    <p v-if="error" role="alert" class="text-sm text-destructive">{{ error }}</p>
    <p v-if="loading && !members.length" role="status" class="text-sm text-muted-foreground">Mitglieder werden geladen …</p>
    <p v-else-if="!members.length && !error" class="text-sm text-muted-foreground">Keine Mitglieder gefunden.</p>
    <ul class="flex flex-col gap-3">
      <li v-for="member in members" :key="member.id" class="flex items-center justify-between gap-2">
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <span class="break-words text-sm">{{ member.firstName }} {{ member.lastName }}</span>
          <Badge v-if="!member.canAssign" variant="outline">Inaktiv</Badge>
          <Badge v-if="member.assigned" variant="secondary">Zugewiesen</Badge>
        </div>
        <Button
          variant="outline" size="sm"
          :disabled="saving || loading || (!member.assigned && !member.canAssign) || (role.isSystem && member.assigned && member.id === user.id)"
          :aria-label="`${member.assigned ? 'Rolle entziehen' : 'Rolle zuweisen'}: ${member.firstName} ${member.lastName}`"
          @click="change(member)"
        >
          {{ member.assigned ? 'Entziehen' : 'Zuweisen' }}
        </Button>
      </li>
    </ul>
    <div v-if="cursor"><Button variant="outline" :disabled="saving || loading" @click="load(true)">Weitere laden</Button></div>
  </div>
</template>

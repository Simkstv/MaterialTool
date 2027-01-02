<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { toast } from 'vue-sonner'
import UnsavedChangesGuard from '@/components/administration/UnsavedChangesGuard.vue'
import AppModal from '@/components/common/AppModal.vue'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { samePermissionKeys } from '@/lib/rolePermissions'
import { accountApiError } from '@/services/accountApi'
import { organizationRoleApi, type OrganizationRole } from '@/services/organizationRoleApi'
import { userManagementApi } from '@/services/userManagementApi'
import type { ManagedUser } from '@/types/dto/userManagement'

const props = defineProps<{ organizationId: string; member: ManagedUser }>()
const open = defineModel<boolean>('open', { required: true })
const visible = useAccessibleDialog(open)
const emit = defineEmits<{ saved: [] }>()

const { user } = useCurrentUser()
const roles = ref<OrganizationRole[]>([])
const expected = props.member.roles.map(role => role.id)
const selected = ref([...expected])
const loading = ref(false)
const saving = ref(false)
const error = ref('')
const dirty = computed(() => !samePermissionKeys(expected, selected.value))
const active = computed(() => props.member.isActive && props.member.membershipStatus === 'active')

// Dieselben Grenzen prüft das Backend; hier verhindern sie nur vergebliche Versuche.
function locked(role: OrganizationRole) {
  if (!expected.includes(role.id)) return !active.value || (role.isSystem && !props.member.hasPassword)
  return role.isSystem && props.member.id === user.value.id
}
function toggle(id: string, enabled: boolean) {
  selected.value = enabled ? [...new Set([...selected.value, id])] : selected.value.filter(item => item !== id)
}
async function load() {
  loading.value = true
  error.value = ''
  try { roles.value = await organizationRoleApi.list(props.organizationId) }
  catch (e) { error.value = accountApiError(e, 'Die Rollen konnten nicht geladen werden.') }
  finally { loading.value = false }
}
async function save() {
  if (!dirty.value || !selected.value.length || saving.value) return
  saving.value = true
  error.value = ''
  try {
    await userManagementApi.setRoles(props.organizationId, props.member.id, selected.value, expected)
    toast.success('Die Rollen wurden gespeichert.')
    open.value = false
    emit('saved')
  }
  catch (e) { error.value = accountApiError(e, 'Die Rollen konnten nicht gespeichert werden.') }
  finally { saving.value = false }
}
onMounted(load)
</script>

<template>
  <AppModal
    v-model:open="visible" :title="`Rollen: ${member.firstName} ${member.lastName}`" :loading="saving" :prevent-close="saving"
    :disabled="loading || !roles.length || !dirty || !selected.length" @save="save"
  >
    <div class="flex flex-col gap-4">
      <p v-if="error" role="alert" class="flex flex-wrap items-center gap-2 text-sm text-destructive">
        {{ error }} <Button v-if="!roles.length" variant="outline" size="sm" @click="load">Erneut versuchen</Button>
      </p>
      <p v-if="loading" role="status" class="text-sm text-muted-foreground">Rollen werden geladen …</p>
      <div v-for="role in roles" :key="role.id" class="flex items-center gap-3">
        <Checkbox
          :id="`member-role-${role.id}`" :model-value="selected.includes(role.id)" :disabled="saving || locked(role)"
          @update:model-value="value => toggle(role.id, value === true)"
        />
        <Label :for="`member-role-${role.id}`" class="break-words">{{ role.name }}</Label>
      </div>
      <p v-if="roles.length" class="text-xs text-muted-foreground">
        {{ selected.length ? 'Die Rechte mehrerer Rollen gelten zusammen.' : 'Wähle mindestens eine Rolle.' }}
      </p>
    </div>
  </AppModal>
  <UnsavedChangesGuard :dirty="dirty" />
</template>

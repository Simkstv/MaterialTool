<script setup lang="ts">
import { ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import AppModal from '@/components/common/AppModal.vue'
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useCurrentUser } from '@/composables/useCurrentUser'
import { formatActionApiError } from '@/lib/actionsApiModel'
import { actionApi } from '@/services/actionApi'

const props = defineProps<{
  actionId: string
  actionTitle?: string
}>()

const open = defineModel<boolean>('open', { required: true })

const emit = defineEmits<{
  joined: [actionId: string]
}>()

const { activeOrganization } = useCurrentUser()
const code = ref('')
const error = ref('')
const loading = ref(false)

watch(open, (isOpen) => {
  if (!isOpen) return
  code.value = ''
  error.value = ''
})

async function submit() {
  const organizationId = activeOrganization.value?.id
  const entered = code.value.trim()
  const actionId = props.actionId
  if (!organizationId || !entered || loading.value) return

  loading.value = true
  error.value = ''
  try {
    await actionApi.join(organizationId, actionId, entered)
    if (organizationId !== activeOrganization.value?.id) return
    toast.success('Du bist jetzt Teil der Aktion')
    open.value = false
    emit('joined', actionId)
  }
  catch (failure) {
    error.value = formatActionApiError(failure, 'Der Beitritt hat nicht geklappt. Bitte versuche es erneut.')
  }
  finally {
    loading.value = false
  }
}
</script>

<template>
  <AppModal
    v-model:open="open"
    size="sm"
    :title="actionTitle ? `„${actionTitle}“ beitreten` : 'Mit Code beitreten'"
    save-label="Beitreten"
    :loading="loading"
    :disabled="!code.trim()"
    @save="submit"
  >
    <form @submit.prevent="submit">
      <Field :data-invalid="Boolean(error) || undefined">
        <FieldLabel for="action-join-code">
          Code der AK-Leitung
        </FieldLabel>
        <Input
          id="action-join-code"
          v-model="code"
          name="action-join-code"
          placeholder="ABCD-2345"
          maxlength="20"
          autocomplete="off"
          autocapitalize="characters"
          spellcheck="false"
          :aria-invalid="Boolean(error) || undefined"
          :aria-describedby="error ? 'action-join-error' : undefined"
        />
        <FieldError v-if="error" id="action-join-error">
          {{ error }}
        </FieldError>
      </Field>
    </form>
  </AppModal>
</template>

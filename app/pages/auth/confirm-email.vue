<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { CheckCircle2, CircleAlert, LoaderCircle } from '@lucide/vue'
import AuthShell from '@/components/auth/AuthShell.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { accountTokenApi, accountTokenApiError } from '@/services/accountTokenApi'
import { isValidActionToken } from '@/lib/accountTokens'

definePageMeta({ layout: 'auth' })

const route = useRoute()
const router = useRouter()
const { clearUser } = useCurrentUser()

const status = ref<'loading' | 'success' | 'error'>('loading')
const message = ref('')

onMounted(async () => {
  const token = typeof route.query.token === 'string' ? route.query.token.trim() : ''
  if (!isValidActionToken(token)) {
    status.value = 'error'
    message.value = 'Der Bestätigungslink ist ungültig oder unvollständig.'
    return
  }

  try {
    await accountTokenApi.confirmEmailChange(token)
    clearUser()
    status.value = 'success'
    message.value = 'Deine E-Mail-Adresse wurde bestätigt und geändert. Bitte melde dich erneut an.'
    await router.replace({ query: {} })
  } catch (error) {
    status.value = 'error'
    message.value = accountTokenApiError(error, 'Die E-Mail-Adresse konnte nicht bestätigt werden.')
  }
})
</script>

<template>
  <AuthShell>
    <Card class="w-full max-w-md">
      <CardHeader class="text-center">
        <CardTitle>E-Mail-Adresse bestätigen</CardTitle>
        <CardDescription>Abschluss deiner E-Mail-Änderung</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col items-center gap-4 text-center">
        <LoaderCircle
          v-if="status === 'loading'"
          class="size-8 animate-spin text-muted-foreground"
          aria-label="Wird bestätigt"
        />
        <CheckCircle2
          v-else-if="status === 'success'"
          class="size-8 text-brand-mint-foreground"
          aria-hidden="true"
        />
        <CircleAlert
          v-else
          class="size-8 text-destructive"
          aria-hidden="true"
        />
        <p role="status" class="text-sm text-muted-foreground">
          {{ status === 'loading' ? 'Bestätigung läuft …' : message }}
        </p>
        <Button as-child class="w-full">
          <NuxtLink to="/auth/login">Zur Anmeldung</NuxtLink>
        </Button>
      </CardContent>
    </Card>
  </AuthShell>
</template>

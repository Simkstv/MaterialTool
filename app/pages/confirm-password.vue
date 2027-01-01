<script setup lang="ts">
import { ref } from 'vue'
import PasswordConfirmationForm from '@/components/auth/PasswordConfirmationForm.vue'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { HOME_ROUTE } from '@/lib/homePath'
import { passwordConfirmationTarget } from '@/lib/passwordConfirmation'

const formId = 'password-confirmation'
const route = useRoute()
const loading = ref(false)

function proceed() {
  return navigateTo(passwordConfirmationTarget(route.query.weiter), { replace: true })
}
</script>

<template>
  <div class="flex flex-1 items-center justify-center py-12">
    <Card variant="tonal" class="w-full max-w-sm">
      <CardHeader>
        <CardTitle>Passwort bestätigen</CardTitle>
      </CardHeader>
      <CardContent>
        <PasswordConfirmationForm v-model:loading="loading" :form-id="formId" @confirmed="proceed" />
      </CardContent>
      <CardFooter class="justify-end gap-2">
        <Button type="button" variant="ghost" :disabled="loading" @click="navigateTo(HOME_ROUTE)">
          Abbrechen
        </Button>
        <Button type="submit" :form="formId" :disabled="loading">
          {{ loading ? 'Wird geprüft ...' : 'Bestätigen' }}
        </Button>
      </CardFooter>
    </Card>
  </div>
</template>

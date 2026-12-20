<script setup lang="ts">
import AuthShell from '@/components/auth/AuthShell.vue'
import ResetPassword from '@/components/auth/ResetPassword.vue'

definePageMeta({
  layout: 'auth',
})
</script>

<template>
  <AuthShell>
    <ResetPassword />
  </AuthShell>
</template>

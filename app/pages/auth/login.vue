<script setup lang="ts">
import AuthShell from '@/components/auth/AuthShell.vue'
import LoginForm from '@/components/auth/LoginForm.vue'

definePageMeta({
  layout: 'auth',
})
</script>

<template>
  <AuthShell show-brand-logo>
    <LoginForm />
  </AuthShell>
</template>
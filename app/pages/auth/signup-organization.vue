<script setup lang="ts">
import AuthShell from '@/components/auth/AuthShell.vue'
import SignUpForm from '@/components/auth/SignUpForm.vue'

definePageMeta({
  layout: 'auth',
})
</script>

<template>
  <AuthShell>
    <SignUpForm mode="organization" />
  </AuthShell>
</template>

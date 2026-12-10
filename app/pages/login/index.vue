<script lang="ts">
export const description = "A simple login form."
</script>

<script setup lang="ts">
import LoginForm from "@/components/ui/LoginForm.vue"
import loginBackground from '~/assets/img/backgrounds/login-background.webp'
</script>

<template>
  <div
    class="flex min-h-dvh w-full items-center justify-center bg-cover bg-center bg-no-repeat p-6"
    :style="{ backgroundImage: `url(${loginBackground})` }"
  >
    <div class="w-full max-w-sm">
      <LoginForm />
    </div>
  </div>
</template>
<script setup lang="ts">
import LoginForm from '@/components/auth/LoginForm.vue'
import faForm from '@/components/auth/2faForm.vue'
import loginBackground from '~/assets/img/backgrounds/login-background.webp'
import { programData, profileImages, defaultAvatar } from '@/lib/commonVariables'

import { Tent } from '@lucide/vue'

definePageMeta({
  layout: 'auth',
})
</script>

<template>
  <div
    class="flex min-h-dvh w-full items-center justify-center bg-cover bg-center bg-no-repeat p-6"
    :style="{ backgroundImage: `url(${loginBackground})` }"
  >
    <div class="flex w-full max-w-sm flex-col gap-6">

      <!-- Branding -->
      <div class="flex items-center justify-center gap-2 text-white">
        <div class="flex size-6 items-center justify-center rounded-lg bg-primary text-primary-foreground">
          <Tent class="size-4" />
        </div>

        <span class="text-sm font-medium">
          {{ programData.programName }}
        </span>
      </div>

      <!-- Login -->
      <faForm />

    </div>
  </div>
</template>
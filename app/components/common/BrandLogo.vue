<script setup lang="ts">
import icon from '~/assets/img/logo/vatiplani-icon.svg?url'
import logoDark from '~/assets/img/logo/vatiplani-logo-dark.svg?url'
import { programData } from '@/lib/commonVariables'
import { brandingImageUrl, type PlatformBranding } from '@/services/platformBrandingApi'

const props = defineProps<{ name: string }>()
const { data } = useNuxtData<PlatformBranding>('platform-branding')
const customLogo = computed(() => brandingImageUrl(data.value, 'login'))
const failed = ref(false)
watch(customLogo, () => { failed.value = false })
</script>

<template>
  <div class="flex min-w-0 items-center justify-center gap-2 text-white">
    <img v-if="customLogo && !failed" :src="customLogo" :alt="props.name" class="h-12 w-auto max-w-full object-contain" @error="failed = true" />
    <img v-else-if="props.name === programData.programName" :src="logoDark" :alt="props.name" class="h-8 w-auto max-w-full object-contain" />
    <template v-else>
      <img :src="icon" alt="" class="size-8 shrink-0" />
      <span class="truncate text-sm font-medium">{{ props.name }}</span>
    </template>
  </div>
</template>

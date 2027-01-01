<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import NewsList from '@/components/inbox/NewsList.vue'
import { useNews } from '@/composables/useNews'
import { HOME_ROUTE } from '@/lib/homePath'

definePageMeta({
  hideMobileBottomNav: true,
})

const router = useRouter()
const { state, reload, open, close } = useNews()

onMounted(open)
onBeforeUnmount(close)

function goBack() {
  // Direkt geöffnet gibt es keine vorherige Seite der App
  if (window.history.state?.back) router.back()
  else void navigateTo(HOME_ROUTE)
}
</script>

<template>
  <div class="flex min-h-full flex-col">
    <header class="sticky -top-5 z-30 -mx-5 -mt-5 flex min-h-[calc(env(safe-area-inset-top)+4rem)] shrink-0 items-center border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] md:-top-4 md:-mx-4 md:-mt-4">
      <MobileBackHeader @back="goBack">
        <h1 class="truncate text-base font-semibold leading-6 text-foreground">
          Neuigkeiten
        </h1>
      </MobileBackHeader>
    </header>

    <div class="-mx-1 pt-4 pb-6 md:mx-0">
      <NewsList :state="state" variant="mobile" @retry="reload" />
    </div>
  </div>
</template>

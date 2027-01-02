<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'
import MobileBackHeader from '@/components/common/MobileBackHeader.vue'
import NewsList from '@/components/inbox/NewsList.vue'
import { useNews } from '@/composables/useNews'
import { HOME_ROUTE } from '@/lib/homePath'

definePageMeta({
  hideMobileBottomNav: true,
  fixedMobileLayout: true,
})

const router = useRouter()
const { state, reload, open, close, dismiss } = useNews()

onMounted(open)
onBeforeUnmount(close)

function goBack() {
  // Direkt geöffnet gibt es keine vorherige Seite der App
  if (window.history.state?.back) router.back()
  else void navigateTo(HOME_ROUTE)
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col md:min-h-full md:flex-none">
    <header class="sticky -top-5 z-30 -mx-5 -mt-5 flex min-h-[calc(env(safe-area-inset-top)+4rem)] shrink-0 items-center border-b border-border bg-background px-4 pt-[env(safe-area-inset-top)] md:-top-4 md:-mx-4 md:-mt-4">
      <MobileBackHeader @back="goBack">
        <h1 class="truncate text-base font-semibold leading-6 text-foreground">
          Neuigkeiten
        </h1>
      </MobileBackHeader>
    </header>

    <div class="-mx-5 min-h-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-y-none px-4 pt-4 pb-[calc(env(safe-area-inset-bottom)+1.5rem)] md:mx-0 md:flex-none md:overflow-visible md:px-0 md:pb-6">
      <NewsList :state="state" variant="mobile" @retry="reload" @dismiss="dismiss" />
    </div>
  </div>
</template>

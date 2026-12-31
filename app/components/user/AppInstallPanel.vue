<script setup lang="ts">
import { computed } from 'vue'
import type { Component } from 'vue'
import { Check, CircleCheck, Download, EllipsisVertical, Share, SquarePlus } from '@lucide/vue'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { useAppInstall } from '@/composables/useAppInstall'

interface InstallStep {
  icon: Component
  text: string
}

const { platform, isInstalled, canPrompt, install } = useAppInstall()

const iosSteps: InstallStep[] = [
  { icon: Share, text: 'Öffne VatiPlani in Safari und tippe auf „Teilen“. Falls du das Symbol nicht siehst, tippe zuerst auf „…“.' },
  { icon: SquarePlus, text: 'Wähle „Zum Home-Bildschirm“. Eventuell musst du dafür nach unten scrollen.' },
  { icon: Check, text: 'Bestätige mit „Hinzufügen“.' },
]

const androidSteps: InstallStep[] = [
  { icon: EllipsisVertical, text: 'Öffne VatiPlani in Chrome und tippe oben rechts auf das Menü.' },
  { icon: Download, text: 'Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.' },
  { icon: Check, text: 'Bestätige mit „Installieren“.' },
]

const steps = computed(() => platform.value === 'ios' ? iosSteps : androidSteps)
</script>

<template>
  <Card
    v-if="isInstalled"
    variant="tonal"
    class="flex-row items-center gap-3 p-4"
    role="status"
  >
    <CircleCheck class="size-4 shrink-0 text-brand-mint-foreground" aria-hidden="true" />
    <span class="text-sm font-medium text-foreground">VatiPlani ist installiert.</span>
  </Card>

  <Button
    v-else-if="canPrompt"
    type="button"
    class="w-full"
    @click="install"
  >
    <Download class="size-4" aria-hidden="true" />
    App installieren
  </Button>

  <Card
    v-else
    variant="tonal"
    class="p-4"
  >
    <ol class="flex flex-col gap-4">
      <li
        v-for="(step, index) in steps"
        :key="index"
        class="flex items-start gap-3"
      >
        <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-background text-muted-foreground ring-1 ring-border/50">
          <component :is="step.icon" class="size-4" aria-hidden="true" />
        </div>
        <p class="min-w-0 flex-1 self-center text-sm text-foreground">
          {{ step.text }}
        </p>
      </li>
    </ol>
  </Card>
</template>

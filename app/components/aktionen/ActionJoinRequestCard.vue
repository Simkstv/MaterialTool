<script setup lang="ts">
import { computed } from 'vue'
import { createReusableTemplate, useMediaQuery } from '@vueuse/core'
import type { PersonOption } from '@/components/aktionen/planerConfig'
import MobileMenu from '@/components/common/MobileMenu.vue'
import MobileMenuItem from '@/components/common/MobileMenuItem.vue'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

/** Offene Beitrittsanfrage für die AK-Leitung. „Annehmen“ fragt nach dem AK. */
const props = withDefaults(defineProps<{
  person: PersonOption
  workgroups: readonly { id: string, name: string }[]
  disabled?: boolean
}>(), {
  disabled: false,
})

const emit = defineEmits<{
  /** `null`: „Nicht zugeteilt“ */
  accept: [workgroupId: string | null]
  decline: []
}>()

const isMobile = useMediaQuery('(max-width: 767px)')
const [DefineLabel, MenuLabel] = createReusableTemplate()
const choices = computed(() => [...props.workgroups, { id: null, name: 'Nicht zugeteilt' }])
</script>

<template>
  <DefineLabel>
    <DropdownMenuLabel>In welchen AK?</DropdownMenuLabel>
  </DefineLabel>

  <section
    :aria-label="`Anfrage von ${props.person.name}`"
    class="flex flex-col gap-3 rounded-3xl bg-secondary p-3 md:flex-row md:items-center"
  >
    <div class="flex min-w-0 flex-1 items-center gap-3">
      <Avatar class="size-9 shrink-0 border-0">
        <AvatarImage :src="props.person.avatar" alt="" />
        <AvatarFallback :class="props.person.avatarClass">
          {{ props.person.initials }}
        </AvatarFallback>
      </Avatar>
      <p class="flex min-w-0 flex-col">
        <span class="truncate text-sm font-medium leading-5 text-foreground">{{ props.person.name }}</span>
        <span class="truncate text-xs leading-4 text-muted-foreground">möchte mitmachen</span>
      </p>
    </div>

    <div class="grid grid-cols-2 gap-2 md:flex md:shrink-0">
      <Button type="button" variant="outline" size="sm" :disabled="props.disabled" @click="emit('decline')">
        Ablehnen
      </Button>
      <Button v-if="props.workgroups.length === 0" type="button" size="sm" :disabled="props.disabled" @click="emit('accept', null)">
        Annehmen
      </Button>
      <DropdownMenu v-else>
        <DropdownMenuTrigger as-child>
          <Button type="button" size="sm" :disabled="props.disabled">
            Annehmen
          </Button>
        </DropdownMenuTrigger>
        <MobileMenu v-if="isMobile">
          <MenuLabel />
          <MobileMenuItem v-for="choice in choices" :key="choice.id ?? 'open'" @select="emit('accept', choice.id)">
            {{ choice.name }}
          </MobileMenuItem>
        </MobileMenu>
        <DropdownMenuContent v-else align="end" class="w-52">
          <MenuLabel />
          <DropdownMenuItem v-for="choice in choices" :key="choice.id ?? 'open'" @select="emit('accept', choice.id)">
            {{ choice.name }}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  </section>
</template>

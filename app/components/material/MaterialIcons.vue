<script setup lang="ts">
import { computed } from 'vue'
import { cn } from '@/lib/utils'

import besteckIcon from '@/assets/img/materialIcons/besteck.svg'
import feuerIcon from '@/assets/img/materialIcons/feuer.svg'
import hammerIcon from '@/assets/img/materialIcons/hammer.svg'
import heringeIcon from '@/assets/img/materialIcons/heringe.svg'
import jurteIcon from '@/assets/img/materialIcons/jurte.svg'
import jurtenbahnIcon from '@/assets/img/materialIcons/jurtenbahn.svg'
import kisteIcon from '@/assets/img/materialIcons/kiste.svg'
import kotheIcon from '@/assets/img/materialIcons/kothe.svg'
import kothenblattIcon from '@/assets/img/materialIcons/kothenblatt.svg'
import lampeIcon from '@/assets/img/materialIcons/lampe.svg'
import messerIcon from '@/assets/img/materialIcons/messer.svg'
import papierIcon from '@/assets/img/materialIcons/papier.svg'
import schraubenzieherIcon from '@/assets/img/materialIcons/schraubenzieher.svg'
import seilIcon from '@/assets/img/materialIcons/seil.svg'
import sg2030Icon from '@/assets/img/materialIcons/sg-20-30.svg'
import stangenIcon from '@/assets/img/materialIcons/stangen.svg'
import steckerIcon from '@/assets/img/materialIcons/stecker.svg'
import sudanIcon from '@/assets/img/materialIcons/sudan.svg'
import technikIcon from '@/assets/img/materialIcons/technik.svg'
import topfIcon from '@/assets/img/materialIcons/topf.svg'

export type MaterialIconName =
  | 'Kothe'
  | 'Jurte'
  | 'Sudan'
  | 'SG 20/30'
  | 'Kothenblatt'
  | 'Jurtenbahn'
  | 'Kiste'
  | 'Seil'
  | 'Heringe'
  | 'Stangen'
  | 'Besteck'
  | 'Messer'
  | 'Topf'
  | 'Schraubenzieher'
  | 'Hammer'
  | 'Stecker'
  | 'Technik'
  | 'Lampe'
  | 'Feuer'
  | 'Papier'

const MATERIAL_ICON_MAP: Record<MaterialIconName, string> = {
  Kothe: kotheIcon,
  Jurte: jurteIcon,
  Sudan: sudanIcon,
  'SG 20/30': sg2030Icon,
  Kothenblatt: kothenblattIcon,
  Jurtenbahn: jurtenbahnIcon,
  Kiste: kisteIcon,
  Seil: seilIcon,
  Heringe: heringeIcon,
  Stangen: stangenIcon,
  Besteck: besteckIcon,
  Messer: messerIcon,
  Topf: topfIcon,
  Schraubenzieher: schraubenzieherIcon,
  Hammer: hammerIcon,
  Stecker: steckerIcon,
  Technik: technikIcon,
  Lampe: lampeIcon,
  Feuer: feuerIcon,
  Papier: papierIcon,
}

const props = withDefaults(
  defineProps<{
    icon?: MaterialIconName
    class?: string
  }>(),
  {
    icon: 'Kothe',
  },
)

const maskStyle = computed(() => {
  const src = MATERIAL_ICON_MAP[props.icon] ?? MATERIAL_ICON_MAP.Kothe
  return {
    maskImage: `url("${src}")`,
    WebkitMaskImage: `url("${src}")`,
  }
})
</script>

<template>
  <span
    :class="cn(
      'inline-block size-4 shrink-0 bg-current',
      'mask-contain mask-center mask-no-repeat',
      props.class,
    )"
    :style="maskStyle"
    aria-hidden="true"
  />
</template>

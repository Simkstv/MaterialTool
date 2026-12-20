<script setup lang="ts">
import { ref, computed } from 'vue'
import { useColorMode } from '@vueuse/core'

import {
  Pencil,
  Mail,
  ShieldHalf,
  ShieldCheck,
  Clock4,
  Sun,
  Moon,
  Monitor,
} from '@lucide/vue'

import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  Tabs,
  TabsList,
  TabsTrigger,
} from '@/components/ui/tabs'

import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
} from '@/components/ui/card'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'

import {
  profileImages,
  defaultAvatar,
} from '@/lib/profileImages'

import UserModals from '@/components/user/UserModals.vue'

// --------------------------------------------------
// Benutzer
// --------------------------------------------------

interface ProfileData {
  firstName: string
  lastName: string
  email: string
}

interface PasswordData {
  currentPassword: string
  newPassword: string
}

// Beispieldaten – später durch Backend-Daten ersetzen

const {
  user,
  fullName,
  memberSince,
  updateUser,
  setAvatar,
  setTwoFactorEnabled,
} = useCurrentUser()

const colorMode = useColorMode({
  emitAuto: true,
})

// --------------------------------------------------
// Modals
// --------------------------------------------------

const profileModalOpen = ref(false)
const passwordModalOpen = ref(false)
const twoFactorModalOpen = ref(false)
const saving = ref(false)

function saveProfile(data: ProfileData) {
  // TODO: Änderungen an das Backend senden

  updateUser(data)

  profileModalOpen.value = false
}

function savePassword(_data: PasswordData) {
  // TODO: Passwortänderung über das Backend durchführen
  // Modal erst nach erfolgreicher Speicherung schließen

  window.alert(
    'Die Passwortänderung ist noch nicht mit dem Backend verbunden.'
  )
}

function onTwoFactorEnabled() {
  setTwoFactorEnabled(true)
}

// --------------------------------------------------
// Profilbilder
// --------------------------------------------------

const avatarPopoverOpen = ref(false)

const avatarOrder = [
  'Default',
  'Biber',
  'Woelflinge',
  'Jungpfadfinder',
  'Pfadfinder',
  'Rover',
  'Leiter',
  'Woodbadge',
]

const avatarLabels: Record<string, string> = {
  Default: 'Standard',
  Biber: 'Biber',
  Woelflinge: 'Wölflinge',
  Jungpfadfinder: 'Jungpfadfinder',
  Pfadfinder: 'Pfadfinder',
  Rover: 'Rover',
  Leiter: 'Leiter',
  Woodbadge: 'Woodbadge',
}

const sortedAvatars = computed(() => {
  return avatarOrder.flatMap((name) =>
    profileImages.filter((image) => image.name === name)
  )
})

function selectAvatar(url: string) {
  setAvatar(url)

  avatarPopoverOpen.value = false

  // TODO: Profilbild im Backend speichern
}

const accountDetails = computed(() => [
  {
    label: 'Benutzergruppe',
    value: user.value.group,
  },
  {
    label: 'Rolle',
    value: user.value.role,
  },
  {
    label: 'Organisationseinheit',
    value: user.value.organization,
  },
  {
    label: 'Kontostatus',
    value: user.value.status,
  },
])
</script>

<template>
  <div class="flex w-full min-w-0 flex-col gap-5">

    <!-- ========================================== -->
    <!-- Profilübersicht                            -->
    <!-- ========================================== -->

    <section
      class="flex min-h-[209px] flex-col
             justify-center gap-5 py-5
             md:flex-row md:items-center"
    >

      <!-- Profilbild -->

      <div class="relative w-fit shrink-0">
        <img
          :src="user.avatar || defaultAvatar"
          :alt="`Profilbild von ${fullName}`"
          class="size-[178px] rounded-full object-contain"
        />

        <!-- Avatar Dropdown -->

        <Popover v-model:open="avatarPopoverOpen">
          <PopoverTrigger as-child>
            <Button
              type="button"
              variant="outline"
              size="icon"
              class="absolute right-0 top-2 size-7 bg-background"
              aria-label="Profilbild ändern"
            >
              <Pencil class="size-4" />
            </Button>
          </PopoverTrigger>

          <PopoverContent
            align="end"
            side="bottom"
            :side-offset="4"
            class="w-[360px] rounded-lg p-3"
          >
            <div class="flex flex-col gap-3">

              <div class="flex flex-col gap-1">
                <h3 class="text-sm font-semibold">
                  Avatar auswählen
                </h3>

                <p class="text-xs text-muted-foreground">
                  Wähle ein Profilbild aus der Sammlung.
                </p>
              </div>

              <div class="grid grid-cols-4 gap-2">
                <button
                  v-for="avatar in sortedAvatars"
                  :key="avatar.name"
                  type="button"
                  class="flex min-h-[102px] min-w-0
                         cursor-pointer flex-col items-center
                         gap-1.5 rounded-lg border p-1.5
                         transition-colors hover:bg-accent"
                  :class="user.avatar === avatar.url
                    ? 'border-foreground bg-accent ring-1 ring-foreground'
                    : 'border-border'"
                  :aria-pressed="user.avatar === avatar.url"
                  @click="selectAvatar(avatar.url)"
                >
                  <img
                    :src="avatar.url"
                    :alt="avatarLabels[avatar.name]"
                    class="size-12 rounded-full object-contain"
                  />

                  <span
                    class="w-full break-words
                           text-center text-[11px] leading-[15px]"
                    :class="{
                      'font-semibold': user.avatar === avatar.url
                    }"
                  >
                    {{ avatarLabels[avatar.name] }}
                  </span>

                  <span
                    v-if="user.avatar === avatar.url"
                    class="text-[10px] leading-[14px]"
                  >
                    Ausgewählt
                  </span>
                </button>
              </div>
            </div>
          </PopoverContent>
        </Popover>
      </div>

      <!-- Benutzerinformationen -->

      <div class="flex min-w-0 flex-1 flex-col gap-1">

        <h2 class="break-words text-3xl font-semibold leading-9">
          {{ fullName }}
        </h2>

        <div class="flex items-center gap-2">
          <div class="flex size-7 shrink-0 items-center justify-center">
            <Mail class="size-4" />
          </div>

          <span class="break-all text-base">
            {{ user.email }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <div class="flex size-7 shrink-0 items-center justify-center">
            <ShieldHalf class="size-4" />
          </div>

          <span class="text-base">
            {{ user.group }} · {{ user.role }}
          </span>
        </div>

        <div class="flex items-center gap-2">
          <div class="flex size-7 shrink-0 items-center justify-center">
            <Clock4 class="size-4" />
          </div>

          <span class="text-base">
            Mitglied seit {{ memberSince }}
          </span>
        </div>

      </div>

      <!-- Profil bearbeiten -->

      <Button
        class="h-7 w-fit shrink-0 gap-1
               rounded-md px-2.5 text-xs"
        @click="profileModalOpen = true"
      >
        <Pencil class="size-4" />
        Profil bearbeiten
      </Button>

    </section>

    <Separator />

    <!-- ========================================== -->
    <!-- Account Settings Grid                      -->
    <!-- ========================================== -->

    <div
      class="grid min-w-0 grid-cols-1 gap-5
             xl:grid-cols-[minmax(0,1.44fr)_minmax(0,1fr)]"
    >

      <!-- Linke Spalte -->

      <div class="flex min-w-0 flex-col gap-5">

        <!-- Persönliche Daten -->

        <Card class="gap-4 rounded-[14px] shadow-none">

          <CardHeader class="gap-1">
            <CardTitle class="text-lg font-semibold leading-[27px]">
              Persönliche Daten
            </CardTitle>

            <CardDescription class="text-sm leading-[21px]">
              Verwalte deine persönlichen Angaben und Kontaktdaten.
            </CardDescription>
          </CardHeader>

          <CardContent class="flex flex-col gap-4">

            <Separator />

            <div class="grid grid-cols-1 gap-5 sm:grid-cols-2">

              <div class="flex min-w-0 flex-col gap-[5px]">
                <span class="text-xs font-medium text-muted-foreground">
                  Vorname
                </span>

                <span class="break-words text-sm font-medium">
                  {{ user.firstName }}
                </span>
              </div>

              <div class="flex min-w-0 flex-col gap-[5px]">
                <span class="text-xs font-medium text-muted-foreground">
                  Nachname
                </span>

                <span class="break-words text-sm font-medium">
                  {{ user.lastName }}
                </span>
              </div>

            </div>

            <div class="flex min-w-0 flex-col gap-[5px]">
              <span class="text-xs font-medium text-muted-foreground">
                E-Mail-Adresse
              </span>

              <span class="break-all text-sm font-medium">
                {{ user.email }}
              </span>
            </div>

            <Separator />

            <p class="text-[13px] leading-[19px] text-muted-foreground">
              Deine Daten werden für dein Benutzerkonto verwendet.
            </p>

          </CardContent>
        </Card>

        <!-- Sicherheit -->

        <Card class="gap-4 rounded-[14px] shadow-none">

          <CardHeader class="gap-1">
            <CardTitle class="text-lg font-semibold leading-[27px]">
              Sicherheit
            </CardTitle>

            <CardDescription class="text-sm leading-[21px]">
              Schütze den Zugang zu deinem Benutzerkonto.
            </CardDescription>
          </CardHeader>

          <CardContent class="flex flex-col gap-4">

            <Separator />

            <!-- Passwort -->

            <div
              class="grid grid-cols-1 items-center gap-4
                     sm:grid-cols-[minmax(0,1fr)_minmax(140px,33%)]"
            >
              <div class="flex flex-col gap-1">
                <span class="text-sm font-medium">
                  Passwort
                </span>

                <p class="text-[13px] leading-[19px] text-muted-foreground">
                  Ändere dein Passwort, um dein Konto zu schützen.
                </p>
              </div>

              <Button
                variant="outline"
                size="sm"
                class="w-fit rounded-[10px] px-2.5"
                @click="passwordModalOpen = true"
              >
                Passwort ändern
              </Button>
            </div>

            <!-- 2-Faktor Authentifizierung -->

            <div
              class="grid grid-cols-1 items-center gap-4
                     sm:grid-cols-[minmax(0,1fr)_minmax(140px,33%)]"
            >
              <div class="flex flex-col gap-1">
                <span class="text-sm font-medium">
                  2-Faktor-Authentifizierung
                </span>

                <p class="text-[13px] leading-[19px] text-muted-foreground">
                  {{ user.twoFactorEnabled
                    ? 'Dein Konto ist durch 2FA zusätzlich geschützt.'
                    : 'Aktiviere die 2-Faktor-Authentifizierung, um dein Konto noch besser zu schützen.'
                  }}
                </p>
              </div>

              <Button
                v-if="!user.twoFactorEnabled"
                type="button"
                variant="outline"
                size="sm"
                class="w-fit rounded-[10px] px-2.5"
                @click="twoFactorModalOpen = true"
              >
                2-FA einrichten
              </Button>

              <div
                v-else
                class="flex items-center gap-1.5 text-sm font-medium text-green-600 dark:text-green-400"
                role="status"
              >
                <ShieldCheck class="size-4" aria-hidden="true" />
                Aktiviert
              </div>
            </div>

          </CardContent>
        </Card>

      </div>

      <!-- Rechte Spalte -->

      <div class="flex min-w-0 flex-col gap-5">

        <!-- Konto & Berechtigungen -->

        <Card class="gap-4 rounded-[14px] shadow-none">

          <CardHeader class="gap-1">
            <CardTitle class="text-lg font-semibold leading-[27px]">
              Konto &amp; Berechtigungen
            </CardTitle>

            <CardDescription class="text-sm leading-[21px]">
              Deine Rolle und Gruppenzugehörigkeit im MaterialTool.
            </CardDescription>
          </CardHeader>

          <CardContent class="flex flex-col gap-4">

            <Separator />

            <div class="grid grid-cols-2 gap-4">

              <div
                v-for="detail in accountDetails"
                :key="detail.label"
                class="flex min-w-0 flex-col gap-[5px]"
              >
                <span
                  class="break-words text-xs font-medium
                         text-muted-foreground"
                >
                  {{ detail.label }}
                </span>

                <span class="break-words text-sm font-medium">
                  {{ detail.value }}
                </span>
              </div>

            </div>

            <Separator />

            <p class="text-[13px] leading-[19px] text-muted-foreground">
              Organisationseinheit, Rolle und Benutzergruppe
              werden über die Benutzerverwaltung vergeben.
            </p>

          </CardContent>
        </Card>

        <!-- Erscheinungsbild -->

        <Card class="gap-4 rounded-[14px] shadow-none">

          <CardHeader class="gap-1">
            <CardTitle class="text-lg font-semibold leading-[27px]">
              Erscheinungsbild
            </CardTitle>

            <CardDescription class="text-sm leading-[21px]">
              Wähle zwischen hellem, dunklem oder System-Design.
            </CardDescription>
          </CardHeader>

          <CardContent class="flex flex-col gap-4">

            <Separator />

            <ClientOnly>
              <Tabs v-model="colorMode">
                <TabsList class="grid w-full grid-cols-3">
                  <TabsTrigger value="light">
                    <Sun class="size-4" />
                    Hell
                  </TabsTrigger>
                  <TabsTrigger value="dark">
                    <Moon class="size-4" />
                    Dunkel
                  </TabsTrigger>
                  <TabsTrigger value="auto">
                    <Monitor class="size-4" />
                    System
                  </TabsTrigger>
                </TabsList>
              </Tabs>
              <template #fallback>
                <div class="bg-muted h-9 w-full rounded-lg" />
              </template>
            </ClientOnly>

          </CardContent>
        </Card>

        <!-- Hilfe zum Konto -->

        <Card class="flex-1 gap-4 rounded-[14px] shadow-none">

          <CardHeader class="gap-1">
            <CardTitle class="text-lg font-semibold leading-[27px]">
              Hilfe zum Konto
            </CardTitle>

            <CardDescription class="text-sm leading-[21px]">
              Bei Fragen zu deinem Konto oder deinen Berechtigungen
              wende dich an die Administration.
            </CardDescription>
          </CardHeader>

        </Card>

      </div>

    </div>

    <!-- ========================================== -->
    <!-- User Modals                                -->
    <!-- ========================================== -->

    <UserModals
      v-model:profile-open="profileModalOpen"
      v-model:password-open="passwordModalOpen"
      v-model:two-factor-open="twoFactorModalOpen"
      :user="user"
      :loading="saving"
      @save-profile="saveProfile"
      @save-password="savePassword"
      @two-factor-enabled="onTwoFactorEnabled"
    />

  </div>
</template>

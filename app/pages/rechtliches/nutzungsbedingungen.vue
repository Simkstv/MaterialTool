
<script setup lang="ts">
import { Tent, ArrowLeft } from '@lucide/vue'
import { programData } from '~/lib/commonVariables'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

definePageMeta({
  layout: 'auth',
})

useSeoMeta({
  title: 'Nutzungsbedingungen',
  description: 'Nutzungsbedingungen',
})
</script>

<template>
  <div class="min-h-dvh bg-muted/40 px-6 py-10">
    <div class="mx-auto flex w-full max-w-3xl flex-col gap-6">

      <!-- Branding -->
      <NuxtLink
        to="/auth/login"
        class="flex items-center justify-center gap-2"
      >
        <div class="flex size-6 items-center justify-center
                    rounded-lg bg-primary text-primary-foreground">
          <Tent class="size-4" />
        </div>

        <span class="text-sm font-medium">
          {{ programData.programName }}
        </span>
      </NuxtLink>

      <Card class="rounded-xl shadow-sm">

        <CardHeader>
          <NuxtLink
            to="/auth/login"
            class="mb-4 flex w-fit items-center gap-2 text-sm
                   text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft class="size-4" />
            Zurück zum Login
          </NuxtLink>

          <CardTitle class="text-2xl font-semibold">
            Nutzungsbedingungen
          </CardTitle>

          <CardDescription>
            Bedingungen für die Nutzung von {{ programData.programName }}
          </CardDescription>
        </CardHeader>

        <CardContent class="space-y-8 text-sm leading-relaxed">

          <p class="rounded-lg border bg-muted p-3">
            Vorläufiger Entwurf – {{ programData.programName }} befindet sich
            derzeit in der Entwicklung.
          </p>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              1. Geltungsbereich
            </h2>

            <p>
              Diese Nutzungsbedingungen regeln die Verwendung
              der digitalen Organisationsplattform {{ programData.programName }}
              durch registrierte Benutzer.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              2. Zweck der Plattform
            </h2>

            <p>
              {{ programData.programName }} dient der Unterstützung organisatorischer
              Aufgaben innerhalb von Pfadfindergruppen.
            </p>

            <p>
              Die Plattform umfasst insbesondere folgende
              Funktionsbereiche:
            </p>

            <ul class="list-disc space-y-1 pl-6">
              <li>Aktions- und Lagerplanung</li>
              <li>Kochbuch und Rezeptverwaltung</li>
              <li>Materialverwaltung</li>
              <li>Lagerverwaltung</li>
              <li>QR-Code-basierte Materialerfassung</li>
              <li>Schadensmeldungen</li>
              <li>Inventur</li>
              <li>Stammdatenverwaltung</li>
            </ul>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              3. Registrierung und Benutzerkonto
            </h2>

            <p>
              Die Nutzung geschützter Funktionen setzt ein
              persönliches Benutzerkonto voraus.
            </p>

            <p>
              Account-Anfragen können durch berechtigte
              Administratoren geprüft und freigegeben werden.
              Benutzer sind verpflichtet, bei der Registrierung
              zutreffende Angaben zu machen.
            </p>

            <p>
              Zugangsdaten sind vertraulich zu behandeln und
              dürfen nicht an unberechtigte Personen
              weitergegeben werden.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              4. Rollen und Berechtigungen
            </h2>

            <p>
              Der Zugriff auf einzelne Funktionen und Daten
              richtet sich nach den zugewiesenen Rollen und
              Berechtigungen.
            </p>

            <p>
              Benutzer dürfen ausschließlich auf Informationen
              und Funktionen zugreifen, für die sie autorisiert sind.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              5. Pflichten der Benutzer
            </h2>

            <p>Benutzer verpflichten sich insbesondere:</p>

            <ul class="list-disc space-y-1 pl-6">
              <li>Die Plattform bestimmungsgemäß zu verwenden.</li>
              <li>Informationen korrekt und sorgfältig einzutragen.</li>
              <li>Die Rechte anderer Personen zu respektieren.</li>
              <li>Vertrauliche Informationen zu schützen.</li>
              <li>Keine rechtswidrigen Inhalte einzustellen.</li>
              <li>Keine Sicherheitsmechanismen zu umgehen.</li>
              <li>Technische Störungen und Missbrauch zu melden.</li>
            </ul>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              6. Materialverwaltung
            </h2>

            <p>
              Eintragungen zu Materialbeständen, Ausleihen,
              Reservierungen und Schäden sind sorgfältig und
              nach bestem Wissen vorzunehmen.
            </p>

            <p>
              Die digitale Materialverwaltung ersetzt nicht
              die tatsächliche Kontrolle des Materials und
              seines Zustands.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              7. Verfügbarkeit
            </h2>

            <p>
              Aufgrund von Wartungsarbeiten, technischen
              Störungen oder Weiterentwicklungen kann die
              Plattform zeitweise eingeschränkt oder nicht
              verfügbar sein.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              8. Haftung
            </h2>

            <p>
              Für die Haftung gelten die anwendbaren
              gesetzlichen Vorschriften.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              9. Sperrung und Beendigung des Benutzerkontos
            </h2>

            <p>
              Bei schwerwiegenden Verstößen gegen die
              Nutzungsbedingungen oder bei Sicherheitsrisiken
              kann der Zugang unter Berücksichtigung der
              berechtigten Interessen der Beteiligten
              eingeschränkt oder gesperrt werden.
            </p>

            <p>
              Benutzer können sich bezüglich der Beendigung
              ihres Benutzerkontos an die zuständige
              Administration wenden.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              10. Datenschutz
            </h2>

            <p>
              Informationen zur Verarbeitung personenbezogener
              Daten findest du in unserer
              <NuxtLink
                to="/rechtliches/datenschutz"
                class="font-medium underline underline-offset-4"
              >
                Datenschutzerklärung
              </NuxtLink>.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              11. Änderungen der Nutzungsbedingungen
            </h2>

            <p>
              Die Nutzungsbedingungen können im Rahmen der
              Weiterentwicklung von {{ programData.programName }} angepasst werden.
              Änderungen erfolgen unter Beachtung der
              gesetzlichen Anforderungen.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              12. Kontakt
            </h2>

            <p>
              Bei Fragen zur Nutzung von {{ programData.programName }} wende dich
              bitte an die zuständige Administration.
            </p>

            <p>
              E-Mail: [Kontaktadresse]
            </p>
          </section>

          <div class="border-t pt-4 text-xs text-muted-foreground">
            Version 0.1 · Entwicklungsentwurf
          </div>

        </CardContent>
      </Card>

      <!-- Footer -->
      <footer class="space-y-2 text-center text-xs
                     text-muted-foreground">
        <p>{{ programData.programName }} · DPSG Don Bosco</p>

        <NuxtLink
          to="/rechtliches/datenschutz"
          class="hover:underline"
        >
          Datenschutzerklärung
        </NuxtLink>
      </footer>

    </div>
  </div>
</template>

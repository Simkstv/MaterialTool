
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
  title: 'Datenschutz | {{ programData.programName }}',
  description: 'Datenschutzerklärung von {{ programData.programName }}',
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
            Datenschutzerklärung
          </CardTitle>

          <CardDescription>
            Informationen zur Verarbeitung personenbezogener Daten
          </CardDescription>
        </CardHeader>

        <CardContent class="space-y-8 text-sm leading-relaxed">

          <p class="rounded-lg border bg-muted p-3">
            Vorläufiger Entwurf – {{ programData.programName }} befindet sich
            derzeit in der Entwicklung.
          </p>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              1. Verantwortlicher
            </h2>

            <p>
              Verantwortlich für die Verarbeitung personenbezogener
              Daten ist:
            </p>

            <p>
              [Name des rechtlichen Betreibers]<br>
              [Straße und Hausnummer]<br>
              [Postleitzahl und Ort]<br>
              E-Mail: [Kontaktadresse]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              2. Zweck der Anwendung
            </h2>

            <p>
              {{ programData.programName }} dient der Organisation von Pfadfindergruppen,
              insbesondere der Planung von Aktionen, der Verwaltung
              von Materialien und Lagerbeständen sowie der
              Durchführung von Inventuren.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              3. Verarbeitung personenbezogener Daten
            </h2>

            <p>
              Im Rahmen der vorgesehenen Funktionen können folgende
              personenbezogene Daten verarbeitet werden:
            </p>

            <ul class="list-disc space-y-1 pl-6">
              <li>Vor- und Nachname</li>
              <li>E-Mail-Adresse</li>
              <li>Gruppen- oder Stammeszugehörigkeit</li>
              <li>Benutzerrollen und Berechtigungen</li>
              <li>Profilbild</li>
              <li>Passwort-Hash</li>
              <li>Anmelde- und Änderungszeitpunkte</li>
              <li>Technische Verbindungsdaten</li>
            </ul>

            <p>
              Die Verarbeitung dient insbesondere der Bereitstellung
              der Anwendung, der Benutzerverwaltung und der
              Gewährleistung der Systemsicherheit.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              4. Rechtsgrundlagen
            </h2>

            <p>
              [Rechtsgrundlagen für die jeweiligen
              Verarbeitungszwecke ergänzen.]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              5. Registrierung und Benutzerkonto
            </h2>

            <p>
              Für die Nutzung geschützter Funktionen ist ein
              Benutzerkonto erforderlich. Die Registrierung erfolgt
              über eine Account-Anfrage, die durch berechtigte
              Personen geprüft und freigegeben werden kann.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              6. Cookies und Authentifizierung
            </h2>

            <p>
              Für die Anmeldung sind technisch erforderliche
              Authentifizierungs-Cookies vorgesehen. Diese dienen
              der Aufrechterhaltung der Benutzersitzung.
            </p>

            <p>
              [Cookie-Namen, Speicherdauer und gegebenenfalls
              weitere eingesetzte Technologien ergänzen.]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              7. Hosting und Datenweitergabe
            </h2>

            <p>
              [Hosting-Anbieter, Serverstandort, Empfänger,
              E-Mail-Dienstleister und gegebenenfalls
              Drittlandübermittlungen ergänzen.]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              8. Speicherdauer
            </h2>

            <p>
              Personenbezogene Daten sollen nur so lange
              gespeichert werden, wie dies für den jeweiligen
              Verarbeitungszweck erforderlich ist oder gesetzliche
              Aufbewahrungspflichten bestehen.
            </p>

            <p>
              [Konkrete Löschfristen und Kriterien ergänzen.]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              9. Datensicherheit
            </h2>

            <p>
              Zum Schutz personenbezogener Daten sind unter anderem
              verschlüsselte Verbindungen, sichere Passwort-Hashes
              sowie ein rollenbasiertes Berechtigungssystem
              vorgesehen.
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              10. Rechte betroffener Personen
            </h2>

            <p>
              Nach Maßgabe der anwendbaren Datenschutzvorschriften
              bestehen insbesondere folgende Rechte:
            </p>

            <ul class="list-disc space-y-1 pl-6">
              <li>Recht auf Auskunft</li>
              <li>Recht auf Berichtigung</li>
              <li>Recht auf Löschung</li>
              <li>Recht auf Einschränkung der Verarbeitung</li>
              <li>Recht auf Datenübertragbarkeit</li>
              <li>Recht auf Widerspruch</li>
              <li>Recht auf Widerruf erteilter Einwilligungen</li>
              <li>Beschwerderecht bei der zuständigen Aufsicht</li>
            </ul>

            <p>
              [Zuständige Datenschutzaufsicht und
              gegebenenfalls Datenschutzbeauftragte ergänzen.]
            </p>
          </section>

          <section class="space-y-3">
            <h2 class="text-lg font-semibold">
              11. Kontakt
            </h2>

            <p>
              Bei Fragen zum Datenschutz kannst du dich an
              folgende Kontaktadresse wenden:
            </p>

            <p>[Datenschutz-Kontaktadresse]</p>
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
          to="/rechtliches/nutzungsbedingungen"
          class="hover:underline"
        >
          Nutzungsbedingungen
        </NuxtLink>
      </footer>

    </div>
  </div>
</template>

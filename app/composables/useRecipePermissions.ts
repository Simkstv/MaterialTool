/** Was die Rolle im Kochbuch erlaubt. Bearbeiten und löschen kann zusätzlich nur, wer das Rezept erstellt hat. */
export function useRecipePermissions() {
  const { frontendOnly } = useCurrentUser()
  const { hasPermission } = usePermissions()
  return {
    canCreateRecipes: computed(() => frontendOnly || hasPermission('Cookbook.create')),
    canDeleteRecipes: computed(() => frontendOnly || hasPermission('Cookbook.delete')),
  }
}

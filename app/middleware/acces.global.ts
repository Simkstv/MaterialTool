import { isProtectedPath } from '@/lib/accessMap'
import { usePermissions } from '@/composables/usePermissions'

export default defineNuxtRouteMiddleware((to) => {
  if (!isProtectedPath(to.path)) return

  const { canAccessRoute } = usePermissions()

  if (!canAccessRoute(to.path)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Zugriff verweigert',
    })
  }
})
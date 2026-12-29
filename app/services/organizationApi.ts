import type { CreateOrganizationRequest, CreatedOrganization } from '@/types/dto/organizationCreation'

export const organizationApi = {
  create: (request: CreateOrganizationRequest) => $fetch<CreatedOrganization>('/api/platform/organizations', {
    method: 'POST',
    body: request,
  }),
  updateLogo: (organizationId: string, logoPngBase64: string) =>
    $fetch<{ logoKey: string }>(`/api/platform/organizations/${encodeURIComponent(organizationId)}/logo`, {
      method: 'PUT', body: { logoPngBase64 },
    }),
}

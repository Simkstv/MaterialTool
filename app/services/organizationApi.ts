import type { CreateOrganizationRequest, CreatedOrganization } from '@/types/dto/organizationCreation'

export const organizationApi = {
  create: (request: CreateOrganizationRequest) => $fetch<CreatedOrganization>('/api/platform/organizations', {
    method: 'POST',
    body: request,
  }),
}

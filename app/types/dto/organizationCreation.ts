export interface CreateOrganizationRequest {
  name: string
  slug: string
  description: string | null
}

export interface CreatedOrganization extends CreateOrganizationRequest {
  id: string
  status: 'active'
}

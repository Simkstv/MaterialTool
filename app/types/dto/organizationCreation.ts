export interface CreateOrganizationRequest {
  name: string
  slug: string
  description: string | null
  logoPngBase64?: string | null
}

export interface CreatedOrganization extends CreateOrganizationRequest {
  id: string
  status: 'active'
  logoKey: string | null
}

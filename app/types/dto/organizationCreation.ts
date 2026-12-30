export interface OrganizationDetailsRequest {
  name: string
  slug: string
  description: string | null
}

export interface CreateOrganizationRequest extends OrganizationDetailsRequest {
  logoPngBase64?: string | null
}

export interface CreatedOrganization extends OrganizationDetailsRequest {
  id: string
  status: 'active'
  logoKey: string | null
}

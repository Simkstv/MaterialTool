export interface AdminNotice {
  required: boolean
  body: string
  revision: number
}

const options = { cache: 'no-store' as const, retry: 0 }
export const adminNoticeApi = {
  get: (): Promise<AdminNotice> => $fetch<AdminNotice>('/api/admin-notice', options),
  acknowledge: (revision: number): Promise<void> =>
    $fetch<void>('/api/admin-notice/acknowledge', { ...options, method: 'POST', body: { revision } }),
}

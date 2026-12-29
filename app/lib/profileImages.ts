const images = import.meta.glob<string>(
  '../assets/img/profileImgs/*.svg',
  {
    eager: true,
    query: '?url',
    import: 'default',
  }
)

export const profileImages = Object.entries(images).map(
  ([path, url]) => ({
    name: path.split('/').pop()!.replace('.svg', ''),
    url,
  })
)

export const AVATAR_KEYS = profileImages.map(image => image.name)

export const defaultAvatar = profileImages.find(image => image.name === 'Default')?.url ?? ''

export function getProfileAvatar(name: string): string {
  return profileImages.find(image => image.name === name)?.url ?? defaultAvatar
}
const modules = import.meta.glob<string>(
  '@/assets/img/emptyStates/*.webp',
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
)

const images = Object.values(modules)

export function useEmptyState() {
  function getRandomImage(): string | undefined {
    if (!images.length) return undefined

    const index = Math.floor(Math.random() * images.length)

    return images[index]
  }

  return {
    images,
    getRandomImage,
  }
}
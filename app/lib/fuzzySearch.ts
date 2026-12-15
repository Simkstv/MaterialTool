/**
 * Normalizes text for case- and diacritic-insensitive matching.
 */
function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Computes optimal string alignment (restricted Damerau-Levenshtein) distance,
 * treating adjacent character transpositions as a single edit.
 */
function damerauLevenshtein(a: string, b: string): number {
  const lenA = a.length
  const lenB = b.length
  if (lenA === 0) return lenB
  if (lenB === 0) return lenA

  const dp: number[][] = Array.from({ length: lenA + 1 }, () =>
    Array<number>(lenB + 1).fill(0),
  )

  for (let i = 0; i <= lenA; i += 1) dp[i]![0] = i
  for (let j = 0; j <= lenB; j += 1) dp[0]![j] = j

  for (let i = 1; i <= lenA; i += 1) {
    for (let j = 1; j <= lenB; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let best = Math.min(
        dp[i - 1]![j]! + 1,
        dp[i]![j - 1]! + 1,
        dp[i - 1]![j - 1]! + cost,
      )

      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        best = Math.min(best, dp[i - 2]![j - 2]! + 1)
      }

      dp[i]![j] = best
    }
  }

  return dp[lenA]![lenB]!
}

function countSharedCharacters(a: string, b: string): number {
  const counts = new Map<string, number>()
  for (const ch of a) {
    counts.set(ch, (counts.get(ch) ?? 0) + 1)
  }

  let shared = 0
  for (const ch of b) {
    const remaining = counts.get(ch) ?? 0
    if (remaining > 0) {
      shared += 1
      counts.set(ch, remaining - 1)
    }
  }
  return shared
}

function isFuzzyTokenMatch(queryToken: string, candidateWord: string): boolean {
  if (candidateWord.includes(queryToken)) return true

  const qLen = queryToken.length
  if (qLen <= 2) return false

  const maxDistance = qLen <= 4 ? 1 : 2
  const comparisons = [candidateWord]

  // Also compare against same-length prefixes so typos match longer compound words (e.g. "Khote" -> "Kothenblatt").
  if (candidateWord.length > qLen) {
    comparisons.push(candidateWord.slice(0, qLen))
    comparisons.push(candidateWord.slice(0, qLen + 1))
  }

  return comparisons.some((target) => {
    if (Math.abs(target.length - qLen) > maxDistance) return false

    const distance = damerauLevenshtein(queryToken, target)
    if (distance > maxDistance) return false

    // Prevent unrelated 5-char words (e.g. "Khote" vs "Kiste") from matching on 2 substitutions.
    if (qLen <= 5 && distance === 2) {
      return countSharedCharacters(queryToken, target) >= qLen - 1
    }

    return true
  })
}

/**
 * Checks whether all whitespace-separated query tokens match the searchable fields,
 * supporting exact substrings as well as minor typos and character transpositions.
 */
export function matchesFuzzyQuery(
  query: string,
  fields: Array<string | undefined>,
): boolean {
  const normalizedQuery = normalizeSearchText(query)
  if (!normalizedQuery) return true

  const normalizedText = normalizeSearchText(fields.filter(Boolean).join(' '))
  if (!normalizedText) return false
  if (normalizedText.includes(normalizedQuery)) return true

  const queryTokens = normalizedQuery.split(/\s+/).filter(Boolean)
  const candidateWords = normalizedText.split(/[\s/,-]+/).filter(Boolean)

  return queryTokens.every(token =>
    normalizedText.includes(token) ||
    candidateWords.some(word => isFuzzyTokenMatch(token, word)),
  )
}

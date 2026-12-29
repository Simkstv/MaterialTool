export const PASSWORD_MIN_LENGTH = 15
export const PASSWORD_MAX_LENGTH = 1024

export const PASSWORD_REQUIREMENT_HINT =
  `Mindestens ${PASSWORD_MIN_LENGTH} Zeichen (maximal ${PASSWORD_MAX_LENGTH}).`

export function isValidPassword(password: string): boolean {
  return password.trim().length > 0
    && password.length >= PASSWORD_MIN_LENGTH
    && password.length <= PASSWORD_MAX_LENGTH
}

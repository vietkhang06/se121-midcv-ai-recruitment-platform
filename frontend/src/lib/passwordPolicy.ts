export const MIN_NEW_PASSWORD_CODE_POINTS = 15;
export const MAX_NEW_PASSWORD_CODE_POINTS = 256;

export function passwordCodePointLength(password: string): number {
  return Array.from(password).length;
}

export function hasValidNewPasswordLength(password: string): boolean {
  const length = passwordCodePointLength(password);
  return length >= MIN_NEW_PASSWORD_CODE_POINTS && length <= MAX_NEW_PASSWORD_CODE_POINTS;
}

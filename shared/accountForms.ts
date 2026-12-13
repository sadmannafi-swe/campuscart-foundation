/** Rules shared by the registration/store forms and the API that enforces them. */

export const PASSWORD_MIN = 8;

/** Sign-up must repeat the password; returns a user-facing message or null. */
export function signUpPasswordProblem(password: unknown, confirm: unknown): string | null {
  if (typeof confirm !== "string" || confirm === "") return "Please confirm your password.";
  if (typeof password !== "string" || password !== confirm) return "Passwords do not match.";
  return null;
}

/** Store description: at most 500 words (a character ceiling keeps payloads sane). */
export const STORE_DESC_MAX_WORDS = 500;
export const STORE_DESC_MAX_CHARS = 5000;
export const STORE_DESC_MIN_CHARS = 10;

export function countWords(text: string): number {
  const t = text.trim();
  return t ? t.split(/\s+/u).length : 0;
}

export function storeDescriptionProblem(text: string): string | null {
  if (countWords(text) > STORE_DESC_MAX_WORDS) {
    return `Store description can be at most ${STORE_DESC_MAX_WORDS} words.`;
  }
  if (text.length > STORE_DESC_MAX_CHARS) {
    return `Store description can be at most ${STORE_DESC_MAX_CHARS} characters.`;
  }
  return null;
}

/** "Other" in the Department list asks for the department in a text box. */
export const DEPARTMENT_OTHER = "Other";
export const DEPARTMENT_MAX = 60;

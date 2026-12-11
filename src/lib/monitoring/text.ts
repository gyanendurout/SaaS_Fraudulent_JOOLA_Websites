/**
 * Cleaning for untrusted text on its way to the database.
 *
 * Postgres rejects a NUL in text and jsonb, which fails the whole insert. The
 * other control and invisible characters are removed with it so stored text is
 * what a reviewer sees. Tab, line feed and carriage return are kept.
 */

const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028\u2029\uFEFF]/g;

export function stripControl(value: string): string {
  return value.replace(CONTROL_CHARACTERS, '');
}

const HIGH_SURROGATE_MIN = 0xd800;
const HIGH_SURROGATE_MAX = 0xdbff;

/**
 * Cuts to at most `max` UTF-16 units without splitting an emoji. Half of a
 * surrogate pair is not valid text, and Postgres rejects it like a NUL.
 */
export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const last = cut.charCodeAt(cut.length - 1);
  return last >= HIGH_SURROGATE_MIN && last <= HIGH_SURROGATE_MAX ? cut.slice(0, -1) : cut;
}

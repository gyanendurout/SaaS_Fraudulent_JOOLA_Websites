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

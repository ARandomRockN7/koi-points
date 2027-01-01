/** Developer Mode, including account switching, is only for this reviewer. */
export const DEVELOPER_EMAIL = 'thienandangbui@hotmail.com';

export function isDeveloperEmail(email: string | null | undefined) {
  return (email ?? '').trim().toLowerCase() === DEVELOPER_EMAIL;
}

export function sessionHasDeveloper(emails: Array<string | null | undefined>) {
  return emails.some((email) => isDeveloperEmail(email));
}

/** Do not send members to an unverified placeholder domain in a development build. */
export function legalUrls(value: string | undefined) {
  const host = value?.trim().match(/^https:\/\/([a-z\d-]+(?:\.[a-z\d-]+)+)\/?$/i)?.[1];
  if (!host) return null;
  return {
    privacy: `https://${host}/privacy`,
    terms: `https://${host}/terms`,
    support: `https://${host}/support`,
  } as const;
}

export const LEGAL_URLS = legalUrls(process.env.EXPO_PUBLIC_LEGAL_ORIGIN);

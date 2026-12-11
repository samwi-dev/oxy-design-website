// Site-wide settings. Social links: add { label, url } entries to show the
// footer "Social" column (left empty until the owner provides real accounts).
export const SITE = {
  domain: 'oxydesigns.com',
  email: 'hello@oxydesigns.com',
  social: [] as { label: string; url: string }[],
  turnstileSiteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
};

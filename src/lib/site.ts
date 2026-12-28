// Site-wide settings. Social links: { label, url } entries are listed after the
// email in the footer Contact column and on the Inquiry / Studio contact blocks.
// OAuth client ID for "Sign in with Google" on the inquiry form. Public value (no
// client secret is used). Paste it between the quotes; empty = the feature is off.
const GOOGLE_CLIENT_ID = '433447846123-i70hfjh43q5qb7ht0ls0c2s6q15khvsq.apps.googleusercontent.com';

export const SITE = {
  domain: 'oxydesigns.com',
  email: 'hello@oxydesigns.com',
  // Chat buttons under the inquiry form; an empty value hides that button.
  // whatsapp: digits only, with country code. line: an official account ID
  // starting with @ (e.g. '@oxydesign') or a personal LINE ID (no @).
  chat: { whatsapp: '886953721610', line: 'supe.sammi19' },
  social: [
    { label: 'Instagram', url: 'https://www.instagram.com/oxy_bags_studio/' },
  ] as { label: string; url: string }[],
  turnstileSiteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
  googleClientId: (import.meta.env.PUBLIC_GOOGLE_CLIENT_ID || GOOGLE_CLIENT_ID) as string,
};

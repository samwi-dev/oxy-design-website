// Site-wide settings. Social links: { label, url } entries are listed after the
// email in the footer Contact column and on the Inquiry / Studio contact blocks.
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
};

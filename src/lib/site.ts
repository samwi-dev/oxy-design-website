// Site-wide settings. Social links: { label, url } entries are listed after the
// email in the footer Contact column and on the Inquiry / Studio contact blocks.
export const SITE = {
  domain: 'oxydesigns.com',
  email: 'hello@oxydesigns.com',
  social: [
    { label: 'Instagram', url: 'https://www.instagram.com/oxy_bags_studio/' },
  ] as { label: string; url: string }[],
  turnstileSiteKey: import.meta.env.PUBLIC_TURNSTILE_SITE_KEY || '1x00000000000000000000AA',
};

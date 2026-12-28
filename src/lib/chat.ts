// Plain chat links (no SDKs). Official account form per LINE's URL scheme docs:
// https://developers.line.biz/en/docs/messaging-api/using-line-url-scheme/
// The personal-ID form (/ti/p/~id) is the app's add-friend link; it only works
// if the owner allows being added by ID.
export function chatLinks({ whatsapp, line }: { whatsapp: string; line: string }) {
  const links: { label: string; url: string }[] = [];
  if (whatsapp) links.push({ label: 'WhatsApp', url: `https://wa.me/${whatsapp}` });
  if (line) {
    links.push({
      label: 'LINE',
      url: line.startsWith('@')
        ? `https://line.me/R/ti/p/${encodeURIComponent(line)}`
        : `https://line.me/ti/p/~${encodeURIComponent(line)}`,
    });
  }
  return links;
}

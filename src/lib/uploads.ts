// Inquiry attachments: one source for the form (src/scripts/site.ts) and the
// Worker (worker/index.ts). Total stays under Resend's 40 MB per email after
// base64 (25 MB -> ~33.4 MB).
export const UPLOAD = {
  maxFiles: 5,
  maxFileBytes: 10 * 1024 * 1024,
  maxTotalBytes: 25 * 1024 * 1024,
  // Extension decides (MIME types for .ai / .eps / .heic vary by OS); the
  // Worker also checks each file's magic bytes against its extension.
  exts: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'pdf', 'ai', 'eps', 'svg', 'zip', 'xlsx', 'docx'],
} as const;

// Attached to the notification email. Every other type stays in R2 only and
// the email carries a signed, time-limited download link instead.
export const ATTACH_EXTS: readonly string[] = ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'pdf'];

export const ACCEPT = UPLOAD.exts.map((e) => `.${e}`).join(',');

export const extOf = (name: string) => (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase();
export const allowedName = (name: string) => (UPLOAD.exts as readonly string[]).includes(extOf(name));

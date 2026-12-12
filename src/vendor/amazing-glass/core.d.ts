// Minimal typings for the vendored build (only what the site uses).
export interface GlassOptions { variant?: 'regular' | 'clear' | 'lens'; params?: Record<string, number>; tone?: 'auto' | 'light' | 'dark' | 'content' }
export class Glass {
  constructor(el: HTMLElement, opts?: GlassOptions);
  readonly el: HTMLElement;
  setParams(p: Record<string, number>): void;
  destroy(): void;
}

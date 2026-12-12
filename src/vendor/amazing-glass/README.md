# amazing-glass (vendored, EXPERIMENT)

- Source: https://github.com/tomacco/amazing-glass, commit `3115241891281a5066f14a6ecfaefa9a2b7603fd` (v0.1.0, MIT, see LICENSE).
- Not published on npm (404), so the committed `dist/` build is vendored, unmodified: `core.js` + `chunks/index-ya4mdgxz.js` (only the `Glass` core, no `<ag-*>` elements).
- No runtime dependencies, no network calls (only the `http://www.w3.org/2000/svg` namespace string).
- `core.d.ts` is ours (minimal typings).

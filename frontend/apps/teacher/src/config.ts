// Build-time settings from Vite env. Read here, in one module, so tests can mock it:
// ts-jest cannot compile import.meta.

/** Cloudflare Turnstile site key (public). Empty means signup cannot work. */
export const TURNSTILE_SITE_KEY: string =
  import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "";

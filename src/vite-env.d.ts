/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY: string;
  readonly VITE_GOOGLE_PLACES_API_KEY?: string;
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_PADDLE_ENV?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

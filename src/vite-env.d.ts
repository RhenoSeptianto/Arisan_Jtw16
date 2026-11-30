/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL: string;
  readonly VITE_SUPABASE_ANON_KEY: string;
  readonly VITE_AUTH_INTERNAL_DOMAIN?: string;
  readonly VITE_MEMBER_SHARED_USERNAME?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

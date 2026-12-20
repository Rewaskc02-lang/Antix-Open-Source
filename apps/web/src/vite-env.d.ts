/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SENTRY_DSN?: string;
  readonly VITE_CLERK_PUBLISHABLE_KEY?: string;
  readonly VITE_DEMO_MODE?: string;
  readonly VITE_VERCEL_GIT_COMMIT_SHA?: string;
}

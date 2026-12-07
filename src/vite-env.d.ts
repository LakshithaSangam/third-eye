/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** which map engine to draw with. Defaults to the built-in flat map. See src/components/map/engines.tsx */
  readonly VITE_MAP_ENGINE?: string
  readonly VITE_FIREBASE_API_KEY?: string
  /** 'true' lets a production build accept the fixed test OTP when real SMS is unavailable (demo deploys only) */
  readonly VITE_ALLOW_TEST_OTP?: string
  /** 'true' stores reports, traffic and evidence in Firestore + Storage for signed-in (non-demo) users */
  readonly VITE_USE_FIRESTORE?: string
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string
  readonly VITE_FIREBASE_PROJECT_ID?: string
  readonly VITE_FIREBASE_STORAGE_BUCKET?: string
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string
  readonly VITE_FIREBASE_APP_ID?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_BASE_PATH?: string;
  readonly VITE_USE_HASH_ROUTER?: string;
  readonly VITE_NEON_AUTH_URL?: string;
  readonly VITE_NEON_DATA_API_URL?: string;
  readonly VITE_AUTH_SITE_URL?: string;
  readonly VITE_CLOUDINARY_CLOUD_NAME?: string;
  readonly VITE_CLOUDINARY_UPLOAD_PRESET?: string;
  readonly VITE_CLOUDINARY_FOLDER?: string;
  readonly VITE_CLOUDINARY_DELETE_ENDPOINT?: string;
  readonly VITE_REQUIRE_AUTH?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  deferredPrompt?: BeforeInstallPromptEvent | null;
  desktopApi?: {
    isDesktopApp: boolean;
    fetchCloud: (request: DesktopCloudRequest) => Promise<DesktopCloudResponse>;
    loadState: () => Promise<unknown | null>;
    saveState: (state: unknown) => Promise<void>;
    clearState: () => Promise<void>;
    getDataDirectory: () => Promise<string>;
    openDataDirectory: () => Promise<string>;
  };
}

interface DesktopCloudRequest {
  url: string;
  method: string;
  headers: [string, string][];
  body?: string;
}

interface DesktopCloudResponse {
  status: number;
  headers: [string, string][];
  body: string;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

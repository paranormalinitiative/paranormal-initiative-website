const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || "";
const GOOGLE_SCOPES = "https://www.googleapis.com/auth/drive.file";
const GOOGLE_DISCOVERY_DOC = "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest";

export interface DriveUploadResult {
  success: boolean;
  fileId?: string;
  fileName?: string;
  error?: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: TokenClientConfig) => TokenClient;
          revoke: (token: string, callback: () => void) => void;
        };
      };
    };
    gapi?: {
      load: (api: string, callback: () => void) => void;
      client: {
        init: (config: GapiInitConfig) => Promise<void>;
        drive: {
          files: {
            create: (params: CreateFileParams) => Promise<CreateFileResponse>;
          };
        };
        setToken: (token: TokenResponse) => void;
      };
    };
  }
}

interface TokenClientConfig {
  client_id: string;
  scope: string;
  callback: (tokenResponse: TokenResponse) => void;
  error_callback?: (error: { type: string }) => void;
}

interface TokenClient {
  requestAccessToken: (options?: { prompt?: string }) => void;
  callback: (tokenResponse: TokenResponse) => void;
  error_callback: (error: { type: string }) => void;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
  error?: string;
}

interface GapiInitConfig {
  apiKey?: string;
  discoveryDocs: string[];
}

interface CreateFileParams {
  resource: { name: string; mimeType: string; parents?: string[] };
  media: { mimeType: string; body: Blob };
  fields: string;
}

interface CreateFileResponse {
  result: { id: string; name: string };
}

export function isGoogleDriveConfigured(): boolean {
  return Boolean(GOOGLE_CLIENT_ID);
}

let gapiInitialized = false;
let gisTokenClient: TokenClient | null = null;
let currentAccessToken: string | null = null;

async function ensureGapiLoaded(): Promise<void> {
  if (gapiInitialized) return;

  await new Promise<void>((resolve, reject) => {
    if (!window.gapi) {
      reject(new Error("Google API not loaded"));
      return;
    }
    window.gapi.load("client", resolve);
  });

  await window.gapi!.client.init({
    discoveryDocs: [GOOGLE_DISCOVERY_DOC]
  });

  gapiInitialized = true;
}

function ensureGisClient(): TokenClient {
  if (gisTokenClient) return gisTokenClient;

  if (!window.google?.accounts?.oauth2) {
    throw new Error("Google Identity Services not loaded");
  }

  gisTokenClient = window.google.accounts.oauth2.initTokenClient({
    client_id: GOOGLE_CLIENT_ID,
    scope: GOOGLE_SCOPES,
    callback: () => {},
    error_callback: () => {}
  });

  return gisTokenClient;
}

async function getAccessToken(): Promise<string> {
  if (currentAccessToken) return currentAccessToken;

  const client = ensureGisClient();

  return new Promise<string>((resolve, reject) => {
    client.callback = (tokenResponse: TokenResponse) => {
      if (tokenResponse.error) {
        reject(new Error(tokenResponse.error));
        return;
      }
      currentAccessToken = tokenResponse.access_token;
      window.gapi!.client.setToken({ access_token: tokenResponse.access_token } as TokenResponse);
      resolve(tokenResponse.access_token);
    };
    client.error_callback = (error: { type: string }) => {
      if (error.type === "popup_closed" || error.type === "popup_failed_to_open") {
        reject(new Error("Authorization canceled"));
      } else {
        reject(new Error(`Authorization failed: ${error.type}`));
      }
    };
    client.requestAccessToken({ prompt: "" });
  });
}

export function sanitizeFilename(title: string, source: string): string {
  const safeTitle = title.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "studioflow-recording";
  return `${safeTitle}-${source.toLowerCase()}.webm`;
}

export async function uploadToGoogleDrive(
  blob: Blob,
  fileName: string,
  folderId?: string
): Promise<DriveUploadResult> {
  try {
    if (!isGoogleDriveConfigured()) {
      return { success: false, error: "Google Drive is not configured. Set VITE_GOOGLE_CLIENT_ID." };
    }

    await ensureGapiLoaded();
    await getAccessToken();

    const resource: { name: string; mimeType: string; parents?: string[] } = {
      name: fileName,
      mimeType: "video/webm"
    };

    if (folderId) {
      resource.parents = [folderId];
    }

    const response = await window.gapi!.client.drive.files.create({
      resource,
      media: {
        mimeType: "video/webm",
        body: blob
      },
      fields: "id, name"
    });

    return {
      success: true,
      fileId: response.result.id,
      fileName: response.result.name
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload failed";
    currentAccessToken = null;
    return { success: false, error: message };
  }
}

export function revokeGoogleDriveAccess(): void {
  if (currentAccessToken && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(currentAccessToken, () => {});
    currentAccessToken = null;
  }
}

// Production website assets intentionally exclude the independent application
// packages. The official local Worker still stages these paths, so local owner
// acceptance remains the single-Worker environment at 127.0.0.1:8787.

const PROTECTED_APPLICATION_DIRECTORIES = [
  "studio/",
  "nova/",
  "content-editor-nova/",
];

const PROTECTED_APPLICATION_FILES = new Set([
  "paper-editor.html",
  "paper-editor.js",
  "content-editor-nova-convert.js",
  "worker-studioflow.js",
  "worker-nova.js",
  "wrangler.studioflow.toml",
  "wrangler.nova.toml",
]);

export function isProductionApplicationAsset(relativePath) {
  const path = String(relativePath || "").replaceAll("\\", "/");
  if (PROTECTED_APPLICATION_DIRECTORIES.some(prefix => path === prefix.slice(0, -1) || path.startsWith(prefix))) return true;
  return PROTECTED_APPLICATION_FILES.has(path);
}

export const PRODUCTION_APPLICATION_DIRECTORIES = Object.freeze([...PROTECTED_APPLICATION_DIRECTORIES]);
export const PRODUCTION_APPLICATION_FILES = Object.freeze([...PROTECTED_APPLICATION_FILES]);

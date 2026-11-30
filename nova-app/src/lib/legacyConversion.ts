import type { JSONContent } from "@tiptap/core";

interface NovaConverter {
  htmlToNovaDoc(html: string): { doc: JSONContent; unsupported: string[] };
}

declare global {
  interface Window {
    TPINovaConvert?: NovaConverter;
  }
}

let converterPromise: Promise<NovaConverter> | null = null;

function loadConverter(): Promise<NovaConverter> {
  if (window.TPINovaConvert) return Promise.resolve(window.TPINovaConvert);
  if (converterPromise) return converterPromise;

  const promise = new Promise<NovaConverter>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-tpi-nova-converter="1"]');
    const script = existing || document.createElement("script");
    const finish = () => {
      if (window.TPINovaConvert) resolve(window.TPINovaConvert);
      else reject(new Error("Nova could not load its legacy-document converter."));
    };
    script.addEventListener("load", finish, { once: true });
    script.addEventListener("error", () => reject(new Error("Nova could not load its legacy-document converter.")), { once: true });
    if (!existing) {
      script.src = "/content-editor-nova-convert.js";
      script.async = true;
      script.dataset.tpiNovaConverter = "1";
      document.head.appendChild(script);
    }
  }).catch(error => {
    converterPromise = null;
    throw error;
  });
  converterPromise = promise;
  return promise;
}

export async function convertLegacyHtmlToNova(html: string): Promise<{ doc: JSONContent; unsupported: string[] }> {
  const converter = await loadConverter();
  return converter.htmlToNovaDoc(html);
}

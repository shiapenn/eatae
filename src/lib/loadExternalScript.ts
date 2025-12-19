const loadedScripts = new Map<string, Promise<void>>();

export function loadExternalScript(src: string): Promise<void> {
  const existing = loadedScripts.get(src);
  if (existing) return existing;

  const promise = new Promise<void>((resolve, reject) => {
    // Already present?
    const already = document.querySelector(`script[data-external-src="${src}"]`) as HTMLScriptElement | null;
    if (already) {
      if ((already as any).dataset.loaded === "true") return resolve();
      already.addEventListener("load", () => resolve(), { once: true });
      already.addEventListener("error", () => reject(new Error(`Failed to load script: ${src}`)), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.crossOrigin = "anonymous";
    script.dataset.externalSrc = src;

    script.addEventListener("load", () => {
      script.dataset.loaded = "true";
      resolve();
    });
    script.addEventListener("error", () => {
      reject(new Error(`Failed to load script: ${src}`));
    });

    document.head.appendChild(script);
  });

  loadedScripts.set(src, promise);
  return promise;
}

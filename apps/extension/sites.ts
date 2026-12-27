export const googleOrigins = [
  "https://google.com/*",
  "https://www.google.com/*",
];

export function missingHost(error: unknown) {
  return /missing host permission|cannot access contents of (?:the )?url|cannot access (?:a |the )?(?:chrome|about):/i.test(
    error instanceof Error ? error.message : String(error),
  );
}

export const accessHint =
  "Switch to the boxed webpage, wait for it to load, then click the Nodus toolbar icon there and retry. The sidebar alone cannot grant access. Browser settings and protected pages are unavailable.";

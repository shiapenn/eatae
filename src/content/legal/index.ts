// Every display consumer uses the immutable registry, including signup modals.
import { latestBilingual } from "./registry";
export { legalRegistry, legalTypes, latestLegalVersion } from "./registry";
export const termsContent = latestBilingual("terms");
export const privacyContent = latestBilingual("privacy");

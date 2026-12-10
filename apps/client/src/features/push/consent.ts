// Marketing consent text (advertising law art. 18): the server stores the version, the text lives here.
import { defineMessages } from "@nextcupfree/ui";

/**
 * Version of the consent wording sent as `consent.textVersion`. The texts of a released
 * version must never change: new wording → new version (and a new snapshot in consent.test.ts).
 */
export const marketingConsentVersion = "marketing-v1";

export const consentMessages = defineMessages({
  ru: { "consent.marketing-v1": "Согласен получать акции и новости от «{business}»" },
  en: { "consent.marketing-v1": "I agree to receive offers and news from “{business}”" },
  kk: { "consent.marketing-v1": "«{business}» мекемесінен акциялар мен жаңалықтар алуға келісемін" },
  uz: { "consent.marketing-v1": "“{business}” muassasasidan aksiyalar va yangiliklar olishga roziman" },
  de: { "consent.marketing-v1": "Ich bin damit einverstanden, Angebote und Neuigkeiten von „{business}“ zu erhalten" },
});

export const consentTextKey = `consent.${marketingConsentVersion}` as const;

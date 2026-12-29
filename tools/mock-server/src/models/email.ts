// Texts of the emails the server sends, per locale (docs/protocol.md «Языки»), and the link each carries.
import type { Config } from "../platform/config.ts";
import type { EmailRec, LinkEmailKind } from "../store/store.ts";
import type { FeedbackReason } from "./feedback.ts";
import type { Locale } from "./locale.ts";

/** Link the email carries: the contract paths from `docs/protocol.md` ("Ссылки на админку", "Ссылки на клиентское приложение"). */
export function emailLink(email: Pick<EmailRec, "kind" | "token">, config: Pick<Config, "adminAppUrl" | "guestAppUrl">): string {
  if (email.kind === "low-rating") return lowRatingLink(config);
  const guest = email.kind === "guest-recovery";
  const page = guest ? "/recover" : email.kind === "weekly" ? "/unsubscribe" : "/sign-in";
  const url = new URL(page, `${guest ? config.guestAppUrl : config.adminAppUrl}/`);
  url.searchParams.set("token", email.token ?? "");
  return url.toString();
}

/** The Owner's list of unread low ratings. */
export function lowRatingLink(config: Pick<Config, "adminAppUrl">): string {
  return new URL("/feedback?rating=low&status=unread", `${config.adminAppUrl}/`).toString();
}

type Template = { subject: string; text: (link: string) => string };

const once: Record<Locale, string> = {
  ru: "Ссылка действует 15 минут и только один раз.",
  en: "The link works for 15 minutes and only once.",
  kk: "Сілтеме 15 минут бойы және бір рет қана жарамды.",
  uz: "Havola 15 daqiqa davomida va faqat bir marta ishlaydi.",
  de: "Der Link gilt 15 Minuten und nur einmal.",
};

const templates: Record<LinkEmailKind, Record<Locale, Template>> = {
  "sign-in": {
    ru: {
      subject: "Ссылка для входа",
      text: (l) => `Чтобы войти в кабинет заведения, откройте ссылку: ${l}\n${once.ru} Если вы не запрашивали вход, просто удалите это письмо.`,
    },
    en: {
      subject: "Your sign-in link",
      text: (l) => `To sign in to your business account, open this link: ${l}\n${once.en} If you did not ask to sign in, just delete this email.`,
    },
    kk: {
      subject: "Кіру сілтемесі",
      text: (l) => `Мекеме кабинетіне кіру үшін мына сілтемені ашыңыз: ${l}\n${once.kk} Егер сіз кіруді сұрамаған болсаңыз, бұл хатты өшіріп тастаңыз.`,
    },
    uz: {
      subject: "Kirish havolasi",
      text: (l) => `Muassasa kabinetiga kirish uchun ushbu havolani oching: ${l}\n${once.uz} Agar kirishni soʻramagan boʻlsangiz, bu xatni oʻchirib tashlang.`,
    },
    de: {
      subject: "Ihr Anmeldelink",
      text: (l) => `Öffnen Sie diesen Link, um sich in Ihrem Betriebskonto anzumelden: ${l}\n${once.de} Wenn Sie keine Anmeldung angefordert haben, löschen Sie diese E-Mail einfach.`,
    },
  },
  "sign-up": {
    ru: {
      subject: "Подтвердите регистрацию",
      text: (l) => `Чтобы закончить регистрацию заведения, откройте ссылку: ${l}\n${once.ru} Если вы не регистрировались, просто удалите это письмо.`,
    },
    en: {
      subject: "Confirm your sign-up",
      text: (l) => `To finish signing up your business, open this link: ${l}\n${once.en} If you did not sign up, just delete this email.`,
    },
    kk: {
      subject: "Тіркелуді растаңыз",
      text: (l) => `Мекемені тіркеуді аяқтау үшін мына сілтемені ашыңыз: ${l}\n${once.kk} Егер сіз тіркелмеген болсаңыз, бұл хатты өшіріп тастаңыз.`,
    },
    uz: {
      subject: "Roʻyxatdan oʻtishni tasdiqlang",
      text: (l) => `Muassasani roʻyxatdan oʻtkazishni yakunlash uchun ushbu havolani oching: ${l}\n${once.uz} Agar roʻyxatdan oʻtmagan boʻlsangiz, bu xatni oʻchirib tashlang.`,
    },
    de: {
      subject: "Bestätigen Sie Ihre Registrierung",
      text: (l) => `Öffnen Sie diesen Link, um die Registrierung Ihres Betriebs abzuschließen: ${l}\n${once.de} Wenn Sie sich nicht registriert haben, löschen Sie diese E-Mail einfach.`,
    },
  },
  invite: {
    ru: {
      subject: "Приглашение в команду заведения",
      text: (l) => `Вас пригласили в команду заведения. Чтобы принять приглашение и войти, откройте ссылку: ${l}\n${once.ru}`,
    },
    en: {
      subject: "Invitation to a business team",
      text: (l) => `You have been invited to the team of a business. To accept and sign in, open this link: ${l}\n${once.en}`,
    },
    kk: {
      subject: "Мекеме командасына шақыру",
      text: (l) => `Сізді мекеме командасына шақырды. Шақыруды қабылдап, кіру үшін мына сілтемені ашыңыз: ${l}\n${once.kk}`,
    },
    uz: {
      subject: "Muassasa jamoasiga taklif",
      text: (l) => `Sizni muassasa jamoasiga taklif qilishdi. Taklifni qabul qilib, kirish uchun ushbu havolani oching: ${l}\n${once.uz}`,
    },
    de: {
      subject: "Einladung in ein Betriebsteam",
      text: (l) => `Sie wurden in das Team eines Betriebs eingeladen. Öffnen Sie diesen Link, um die Einladung anzunehmen und sich anzumelden: ${l}\n${once.de}`,
    },
  },
  "guest-recovery": {
    ru: {
      subject: "Ваши карты лояльности",
      text: (l) => `Чтобы подтвердить адрес и открыть свои карты лояльности на этом устройстве, откройте ссылку: ${l}\n${once.ru} Если вы не запрашивали письмо, просто удалите его.`,
    },
    en: {
      subject: "Your loyalty cards",
      text: (l) => `To confirm your address and open your loyalty cards on this device, open this link: ${l}\n${once.en} If you did not ask for this email, just delete it.`,
    },
    kk: {
      subject: "Сіздің адалдық карталарыңыз",
      text: (l) => `Мекенжайды растап, адалдық карталарыңызды осы құрылғыда ашу үшін мына сілтемені ашыңыз: ${l}\n${once.kk} Егер сіз бұл хатты сұрамаған болсаңыз, оны өшіріп тастаңыз.`,
    },
    uz: {
      subject: "Sodiqlik kartalaringiz",
      text: (l) => `Manzilni tasdiqlash va sodiqlik kartalaringizni shu qurilmada ochish uchun ushbu havolani oching: ${l}\n${once.uz} Agar bu xatni soʻramagan boʻlsangiz, uni oʻchirib tashlang.`,
    },
    de: {
      subject: "Ihre Treuekarten",
      text: (l) => `Öffnen Sie diesen Link, um Ihre Adresse zu bestätigen und Ihre Treuekarten auf diesem Gerät zu öffnen: ${l}\n${once.de} Wenn Sie diese E-Mail nicht angefordert haben, löschen Sie sie einfach.`,
    },
  },
};

/** Subject and plain text of an email in a locale; the text carries the link. */
export function emailTexts(kind: LinkEmailKind, locale: Locale, link: string): { subject: string; text: string } {
  const t = templates[kind][locale];
  return { subject: t.subject, text: t.text(link) };
}

/** What an email says about low ratings: one in detail, several only as a number. Never the guest's text. */
export type LowRatings = { count: number; rating?: number; location?: string; reasons?: readonly FeedbackReason[] };

type LowRatingTemplate = {
  subject: string;
  one: (rating: number) => string;
  location: string;
  disliked: string;
  many: (count: number) => string;
  read: string;
  off: string;
  reasons: Record<FeedbackReason, string>;
};

const lowRating: Record<Locale, LowRatingTemplate> = {
  ru: {
    subject: "Низкая оценка",
    one: (r) => `Гость поставил низкую оценку: ${r} из 5.`,
    location: "Точка",
    disliked: "Что не понравилось",
    many: (n) => `Новых низких оценок: ${n}.`,
    read: "Прочитать отзывы",
    off: "Такие письма приходят не чаще раза в час. Отключить их можно на странице отзывов.",
    reasons: { taste: "вкус", service: "обслуживание", speed: "скорость", cleanliness: "чистота", atmosphere: "атмосфера", price: "цена" },
  },
  en: {
    subject: "Low rating",
    one: (r) => `A guest left a low rating: ${r} out of 5.`,
    location: "Location",
    disliked: "What they disliked",
    many: (n) => `New low ratings: ${n}.`,
    read: "Read the feedback",
    off: "These emails come at most once an hour. You can turn them off on the feedback page.",
    reasons: { taste: "taste", service: "service", speed: "speed", cleanliness: "cleanliness", atmosphere: "atmosphere", price: "price" },
  },
  kk: {
    subject: "Төмен баға",
    one: (r) => `Қонақ төмен баға қойды: 5-тен ${r}.`,
    location: "Нүкте",
    disliked: "Не ұнамады",
    many: (n) => `Жаңа төмен бағалар: ${n}.`,
    read: "Пікірлерді оқу",
    off: "Мұндай хаттар сағатына бір реттен жиі келмейді. Оларды пікірлер бетінде өшіруге болады.",
    reasons: { taste: "дәмі", service: "қызмет көрсету", speed: "жылдамдық", cleanliness: "тазалық", atmosphere: "атмосфера", price: "баға" },
  },
  uz: {
    subject: "Past baho",
    one: (r) => `Mehmon past baho qoʻydi: 5 dan ${r}.`,
    location: "Filial",
    disliked: "Nima yoqmadi",
    many: (n) => `Yangi past baholar: ${n}.`,
    read: "Fikrlarni oʻqish",
    off: "Bunday xatlar soatiga bir martadan koʻp kelmaydi. Ularni fikrlar sahifasida oʻchirish mumkin.",
    reasons: { taste: "taʼm", service: "xizmat", speed: "tezlik", cleanliness: "tozalik", atmosphere: "muhit", price: "narx" },
  },
  de: {
    subject: "Niedrige Bewertung",
    one: (r) => `Ein Gast hat eine niedrige Bewertung abgegeben: ${r} von 5.`,
    location: "Standort",
    disliked: "Was nicht gefallen hat",
    many: (n) => `Neue niedrige Bewertungen: ${n}.`,
    read: "Feedback lesen",
    off: "Diese E-Mails kommen höchstens einmal pro Stunde. Sie können sie auf der Feedback-Seite abschalten.",
    reasons: { taste: "Geschmack", service: "Service", speed: "Schnelligkeit", cleanliness: "Sauberkeit", atmosphere: "Atmosphäre", price: "Preis" },
  },
};

/** Subject and plain text of the email about low ratings. */
export function lowRatingTexts(locale: Locale, low: LowRatings, link: string): { subject: string; text: string } {
  const t = lowRating[locale];
  const lines = [low.rating === undefined ? t.many(low.count) : t.one(low.rating)];
  if (low.location) lines.push(`${t.location}: ${low.location}`);
  if (low.reasons && low.reasons.length > 0) lines.push(`${t.disliked}: ${low.reasons.map((r) => t.reasons[r]).join(", ")}`);
  lines.push(`${t.read}: ${link}`, t.off);
  return { subject: t.subject, text: lines.join("\n") };
}

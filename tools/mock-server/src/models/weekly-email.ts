// Texts of the Weekly email per locale (docs/protocol.md «Письмо недели»), the same as on the server.
// kk, uz and de are machine translations.
import type { S } from "../store/store.ts";
import { intlTag, type Locale } from "./locale.ts";
import { rubles } from "./redemption.ts";

type WeeklyText = {
  subject: string;
  hello: string;
  intro: string;
  visits: string;
  before: string;
  newCustomers: string;
  cameBack: string;
  receipts: string;
  rewards: string;
  advice: string;
  winBack: string;
  happyHours: string;
  askForPush: string;
  stats: string;
  unsubscribe: string;
  again: string;
  /** Monday first. */
  weekdays: string[];
};

const texts: Record<Locale, WeeklyText> = {
  ru: {
    subject: "Итоги недели: {from} – {to}",
    hello: "Здравствуйте!",
    intro: "{business}, неделя {from} – {to}.",
    visits: "Визиты: {n}",
    before: "неделей раньше: {n}",
    newCustomers: "Новые гости: {n}",
    cameBack: "Вернулись после ваших сообщений: {n}",
    receipts: "их чеки: {sum} ₽",
    rewards: "Выдано наград: {n}",
    advice: "Совет",
    winBack: "Гостей, которые не приходили 30 дней и дольше, но получают ваши уведомления: {n}. Включите в программе напоминание «Скучаем по вам»: оно уйдёт им само.",
    happyHours: "Самый тихий день недели — {weekday}. Попробуйте включить на этот день счастливые часы.",
    askForPush: "Уведомления включили меньше 30% новых гостей, а без них нельзя получить награду. Попросите кассиров напоминать об этом. Карточка с фразой для кассира есть в наборе для печати.",
    stats: "Вся статистика",
    unsubscribe: "Письмо приходит раз в неделю. Отписаться",
    again: "Включить его снова можно в разделе «Аккаунт».",
    weekdays: ["понедельник", "вторник", "среда", "четверг", "пятница", "суббота", "воскресенье"],
  },
  en: {
    subject: "Your week: {from} – {to}",
    hello: "Hello!",
    intro: "{business}, the week of {from} – {to}.",
    visits: "Visits: {n}",
    before: "the week before: {n}",
    newCustomers: "New guests: {n}",
    cameBack: "Came back after your messages: {n}",
    receipts: "their receipts: {sum} ₽",
    rewards: "Rewards given: {n}",
    advice: "Advice",
    winBack: "Guests who have not come for 30 days or longer but receive your notifications: {n}. Turn on the “We miss you” reminder in your program and it will reach them by itself.",
    happyHours: "Your quietest day of the week is {weekday}. Try happy hours on that day.",
    askForPush: "Fewer than 30% of new guests turned on notifications, and without them a guest cannot get a reward. Ask your cashiers to mention it. The print kit has a card with a phrase for the cashier.",
    stats: "All statistics",
    unsubscribe: "This email comes once a week. Unsubscribe",
    again: "You can turn it on again in the Account section.",
    weekdays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
  },
  kk: {
    subject: "Апта қорытындысы: {from} – {to}",
    hello: "Сәлеметсіз бе!",
    intro: "{business}, {from} – {to} аптасы.",
    visits: "Келулер: {n}",
    before: "бір апта бұрын: {n}",
    newCustomers: "Жаңа қонақтар: {n}",
    cameBack: "Хабарламаларыңыздан кейін қайта келгендер: {n}",
    receipts: "олардың чектері: {sum} ₽",
    rewards: "Берілген сыйлықтар: {n}",
    advice: "Кеңес",
    winBack: "30 күн немесе одан да көп келмеген, бірақ хабарландыруларыңызды алатын қонақтар: {n}. Бағдарламада «Сізді сағындық» еске салуын қосыңыз: ол оларға өзі жіберіледі.",
    happyHours: "Аптаның ең тыныш күні — {weekday}. Осы күнге бақытты сағаттарды қосып көріңіз.",
    askForPush: "Жаңа қонақтардың 30%-дан азы хабарландыруларды қосқан, ал оларсыз сыйлық алу мүмкін емес. Кассирлерден бұл туралы еске салуды сұраңыз. Кассирге арналған сөзі бар карточка басып шығару жинағында бар.",
    stats: "Барлық статистика",
    unsubscribe: "Бұл хат аптасына бір рет келеді. Жазылымнан бас тарту",
    again: "Оны «Аккаунт» бөлімінде қайта қосуға болады.",
    weekdays: ["дүйсенбі", "сейсенбі", "сәрсенбі", "бейсенбі", "жұма", "сенбі", "жексенбі"],
  },
  uz: {
    subject: "Hafta yakunlari: {from} – {to}",
    hello: "Assalomu alaykum!",
    intro: "{business}, {from} – {to} haftasi.",
    visits: "Tashriflar: {n}",
    before: "bir hafta oldin: {n}",
    newCustomers: "Yangi mehmonlar: {n}",
    cameBack: "Xabarlaringizdan keyin qaytganlar: {n}",
    receipts: "ularning cheklari: {sum} ₽",
    rewards: "Berilgan sovgʻalar: {n}",
    advice: "Maslahat",
    winBack: "30 kun yoki undan koʻproq kelmagan, lekin bildirishnomalaringizni oladigan mehmonlar: {n}. Dasturda «Sizni sogʻindik» eslatmasini yoqing: u ularga oʻzi yuboriladi.",
    happyHours: "Haftaning eng sokin kuni — {weekday}. Shu kunga baxtli soatlarni yoqib koʻring.",
    askForPush: "Yangi mehmonlarning 30% dan kami bildirishnomalarni yoqqan, ularsiz esa sovgʻa olib boʻlmaydi. Kassirlardan bu haqda eslatib turishni soʻrang. Kassir uchun iborali kartochka chop etish toʻplamida bor.",
    stats: "Butun statistika",
    unsubscribe: "Bu xat haftada bir marta keladi. Obunani bekor qilish",
    again: "Uni «Akkaunt» boʻlimida qayta yoqish mumkin.",
    weekdays: ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"],
  },
  de: {
    subject: "Ihre Woche: {from} – {to}",
    hello: "Hallo!",
    intro: "{business}, Woche {from} – {to}.",
    visits: "Besuche: {n}",
    before: "in der Woche davor: {n}",
    newCustomers: "Neue Gäste: {n}",
    cameBack: "Nach Ihren Nachrichten zurückgekommen: {n}",
    receipts: "ihre Belege: {sum} ₽",
    rewards: "Ausgegebene Prämien: {n}",
    advice: "Tipp",
    winBack: "Gäste, die seit mindestens 30 Tagen nicht da waren, aber Ihre Benachrichtigungen erhalten: {n}. Schalten Sie im Programm die Erinnerung „Wir vermissen Sie“ ein: Sie geht von selbst an diese Gäste.",
    happyHours: "Ihr ruhigster Wochentag ist {weekday}. Probieren Sie an diesem Tag Happy Hours aus.",
    askForPush: "Weniger als 30 % der neuen Gäste haben Benachrichtigungen eingeschaltet, und ohne sie gibt es keine Prämie. Bitten Sie Ihre Kassierer, daran zu erinnern. Eine Karte mit einem Satz für die Kasse finden Sie im Druckset.",
    stats: "Alle Statistiken",
    unsubscribe: "Diese E-Mail kommt einmal pro Woche. Abbestellen",
    again: "Im Bereich „Konto“ können Sie sie wieder einschalten.",
    weekdays: ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"],
  },
};

export type WeeklyLinks = { stats: string; programs: string; unsubscribe: string };

/** Fills `{name}` places once, so a business name with braces stays as written. */
const fill = (phrase: string, values: Record<string, string | number>) => phrase.replace(/\{(\w+)\}/g, (place, name: string) => String(values[name] ?? place));

/** Calendar date `days` after a `YYYY-MM-DD`, as day and month. */
function dayMonth(locale: Locale, date: string, days = 0): string {
  return new Intl.DateTimeFormat(intlTag[locale], { day: "numeric", month: "long", timeZone: "UTC" }).format(Date.parse(date) + days * 86_400_000);
}

function adviceLines(t: WeeklyText, advice: S["TestWeeklyAdvice"], links: WeeklyLinks): string[] {
  switch (advice.kind) {
    case "winBack":
      return [fill(t.winBack, { n: advice.guests ?? 0 }), links.programs];
    case "happyHours":
      return [fill(t.happyHours, { weekday: t.weekdays[(advice.weekday ?? 1) - 1] ?? "" }), links.programs];
    default:
      return [t.askForPush];
  }
}

/** Subject and plain text of the Weekly email. */
export function weeklyTexts(locale: Locale, business: string, w: S["TestWeeklyEmail"], links: WeeklyLinks): { subject: string; text: string } {
  const t = texts[locale];
  const period = { from: dayMonth(locale, w.weekStart), to: dayMonth(locale, w.weekStart, 6), business };
  const before = w.previousVisits === undefined ? "" : ` (${fill(t.before, { n: w.previousVisits })})`;
  const lines = [t.hello, "", fill(t.intro, period), "", fill(t.visits, { n: w.visits }) + before, fill(t.newCustomers, { n: w.newCustomers })];
  if (w.cameBack !== undefined) {
    const receipts = w.receipts ? ` (${fill(t.receipts, { sum: rubles(locale, w.receipts) })})` : "";
    lines.push(fill(t.cameBack, { n: w.cameBack }) + receipts);
  } else if (w.rewards !== undefined) lines.push(fill(t.rewards, { n: w.rewards }));
  if (w.advice) lines.push("", `${t.advice}:`, ...adviceLines(t, w.advice, links));
  lines.push("", `${t.stats}:`, links.stats, "", `${t.unsubscribe}:`, links.unsubscribe, t.again, "");
  return { subject: fill(t.subject, period), text: lines.join("\n") };
}

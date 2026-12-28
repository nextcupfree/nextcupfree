// The live demo: a visitor plays the guest and the Cashier on one page, with no server behind it.
// Locators avoid the apps' texts where they can, so the same path runs in every language.
import { type BrowserContextOptions, devices, expect, type FrameLocator, type Page, test } from "@playwright/test";
import { collectErrors } from "../src/fixtures.ts";
import { demoUrl } from "../src/urls.ts";

const texts = {
  ru: { start: "Начать демо", scan: "Отсканировать код", notify: "Включить уведомления", phone: "Телефон гостя", register: "Касса", reward: "Бесплатный кофе", finished: /Готово!/ },
  en: { start: "Start the demo", scan: "Scan the code", notify: "Turn on notifications", phone: "Guest's phone", register: "Register", reward: "Free coffee", finished: /Done!/ },
  kk: { start: "Демоны бастау", scan: "Кодты сканерлеу", notify: "Хабарландыруларды қосу", phone: "Қонақтың телефоны", register: "Касса", reward: "Тегін кофе", finished: /Дайын!/ },
  uz: { start: "Demoni boshlash", scan: "Kodni skanerlash", notify: "Bildirishnomalarni yoqish", phone: "Mehmon telefoni", register: "Kassa", reward: "Bepul qahva", finished: /Tayyor!/ },
  de: { start: "Demo starten", scan: "Code scannen", notify: "Benachrichtigungen aktivieren", phone: "Handy des Gastes", register: "Kasse", reward: "Gratis-Kaffee", finished: /Fertig!/ },
} as const;
type Language = keyof typeof texts;
const languages = Object.keys(texts) as Language[];

/** Plays all five steps; `show` brings a pane into view on a narrow screen, `beforeConfirm` ends with a new request. */
async function play(page: Page, language: Language, show: (pane: "phone" | "register") => Promise<void>, beforeConfirm?: (register: FrameLocator) => Promise<void>): Promise<void> {
  const t = texts[language];
  const phone: FrameLocator = page.frameLocator('iframe[src="/phone.html"]');
  const register: FrameLocator = page.frameLocator('iframe[src="/register.html"]');
  const step = (number: number) => expect(page.locator(".ncf-demo__step").nth(number - 1)).toHaveAttribute("aria-current", "step");

  await page.getByRole("button", { name: t.start }).click();
  await step(1);
  await page.getByRole("button", { name: t.scan }).click();
  await step(2);
  const marker = (await phone.locator(".ncf-card-page__marker .ncf-guest-marker").textContent())?.trim() ?? "";
  expect(marker).not.toBe("");

  await show("register");
  await register.getByRole("button", { name: marker }).first().click();
  await register.getByText("+3", { exact: true }).click();
  await expect(register.getByRole("progressbar", { name: /4.*6|6.*4/ }).first()).toBeVisible();
  await register.getByText("+2", { exact: true }).click();
  await step(3);

  await show("phone");
  await phone.getByRole("checkbox").first().check();
  await phone.getByRole("button", { name: t.notify }).click();
  await step(4);

  await show("register");
  await register.getByRole("button", { name: t.reward }).click();
  await step(5);
  if (beforeConfirm) {
    await beforeConfirm(register);
    await step(5);
  }

  await show("phone");
  // The tap itself confirms the Redemption.
  await page.locator(".ncf-demo__notification").click();
  await expect(page.getByText(t.finished)).toBeVisible();
}

async function open(page: Page): Promise<{ errors: string[]; api: string[] }> {
  const errors = collectErrors(page);
  const api: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api") || !request.url().startsWith(demoUrl)) api.push(request.url());
  });
  await page.goto(demoUrl);
  return { errors, api };
}

const contextFor = (options: BrowserContextOptions) => ({ ...options, serviceWorkers: "allow" as const });

for (const language of languages) {
  test(`the whole path side by side, in ${language}`, async ({ browser }) => {
    const context = await browser.newContext(contextFor({ locale: language, viewport: { width: 1280, height: 900 } }));
    const page = await context.newPage();
    const { errors, api } = await open(page);
    await expect(page.locator("html")).toHaveAttribute("lang", language);
    await play(page, language, async () => {});
    expect(errors).toEqual([]);
    expect(api).toEqual([]);
    await context.close();
  });
}

test("the whole path on an iPhone, one pane at a time", async ({ browser }) => {
  const { defaultBrowserType: _ignored, ...iPhone } = devices["iPhone 15"];
  const context = await browser.newContext(contextFor({ ...iPhone, locale: "en-US" }));
  const page = await context.newPage();
  const { errors, api } = await open(page);
  await play(page, "en", (pane) => page.getByRole("button", { name: texts.en[pane], exact: true }).click());
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  expect(errors).toEqual([]);
  expect(api).toEqual([]);
  await context.close();
});

test("starts over, also in another language, and loads the mock only on start", async ({ page }) => {
  const scripts: string[] = [];
  page.on("request", (request) => scripts.push(request.url()));
  await open(page);
  await expect(page.getByRole("button", { name: "Start the demo" })).toBeVisible();
  expect(scripts.filter((url) => /\/session-/.test(url))).toEqual([]);
  await page.getByRole("button", { name: "Start the demo" }).click();
  await page.getByRole("button", { name: "Scan the code" }).click();
  await expect(page.locator(".ncf-demo__step").nth(1)).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(page.locator(".ncf-demo__step").nth(0)).toHaveAttribute("aria-current", "step");
  await page.getByRole("button", { name: "Scan the code" }).click();
  await page.getByRole("combobox").first().selectOption("de");
  await expect(page.getByRole("button", { name: "Code scannen" })).toBeVisible();
  await expect(page.locator(".ncf-demo__step").nth(0)).toHaveAttribute("aria-current", "step");
});

test("a cancelled Redemption leads back to its step, and nothing stays on the device", async ({ page }) => {
  await open(page);
  await play(page, "en", async () => {}, async (register) => {
    await register.getByRole("button", { name: "Cancel" }).click();
    await expect(page.locator(".ncf-demo__notification")).toHaveCount(0);
    await expect(page.locator(".ncf-demo__step").nth(3)).toHaveAttribute("aria-current", "step");
    await register.getByRole("button", { name: texts.en.reward }).click();
  });
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

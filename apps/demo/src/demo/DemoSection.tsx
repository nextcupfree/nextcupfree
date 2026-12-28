import { Button, Notice, Stack, useLocale, useT } from "@nextcupfree/ui";
import type { NotificationPayload } from "@nextcupfree/mock-server/browser";
import { useCallback, useEffect, useRef, useState } from "react";
import type { FrameApp } from "../frames/frame.ts";
import { AppFrame } from "./AppFrame.tsx";
import { demoMessages } from "./messages.ts";
import type { DemoSession } from "./session.ts";
import { currentStep, type Pane, type StepId, stepIds, stepPane } from "./steps.ts";
import "./demo.css";

type Run = { state: "idle" } | { state: "starting" } | { state: "failed" } | { state: "running"; id: number; session: DemoSession };

/** The guest's phone and the Register page side by side, on one in-browser mock; two tabs on a narrow screen. */
export function DemoSection() {
  const t = useT(demoMessages);
  const { locale } = useLocale();
  const [run, setRun] = useState<Run>({ state: "idle" });
  const [done, setDone] = useState<ReadonlySet<StepId>>(new Set());
  const [notification, setNotification] = useState<NotificationPayload | null>(null);
  const [scanned, setScanned] = useState(false);
  const [pane, setPane] = useState<Pane>("phone");
  const phone = useRef<FrameApp | null>(null);
  // Only the latest start counts: an earlier one may still be loading.
  const latest = useRef(0);
  const open = useRef<DemoSession | null>(null);

  const stop = useCallback(() => {
    latest.current += 1;
    open.current?.close();
    open.current = null;
    phone.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  const start = async () => {
    stop();
    const id = latest.current;
    setRun({ state: "starting" });
    setDone(new Set());
    setNotification(null);
    setScanned(false);
    setPane("phone");
    try {
      const { startSession } = await import("./session.ts");
      const session = await startSession(locale, {
        onStep: (step) => latest.current === id && setDone((steps) => new Set(steps).add(step)),
        onStepUndone: (step) => latest.current === id && setDone((steps) => new Set([...steps].filter((other) => other !== step))),
        onNotification: (payload) => latest.current === id && setNotification(payload),
      });
      if (latest.current !== id) {
        session.close();
        return;
      }
      open.current = session;
      setRun({ state: "running", id, session });
    } catch (error) {
      if (import.meta.env.DEV) console.warn("[demo] start failed", error);
      if (latest.current === id) setRun({ state: "failed" });
    }
  };

  // The shop's texts are written in one language: another language is another shop.
  const running = run.state === "running";
  const startRef = useRef(start);
  startRef.current = start;
  const startedIn = useRef(locale);
  useEffect(() => {
    if (startedIn.current === locale) return;
    startedIn.current = locale;
    if (running) void startRef.current();
  }, [locale, running]);

  if (!running) {
    return (
      <Stack gap={3} align="start">
        <Button loading={run.state === "starting"} onClick={() => void start()}>
          {t("start")}
        </Button>
        {run.state === "failed" ? <Notice tone="error">{t("failed")}</Notice> : null}
      </Stack>
    );
  }

  const { session, id } = run;
  const current = currentStep(done);
  const paneClass = (name: Pane) => `ncf-demo__pane ncf-demo__pane--${name}${pane === name ? "" : " ncf-demo__pane--away"}`;
  return (
    <div className="ncf-demo">
      <ol className="ncf-demo__steps" aria-label={t("steps")}>
        {stepIds.map((step) => (
          <li key={step} className={done.has(step) ? "ncf-demo__step ncf-demo__step--done" : "ncf-demo__step"} aria-current={step === current ? "step" : undefined}>
            {t(`step.${step}`)}
            {done.has(step) ? <span className="ncf-visually-hidden"> ({t("step.done")})</span> : null}
          </li>
        ))}
      </ol>
      <div className="ncf-demo__bar">
        <p className="ncf-demo__hint" role="status">
          {current ? t(`step.${current}.hint`) : t("finished")}
        </p>
        <Button variant="secondary" onClick={() => void start()}>
          {t("restart")}
        </Button>
      </div>
      <div className="ncf-demo__tabs" role="group" aria-label={t("pane.switch")}>
        {(["phone", "register"] as const).map((name) => (
          <Button key={name} variant={pane === name ? "primary" : "secondary"} aria-pressed={pane === name} onClick={() => setPane(name)}>
            {t(`pane.${name}`)}
            {current && pane !== name && stepPane[current] === name ? <span className="ncf-demo__dot" aria-hidden="true" /> : null}
          </Button>
        ))}
      </div>
      <div className="ncf-demo__panes" key={id}>
        <section className={paneClass("phone")} aria-label={t("pane.phone")}>
          <h2 className="ncf-demo__label">{t("pane.phone")}</h2>
          <div className="ncf-demo__phone">
            {scanned ? (
              <AppFrame title={t("pane.phone")} src="/phone.html" fetch={session.phoneFetch} locale={locale} path={session.scanPath} onReady={(app) => void (phone.current = app)} />
            ) : (
              <div className="ncf-demo__table-tent">
                <span className="ncf-demo__cup" aria-hidden="true">
                  ☕
                </span>
                <p>{t("tableTent")}</p>
                <Button onClick={() => setScanned(true)}>{t("scan")}</Button>
              </div>
            )}
            {notification ? (
              <button
                type="button"
                className="ncf-demo__notification"
                aria-label={`${t("notification")}: ${notification.title}. ${notification.body}`}
                onClick={() => {
                  phone.current?.openNotification?.(notification);
                  setNotification(null);
                }}
              >
                <strong>{notification.title}</strong>
                <span>{notification.body}</span>
              </button>
            ) : null}
          </div>
        </section>
        <section className={paneClass("register")} aria-label={t("pane.register")}>
          <h2 className="ncf-demo__label">{t("pane.register")}</h2>
          <div className="ncf-demo__register">
            <AppFrame title={t("pane.register")} src="/register.html" fetch={session.registerFetch} locale={locale} path={session.registerPath} />
          </div>
        </section>
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import "./Notice.css";

export type NoticeTone = "info" | "success" | "warning" | "error";

export type NoticeProps = {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
};

/** Inline message. Errors are announced immediately (`role="alert"`), the rest politely. */
export function Notice({ tone = "info", title, children }: NoticeProps) {
  return (
    <div className={`ncf-notice ncf-notice--${tone}`} role={tone === "error" ? "alert" : "status"}>
      {title ? <p className="ncf-notice__title">{title}</p> : null}
      {children ? <div className="ncf-notice__body">{children}</div> : null}
    </div>
  );
}

import { useT } from "@nextcupfree/ui";
import { cardMessages } from "./messages.ts";
import type { ReviewLink } from "./promo.ts";

const linkKey = { yandex: "review.yandex", google: "review.google", "2gis": "review.2gis", other: "review.other" } as const;

/** "Enjoyed it?" with the business's review link; closing or following it hides it (the caller remembers). */
export function ReviewPrompt({ link, onDone }: { link: ReviewLink; onDone: () => void }) {
  const t = useT(cardMessages);
  return (
    <aside className="ncf-review" aria-label={t("review.label")}>
      <p className="ncf-review__text">
        <span>{t("review.question")}</span>{" "}
        <a href={link.url} target="_blank" rel="noopener noreferrer" onClick={onDone}>
          {t(linkKey[link.place])}
        </a>
      </p>
      <button type="button" className="ncf-review__close" aria-label={t("review.close")} onClick={onDone}>
        ×
      </button>
    </aside>
  );
}

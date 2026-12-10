import type { SocialProvider } from "./order.ts";

const marks: Record<SocialProvider, { color: string; text: string }> = {
  telegram: { color: "#229ed9", text: "T" },
  yandex: { color: "#fc3f1d", text: "Я" },
  vk: { color: "#0077ff", text: "VK" },
};

/** A small round mark in the provider's colour; the button text names the provider. */
export function SocialMark({ provider }: { provider: SocialProvider }) {
  const { color, text } = marks[provider];
  return (
    <svg className="ncf-social__mark" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="12" fill={color} />
      <text x="12" y="16.5" textAnchor="middle" fontSize={text.length > 1 ? 10 : 13} fontWeight="700" fill="#fff">
        {text}
      </text>
    </svg>
  );
}

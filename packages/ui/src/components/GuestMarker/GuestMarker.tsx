import "./GuestMarker.css";

export type GuestMarkerProps = {
  /** Guest marker as sent by the server, e.g. "🦊 47". */
  marker: string;
  /** `xl` on the guest's screen, `m` in the Scan feed. */
  size?: "m" | "xl";
};

/** The emoji and number a Cashier matches between the Scan feed and the guest's screen. */
export function GuestMarker({ marker, size = "m" }: GuestMarkerProps) {
  return <span className={`ncf-guest-marker ncf-guest-marker--${size}`}>{marker}</span>;
}

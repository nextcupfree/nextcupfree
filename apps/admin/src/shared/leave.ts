/** Leaves the app for an external page in the same tab (e.g. the payment provider). */
export function leaveTo(url: string): void {
  window.location.assign(url);
}

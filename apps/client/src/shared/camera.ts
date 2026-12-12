/** Whether the browser has a camera API; without it the QR scanner is not offered. */
export function hasCamera(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function";
}

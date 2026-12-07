// Personal data operator shown in the privacy policy (152-FZ, art. 18.1).
// The owner fills these before the pilot; a release build with REQUIRE_OPERATOR=1 fails while any value is a placeholder.

export const operatorPlaceholder = "<to be filled>";

export const operator = {
  /** Full legal name of the operator (sole proprietor or company). */
  name: operatorPlaceholder,
  /** OGRN / OGRNIP and INN. */
  registration: operatorPlaceholder,
  /** Address for written requests. */
  address: operatorPlaceholder,
  /** Email for data requests. */
  contactEmail: operatorPlaceholder,
  /** Date the current policy took effect (YYYY-MM-DD). */
  effectiveDate: operatorPlaceholder,
};

export function operatorPlaceholders(values: Record<string, string> = operator): string[] {
  return Object.entries(values)
    .filter(([, value]) => value === operatorPlaceholder)
    .map(([key]) => key);
}

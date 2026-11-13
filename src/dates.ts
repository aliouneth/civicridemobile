/**
 * Parse an API timestamp into a Date.
 *
 * The API sends UTC instants (e.g. "2026-11-10T18:00:00.000000Z"). Older
 * Hermes builds reject more than three fractional-second digits, so trim the
 * microseconds before parsing. Everything is then shown on the phone's own
 * clock by the usual toLocale* helpers.
 */
export function parseApiDate(iso: string): Date {
  return new Date(iso.replace(/(\.\d{3})\d+/, "$1"));
}

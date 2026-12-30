/**
 * Every ad campaign's landing page is wired to its own GoHighLevel Survey
 * named after the service it advertises, e.g. "Google Ad 1-Step Funnel |
 * Youth Development" — confirmed live (the exact survey behind the
 * clinic's "NEW GOOGLE/META ENQUIRY ... Youth Development Membership"
 * auto-email). Stripping the funnel-type prefix and the booking-step
 * suffix leaves just the service name. Kept separate from sync.ts (which
 * pulls in "server-only" + network calls) so it stays plain and
 * unit-testable, same reasoning as phone.ts.
 */
export function surveyNameToService(name: string): string {
  return name
    .replace(/^google ad 1-step funnel\s*\|\s*/i, "")
    .replace(/^2-step funnel\s*\|\s*/i, "")
    .replace(/\s*[-|]\s*online booking( split)?$/i, "")
    .trim();
}

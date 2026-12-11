/**
 * Which post or group a participant came from, read from the study link: .../exp5/?src=reddit1
 * Only letters, numbers, "-" and "_" are kept (up to 40), so nothing else can be slipped
 * into the data through the link. -> string, or null if the link has no code.
 */
export function getReferralSource() {
  const raw = new URLSearchParams(window.location.search).get('src') || '';
  return raw.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || null;
}

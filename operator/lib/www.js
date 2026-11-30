// dc205.org web traffic from Cloudflare Logpush (NG-SIEM repo "cloudflare-waf", CrowdStrike's stock parser).
// That parser emits the same ECS names the Traefik normaliser reads, so an event goes through the normal
// pipeline first and is then turned into scenery here: a guest on the WWW (or BBS) box, never a CTF target.

// The Firewall Events job writes a second record for any request a rule touched: keep only the HTTP job's records
// (they alone carry EdgeStartTimestamp) or it shows twice. #event.dataset cannot tell them apart: the parser sets
// "waf.firewall-events" on any request with a security action, from either job.
export const WWW_QUERY = '#repo="cloudflare-waf" http.request.method=* Vendor.EdgeStartTimestamp=* | tail(500)';

// Out-of-scope sites must not set off CTF effects (box damage, pop flares, exploit counters).
const CALM = { exploit: 'scan', pop: 'recon', down: 'recon' };

const BLOCKED = /^(block|challenge|managed_challenge|js_?challenge)$/i; // Cloudflare stepped in; AI Labyrinth ("linkMazeInjected") is not an attack

// raw = the NG-SIEM event the normalised one came from. "attack" names what made the request look hostile
// (a signature, a scanner, a Cloudflare block), so the page can call it out as out of scope.
export function wwwEvent(ev, raw = {}) {
  if (!ev) return null;
  const attack = ev.tags[0] || ev.tool || (BLOCKED.test(raw['Vendor.SecurityAction'] || '') ? 'waf-block' : null);
  return { ...ev, id: `cf-${ev.id}`, guest: true, attack, act: null, flip: null, kind: CALM[ev.kind] || ev.kind, box: /^bbs\./i.test(ev.host) ? 'svc:bbs' : 'svc:www' };
}

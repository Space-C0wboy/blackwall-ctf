// dc205.org web traffic from Cloudflare Logpush (NG-SIEM repo "cloudflare-waf", CrowdStrike's stock parser).
// That parser emits the same ECS names the Traefik normaliser reads, so an event goes through the normal
// pipeline first and is then turned into scenery here: a guest on the WWW (or BBS) box, never a CTF target.

export const WWW_QUERY = '#repo="cloudflare-waf" http.request.method=* | tail(500)';

// Out-of-scope sites must not set off CTF effects (box damage, pop flares, exploit counters).
const CALM = { exploit: 'scan', pop: 'recon', down: 'recon' };

export function wwwEvent(ev) {
  if (!ev) return null;
  return { ...ev, id: `cf-${ev.id}`, guest: true, act: null, flip: null, kind: CALM[ev.kind] || ev.kind, box: /^bbs\./i.test(ev.host) ? 'svc:bbs' : 'svc:www' };
}

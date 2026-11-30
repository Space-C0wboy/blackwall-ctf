// DC205 BBS (Synchronet on Lightsail) -> the same flat event the Traefik normaliser emits, on its own box.
// The NG-SIEM parser already fills event.action / service.name / source.ip. Every visitor is a "guest":
// drawn in the arena and the feed, kept off the CTF roster and scoreboard by the page.

// action -> [kind, status, feed text]. Only kinds with no CTF side effects (never exploit / pop / down).
// Left out on purpose: info, node_attach and fail2ban "Found" repeat the connection line; Unban is noise.
const WHAT = {
  connection_accepted: ['ok', 200, 'connect'],
  irc_connect: ['ok', 200, 'client connect'],
  session_failed: ['auth', 401, 'session failed'],
  Ban: ['recon', 403, 'banned'],
};

export const BBS_QUERY = `#type="DC205_BBS_Synchronet_stdout" source.ip=* | in(field="event.action", values=[${Object.keys(WHAT).map((k) => `"${k}"`).join(', ')}])`;

export function bbsEvent(e, whois = () => null) {
  const w = WHAT[e['event.action']], ip = e['source.ip'];
  // shortcut: the BBS web server only logs the Docker gateway as the peer (the visitor is in a later line), so web hits are skipped; map them if the web side matters.
  if (!w || !ip || e.component === 'web') return null;
  const ban = e['event.action'] === 'Ban';
  return {
    id: `bbs-${e['@id']}`, ts: Number(e['@timestamp']) || Date.now(), ip: String(ip), player: whois(String(ip)), act: null, box: 'svc:bbs', guest: true, attack: ban ? 'fail2ban-ban' : null,
    method: ban ? 'F2B' : String(e['service.name'] || 'BBS').toUpperCase().slice(0, 12), host: 'bbs.dc205.org', path: w[2], query: '',
    status: w[1], origin: null, tool: null, client: null, ai: null, ua: '', tags: ban ? ['banned'] : [], kind: w[0], flip: null, challenge: null, service: 'bbs',
  };
}

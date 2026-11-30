// Real NG-SIEM correlation-rule hits. Each run of a rule writes one trigger event (rule.name,
// severity) and its matched rows into xdr_indicatorsrepo, joined by Ngsiem.detection.id. The match
// rows carry the player's host (or only an ip), which is how a hit gets pinned on a diver.
import { playerOf } from './normalize.js';

// Grouped in the SIEM, so a rule that matched a thousand requests costs one row per host, not a
// thousand. Pulling the raw events with tail(2000) lost hits whenever several rules fired in the same
// minute (3,874 rows in one minute on 2026-11-29).
export const RULES_QUERY = '#repo="xdr_indicatorsrepo" Ngsiem.event.type=/^ngsiem-rule-(trigger|match)-event$/'
  + ' | ip := coalesce([client.ip, source.ip]) | default(field=[rule.name, event.severity, url.domain, ip], value="-")'
  + ' | groupBy([Ngsiem.detection.id, Ngsiem.event.type, rule.name, event.severity, url.domain, ip], function=max(@timestamp, as=ts), limit=20000)';

const val = (v) => (v === undefined || v === null || v === '-' ? '' : String(v));

// Returns a function: rows of RULES_QUERY -> the hits not handed out before.
// Rule families about the club's own sites, which are out of scope for the CTF: a hit names the box it is about.
export const OUT_OF_SCOPE = { 'DC205 BBS - ': 'svc:bbs', 'DC205 WWW - ': 'svc:www' };

export function createRuleJoin({ prefix = 'Blackwall CTF - ', whois = () => null, outOfScope = OUT_OF_SCOPE } = {}) {
  const dets = new Map(), done = new Set();
  return (rows) => {
    const hits = [];
    for (const e of rows) {
      const name = val(e['rule.name']);
      const fam = name.startsWith(prefix) ? prefix : Object.keys(outOfScope).find((p) => name.startsWith(p));
      if (e['Ngsiem.event.type'] !== 'ngsiem-rule-trigger-event' || !fam) continue;
      dets.set(e['Ngsiem.detection.id'], { rule: name.slice(fam.length, fam.length + 60), sev: Number(e['event.severity']) || 0, ts: Number(e.ts) || Date.now(), box: outOfScope[fam] });
    }
    for (const e of rows) {
      const d = dets.get(e['Ngsiem.detection.id']);
      if (!d || e['Ngsiem.event.type'] !== 'ngsiem-rule-match-event') continue;
      const ip = val(e.ip);
      // a rule that collect()s url.domain hands back every host it saw, one per line
      const players = [...new Set(val(e['url.domain']).split('\n').map(playerOf).filter(Boolean))];
      if (!players.length) players.push(whois(ip));
      for (const player of players) {
        const id = `${e['Ngsiem.detection.id']}|${player || ip}`;
        if ((!player && !ip) || done.has(id)) continue;
        done.add(id);
        hits.push({ id, ts: d.ts, rule: d.rule, sev: d.sev, player, ip, ...(d.box && { box: d.box }) });
      }
    }
    if (dets.size > 5000) dets.clear();
    if (done.size > 20000) done.clear();
    return hits;
  };
}

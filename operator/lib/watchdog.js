// Lamp's container watchdog on the CTF box: one line per limit hit, CPU peg, death or auto restart, shipped on the
// Traefik connector. The DC205 Traefik parser (>= 1.4.0) files them as event.dataset=ctf.container.
export const WATCHDOG_QUERY = '#Vendor="traefik" #event.dataset="ctf.container" #repo!="xdr_indicatorsrepo"';

const KINDS = new Set(['pids_limit_hit', 'mem_limit_hit', 'oom_kill', 'docker_oom', 'cpu_pegged', 'cpu_peg_cleared', 'container_died', 'auto_restart']);
const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

// NG-SIEM row -> the board's 'box' event, or null for a kind it does not know.
export function watchdogEvent(e) {
  const kind = String(e['event.action'] || '');
  if (!KINDS.has(kind)) return null;
  const svc = String(e['ctf.service'] || '').toLowerCase(), act = (svc.match(/^act(\d+)$/) || [])[1];
  const d = {
    id: String(e['@id'] || `${e['@timestamp']}-${kind}-${e['container.name']}`),
    ts: Number(e['@timestamp']) || Date.now(),
    kind,
    box: act ? `act${act}` : svc ? `svc:${svc}` : 'wild', // the same box names normalize.js gives that service's traffic
    player: String(e['ctf.player'] || '').toLowerCase() || null,
    container: String(e['container.name'] || ''),
  };
  for (const [k, f] of [['exit', 'process.exit_code'], ['wedged', 'ctf.container.wedged_sec'], ['pegged', 'ctf.container.pegged_sec'],
    ['pids', 'ctf.container.pids_limit'], ['mem', 'ctf.container.mem_limit']]) {
    const v = num(e[f]);
    if (Number.isFinite(v)) d[k] = v;
  }
  return d;
}

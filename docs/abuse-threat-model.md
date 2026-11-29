# Blackwall Trilogy CTF: abuse and cheating threat model

Date: 2026-11-28. Status: draft for Kierston's review. Not pushed.

Goal: detect and stop players who cheat or who abuse the infrastructure, without getting in the way
of the intended play ("real boxes, real RCE, your instance only").

## 0. Read this first: what this is based on

The harness has **no challenge source, compose files, or platform config**. `projects/blackwall-ctf`
holds only player-side notes (`PROGRESS.md`, `commands.md`), and `~/harness-memory/blackwall-trilogy-ctf.md`
does not exist. Lamp built and hosts everything on his own box (178.156.207.15). So this model is built from:

- the Act 1 playthrough and loot in `projects/dc205/ctf-notes/blackwall/` (the decrypted backup zip
  gives `auth.js`, `invite.js`, `crypto.js`, `db.js`, `package.json`),
- the Traefik parser `custom-DC205-Traefik` v1.3.0 and the three drafted detections in `projects/dc205/ngsiem/`,
- `dc205-community.md`.

Anything about Docker networking, the hub, flag storage, and registration is **inferred, not verified**.
Section 7 lists the questions Lamp has to answer; several P0 items may already be done.

Facts that are confirmed and drive the model:

| Fact | Source | Why it matters |
|---|---|---|
| Final Act 1 rung is command injection in `/sysop/probe`, running **as root** in `/app` | notes.md | Every player who finishes Act 1 holds a root shell in a container on Lamp's box. Isolation is the whole game. |
| The bazaar container has `HUB_URL` and `HUB_SECRET` in its environment and posts events to the hub with `X-Hub-Secret` | `auth.js` line 137 | Root RCE reads `env`. Whoever has the secret can talk to the hub's event API directly. |
| The event body is `{ event: 'a1_login' }` with no player id | `auth.js` | The hub identifies the player by secret or by hostname (`hub-p1aac77d95f31` looks per-player). |
| Pepper `bl4ckw4ll_p3pp3r_2077`, operator `0P3R4T0R`/`trustno1`, invite window 1150 to 1400, and the vault UUID are constants in source | loot | Identical on every instance unless the spawner rewrites them. One leak skips the chain for everyone. |
| Flags are readable leet phrases (`FLAG{kn0wn_pl41nt3xt_cr4ck3d_th3_v4ult}`) | loot | They look static, not per-instance. |
| A runnable local Docker stack of the trilogy exists (`PROGRESS.md`, Act 1 and Act 2 on localhost) | PROGRESS.md | If players can get that image, every flag and all Act 2/3 source can be read offline. |
| CTF hosts are grey-cloud; parser v1.3.0 prefers `CF-Connecting-IP`, `True-Client-IP`, then XFF for `client.ip` | parser | Those headers are player-supplied. `client.ip` is spoofable; `source.ip` is not. |
| Traefik access logs carry no POST bodies and nothing about container egress | community note | Flag submissions, RCE payloads, and everything a popped box does outbound are invisible today. |
| App login lockout is keyed on `req.ip` (6 fails, 2 min) | `auth.js` | Behind Traefik that is either the proxy IP or a spoofable XFF, depending on `trust proxy`. |
| Lamp holds a zone-wide Cloudflare DNS:Edit token for dc205.org | community note | If that token sits on the CTF box, a host escape becomes a dc205.org DNS takeover. |

## 1. Top abuse vectors (ranked by likelihood x impact)

1. **Popped box used against everything except its own bazaar** (B1 to B4): root in a container with unknown egress and unknown network segmentation. Highest impact, zero visibility in current telemetry.
2. **Forged hub events with a stolen `HUB_SECRET`** (A2): self-award achievements, possibly for other players too.
3. **Shared constants and static flags** (A1, A3, E1): one writeup or Discord message lets anyone skip to the end.
4. **`client.ip` spoofing** (C4): frames another player for a platform attack or dodges every per-IP detection.
5. **Instance spawn and request flooding** (C1, C2): cheap DoS of a single box that hosts everyone.
6. **Sibling-subdomain cookie attacks** (B5): players control JavaScript on `*.ctf.dc205.org`, which shares a registrable domain with the platform and with www.dc205.org.

## 2. Vector table

Telemetry key: **T** = detectable in Traefik/NG-SIEM today, **P** = needs platform or hub logs, **H** = needs host or container telemetry that is not shipped yet.

### A. Scoring integrity (cheating)

| # | Vector | (a) How | (b) Detect | (c) Prevent / stop |
|---|---|---|---|---|
| A1 | Flag sharing, replay | Flags are static strings; a player pastes one from Discord or a writeup. | **P**: same flag accepted for many accounts within minutes; a correct submission with no matching exploit traffic on that player's instance (see D2 in section 4). **T** only if submission is a GET or the hub call is visible. | Per-instance flags: `FLAG{<slug>_<hmac(master, player_id + challenge)[:12]>}` injected at spawn. A shared flag then names the leaker: the platform looks up whose HMAC it is. Auto-flag "valid flag, wrong owner" as a confirmed cheat. |
| A2 | Forged achievements | After RCE, `env` shows `HUB_SECRET`; player POSTs events to `HUB_URL/api/...` from anywhere, including events for Acts 2 and 3 that are still sealed. Worse if the secret is global or baked into the distributed image. | **T**: POST to a `hub-*` event path whose `source.ip` is not the Docker network or the box itself (D1). **P**: event for an act that is sealed for that player; events out of ladder order; burst of events in seconds. | Hub event API reachable only on an internal network or behind a Traefik `ipAllowList` middleware. Per-instance secret, never global, never in the image. Hub enforces ladder order and act unlock state server-side. Rotate the secret when an instance resets. Accept that RCE means the player owns that secret, so it must only ever be able to award what RCE already proves. |
| A3 | Skip the chain with shared constants | Someone posts `0P3R4T0R / trustno1`, the bkcrack keys, a valid invite counter, or the vault UUID. Others log straight into `/sysop`. | **T**: stage-skip (D2): `/sysop/probe` 200 on an instance with no prior `?q[$ne]` request and no vault zip download; operator login succeeding on the first attempt. | Randomize per instance at spawn: pepper, operator password (drawn from a wordlist so it stays crackable), zip password, vault UUIDs, invite window. Cheap if they are already env or seed values. |
| A4 | Walkthrough replay, speed-run | Player follows a full writeup or a friend's command log. | **T**: first request to RCE in under N minutes with almost no 4xx (D3). The zip and hash cracks have a real minimum wall-clock time. | Per-instance values (A1, A3) make copy-paste fail. Otherwise policy only: writeups embargoed until the event ends. |
| A5 | Instance sharing, a ringer solves for you | Player sends their instance URL (and cookie) to a stronger player. | **T**: one instance host hit from 3+ distinct `source.ip` or two ASNs/countries in a window (D4). This is the reverse of the existing cross-instance rule. | Bind the instance to the platform session (Traefik `forwardAuth` to the platform) or a per-player access cookie set at spawn. Publish a clear teams policy so NAT'd teams are not false positives. |
| A6 | Multi-accounting, sandbagging | Burner accounts to scout challenges, farm hints, or pad a scoreboard; scripted registration. | **T**: POSTs to `/register` per `source.ip` per hour (D5). **P**: accounts sharing email pattern, IP, or UA; an account whose instance never gets traffic. | Registration gate: event code or Discord OAuth, email verification, Turnstile on register, cap per IP per day. One live instance per account. |
| A7 | Flag submission spray | Scripted guesses at the submission endpoint. | **T**: POST rate to the submit path and count of 429s per `source.ip` (D6). Bodies are not logged, so correctness needs **P**. | Submission throttle: 5 wrong per minute per account and per IP, exponential backoff. CTFd has this built in if CTFd is the scorer; the hub needs its own. |

### B. Isolation (attacking what is not yours)

| # | Vector | (a) How | (b) Detect | (c) Prevent / stop |
|---|---|---|---|---|
| B1 | Container to host | Root in container plus any of: `--privileged`, mounted `docker.sock`, host network or PID namespace, excess capabilities, writable host bind mounts, kernel bug. | **H**: Falcon sensor on the host (process lineage out of a container, `nsenter`, `docker` CLI, mounts), `docker events`. Nothing in Traefik. | No privileged, no socket, no host namespaces. `cap_drop: [ALL]` then add back only what the app needs (the probe's `ping` needs `NET_RAW`, or use a setuid-free ping with `ping_group_range`). `no-new-privileges`, read-only rootfs with tmpfs for `/tmp`, userns-remap or gVisor (`runsc`) for the challenge containers, kernel patched. Better still, run the Node process as non-root and let the "root" flag be a lie in the story. |
| B2 | Lateral: other instances, Mongo, hub, Traefik | From the popped box over the Docker bridge: other players' app and Mongo (no auth on 27017), hub internal API, Traefik dashboard/API on 8080, host services on the gateway IP. **This traffic never passes Traefik, so the existing cross-instance rule cannot see it.** | **H**: iptables `LOG` on the DROP rules below, shipped to NG-SIEM; connection attempts from an instance subnet to another instance subnet. | One Docker network per instance (app + its Mongo), `internal: true`, with Traefik attached to each. `icc=false` on the default bridge. `DOCKER-USER` rules: instance subnets may talk only to their own subnet and the hub's event port; drop to RFC1918, the gateway, and 169.254.0.0/16. Traefik API not on a network instances can reach. Mongo with per-instance credentials. |
| B3 | Reaching the net beyond the bazaar | Reverse shells, pulling tools, scanning or attacking third parties from Lamp's IP, spam, proxy/C2 relay, DNS tunneling. The intended `ping <host>` probe is already an outbound primitive. | **H**: egress flow logs or iptables LOG; DNS query logs. **T**: weak proxy signals only: long `event.duration`, large `http.response.bytes`, 2xx on paths outside the app's route list (D8). | Default-deny egress for instance networks (the `internal: true` network does this). Allow only the hub. No resolver, or a resolver that answers only the hub name. If reverse shells are part of the intended fun, say so in the rules and allow them only through the inbound Traefik path (webshell style). |
| B4 | Crypto-mining, box as infra, content hosting | Miner in the container; files or phishing pages served from `<id>.ctf.dc205.org` under the DC205 name. | **H**: per-container CPU pinned for 10+ minutes (cAdvisor or `docker stats` to NG-SIEM). **T**: D8 (unknown paths returning 200, big responses, many distinct external clients on one instance). | CPU, memory, and pids limits per container (for example 0.5 CPU, 512 MB, 256 pids). No egress means no pool. Idle reaper and a hard instance TTL (reset every 4 to 6 hours or on solve). Read-only rootfs limits what can be hosted. |
| B5 | Sibling-subdomain cookie attacks | The player controls JS and response headers on their instance (RCE; Act 2 has stored XSS by design). If the platform or hub cookie is scoped to `.ctf.dc205.org`, a lured admin or player leaks it. Even with host-only cookies, an instance can **set** cookies for `.dc205.org` (cookie tossing, session fixation), which reaches www.dc205.org (WordPress). | **T**: `http.request.referrer` on platform requests pointing at an instance host; platform session reused from a new `source.ip`. Weak. | Platform, hub, and WordPress cookies: `__Host-` prefix, HttpOnly, Secure, SameSite=Lax, no `Domain` attribute. CSRF tokens on platform state changes. Admins never browse player instance URLs in their admin browser profile. Longer term: serve instances from a separate registrable domain (the sslip.io names already do this). |
| B6 | Finding other players' instances | Hostnames are the only gate unless B5/A5's session binding exists. Per-host ACME certs publish every instance name in Certificate Transparency logs; the hub id `p1aac77d95f31` may be guessable or derived. | Covered by the SIEM session's cross-instance rule. Add: many 404s across distinct `hub-*` or instance hostnames from one IP (host enumeration) if Traefik logs the default router. | Wildcard cert only (DNS-01), never per-host certs. Random 128-bit instance ids. Session binding from A5. |
| B7 | Platform, scoreboard, admin | Covered by the SIEM session (`ctf-platform-or-cross-instance-attack`, `ctf-login-bruteforce`). | (theirs) | Admin behind IP allowlist plus 2FA, platform patched, admin and player sessions separate, Traefik dashboard off or bound to localhost. |
| B8 | Host escape to dc205.org DNS | If the zone-wide Cloudflare token lives on the CTF box (ACME DNS-01), a host compromise can rewrite MX, www, anything. Accepted risk as of 11-28; listed because it raises the stakes of B1. | Cloudflare audit log: any DNS change outside `ctf` and `*.ctf` and `_acme-challenge.ctf`. Diff against the 11-28 zone export. | Keep the token off the box if a wildcard cert is already issued, or move ACME to the acme-dns CNAME so the box holds no zone token. Revoke at event end (already planned). |

### C. Resource abuse and DoS

| # | Vector | (a) How | (b) Detect | (c) Prevent / stop |
|---|---|---|---|---|
| C1 | Instance spawn flood | Script registrations; each one starts a Node + Mongo stack. A few hundred exhaust RAM. | **T**: count of new instance hostnames first seen per hour; register POST rate (D5). **P**: spawner log. | Registration gate (A6). One instance per account. Global cap with a waitlist. Spawn on first "JACK IN", not at registration. Reap after 30 to 60 min idle. |
| C2 | Request floods | ffuf or a race script at thousands of rps against an instance, the hub, or the platform. Act 2's Double Spend legitimately needs short bursts. | **T**: requests per `source.ip` and per instance per minute (D9). The box-down rule shows the symptom; D9 names who caused it. | Traefik `rateLimit` + `inFlightReq` per source IP: generous on instances (about 50 rps average, burst 200, 20 in flight), strict on platform and hub (10 rps). Entry point `respondingTimeouts` against slowloris. `buffering.maxRequestBodyBytes` around 1 MB. |
| C3 | Algorithmic DoS inside the intended bugs | NoSQL injection with `q[$where]=while(1){}` or a catastrophic `q[$regex]`; GraphQL alias or batch bombs in Act 2; fork bomb through `/sysop/probe`. | **T**: `url.query` containing `$where` or `$regex` with `event.duration` over a few seconds (D10); repeated origin timeouts on one instance. | Mongo `javascriptEnabled: false` and `maxTimeMS` on queries. GraphQL depth and alias limits, batching off. `pids-limit`, CPU and memory limits, `timeout 5` around the probe command. It is their own instance, so the fix is containment, not a ban, unless the host suffers. |
| C4 | `client.ip` spoofing and log poisoning | Send `CF-Connecting-IP: <victim ip>` or rotate XFF. Frames another player, dodges per-IP thresholds, and may bypass the app's login lockout. | **T**: on a grey-cloud host any event with `traefik.client_ip_source != "peer"` is a spoof by definition (D7). | Strip `CF-Connecting-IP`, `True-Client-IP`, and inbound `X-Forwarded-*` at the Traefik entry point (`forwardedHeaders.insecure=false`, no `trustedIPs`, plus a headers middleware that blanks the two CF headers). Until that is confirmed, key every enforcement detection on `source.ip`. |
| C5 | SIEM ingest flood | High-rate scanning multiplies NG-SIEM ingest; long junk paths and UAs bloat events. | **T**: daily event count and bytes for `#Vendor="traefik"` against a baseline. | C2's rate limits cap it. Protect the HEC token: it must not be readable from any instance container or network (see B2). |

### D. Source exfiltration and pre-computation

| # | Vector | (a) How | (b) Detect | (c) Prevent / stop |
|---|---|---|---|---|
| E1 | Mining the distributed image | If the local Docker stack is public, `docker save` and grep yields every flag, Act 2/3 source, the hub client code, and any baked-in secret. | Not detectable; it happens offline. Its downstream shows up as A1, A3, A4. | Hosted instances must differ from the public image in every secret (A1, A3). Nothing scored may depend on a value present in the image. Do not ship `HUB_SECRET` or real flags in image layers. |
| E2 | Reading later acts from an earlier foothold | Act 1 root RCE reads Act 2/3 source or flags if they share a container, a volume, or a reachable network before they unlock. | **T**: requests to Act 2/3 routes on an instance whose hub state says sealed (needs hub state, so mostly **P**). | One container per act. Start Act N+1's container only on unlock. No shared volumes. Later-act flags never present in earlier containers' env or filesystem. |
| E3 | Precomputed artifacts | The backup zip is identical everywhere, so the three bkcrack keys work on every instance; same for the peppered hash to password mapping. | Stage-skip D2 (zip never downloaded, yet operator login succeeds). | Per-instance zip password and pepper at spawn. The known-plaintext attack still works, it just has to be done by each player. |

## 3. Guardrails, prioritized

**P0: do before more players arrive (isolation and blast radius)**

1. **Egress default-deny and per-instance networks** (B2, B3, B4). `internal: true` network per instance, `DOCKER-USER` drops to RFC1918, the gateway, and 169.254.0.0/16, allow only the hub event port. This single change removes mining, scanning, lateral movement, and most of "box as infra".
2. **Container hardening** (B1, B4, C3): no `--privileged`, no `docker.sock`, `cap_drop ALL` plus the minimum, `no-new-privileges`, read-only rootfs, CPU/memory/pids limits, patched kernel. gVisor if the box can take it.
3. **Lock the hub event API** (A2): internal-only route, per-instance secret, server-side ladder order and act-seal checks.
4. **Strip client IP headers at Traefik** (C4) and point enforcement detections at `source.ip`.
5. **Traefik rate limits, in-flight limits, body size cap, timeouts** (C2, C5): strict on platform and hub, generous on instances.
6. **Keep the Cloudflare token and the HEC token off anything an instance can reach** (B8, C5).

**P1: scoring integrity**

7. **Per-instance flags and constants** (A1, A3, A4, E1, E3): HMAC-derived flags, randomized pepper, operator password, zip password, vault UUIDs, invite window.
8. **Submission throttling** (A7) on whichever service scores.
9. **Registration gate, one instance per account, global cap, idle reaper and TTL** (A6, C1).
10. **Bind instance access to the player** (A5, B6): forwardAuth or a per-player cookie; wildcard cert only.
11. **Cookie hygiene** (B5): `__Host-` cookies with no Domain attribute on platform, hub, and WordPress.

**P2: visibility**

12. **Ship host telemetry to NG-SIEM**: iptables DROP logs from the instance subnets, per-container CPU, `docker events`, and the hub's event log (player, event, source). Falcon sensor on the host if Lamp agrees. This closes the blind spot behind B1 to B4.
13. **Hub or app body logging for scored actions** (submission result, event name) so cheating detections stop depending on URL shape.
14. **Written rules of engagement** next to the scoreboard: scope, teams and shared-NAT policy, writeup embargo, what gets a warning versus a ban. Detections are only enforceable against a published rule.

**Response ladder** (so a detection leads to the same action every time): warn in Discord, reset the instance and rotate its secret, void the affected solves, suspend the account, block the `source.ip` at Traefik (`ipAllowList` deny) or the host firewall. Mining, attacks on third parties, and host escape attempts go straight to suspend and block.

## 4. Detections to hand to the SIEM session

These complement the three existing rules (platform or cross-instance attack, login brute force, box solved or down) and the eight `Blackwall CTF - *` attack-stage rules. None duplicate them. All sketches are **untested**: field names follow parser v1.3.0, thresholds are guesses, and the hub paths need one real event to confirm.

| ID | Detection | Telemetry | Severity | Notes |
|---|---|---|---|---|
| D1 | Forged hub event: POST to a hub event path from a non-internal `source.ip` | T | High | Confirm first whether instances call the hub through Traefik and from which address. |
| D2 | Stage-skip: late-stage success on an instance with no earlier-stage traffic | T | High | Reuses the stage signatures from the eight attack-stage rules; this one correlates their absence. |
| D3 | Speed-run: first request to `/sysop/probe` 200 under N minutes with a 4xx ratio near zero | T | Medium | Review signal, not proof. |
| D4 | Instance sharing: one instance host from 3+ `source.ip` in an hour | T | Medium | Reverse of the cross-instance rule. Tune for mobile and VPN users. |
| D5 | Registration burst: 5+ POST `/register` per `source.ip` per hour; new instance hostnames per hour over cap | T | Medium | Catches A6 and C1. |
| D6 | Submission spray: POST rate and 429 count on the submit path per `source.ip` | T | Medium | Path depends on scorer (`/api/v1/challenges/attempt` for CTFd). |
| D7 | Client IP header spoofing: `traefik.client_ip_source != "peer"` | T | High | Zero false positives while hosts stay grey-cloud. Cheapest rule on the list. |
| D8 | Instance used as infra: 2xx on paths outside the bazaar's route list, responses over ~5 MB, requests over ~60 s, or 10+ distinct clients on one instance | T | Medium | Needs a route allowlist per act. |
| D9 | Top talker: requests per `source.ip` per instance over threshold in 5 min | T | Low/Medium | Run it alongside the box-down rule to attribute cause. |
| D10 | Algorithmic DoS: `$where` or `$regex` in `url.query` with `event.duration` over 5 s | T | Low | Own instance, so informational unless the host degrades. |
| D11 | Container egress attempt, lateral attempt, sustained CPU | H | High | Blocked on guardrail 12 (new log source). |
| D12 | Hub: event for a sealed act, out-of-order event, valid flag with wrong owner | P | High | Blocked on guardrails 7 and 13. "Wrong owner" is the only near-certain cheat signal. |

Sketches for the ones that work on Traefik logs today:

```
// D7 header spoofing
#Vendor="traefik" #event.dataset="traefik.access"
| traefik.client_ip_source!="peer"
| groupBy([source.ip], function=[count(as=Requests), count(client.ip, distinct=true, as=ClaimedIPs),
    collect([client.ip, traefik.client_ip_source, url.domain])])
```

```
// D1 forged hub event. TUNE: internal ranges and the box's own address; confirm event paths.
#Vendor="traefik" #event.dataset="traefik.access"
| url.domain=/^hub-/i | http.request.method="POST"
| url.path=/^\/api\/(miku\/event|.*(event|achiev|unlock))/i
| !cidr(source.ip, subnet=["127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "178.156.207.15/32"])
| groupBy([source.ip, url.domain], function=[count(as=Events), collect([url.path, user_agent.original])])
```

```
// D2 stage-skip (Act 1). Group on the instance host; swap in ctf.player once that field is verified.
#Vendor="traefik" #event.dataset="traefik.access"
| url.domain!=/^(ctf|hub-)/i
| case {
    url.query=/(\[|%5B)(\$|%24)/i | _nosqli := 1 ;
    url.path=/^\/dead-drop-vaults\/.+[.]zip$/i | _zip := 1 ;
    url.path="/sysop/probe" http.response.status_code=200 | _rce := 1 ;
    * ;
}
| groupBy([url.domain], function=[sum(_nosqli, as=NoSQLi), sum(_zip, as=ZipPulls), sum(_rce, as=RCE),
    collect([source.ip]), min(@timestamp, as=FirstSeen)])
| default(field=[NoSQLi, ZipPulls, RCE], value=0)
| test(RCE > 0) | test(NoSQLi == 0 or ZipPulls == 0)
```
Run D2 over the whole event window, not a short one, or an early stage that scrolled out of the window reads as skipped. An instance reset also clears nothing in the logs, so a re-solve after reset is a known false positive.

```
// D4 instance sharing. TUNE: 3 per hour.
#Vendor="traefik" #event.dataset="traefik.access"
| url.domain!=/^(ctf|hub-)/i
| groupBy([url.domain], function=[count(source.ip, distinct=true, as=Clients), collect([source.ip]), count(as=Requests)])
| test(Clients >= 3)
```

```
// D9 top talker. TUNE: 3000 per 5 min is 10 rps sustained.
#Vendor="traefik" #event.dataset="traefik.access"
| groupBy([source.ip, url.domain], function=[count(as=Requests), max(event.duration, as=MaxDuration)])
| test(Requests >= 3000)
```

## 5. What stays undetectable without new telemetry

- Anything a popped container does that is not an inbound HTTP request through Traefik: egress, lateral movement, mining, escape attempts. Guardrail 1 prevents most of it; guardrail 12 makes the rest visible.
- Flag sharing over Discord or DM while flags are static. Only per-instance flags turn this into evidence.
- Offline work on the public image or the backup zip.
- POST bodies: transfer amounts, RCE payloads, submitted flags.

## 6. False-positive notes for whoever triages

- Scanners, brute force, and floods against a player's **own** instance are allowed play (the invite gate even baits a sweep). Enforce only on platform, hub, cross-instance, and host-impact signals.
- Teams or a meetup room behind one NAT trip both the cross-instance rule and D5. Mobile carriers and VPNs trip D4.
- Kierston's own playthrough (162.194.38.242, accounts `ghostwire0x`, `r00tpaper`) and Lamp's testing should be excluded or labelled.
- Fast solves by strong players look like D3. Treat D3 as "look closer", never as grounds for action alone.

## 7. Open questions for Lamp (each one confirms or kills a P0 item)

1. What scores a solve: CTFd flag submission, hub events, or both? Are flags per instance?
2. Is `HUB_SECRET` per instance or global? Is it, or any flag, baked into an image layer? Is the hub event API reachable from the internet?
3. Does a single container (or network) hold more than one act? Are Act 2/3 containers running before unlock?
4. Docker run flags for challenge containers: privileged, capabilities, socket or host mounts, user namespaces, resource limits?
5. Network layout: one network per instance or one shared bridge? Can an instance reach other instances, their Mongo, the hub's internal ports, the Traefik API, the host, 169.254.169.254, the internet, DNS?
6. Does Traefik strip or trust inbound `X-Forwarded-For` and `CF-Connecting-IP`? Any rate-limit or in-flight middleware today?
7. Is the image or compose stack public? Does it match the hosted build?
8. TLS: one wildcard cert or one cert per instance host (CT log exposure)?
9. Registration: open or gated? One instance per account? Is there an idle reaper, a TTL, a global cap?
10. Where do the Cloudflare DNS token and the NG-SIEM HEC token live, and can any container read them?
11. Cookie scope for the platform and hub sessions (`Domain` attribute, HttpOnly, SameSite)?
12. Will he ship hub event logs, iptables drops, and container stats to the HEC connector, and is a Falcon sensor on the host acceptable?

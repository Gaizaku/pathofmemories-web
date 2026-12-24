// Discovery only. No webhook, Discord token or public route is used.
export const channels = [
  "UCl0mLtUb4fOvdaRIK9C2FkQ", // @HavokzzGaming
  "UCwWPbXis13tV1GIRXraf37w", // @AmazingChest
  "UCtHH39W34pvjX5IC6Lu57MA", // @Lukszinn
  "UCeufiaxU4SwKXv2hyr0tPSA", // @NizarGG
  "UC6LBo0GXFaUtf-mWccqfw-w", // @TheBacklogs
];

function fail(message) { throw new Error(message); }
function timestamp(value) {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value))) fail("invalid_date");
  return new Date(value).toISOString();
}

export function parseYar(body) {
  if (body?.maintenance?.active) fail("maintenance");
  if (!Array.isArray(body?.active) || !Array.isArray(body.expired) || !body.active.length)
    fail("invalid_feed");
  const rows = new Map();
  for (const state of ["active", "expired"]) {
    for (const item of body[state]) {
      if (typeof item?.code !== "string" || !/^[a-z0-9]{3,50}$/i.test(item.code))
        fail("invalid_code");
      const code = item.code.toUpperCase();
      if (rows.has(code) && rows.get(code).state !== state) fail("conflicting_state");
      const expires = state === "expired" ? item.expiredAt : item.expiresAt;
      rows.set(code, { code, state, ref: "https://codes.yar.gg/",
        listed_at: timestamp(item.addedAt), expires_at: expires ? timestamp(expires) : null });
    }
  }
  return [...rows.values()];
}

export function parseVideos(body, channel) {
  if (!Array.isArray(body?.items) || !body.items.length) fail("empty_playlist");
  const rows = new Map();
  for (const {snippet: s} of body.items) {
    const id = s?.resourceId?.videoId;
    if (!s || s.channelId !== channel || !/^[\w-]{11}$/.test(id || "") ||
        typeof s.description !== "string") fail("invalid_video");
    if (!/where\s*winds\s*meet|\bwwm\b|燕[雲云]十六[聲声]/i.test(s.title + " " + s.description)) continue;
    const pattern = /(?:\b(?:gift|redeem|my|exchange|promo)\s*code\b|\bcódigo(?: no jogo)?|兌換碼|兑换码)[\s:：*\x60\[=-]{1,12}([a-z0-9]{6,32})(?![\w-])/gi;
    for (const match of s.description.matchAll(pattern)) {
      const code = match[1].toUpperCase();
      if (!/[A-Z]/.test(code) || !/\d/.test(code)) continue;
      rows.set(id + ":" + code, {code, state: "candidate",
        ref: "https://www.youtube.com/watch?v=" + id, listed_at: timestamp(s.publishedAt)});
    }
  }
  return [...rows.values()];
}

async function request(fetcher, url, options = {}) {
  const response = await fetcher(url, {...options, redirect: "error", signal: AbortSignal.timeout(12000)});
  if (!response.ok) fail("http_" + response.status);
  return response;
}

export async function runMonitor(env, fetcher = fetch) {
  if (env.REDEEM_MODE !== "shadow") return;
  const {SUPABASE_URL: base, SUPABASE_SECRET_KEY: key, YOUTUBE_API_KEY: yt} = env;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(base || "") || !key)
    fail("missing_supabase_config");
  const rpc = base.replace(/\/$/, "") + "/rest/v1/rpc/pom_scan";
  const sources = ["yar", ...channels];
  const results = await Promise.allSettled(sources.map(async source => {
    const started = new Date().toISOString();
    let rows = [], error = null;
    try {
      if (source === "yar") {
        rows = parseYar(await (await request(fetcher, "https://codes.yar.gg/api/codes")).json());
      } else {
        if (!yt) fail("missing_youtube_key");
        const params = new URLSearchParams({part: "snippet", maxResults: "10",
          playlistId: "UU" + source.slice(2),
          fields: "items(snippet(channelId,publishedAt,title,description,resourceId/videoId))"});
        const response = await request(fetcher, "https://www.googleapis.com/youtube/v3/playlistItems?" + params,
          {headers: {"X-Goog-Api-Key": yt}});
        rows = parseVideos(await response.json(), source);
      }
    } catch (e) {
      error = /^[a-z_0-9]{1,40}$/.test(e?.message || "") ? e.message : "fetch_or_parse_failed";
    }
    await request(fetcher, rpc, {method: "POST", headers: {
      apikey: key, "Content-Type": "application/json",
      ...(key.startsWith("eyJ") ? {Authorization: "Bearer " + key} : {})
    }, body: JSON.stringify({source_id: source, started, rows_in: rows, failure: error})});
    if (error) fail(error);
  }));
  const failed = sources.filter((_, i) => results[i].status === "rejected");
  if (failed.length) fail("Failed scans: " + failed.join(", "));
}

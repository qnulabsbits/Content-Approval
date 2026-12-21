// YouTube for the Social Media module: upload videos (resumable, sent in pieces through this function), edit titles,
// descriptions, tags, thumbnails, playlists, captions and visibility, list the channel's videos, and read / reply to comments.
// Uses the YouTube sign-in stored in social_accounts (channel "youtube"), made with Connect YouTube. Publishing needs the
// youtube.force-ssl permission in that sign-in; Analytics-only sign-ins can still read.

const YT = "https://www.googleapis.com/youtube/v3", YTU = "https://www.googleapis.com/upload/youtube/v3";
export const YT_PUBLISH_SCOPES = ["https://www.googleapis.com/auth/youtube.force-ssl", "https://www.googleapis.com/auth/youtube", "https://www.googleapis.com/auth/youtube.upload"];
let cache: { t: string; exp: number; rt: string; scope: string } = { t: "", exp: 0, rt: "", scope: "" };

type Rest = (path: string, opts?: RequestInit) => Promise<Response>;

export async function ytAccount(rest: Rest) {
  const rows = await (await rest("social_accounts?channel=eq.youtube&select=*")).json();
  return Array.isArray(rows) && rows[0] ? rows[0] : null;
}
export async function ytToken(rest: Rest) {
  const a = await ytAccount(rest);
  if (!a || !a.refresh_token) throw new Error("YouTube is not connected. Press Connect YouTube under Social Media → Connections.");
  if (cache.t && cache.rt === a.refresh_token && cache.exp > Date.now() + 60e3) return { token: cache.t, ch: a.account_id, title: a.username, scope: cache.scope };
  const cid = Deno.env.get("GOOGLE_OAUTH_CLIENT_ID"), cs = Deno.env.get("GOOGLE_OAUTH_CLIENT_SECRET");
  if (!cid || !cs) throw new Error("GOOGLE_OAUTH_CLIENT_ID / GOOGLE_OAUTH_CLIENT_SECRET are not set in Supabase.");
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cid, client_secret: cs, refresh_token: a.refresh_token, grant_type: "refresh_token" }) });
  const j = await r.json();
  if (!j.access_token) throw new Error("The YouTube sign-in has expired or was removed. Press Connect YouTube again (" + (j.error_description || j.error || r.status) + ").");
  let scope = String(j.scope || "");
  if (!scope) { try { scope = String((await (await fetch("https://oauth2.googleapis.com/tokeninfo?access_token=" + j.access_token)).json()).scope || ""); } catch (_) { /* unknown */ } }
  cache = { t: j.access_token, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000, rt: a.refresh_token, scope };
  return { token: j.access_token as string, ch: a.account_id as string, title: a.username as string, scope };
}
export const canPublish = (scope: string) => YT_PUBLISH_SCOPES.some((s) => scope.split(/\s+/).includes(s));

function ytErr(d: any, status: number) {
  const e = d && d.error; if (!e) return "YouTube " + status;
  const reason = e.errors && e.errors[0] && e.errors[0].reason;
  let m = e.message || String(status);
  if (/insufficient.*(scope|permission)/i.test(m) || reason === "insufficientPermissions") m = "The YouTube sign-in only allows reading. Press Connect YouTube under Social Media → Connections and allow managing videos. (" + m + ")";
  if (reason === "quotaExceeded") m = "YouTube's daily API limit for One View is used up; it resets at midnight Pacific time (about 1:30 pm India time). (" + m + ")";
  if (reason === "uploadLimitExceeded") m = "This channel has reached YouTube's upload limit for today. (" + m + ")";
  if (/custom thumbnail|forbidden/i.test(m) && /thumbnail/i.test(m)) m += " Custom thumbnails need a verified channel (youtube.com/verify).";
  return "YouTube: " + m + (reason && !m.includes(reason) ? ` [${reason}]` : "");
}
export async function yt(token: string, path: string, opts: RequestInit = {}) {
  const r = await fetch(`${path.startsWith("http") ? "" : YT + "/"}${path}`, { ...opts, headers: { Authorization: `Bearer ${token}`, ...(opts.body && typeof opts.body === "string" ? { "Content-Type": "application/json" } : {}), ...((opts.headers as Record<string, string>) || {}) } });
  if (r.status === 204) return {};
  const t = await r.text(); let d: any = {}; try { d = t ? JSON.parse(t) : {}; } catch (_) { d = { raw: t }; }
  if (!r.ok) throw new Error(ytErr(d, r.status));
  return d;
}

// ── Video details sent by One View → YouTube video resource ──
const clip = (s: any, n: number) => String(s ?? "").replace(/[<>]/g, "").slice(0, n);
export function videoResource(m: any, forUpdate = false) {
  const tags = (Array.isArray(m.tags) ? m.tags : String(m.tags || "").split(",")).map((t: string) => t.trim().replace(/[<>]/g, "")).filter(Boolean);
  let total = 0; const keep: string[] = [];
  for (const t of tags) { const len = t.length + (t.includes(" ") ? 2 : 0) + (keep.length ? 1 : 0); if (total + len > 500) break; total += len; keep.push(t); }
  const privacy = ["public", "unlisted", "private"].includes(m.privacy) ? m.privacy : "private";
  const status: any = { privacyStatus: privacy, embeddable: m.embeddable !== false, license: m.license === "creativeCommon" ? "creativeCommon" : "youtube",
    publicStatsViewable: m.publicStats !== false, selfDeclaredMadeForKids: !!m.madeForKids, containsSyntheticMedia: !!m.synthetic };
  if (m.publishAt && privacy === "private") status.publishAt = new Date(m.publishAt).toISOString();
  const v: any = {
    snippet: { title: clip(m.title, 100), description: clip(m.description, 5000), tags: keep, categoryId: String(m.categoryId || "28") },
    status,
  };
  if (m.language) { v.snippet.defaultLanguage = m.language; v.snippet.defaultAudioLanguage = m.language; }
  if (m.recordingDate) v.recordingDetails = { recordingDate: new Date(m.recordingDate + "T00:00:00Z").toISOString() };
  if (forUpdate) v.id = m.id;
  return v;
}

// Start a resumable upload. Returns the upload address that the pieces are sent to.
export async function startUpload(token: string, m: any, size: number, mime: string) {
  const v = videoResource(m);
  const parts = ["snippet", "status"].concat(v.recordingDetails ? ["recordingDetails"] : []).join(",");
  const q = new URLSearchParams({ uploadType: "resumable", part: parts, notifySubscribers: m.notify === false ? "false" : "true" });
  const r = await fetch(`${YTU}/videos?${q}`, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=UTF-8",
    "X-Upload-Content-Length": String(size), "X-Upload-Content-Type": mime || "video/*" }, body: JSON.stringify(v) });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(ytErr(d, r.status)); }
  const loc = r.headers.get("location"); if (!loc) throw new Error("YouTube did not return an upload address.");
  return loc;
}
// Send one piece (or ask how far the upload got when bytes is null)
export async function sendPiece(token: string, url: string, start: number, total: number, bytes: Uint8Array | null) {
  if (!/^https:\/\/(www\.)?googleapis\.com\/upload\/youtube\/v3\/videos\?/.test(url)) throw new Error("Not a YouTube upload address.");
  const h: Record<string, string> = { Authorization: `Bearer ${token}` };
  h["Content-Range"] = bytes ? `bytes ${start}-${start + bytes.length - 1}/${total}` : `bytes */${total}`;
  const r = await fetch(url, { method: "PUT", headers: h, body: bytes || new Uint8Array(0) });
  if (r.status === 308) { const range = r.headers.get("range"); const next = range ? Number(range.split("-")[1]) + 1 : 0; await r.body?.cancel(); return { done: false, next }; }
  const t = await r.text(); let d: any = {}; try { d = JSON.parse(t); } catch (_) { d = { raw: t.slice(0, 300) }; }
  if (r.status === 200 || r.status === 201) return { done: true, video: { id: d.id, title: d.snippet && d.snippet.title, privacy: d.status && d.status.privacyStatus, uploadStatus: d.status && d.status.uploadStatus } };
  if (r.status === 404) throw new Error("The upload session expired. Start the upload again.");
  const e: any = new Error(ytErr(d, r.status)); e.retry = r.status >= 500; throw e;
}
export async function setThumbnail(token: string, videoId: string, bytes: Uint8Array, mime: string) {
  if (bytes.length > 2 * 1024 * 1024) throw new Error("The thumbnail must be under 2 MB.");
  return await yt(token, `${YTU}/thumbnails/set?videoId=${encodeURIComponent(videoId)}&uploadType=media`, { method: "POST", headers: { "Content-Type": mime || "image/jpeg" }, body: bytes });
}
export async function addCaption(token: string, videoId: string, lang: string, name: string, bytes: Uint8Array) {
  const b = "oneview" + Date.now(), enc = new TextEncoder();
  const meta = JSON.stringify({ snippet: { videoId, language: lang || "en", name: name || "", isDraft: false } });
  const head = enc.encode(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${b}\r\nContent-Type: application/octet-stream\r\n\r\n`), tail = enc.encode(`\r\n--${b}--`);
  const body = new Uint8Array(head.length + bytes.length + tail.length); body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
  return await yt(token, `${YTU}/captions?part=snippet&uploadType=multipart`, { method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body });
}
export async function addToPlaylists(token: string, videoId: string, ids: string[]) {
  const out: any[] = [];
  for (const pl of ids.slice(0, 10)) {
    try { await yt(token, "playlistItems?part=snippet", { method: "POST", body: JSON.stringify({ snippet: { playlistId: pl, resourceId: { kind: "youtube#video", videoId } } }) }); out.push({ id: pl, ok: true }); }
    catch (e) { out.push({ id: pl, ok: false, error: String((e as Error).message || e) }); }
  }
  return out;
}

export async function meta(token: string) {
  const [pl, cats, ch] = await Promise.all([
    yt(token, "playlists?part=snippet,contentDetails,status&mine=true&maxResults=50").catch(() => ({ items: [] })),
    yt(token, "videoCategories?part=snippet&regionCode=IN&hl=en_US").catch(() => ({ items: [] })),
    yt(token, "channels?part=snippet,contentDetails,status&mine=true").catch(() => ({ items: [] })),
  ]);
  const c = (ch.items || [])[0] || {};
  return {
    playlists: (pl.items || []).map((p: any) => ({ id: p.id, title: p.snippet.title, count: (p.contentDetails || {}).itemCount || 0, privacy: (p.status || {}).privacyStatus })),
    categories: (cats.items || []).filter((x: any) => x.snippet.assignable).map((x: any) => ({ id: x.id, title: x.snippet.title })),
    channel: { id: c.id || "", title: (c.snippet || {}).title || "", uploads: ((c.contentDetails || {}).relatedPlaylists || {}).uploads || "", longUploads: (c.status || {}).longUploadsStatus || "" },
  };
}
const dur = (iso: string) => { const m = String(iso || "").match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/); if (!m) return ""; const h = +m[1] || 0, mi = +m[2] || 0, s = +m[3] || 0; return (h ? h + ":" + String(mi).padStart(2, "0") : mi) + ":" + String(s).padStart(2, "0"); };
export function mapVideo(v: any) {
  const s = v.snippet || {}, st = v.status || {}, x = v.statistics || {};
  return { id: v.id, title: s.title || "", description: s.description || "", tags: s.tags || [], categoryId: s.categoryId || "", publishedAt: s.publishedAt || "",
    thumb: ((s.thumbnails || {}).medium || (s.thumbnails || {}).default || {}).url || "", language: s.defaultLanguage || s.defaultAudioLanguage || "",
    privacy: st.privacyStatus || "", publishAt: st.publishAt || "", uploadStatus: st.uploadStatus || "", rejection: st.rejectionReason || st.failureReason || "",
    madeForKids: !!(st.selfDeclaredMadeForKids ?? st.madeForKids), synthetic: !!st.containsSyntheticMedia, license: st.license || "youtube",
    embeddable: st.embeddable !== false, publicStats: st.publicStatsViewable !== false,
    duration: dur((v.contentDetails || {}).duration), views: +x.viewCount || 0, likes: +x.likeCount || 0, comments: +x.commentCount || 0,
    recordingDate: ((v.recordingDetails || {}).recordingDate || "").slice(0, 10) };
}
export async function listVideos(token: string, uploads: string, pageToken = "", max = 24) {
  if (!uploads) { const c = await yt(token, "channels?part=contentDetails&mine=true"); uploads = (((c.items || [])[0] || {}).contentDetails || {}).relatedPlaylists?.uploads || ""; }
  if (!uploads) return { videos: [], next: "" };
  const pi = await yt(token, `playlistItems?part=contentDetails&playlistId=${uploads}&maxResults=${max}${pageToken ? "&pageToken=" + encodeURIComponent(pageToken) : ""}`);
  const ids = (pi.items || []).map((i: any) => i.contentDetails.videoId);
  if (!ids.length) return { videos: [], next: "" };
  const v = await yt(token, `videos?part=snippet,status,statistics,contentDetails,recordingDetails&id=${ids.join(",")}&maxResults=50`);
  const by = new Map((v.items || []).map((x: any) => [x.id, mapVideo(x)]));
  return { videos: ids.map((id: string) => by.get(id)).filter(Boolean), next: pi.nextPageToken || "" };
}
export async function updateVideo(token: string, m: any) {
  const v = videoResource(m, true);
  const parts = ["snippet", "status"].concat(v.recordingDetails ? ["recordingDetails"] : []).join(",");
  return mapVideo(await yt(token, `videos?part=${parts}`, { method: "PUT", body: JSON.stringify(v) }));
}

// ── Comments on our videos ──
export async function ytComments(token: string, ch: string, title: string, limit: number) {
  const { videos } = await listVideos(token, "", "", Math.min(limit, 25));
  const posts = await Promise.all(videos.map(async (v: any) => {
    let comments: any[] = [];
    if (v.comments > 0) {
      try {
        const d = await yt(token, `commentThreads?part=snippet,replies&videoId=${v.id}&maxResults=50&order=time&textFormat=plainText`);
        comments = (d.items || []).map((t: any) => {
          const c = t.snippet.topLevelComment, s = c.snippet || {};
          const mine = (x: any) => ((x.authorChannelId || {}).value || "") === ch;
          return { id: c.id, text: s.textDisplay || s.textOriginal || "", user: s.authorDisplayName || "", at: s.publishedAt, likes: s.likeCount || 0, own: mine(s),
            replies: ((t.replies || {}).comments || []).map((r: any) => ({ id: r.id, text: r.snippet.textDisplay || r.snippet.textOriginal || "", user: r.snippet.authorDisplayName || "", at: r.snippet.publishedAt, own: mine(r.snippet) }))
              .sort((a: any, b: any) => (a.at < b.at ? -1 : 1)) };
        });
      } catch (e) { if (/disabled comments|commentsDisabled/i.test(String((e as Error).message))) comments = []; else throw e; }
    }
    return { id: v.id, text: v.title, link: `https://www.youtube.com/watch?v=${v.id}`, at: v.publishedAt, image: v.thumb, comments_count: v.comments, likes: v.likes, comments };
  }));
  return { own: title || "Our channel", posts };
}

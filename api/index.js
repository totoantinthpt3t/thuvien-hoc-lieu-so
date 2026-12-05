import crypto from "node:crypto";

function normalizeSupabaseUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s.startsWith("http") ? s : `https://${s}`);
    // Handle accidental dashboard URL: https://supabase.com/dashboard/project/<ref>/...
    if (u.hostname === "supabase.com" || u.hostname === "app.supabase.com") {
      const m = u.pathname.match(/\/project\/([a-z0-9]+)/i);
      if (m) return `https://${m[1]}.supabase.co`;
    }
    return u.origin;
  } catch {
    return s.replace(/\/+$/, "");
  }
}

const SUPABASE_URL = normalizeSupabaseUrl(process.env.SUPABASE_URL);
const SUPABASE_KEY = String(process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

const ALLOWED_PHOTO_EXT = new Set([".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"]);
const ALLOWED_DOC_EXT = new Set([
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".txt", ".md", ".csv", ".zip", ".rar", ".jpg", ".jpeg", ".png", ".webp",
]);

/* -------------------- Helpers -------------------- */
function getRealtimeSchoolYearInfo() {
  // Vietnam timezone UTC+7
  const now = new Date(Date.now() + 7 * 3600 * 1000);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;
  const day = now.getUTCDate();

  const startY = month > 9 || (month === 9 && day >= 5) ? year : year - 1;
  const currentYear = `${startY} - ${startY + 1}`;
  const isSem1 = month > 9 || (month === 9 && day >= 5) || (month === 1 && day <= 15);
  const currentSem = isSem1 ? "Học kỳ I" : "Học kỳ II";

  const baseStart = Math.min(2026, startY);
  const years = [];
  for (let y = startY; y >= baseStart; y--) {
    years.push(`${y} - ${y + 1}`);
  }
  return {
    current_school_year: currentYear,
    current_semester: currentSem,
    available_school_years: years,
  };
}

function stripAccents(str) {
  return String(str || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "");
}

function makeTeacherUsername(fullName, existingSet) {
  const cleaned = String(fullName || "")
    .trim()
    .replace(/^(cô|thầy|ông|bà|ths\.?|ts\.?|cn\.?|pgs\.?)\s+/i, "");
  const words = stripAccents(cleaned).toLowerCase().match(/[a-z0-9]+/g) || [];
  let base = "giaovien";
  if (words.length >= 2) base = words[words.length - 2] + words[words.length - 1];
  else if (words.length === 1) base = words[0];

  let cand = base;
  let n = 2;
  while (existingSet.has(cand)) {
    cand = `${base}${n}`;
    n += 1;
  }
  existingSet.add(cand);
  return cand;
}

function hashPassword(password, salt = null) {
  const s = salt || crypto.randomBytes(16).toString("hex");
  const dk = crypto.pbkdf2Sync(String(password), s, 100000, 32, "sha256");
  return `${s}$${dk.toString("hex")}`;
}

function verifyPassword(password, stored) {
  if (!stored || !stored.includes("$")) return false;
  const [salt, hexHash] = stored.split("$", 2);
  if (!salt || !hexHash) return false;
  const dk = crypto.pbkdf2Sync(String(password), salt, 100000, 32, "sha256");
  const expected = Buffer.from(hexHash, "hex");
  if (dk.length !== expected.length) return false;
  return crypto.timingSafeEqual(dk, expected);
}

function sanitizeFilename(filename) {
  const raw = String(filename || "file").split(/[\\/]/).pop() || "file";
  const dot = raw.lastIndexOf(".");
  const ext = dot > 0 ? raw.slice(dot).toLowerCase() : "";
  const stem = dot > 0 ? raw.slice(0, dot) : raw;
  const asciiStem = stripAccents(stem)
    .replace(/[^a-zA-Z0-9_\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "_")
    .slice(0, 56) || "file";
  const stamp = new Date().toISOString().replace(/[-:T.Z]/g, "").slice(0, 14);
  const rand = crypto.randomBytes(3).toString("hex");
  return `${stamp}_${rand}_${asciiStem}${ext}`;
}

function getExt(filename) {
  const raw = String(filename || "");
  const dot = raw.lastIndexOf(".");
  return dot > 0 ? raw.slice(dot).toLowerCase() : "";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sendJson(res, data, status = 200, extraHeaders = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  for (const [k, v] of Object.entries(extraHeaders)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

function sendHtml(res, htmlStr, status = 200) {
  res.statusCode = status;
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(htmlStr);
}

async function readJsonBody(req) {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString("utf-8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/* -------------------- Supabase REST Client (Zero Dependencies) -------------------- */
function sbHeaders(extra = {}) {
  const h = {
    apikey: SUPABASE_KEY,
    ...extra,
  };
  // New Supabase `sb_secret_...` keys are NOT JWTs and must NOT be sent in `Authorization: Bearer`
  if (SUPABASE_KEY && !SUPABASE_KEY.startsWith("sb_secret_")) {
    h.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return h;
}

async function sbQuery(table, query = "", { method = "GET", body = null, prefer = null } = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("Thiếu cấu hình SUPABASE_URL hoặc SUPABASE_SERVICE_ROLE_KEY trên Vercel.");
  }
  const url = `${SUPABASE_URL}/rest/v1/${table}${query ? `?${query}` : ""}`;
  const headers = sbHeaders({ "Content-Type": "application/json" });
  if (prefer) headers.Prefer = prefer;
  const resp = await fetch(url, {
    method,
    headers,
    body: body !== null ? JSON.stringify(body) : undefined,
  });
  const text = await resp.text();
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  if (!resp.ok) {
    const msg =
      (parsed && typeof parsed === "object" && (parsed.message || parsed.error || parsed.details)) ||
      `Supabase error (${resp.status})`;
    const err = new Error(msg);
    err.status = resp.status;
    err.code = parsed && parsed.code;
    throw err;
  }
  return parsed;
}

async function sbCreateSignedUpload(bucket, objectPath) {
  const url = `${SUPABASE_URL}/storage/v1/object/upload/sign/${bucket}/${objectPath}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: sbHeaders({
      "Content-Type": "application/json",
      "x-upsert": "true",
    }),
    body: JSON.stringify({}),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data.url) {
    throw new Error(data.message || data.error || `Không thể tạo link tải lên bucket '${bucket}'.`);
  }
  const signedUrl = data.url.startsWith("http")
    ? data.url
    : `${SUPABASE_URL}/storage/v1${data.url.startsWith("/") ? "" : "/"}${data.url}`;
  const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
  return { signedUrl, publicUrl, token: data.token || "" };
}

async function sbUploadDirectBuffer(bucket, objectPath, buffer, contentType) {
  const url = `${SUPABASE_URL}/storage/v1/object/${bucket}/${objectPath}`;
  const resp = await fetch(url, {
    method: "POST",
    headers: sbHeaders({
      "Content-Type": contentType || "application/octet-stream",
      "x-upsert": "true",
    }),
    body: buffer,
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => "");
    throw new Error(`Tải tệp lên Supabase Storage thất bại (${resp.status}): ${txt.slice(0, 140)}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${bucket}/${objectPath}`;
}

async function sbListBucketStats(bucket) {
  try {
    const resp = await fetch(`${SUPABASE_URL}/storage/v1/object/list/${bucket}`, {
      method: "POST",
      headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefix: "", limit: 1000, offset: 0 }),
    });
    const arr = await resp.json().catch(() => []);
    if (!resp.ok || !Array.isArray(arr)) return { count: 0, bytes: 0 };
    let count = 0;
    let bytes = 0;
    for (const item of arr) {
      if (item && item.id) {
        count += 1;
        bytes += Number((item.metadata && item.metadata.size) || 0);
      }
    }
    return { count, bytes };
  } catch {
    return { count: 0, bytes: 0 };
  }
}

async function sbDeleteStorageByPublicUrl(publicUrl) {
  if (!publicUrl || !SUPABASE_URL) return;
  const prefix = `${SUPABASE_URL}/storage/v1/object/public/`;
  if (!publicUrl.startsWith(prefix)) return;
  const rest = publicUrl.slice(prefix.length);
  const slash = rest.indexOf("/");
  if (slash <= 0) return;
  const bucket = rest.slice(0, slash);
  const objPath = decodeURIComponent(rest.slice(slash + 1));
  try {
    await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}`, {
      method: "DELETE",
      headers: sbHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ prefixes: [objPath] }),
    });
  } catch {
    // non-fatal cleanup
  }
}

async function logAction(user, action, detail = "") {
  try {
    await sbQuery("audit_logs", "", {
      method: "POST",
      body: {
        user_name: user.full_name,
        user_role: user.role,
        action,
        detail,
      },
    });
  } catch {
    // non-fatal
  }
}

/* -------------------- Auth Helper -------------------- */
function extractToken(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.slice(7).trim();
  const cookieHeader = req.headers.cookie || "";
  const m = cookieHeader.match(/(?:^|;\s*)hls_token=([^;]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

function parseJoinYearsMap(raw) {
  if (!raw) return {};
  try {
    const obj = JSON.parse(String(raw));
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

async function saveMemberJoinYear(memberId, joinYear) {
  const rows = await sbQuery("settings", "key=eq.member_join_years&select=value&limit=1");
  const map = parseJoinYearsMap(rows && rows[0] ? rows[0].value : "");
  const key = String(memberId);
  const val = String(joinYear || "").trim();
  if (val) map[key] = val;
  else delete map[key];
  await sbQuery("settings", "on_conflict=key", {
    method: "POST",
    prefer: "resolution=merge-duplicates",
    body: [{ key: "member_join_years", value: JSON.stringify(map) }],
  });
  return val;
}

async function getCurrentUser(req) {
  const token = extractToken(req);
  if (!token) return null;
  const sessions = await sbQuery("sessions", `token=eq.${encodeURIComponent(token)}&select=user_id&limit=1`);
  if (!sessions || !sessions.length) return null;
  const uid = sessions[0].user_id;
  const users = await sbQuery(
    "users",
    `id=eq.${uid}&active=eq.1&select=id,username,full_name,role,title,email,member_id&limit=1`
  );
  if (!users || !users.length) return null;
  const u = users[0];
  if (u.member_id) {
    const [ms, jyRows] = await Promise.all([
      sbQuery("members", `id=eq.${u.member_id}&select=avatar_url,subject,qualification,bio,position&limit=1`),
      sbQuery("settings", "key=eq.member_join_years&select=value&limit=1"),
    ]);
    if (ms && ms.length) {
      Object.assign(u, ms[0]);
    }
    const jyMap = parseJoinYearsMap(jyRows && jyRows[0] ? jyRows[0].value : "");
    u.join_year = jyMap[String(u.member_id)] || "";
  }
  return u;
}

/* -------------------- Document Multi-File Helpers -------------------- */
function parseDocFiles(doc) {
  if (!doc) return [];
  const rawUrl = String(doc.file_url || "").trim();
  if (rawUrl.startsWith("[")) {
    try {
      const arr = JSON.parse(rawUrl);
      if (Array.isArray(arr)) {
        return arr
          .filter((x) => x && x.url)
          .map((x) => ({
            name: String(x.name || "Tệp đính kèm"),
            url: String(x.url),
            size: Number(x.size || 0),
          }));
      }
    } catch {}
  }
  if (rawUrl) {
    return [{ name: String(doc.file_name || "Tệp đính kèm"), url: rawUrl, size: Number(doc.file_size || 0) }];
  }
  return [];
}

function serializeDocFiles(files) {
  const clean = (Array.isArray(files) ? files : [])
    .filter((x) => x && x.url)
    .map((x) => ({
      name: String(x.name || "Tệp đính kèm").trim(),
      url: String(x.url).trim(),
      size: Number(x.size || 0),
    }));
  if (!clean.length) return { file_name: "", file_url: "", file_size: 0, files: [] };
  if (clean.length === 1) {
    return { file_name: clean[0].name, file_url: clean[0].url, file_size: clean[0].size, files: clean };
  }
  const totalSize = clean.reduce((s, f) => s + f.size, 0);
  return {
    file_name: `${clean[0].name} (+${clean.length - 1} tệp)`,
    file_url: JSON.stringify(clean),
    file_size: totalSize,
    files: clean,
  };
}

/* -------------------- Document Viewer HTML (Full-Screen Edge-to-Edge Native Viewer) -------------------- */
function buildDocViewerHtml(doc, activeIdx = 0) {
  const title = escapeHtml(doc.title || "Xem tài liệu");
  const summary = escapeHtml(doc.summary || "");
  const content = escapeHtml(doc.content || "");
  const files = parseDocFiles(doc);
  const idx = files.length ? Math.max(0, Math.min(Number(activeIdx) || 0, files.length - 1)) : 0;
  const activeFile = files[idx] || null;
  const fileName = activeFile ? activeFile.name : "";
  const fileUrl = activeFile ? activeFile.url : "";
  const ext = getExt(fileName);
  const hasTabs = files.length > 1;

  let previewBlock = "";
  if (fileUrl) {
    const safeUrl = escapeHtml(fileUrl);
    if (ext === ".pdf") {
      previewBlock = `<iframe class="full-frame" src="${safeUrl}" title="${title}"></iframe>`;
    } else if ([".jpg", ".jpeg", ".png", ".webp", ".gif", ".jfif"].includes(ext)) {
      previewBlock = `<div class="full-img-stage"><img src="${safeUrl}" alt="${escapeHtml(fileName)}" /></div>`;
    } else if ([".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx"].includes(ext)) {
      const officeUrl = `https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(fileUrl)}`;
      previewBlock = `<iframe class="full-frame" src="${escapeHtml(officeUrl)}" title="${escapeHtml(fileName)}"></iframe>`;
    } else {
      previewBlock = `<div class="text-wrap"><div class="notice-card">Tệp đính kèm <strong>${escapeHtml(fileName)}</strong> — <a class="btn-download" href="${safeUrl}" download="${escapeHtml(fileName)}" target="_blank" rel="noopener">Tải tệp về máy</a></div></div>`;
    }
  }

  const tabsBar = hasTabs
    ? `<nav class="file-tabs">${files
        .map(
          (f, i) =>
            `<a class="file-tab ${i === idx ? "active" : ""}" href="/doc-viewer/${doc.id}?file=${i}" title="${escapeHtml(f.name)}">${i + 1}. ${escapeHtml(f.name)}</a>`
        )
        .join("")}</nav>`
    : "";

  const extraTextBlock =
    !fileUrl && (summary || content)
      ? `<section class="text-wrap">
          ${summary ? `<div class="meta-card"><strong>Tóm tắt:</strong> ${summary}</div>` : ""}
          ${content ? `<div class="content-card"><h3>${title}</h3><pre>${content}</pre></div>` : ""}
         </section>`
      : "";

  const vhOffset = hasTabs ? "42px" : "0px";

  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title} – Thư Viện Học Liệu Số</title>
  <link rel="icon" type="image/png" href="/logo-ttt.png" />
  <link href="https://fonts.googleapis.com/css2?family=Be+Vietnam+Pro:wght@400;500;600;700;800&display=swap" rel="stylesheet" />
  <style>
    * { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; font-family: "Be Vietnam Pro", system-ui, sans-serif; background: #0f172a; color: #0f172a; }
    body.text-only { background: #f8fafc; }
    .file-tabs { position: sticky; top: 0; z-index: 20; height: 42px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; padding: 0 12px; display: flex; align-items: center; gap: 6px; overflow-x: auto; }
    .file-tab { flex-shrink: 0; max-width: 280px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 5px 12px; border-radius: 7px; font-size: 0.8rem; font-weight: 600; color: #334155; text-decoration: none; border: 1px solid transparent; }
    .file-tab:hover { background: #e2e8f0; }
    .file-tab.active { background: #0b2c54; color: #fff; }
    .btn-download { display: inline-flex; align-items: center; gap: 6px; padding: 7px 14px; border-radius: 8px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 700; font-size: 0.84rem; margin-left: 8px; }
    .btn-download:hover { background: #1d4ed8; }
    .full-frame { display: block; width: 100%; height: calc(100vh - ${vhOffset}); border: 0; background: #1e293b; }
    .full-img-stage { width: 100%; min-height: calc(100vh - ${vhOffset}); display: flex; align-items: center; justify-content: center; padding: 16px; background: #0f172a; }
    .full-img-stage img { max-width: 100%; max-height: calc(100vh - ${hasTabs ? "74px" : "32px"}); object-fit: contain; border-radius: 6px; }
    .text-wrap { max-width: 1040px; margin: 0 auto; padding: 24px 20px 44px; display: grid; gap: 16px; background: #f8fafc; }
    .meta-card, .content-card, .notice-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 20px 24px; }
    .content-card h3 { margin: 0 0 12px; font-size: 1.05rem; color: #0b2c54; }
    .content-card pre { margin: 0; white-space: pre-wrap; font-family: inherit; line-height: 1.75; color: #334155; }
  </style>
</head>
<body class="${fileUrl ? "" : "text-only"}">
  ${tabsBar}
  ${previewBlock}
  ${extraTextBlock}
</body>
</html>`;
}

/* ==================== MAIN HANDLER ==================== */
export default async function handler(req, res) {
  try {
    const u = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    const path = u.pathname;
    const method = req.method || "GET";

    /* -------------------- GET -------------------- */
    if (method === "GET") {
      // Document viewer in new tab
      const mViewer = path.match(/^\/doc-viewer\/(\d+)$/);
      if (mViewer) {
        const user = await getCurrentUser(req);
        if (!user) {
          return sendHtml(
            res,
            "<!DOCTYPE html><html lang='vi'><body style='font-family:sans-serif;padding:40px;text-align:center;'><h2>Vui lòng đăng nhập để xem tài liệu nội bộ</h2><p><a href='/'>Quay lại trang chủ</a></p></body></html>",
            401
          );
        }
        const rows = await sbQuery("documents", `id=eq.${mViewer[1]}&limit=1`);
        if (!rows || !rows.length) {
          return sendHtml(res, "<h3>Không tìm thấy tài liệu.</h3>", 404);
        }
        const fileIdx = Number(u.searchParams.get("file") || 0);
        return sendHtml(res, buildDocViewerHtml(rows[0], fileIdx));
      }

      if (path === "/api/public/overview") {
        const realtime = getRealtimeSchoolYearInfo();
        const [settingsRows, activities, docFolders, members, photos] = await Promise.all([
          sbQuery("settings", "select=key,value"),
          sbQuery("activities", "select=*&order=sort_order.asc,id.asc"),
          sbQuery("doc_folders", "select=*&order=sort_order.asc,id.asc"),
          sbQuery("members", "select=*&order=role_rank.asc,id.asc"),
          sbQuery("photos", "select=*&order=event_date.desc,id.desc"),
        ]);
        const settings = {};
        for (const r of settingsRows || []) settings[r.key] = r.value;
        settings.school_year = realtime.current_school_year;
        const jyMap = parseJoinYearsMap(settings.member_join_years);
        const enrichedMembers = (members || []).map((m) => ({
          ...m,
          join_year: jyMap[String(m.id)] || "",
        }));
        return sendJson(res, {
          cloud_mode: true,
          settings,
          realtime,
          activities: activities || [],
          doc_folders: docFolders || [],
          members: enrichedMembers,
          photos: photos || [],
        });
      }

      if (path === "/api/auth/me") {
        const user = await getCurrentUser(req);
        return sendJson(res, { user });
      }

      if (path === "/api/documents") {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, { error: "Vui lòng đăng nhập để xem Kho học liệu." }, 401);
        const documents = await sbQuery("documents", "select=*&order=doc_date.desc,id.desc");
        const enriched = (documents || []).map((d) => ({ ...d, files: parseDocFiles(d) }));
        return sendJson(res, { documents: enriched });
      }

      if (path === "/api/admin/storage-stats") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền xem thống kê dung lượng." }, 403);
        }
        const [avSt, phSt, docSt, members, users, photos, documents, logs] = await Promise.all([
          sbListBucketStats("avatars"),
          sbListBucketStats("photos"),
          sbListBucketStats("docs"),
          sbQuery("members", "select=id"),
          sbQuery("users", "select=id"),
          sbQuery("photos", "select=id,image_url"),
          sbQuery("documents", "select=id,file_size"),
          sbQuery("audit_logs", "select=id"),
        ]);
        const staticCount = (photos || []).filter((p) => String(p.image_url || "").startsWith("/activity-media/")).length;
        return sendJson(res, {
          mode: "cloud",
          storage_limit_bytes: 1024 * 1024 * 1024,
          db_limit_bytes: 500 * 1024 * 1024,
          buckets: {
            avatars: avSt,
            photos: phSt,
            docs: docSt,
          },
          total_storage_bytes: avSt.bytes + phSt.bytes + docSt.bytes,
          static_media: { count: staticCount, bytes: 10244587 },
          db_bytes: 0,
          counts: {
            members: (members || []).length,
            users: (users || []).length,
            photos: (photos || []).length,
            documents: (documents || []).length,
            logs: (logs || []).length,
          },
        });
      }

      if (path === "/api/admin/users") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền xem danh sách tài khoản." }, 403);
        }
        const [users, logs] = await Promise.all([
          sbQuery("users", "select=id,username,full_name,role,title,email,member_id,active,created_at&order=id.asc"),
          sbQuery("audit_logs", "select=*&order=id.desc&limit=80"),
        ]);
        return sendJson(res, { users: users || [], logs: logs || [] });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    /* -------------------- POST -------------------- */
    if (method === "POST") {
      // Server-side direct upload fallback (for compressed photos/avatars <= 3.5MB when browser PUT is blocked)
      if (path === "/api/storage/upload") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền tải tệp lên." }, 403);
        }
        const data = await readJsonBody(req);
        const bucket = data.bucket;
        if (!["avatars", "photos", "docs"].includes(bucket)) {
          return sendJson(res, { error: "Bucket lưu trữ không hợp lệ." }, 400);
        }
        const origName = data.filename || "file.webp";
        const ext = getExt(origName);
        if ((bucket === "avatars" || bucket === "photos") && !ALLOWED_PHOTO_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng ảnh ${ext} không hỗ trợ.` }, 400);
        }
        if (bucket === "docs" && ext && !ALLOWED_DOC_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng tài liệu ${ext} không hỗ trợ.` }, 400);
        }
        const b64 = String(data.base64 || "");
        if (!b64) return sendJson(res, { error: "Dữ liệu tệp trống." }, 400);
        const buf = Buffer.from(b64, "base64");
        const safeName = sanitizeFilename(origName);
        const publicUrl = await sbUploadDirectBuffer(bucket, safeName, buf, data.contentType);
        return sendJson(res, { publicUrl, safeName, fileSize: buf.length });
      }

      // Signed direct upload URL for Supabase Storage (supports up to 50MB files cleanly!)
      if (path === "/api/storage/sign-upload") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền tải tệp lên." }, 403);
        }
        const data = await readJsonBody(req);
        const bucket = data.bucket;
        if (!["avatars", "photos", "docs"].includes(bucket)) {
          return sendJson(res, { error: "Bucket lưu trữ không hợp lệ." }, 400);
        }
        const origName = data.filename || "file";
        const ext = getExt(origName);
        if ((bucket === "avatars" || bucket === "photos") && !ALLOWED_PHOTO_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng ảnh ${ext} không hỗ trợ.` }, 400);
        }
        if (bucket === "docs" && ext && !ALLOWED_DOC_EXT.has(ext)) {
          return sendJson(res, { error: `Định dạng tài liệu ${ext} không hỗ trợ.` }, 400);
        }
        const safeName = sanitizeFilename(origName);
        const signed = await sbCreateSignedUpload(bucket, safeName);
        return sendJson(res, {
          directUpload: true,
          signedUrl: signed.signedUrl,
          publicUrl: signed.publicUrl,
          safeName,
        });
      }

      // Login
      if (path === "/api/auth/login") {
        const data = await readJsonBody(req);
        const username = String(data.username || "").trim().toLowerCase();
        const password = String(data.password || "");
        const rows = await sbQuery("users", `username=ilike.${encodeURIComponent(username)}&limit=1`);
        const row = rows && rows.find((r) => r.username.toLowerCase() === username);
        if (!row || !row.active || !verifyPassword(password, row.password_hash)) {
          return sendJson(res, { error: "Tên đăng nhập hoặc mật khẩu chưa chính xác." }, 401);
        }
        const token = crypto.randomBytes(24).toString("hex");
        await sbQuery("sessions", "", { method: "POST", body: { token, user_id: row.id } });
        await logAction(row, "Đăng nhập hệ thống", `Tài khoản: ${row.username}`);

        const userObj = {
          id: row.id,
          username: row.username,
          full_name: row.full_name,
          role: row.role,
          title: row.title,
          email: row.email,
          member_id: row.member_id,
        };
        if (row.member_id) {
          const ms = await sbQuery(
            "members",
            `id=eq.${row.member_id}&select=avatar_url,subject,qualification,bio,position&limit=1`
          );
          if (ms && ms.length) Object.assign(userObj, ms[0]);
        }
        const cookieVal = `hls_token=${token}; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=2592000`;
        return sendJson(res, { token, user: userObj }, 200, { "Set-Cookie": cookieVal });
      }

      // Logout
      if (path === "/api/auth/logout") {
        const token = extractToken(req);
        if (token) {
          await sbQuery("sessions", `token=eq.${encodeURIComponent(token)}`, { method: "DELETE" });
        }
        return sendJson(res, { ok: true }, 200, {
          "Set-Cookie": "hls_token=; Path=/; HttpOnly; SameSite=Lax; Secure; Max-Age=0",
        });
      }

      // Self-service Profile Update
      if (path === "/api/profile") {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, { error: "Vui lòng đăng nhập." }, 401);
        const data = await readJsonBody(req);
        const fullName = String(data.full_name || user.full_name).trim();
        const email = data.email !== undefined ? String(data.email).trim() : user.email || "";
        await sbQuery("users", `id=eq.${user.id}`, {
          method: "PATCH",
          body: { full_name: fullName, email },
        });

        if (user.member_id) {
          const ms = await sbQuery("members", `id=eq.${user.member_id}&limit=1`);
          if (ms && ms.length) {
            const cur = ms[0];
            const clearAvatar = data.clear_avatar === true || data.clear_avatar === "1" || data.clear_avatar === "true";
            let newAvatarUrl = cur.avatar_url;
            if (clearAvatar && !data.avatar_url) {
              if (cur.avatar_url) await sbDeleteStorageByPublicUrl(cur.avatar_url);
              newAvatarUrl = "";
            } else if (data.avatar_url) {
              newAvatarUrl = String(data.avatar_url).trim();
              if (cur.avatar_url && cur.avatar_url !== newAvatarUrl) {
                await sbDeleteStorageByPublicUrl(cur.avatar_url);
              }
            }
            await sbQuery("members", `id=eq.${user.member_id}`, {
              method: "PATCH",
              body: {
                full_name: fullName,
                subject: data.subject ? String(data.subject).trim() : cur.subject,
                qualification: data.qualification !== undefined ? String(data.qualification).trim() : cur.qualification,
                bio: data.bio !== undefined ? String(data.bio).trim() : cur.bio,
                email,
                avatar_url: newAvatarUrl,
              },
            });
            if (data.join_year !== undefined) {
              await saveMemberJoinYear(user.member_id, data.join_year);
            }
          }
        }
        await logAction(user, "Cập nhật hồ sơ cá nhân", fullName);
        const updatedUser = await getCurrentUser(req);
        return sendJson(res, { user: updatedUser });
      }

      // Change password
      if (path === "/api/profile/password") {
        const user = await getCurrentUser(req);
        if (!user) return sendJson(res, { error: "Vui lòng đăng nhập." }, 401);
        const data = await readJsonBody(req);
        const curPwd = String(data.current_password || "");
        const newPwd = String(data.new_password || "");
        if (newPwd.length < 4) {
          return sendJson(res, { error: "Mật khẩu mới phải có ít nhất 4 ký tự." }, 400);
        }
        const rows = await sbQuery("users", `id=eq.${user.id}&select=password_hash&limit=1`);
        if (!rows || !rows.length || !verifyPassword(curPwd, rows[0].password_hash)) {
          return sendJson(res, { error: "Mật khẩu hiện tại không đúng." }, 400);
        }
        await sbQuery("users", `id=eq.${user.id}`, {
          method: "PATCH",
          body: { password_hash: hashPassword(newPwd) },
        });
        await logAction(user, "Đổi mật khẩu", user.username);
        return sendJson(res, { ok: true });
      }

      // Admin: Reorder document folders
      if (path === "/api/doc-folders/reorder") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền sắp xếp thứ tự thư mục." }, 403);
        }
        const data = await readJsonBody(req);
        const ids = (data.ids || []).map((x) => Number(x)).filter(Boolean);
        await Promise.all(
          ids.map((fid, idx) =>
            sbQuery("doc_folders", `id=eq.${fid}`, {
              method: "PATCH",
              body: { sort_order: idx + 1 },
            })
          )
        );
        return sendJson(res, { ok: true });
      }

      // Admin: Create document folder
      if (path === "/api/doc-folders") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền tạo thư mục tài liệu." }, 403);
        }
        const data = await readJsonBody(req);
        const name = String(data.name || "").trim();
        if (!name) return sendJson(res, { error: "Vui lòng nhập tên thư mục." }, 400);
        const all = await sbQuery("doc_folders", "select=sort_order&order=sort_order.desc&limit=1");
        const nextOrder = all && all.length ? (all[0].sort_order || 10) + 1 : 1;
        try {
          const created = await sbQuery("doc_folders", "", {
            method: "POST",
            prefer: "return=representation",
            body: { name, sort_order: nextOrder },
          });
          await logAction(user, "Tạo thư mục tài liệu", name);
          return sendJson(res, { folder: created[0] }, 201);
        } catch (e) {
          return sendJson(res, { error: `Thư mục '${name}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Rename document folder
      const mUpdFolder = path.match(/^\/api\/doc-folders\/(\d+)$/);
      if (mUpdFolder) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền đổi tên thư mục." }, 403);
        }
        const fid = Number(mUpdFolder[1]);
        const data = await readJsonBody(req);
        const newName = String(data.name || "").trim();
        if (!newName) return sendJson(res, { error: "Tên thư mục không được để trống." }, 400);
        const rows = await sbQuery("doc_folders", `id=eq.${fid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy thư mục." }, 404);
        const oldName = rows[0].name;
        try {
          const updated = await sbQuery("doc_folders", `id=eq.${fid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: { name: newName },
          });
          if (newName !== oldName) {
            await sbQuery("documents", `category=eq.${encodeURIComponent(oldName)}`, {
              method: "PATCH",
              body: { category: newName },
            });
          }
          await logAction(user, "Đổi tên thư mục tài liệu", `${oldName} -> ${newName}`);
          return sendJson(res, { folder: updated[0] });
        } catch {
          return sendJson(res, { error: `Tên thư mục '${newName}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Reorder activities
      if (path === "/api/activities/reorder") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền sắp xếp thứ tự hoạt động." }, 403);
        }
        const data = await readJsonBody(req);
        const ids = (data.ids || []).map((x) => Number(x)).filter(Boolean);
        await Promise.all(
          ids.map((aid, idx) =>
            sbQuery("activities", `id=eq.${aid}`, {
              method: "PATCH",
              body: { sort_order: idx + 1 },
            })
          )
        );
        return sendJson(res, { ok: true });
      }

      // Admin: Create activity
      if (path === "/api/activities") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền tạo hoạt động mới." }, 403);
        }
        const data = await readJsonBody(req);
        const name = String(data.name || "").trim();
        const layoutType = data.layout_type === "lesson_group" ? "lesson_group" : "zigzag";
        const description = String(data.description || "").trim();
        if (!name) return sendJson(res, { error: "Vui lòng nhập tên hoạt động." }, 400);
        const all = await sbQuery("activities", "select=sort_order&order=sort_order.desc&limit=1");
        const nextOrder = all && all.length ? (all[0].sort_order || 10) + 1 : 1;
        try {
          const created = await sbQuery("activities", "", {
            method: "POST",
            prefer: "return=representation",
            body: { name, layout_type: layoutType, description, sort_order: nextOrder },
          });
          await logAction(user, "Tạo hoạt động mới", name);
          return sendJson(res, { activity: created[0] }, 201);
        } catch {
          return sendJson(res, { error: `Hoạt động '${name}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Rename / edit activity
      const mUpdAct = path.match(/^\/api\/activities\/(\d+)$/);
      if (mUpdAct) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền sửa tên hoạt động." }, 403);
        }
        const aid = Number(mUpdAct[1]);
        const data = await readJsonBody(req);
        const rows = await sbQuery("activities", `id=eq.${aid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy hoạt động." }, 404);
        const cur = rows[0];
        const newName = String(data.name || cur.name).trim();
        const layoutType = data.layout_type || cur.layout_type;
        const description = data.description !== undefined ? String(data.description).trim() : cur.description;
        try {
          const updated = await sbQuery("activities", `id=eq.${aid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: { name: newName, layout_type: layoutType, description },
          });
          if (newName !== cur.name) {
            await sbQuery("photos", `category=eq.${encodeURIComponent(cur.name)}`, {
              method: "PATCH",
              body: { category: newName },
            });
          }
          await logAction(user, "Chỉnh sửa hoạt động", `${cur.name} -> ${newName}`);
          return sendJson(res, { activity: updated[0] });
        } catch {
          return sendJson(res, { error: `Tên hoạt động '${newName}' đã tồn tại.` }, 409);
        }
      }

      // Batch update/delete photos (FAST parallel execution — 1 query + Promise.all!)
      if (path === "/api/photos/batch") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền chỉnh sửa hoạt động." }, 403);
        }
        const data = await readJsonBody(req);
        const updates = (data.updates || []).filter((x) => x && x.id);
        const deleteIds = (data.delete_ids || []).map((x) => Number(x)).filter(Boolean);

        const allIds = Array.from(new Set([...updates.map((x) => Number(x.id)), ...deleteIds]));
        const existingMap = new Map();
        if (allIds.length) {
          const rows = await sbQuery("photos", `id=in.(${allIds.join(",")})&select=*`);
          for (const r of rows || []) existingMap.set(Number(r.id), r);
        }

        const tasks = [];
        for (const item of updates) {
          const cur = existingMap.get(Number(item.id));
          if (!cur) continue;
          if (user.role !== "admin" && cur.uploaded_by !== user.id) continue;
          tasks.push(
            sbQuery("photos", `id=eq.${cur.id}`, {
              method: "PATCH",
              body: {
                title: String(item.title || cur.title).trim(),
                description: item.description !== undefined ? String(item.description).trim() : cur.description,
                event_date: String(item.event_date || cur.event_date).trim(),
                school_year: String(item.school_year || cur.school_year).trim(),
                teacher_group: item.teacher_group !== undefined ? String(item.teacher_group).trim() : cur.teacher_group,
              },
            })
          );
        }

        for (const pid of deleteIds) {
          const cur = existingMap.get(pid);
          if (!cur) continue;
          if (user.role !== "admin" && cur.uploaded_by !== user.id) continue;
          tasks.push(
            (async () => {
              await sbDeleteStorageByPublicUrl(cur.image_url);
              await sbQuery("photos", `id=eq.${pid}`, { method: "DELETE" });
            })()
          );
        }

        if (tasks.length) {
          await Promise.all(tasks);
          await logAction(user, "Cập nhật nội dung hoạt động", `Sửa ${updates.length} ảnh, xóa ${deleteIds.length} ảnh`);
        }
        return sendJson(res, { ok: true, updated: updates.length, deleted: deleteIds.length });
      }

      // Save newly uploaded activity photos (JSON array after direct Supabase upload)
      if (path === "/api/photos") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Chỉ Giáo viên trong tổ hoặc Admin mới có quyền tải ảnh lên." }, 403);
        }
        const data = await readJsonBody(req);
        const items = data.items || [];
        if (!items.length) {
          return sendJson(res, { error: "Vui lòng chọn ít nhất một tệp hình ảnh." }, 400);
        }
        const rt = getRealtimeSchoolYearInfo();
        const baseTitle = String(data.title || "").trim();
        const category = String(data.category || "20/11").trim();
        const schoolYear = String(data.school_year || rt.current_school_year).trim();
        const teacherGroup = String(data.teacher_group || "").trim();
        const description = String(data.description || "").trim();
        const eventDate = String(data.event_date || new Date().toISOString().slice(0, 10)).trim();

        const rowsToInsert = items.map((it) => {
          const stem = String(it.file_name || "anh").replace(/\.[^.]+$/, "");
          const title = baseTitle || `${category} – ${stem}`;
          return {
            title,
            category,
            school_year: schoolYear,
            teacher_group: teacherGroup,
            description,
            event_date: eventDate,
            image_url: it.image_url,
            is_featured: 1,
            uploaded_by: user.id,
            uploaded_by_name: user.full_name,
          };
        });

        const created = await sbQuery("photos", "", {
          method: "POST",
          prefer: "return=representation",
          body: rowsToInsert,
        });
        await logAction(user, "Tải lên ảnh hoạt động", `[${category} • ${schoolYear}] ${created.length} ảnh`);
        return sendJson(res, { photos: created, count: created.length }, 201);
      }

      // Create document
      if (path === "/api/documents") {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Chỉ Giáo viên trong tổ hoặc Admin mới có quyền đăng tải tài liệu." }, 403);
        }
        const data = await readJsonBody(req);
        const title = String(data.title || "").trim();
        if (!title) return sendJson(res, { error: "Vui lòng nhập tiêu đề tài liệu." }, 400);
        const rt = getRealtimeSchoolYearInfo();
        const incomingFiles = Array.isArray(data.files)
          ? data.files
          : data.file_url
          ? [{ name: data.file_name || "Tệp đính kèm", url: data.file_url, size: Number(data.file_size || 0) }]
          : [];
        const ser = serializeDocFiles(incomingFiles);
        const created = await sbQuery("documents", "", {
          method: "POST",
          prefer: "return=representation",
          body: {
            code: String(data.code || "").trim(),
            title,
            category: String(data.category || "Biên bản họp tổ").trim(),
            school_year: String(data.school_year || rt.current_school_year).trim(),
            semester: "",
            doc_date: String(data.doc_date || new Date().toISOString().slice(0, 10)).trim(),
            summary: String(data.summary || "").trim(),
            content: String(data.content || "").trim(),
            file_name: ser.file_name,
            file_url: ser.file_url,
            file_size: ser.file_size,
            uploaded_by: user.id,
            uploaded_by_name: user.full_name,
          },
        });
        await logAction(user, "Đăng tải tài liệu", title);
        return sendJson(res, { document: { ...created[0], files: ser.files } }, 201);
      }

      // Update document
      const mUpdDoc = path.match(/^\/api\/documents\/(\d+)$/);
      if (mUpdDoc) {
        const user = await getCurrentUser(req);
        if (!user || !["admin", "teacher"].includes(user.role)) {
          return sendJson(res, { error: "Bạn không có quyền chỉnh sửa tài liệu." }, 403);
        }
        const did = Number(mUpdDoc[1]);
        const rows = await sbQuery("documents", `id=eq.${did}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài liệu." }, 404);
        const cur = rows[0];
        if (user.role !== "admin" && cur.uploaded_by !== user.id) {
          return sendJson(res, { error: "Bạn chỉ có thể chỉnh sửa tài liệu do chính mình đăng tải." }, 403);
        }
        const data = await readJsonBody(req);
        const oldFiles = parseDocFiles(cur);
        let nextFiles = oldFiles;
        if (Array.isArray(data.files)) {
          nextFiles = data.files;
        } else if (data.file_url) {
          nextFiles = [{ name: data.file_name || "Tệp đính kèm", url: data.file_url, size: Number(data.file_size || 0) }];
        }
        const ser = serializeDocFiles(nextFiles);
        const keepUrlSet = new Set(ser.files.map((f) => f.url));
        for (const ofile of oldFiles) {
          if (ofile.url && !keepUrlSet.has(ofile.url)) {
            await sbDeleteStorageByPublicUrl(ofile.url);
          }
        }
        const updated = await sbQuery("documents", `id=eq.${did}`, {
          method: "PATCH",
          prefer: "return=representation",
          body: {
            code: data.code !== undefined ? String(data.code).trim() : (cur.code || ""),
            title: String(data.title || cur.title).trim(),
            category: String(data.category || cur.category).trim(),
            school_year: String(data.school_year || cur.school_year).trim(),
            semester: "",
            doc_date: String(data.doc_date || cur.doc_date).trim(),
            summary: data.summary !== undefined ? String(data.summary).trim() : cur.summary,
            content: data.content !== undefined ? String(data.content).trim() : cur.content,
            file_name: ser.file_name,
            file_url: ser.file_url,
            file_size: ser.file_size,
          },
        });
        await logAction(user, "Chỉnh sửa tài liệu", updated[0].title);
        return sendJson(res, { document: { ...updated[0], files: ser.files } });
      }

      // Admin: Create member (+ auto-create teacher account pwd 12345)
      if (path === "/api/members") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền thêm thành viên tổ." }, 403);
        }
        const data = await readJsonBody(req);
        const fullName = String(data.full_name || "").trim();
        if (!fullName) return sendJson(res, { error: "Vui lòng nhập họ và tên giáo viên." }, 400);
        const position = String(data.position || "Tổ viên").trim();
        const rank = position.toLowerCase().includes("trưởng")
          ? 1
          : position.toLowerCase().includes("phó")
          ? 2
          : 3;
        const colors = ["#0c2d57", "#1d4ed8", "#0284c7", "#0f766e", "#b45309", "#4338ca", "#be123c"];
        const color = data.avatar_color || colors[fullName.length % colors.length];

        const createdMembers = await sbQuery("members", "", {
          method: "POST",
          prefer: "return=representation",
          body: {
            full_name: fullName,
            position,
            role_rank: rank,
            subject: String(data.subject || "Toán học").trim(),
            qualification: String(data.qualification || "").trim(),
            bio: String(data.bio || "").trim(),
            email: String(data.email || "").trim(),
            avatar_url: String(data.avatar_url || "").trim(),
            avatar_color: color,
          },
        });
        const m = createdMembers[0];
        if (data.join_year !== undefined) {
          m.join_year = await saveMemberJoinYear(m.id, data.join_year);
        } else {
          m.join_year = "";
        }

        const allUsers = await sbQuery("users", "select=username");
        const existingSet = new Set((allUsers || []).map((x) => x.username.toLowerCase()));
        const uname = makeTeacherUsername(fullName, existingSet);
        await sbQuery("users", "", {
          method: "POST",
          body: {
            username: uname,
            password_hash: hashPassword("12345"),
            full_name: fullName,
            role: "teacher",
            title: position,
            email: String(data.email || "").trim(),
            member_id: m.id,
            active: 1,
          },
        });
        await logAction(user, "Thêm giáo viên & tài khoản", `${fullName} -> TK: ${uname} / 12345`);
        return sendJson(res, { member: m, created_account: { username: uname, password: "12345" } }, 201);
      }

      // Update member
      const mUpdMember = path.match(/^\/api\/members\/(\d+)$/);
      if (mUpdMember) {
        const user = await getCurrentUser(req);
        const mid = Number(mUpdMember[1]);
        if (!user || (user.role !== "admin" && user.member_id !== mid)) {
          return sendJson(res, { error: "Bạn không có quyền cập nhật thông tin giáo viên này." }, 403);
        }
        const rows = await sbQuery("members", `id=eq.${mid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy giáo viên." }, 404);
        const cur = rows[0];
        const data = await readJsonBody(req);
        const fullName = String(data.full_name || cur.full_name).trim();
        const position = String(data.position || cur.position).trim();
        const rank = position.toLowerCase().includes("trưởng")
          ? 1
          : position.toLowerCase().includes("phó")
          ? 2
          : 3;
        const clearAvatar = data.clear_avatar === true || data.clear_avatar === "1" || data.clear_avatar === "true";
        let newAvatarUrl = cur.avatar_url;
        if (clearAvatar && !data.avatar_url) {
          if (cur.avatar_url) await sbDeleteStorageByPublicUrl(cur.avatar_url);
          newAvatarUrl = "";
        } else if (data.avatar_url) {
          newAvatarUrl = String(data.avatar_url).trim();
          if (cur.avatar_url && cur.avatar_url !== newAvatarUrl) {
            await sbDeleteStorageByPublicUrl(cur.avatar_url);
          }
        }
        const updated = await sbQuery("members", `id=eq.${mid}`, {
          method: "PATCH",
          prefer: "return=representation",
          body: {
            full_name: fullName,
            position,
            role_rank: rank,
            subject: String(data.subject || cur.subject).trim(),
            qualification: data.qualification !== undefined ? String(data.qualification).trim() : cur.qualification,
            bio: data.bio !== undefined ? String(data.bio).trim() : cur.bio,
            avatar_url: newAvatarUrl,
          },
        });
        await sbQuery("users", `member_id=eq.${mid}`, {
          method: "PATCH",
          body: { full_name: fullName, title: position },
        });
        let savedJoinYear = "";
        if (data.join_year !== undefined) {
          savedJoinYear = await saveMemberJoinYear(mid, data.join_year);
        }
        await logAction(user, "Cập nhật thông tin GV", fullName);
        return sendJson(res, { member: { ...updated[0], join_year: savedJoinYear } });
      }

      // Admin: Create extra user account
      if (path === "/api/admin/users") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền tạo tài khoản." }, 403);
        }
        const data = await readJsonBody(req);
        const username = String(data.username || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
        const password = String(data.password || "12345");
        const fullName = String(data.full_name || "").trim();
        const role = data.role || "teacher";
        if (!username || password.length < 4 || !fullName || !["admin", "teacher", "guest"].includes(role)) {
          return sendJson(res, { error: "Thông tin tài khoản chưa hợp lệ (mật khẩu tối thiểu 4 ký tự)." }, 400);
        }
        try {
          const created = await sbQuery("users", "", {
            method: "POST",
            prefer: "return=representation",
            body: {
              username,
              password_hash: hashPassword(password),
              full_name: fullName,
              role,
              title: String(data.title || "").trim(),
              email: String(data.email || "").trim(),
              active: 1,
            },
          });
          await logAction(user, "Cấp tài khoản mới", `${username} (${role})`);
          const u = created[0];
          delete u.password_hash;
          return sendJson(res, { user: u }, 201);
        } catch {
          return sendJson(res, { error: "Tên đăng nhập đã tồn tại." }, 409);
        }
      }

      // Admin: Edit user account
      const mUpdUser = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (mUpdUser) {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền chỉnh sửa tài khoản." }, 403);
        }
        const uid = Number(mUpdUser[1]);
        const rows = await sbQuery("users", `id=eq.${uid}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài khoản." }, 404);
        const cur = rows[0];
        const data = await readJsonBody(req);
        const newUsername = String(data.username || cur.username).trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
        if (!newUsername) {
          return sendJson(res, { error: "Tên đăng nhập chỉ gồm chữ thường không dấu và số." }, 400);
        }
        const patch = {
          username: newUsername,
          full_name: String(data.full_name || cur.full_name).trim(),
          title: data.title !== undefined ? String(data.title).trim() : cur.title,
        };
        const newPwd = String(data.password || "").trim();
        if (newPwd) {
          if (newPwd.length < 4) return sendJson(res, { error: "Mật khẩu mới tối thiểu 4 ký tự." }, 400);
          patch.password_hash = hashPassword(newPwd);
        }
        try {
          const updated = await sbQuery("users", `id=eq.${uid}`, {
            method: "PATCH",
            prefer: "return=representation",
            body: patch,
          });
          await logAction(user, "Cập nhật tài khoản", `${cur.username} -> ${newUsername}`);
          const u = updated[0];
          delete u.password_hash;
          return sendJson(res, { user: u });
        } catch {
          return sendJson(res, { error: `Tên đăng nhập '${newUsername}' đã tồn tại.` }, 409);
        }
      }

      // Admin: Update settings
      if (path === "/api/admin/settings") {
        const user = await getCurrentUser(req);
        if (!user || user.role !== "admin") {
          return sendJson(res, { error: "Chỉ Admin mới có quyền cập nhật thông tin tổ." }, 403);
        }
        const data = await readJsonBody(req);
        const allowed = new Set([
          "department_name", "school_name", "slogan", "address", "phone", "email",
          "intro", "about_page_intro", "hero_desc", "about_quote", "about_photo_url",
          "hero_photo_ids", "home_activities_config",
        ]);
        const upserts = [];
        for (const [k, v] of Object.entries(data)) {
          if (allowed.has(k) && typeof v === "string") {
            upserts.push({ key: k, value: v.trim() });
          }
        }
        if (upserts.length) {
          await sbQuery("settings", "on_conflict=key", {
            method: "POST",
            prefer: "resolution=merge-duplicates",
            body: upserts,
          });
        }
        await logAction(user, "Cập nhật thông tin tổ", "Cập nhật cấu hình hiển thị / liên hệ");
        const rows = await sbQuery("settings", "select=key,value");
        const settings = {};
        for (const r of rows || []) settings[r.key] = r.value;
        settings.school_year = getRealtimeSchoolYearInfo().current_school_year;
        return sendJson(res, { settings });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    /* -------------------- DELETE -------------------- */
    if (method === "DELETE") {
      const user = await getCurrentUser(req);
      if (!user) return sendJson(res, { error: "Vui lòng đăng nhập." }, 401);

      const mFolder = path.match(/^\/api\/doc-folders\/(\d+)$/);
      if (mFolder) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa thư mục." }, 403);
        const fid = Number(mFolder[1]);
        const rows = await sbQuery("doc_folders", `id=eq.${fid}&limit=1`);
        if (rows && rows.length) {
          const fname = rows[0].name;
          const docs = await sbQuery("documents", `category=eq.${encodeURIComponent(fname)}&select=id&limit=1`);
          if (docs && docs.length) {
            return sendJson(res, { error: `Không thể xóa thư mục '${fname}' vì vẫn còn tài liệu bên trong.` }, 400);
          }
          await sbQuery("doc_folders", `id=eq.${fid}`, { method: "DELETE" });
          await logAction(user, "Xóa thư mục tài liệu", fname);
        }
        return sendJson(res, { ok: true });
      }

      const mAct = path.match(/^\/api\/activities\/(\d+)$/);
      if (mAct) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa hoạt động." }, 403);
        const aid = Number(mAct[1]);
        const rows = await sbQuery("activities", `id=eq.${aid}&limit=1`);
        if (rows && rows.length) {
          await sbQuery("activities", `id=eq.${aid}`, { method: "DELETE" });
          await logAction(user, "Xóa danh mục hoạt động", rows[0].name);
        }
        return sendJson(res, { ok: true });
      }

      const mDoc = path.match(/^\/api\/documents\/(\d+)$/);
      if (mDoc) {
        const did = Number(mDoc[1]);
        const rows = await sbQuery("documents", `id=eq.${did}&limit=1`);
        if (!rows || !rows.length) return sendJson(res, { error: "Không tìm thấy tài liệu." }, 404);
        const cur = rows[0];
        if (user.role !== "admin" && cur.uploaded_by !== user.id) {
          return sendJson(res, { error: "Bạn chỉ có quyền xóa tài liệu do chính mình đăng." }, 403);
        }
        for (const f of parseDocFiles(cur)) {
          await sbDeleteStorageByPublicUrl(f.url);
        }
        await sbQuery("documents", `id=eq.${did}`, { method: "DELETE" });
        await logAction(user, "Xóa tài liệu", cur.title);
        return sendJson(res, { ok: true });
      }

      const mMember = path.match(/^\/api\/members\/(\d+)$/);
      if (mMember) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa thành viên." }, 403);
        const mid = Number(mMember[1]);
        const rows = await sbQuery("members", `id=eq.${mid}&limit=1`);
        if (rows && rows.length) {
          await sbDeleteStorageByPublicUrl(rows[0].avatar_url);
          await sbQuery("users", `member_id=eq.${mid}&role=eq.teacher`, { method: "DELETE" });
          await sbQuery("members", `id=eq.${mid}`, { method: "DELETE" });
          await logAction(user, "Xóa giáo viên & tài khoản", rows[0].full_name);
        }
        return sendJson(res, { ok: true });
      }

      const mUser = path.match(/^\/api\/admin\/users\/(\d+)$/);
      if (mUser) {
        if (user.role !== "admin") return sendJson(res, { error: "Chỉ Admin mới có quyền xóa tài khoản." }, 403);
        const uid = Number(mUser[1]);
        if (uid === user.id) return sendJson(res, { error: "Không thể tự xóa tài khoản đang đăng nhập." }, 400);
        await sbQuery("users", `id=eq.${uid}`, { method: "DELETE" });
        await logAction(user, "Xóa tài khoản", `ID #${uid}`);
        return sendJson(res, { ok: true });
      }

      return sendJson(res, { error: "Endpoint không tồn tại." }, 404);
    }

    return sendJson(res, { error: "Method not allowed." }, 405);
  } catch (err) {
    console.error("[API ERROR]", err);
    return sendJson(res, { error: err.message || "Lỗi máy chủ nội bộ." }, err.status || 500);
  }
}

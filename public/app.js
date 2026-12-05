/* ==========================================================================
   THƯ VIỆN HỌC LIỆU SỐ - Frontend Application Logic (v5)
   ========================================================================== */

const state = {
  currentRoute: "trang-chu",
  user: null,
  token: localStorage.getItem("hls_token") || null,
  editMode: false, // Default across EVERY tab is clean Display Mode; click Pencil icon to enter Edit Mode!

  settings: {},
  cloudMode: false,
  realtime: {
    current_school_year: "2026 - 2027",
    current_semester: "Học kỳ I",
    available_school_years: ["2026 - 2027"],
  },
  activities: [],
  docFolders: [],
  members: [],
  photos: [],
  documents: [],
  adminUsers: [],
  adminLogs: [],

  // Interactive Circular Avatar Cropper state
  cropper: {
    target: null, // 'member' | 'profile'
    img: null,
    scale: 1,
    minScale: 1,
    x: 0,
    y: 0,
    dragging: false,
    startX: 0,
    startY: 0,
  },
  croppedBlobs: {
    member: null,
    profile: null,
  },

  memberSubjectFilter: "all",
  photoCatFilter: "all",

  // Folder Tree selection for Kho học liệu
  docTreeYear: "all",
  docTreeCat: "all",
  docKtdgType: "Hướng dẫn ôn tập",
  docKtdgSubject: "Môn Toán",
  expandedYears: new Set(),
  docSearch: "",

  // Activity Editor state
  edDeleteIds: new Set(),

  // Hero Slider Picker state
  heroPickIds: [],
  heroPickFilter: "all",

  slideIdx: 0,
  slideTimer: null,
  lightboxList: [],
  lightboxIdx: 0,
};

const DOC_CATEGORIES = ["Biên bản họp tổ", "Sinh hoạt chuyên đề", "Kế hoạch & Hồ sơ", "Học liệu số"];
const VALID_ROUTES = ["trang-chu", "gioi-thieu", "hoat-dong", "tai-lieu", "quan-tri"];
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const ICON_PENCIL = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5L17 3z"/></svg>`;
const ICON_EYE = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
const ICON_X = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`;
const ICON_ARROW_UP_RIGHT = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>`;
const ICON_FOLDER = `<svg class="tree-folder-icon" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M10 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-8l-2-2z"/></svg>`;
const ICON_CHEVRON = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6"><polyline points="9 18 15 12 9 6"/></svg>`;

/* -------------------- Helpers -------------------- */
function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "GV";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
}

function formatDateVN(isoDate) {
  if (!isoDate) return "";
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return isoDate;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function roleLabel(role) {
  if (role === "admin") return "Admin";
  if (role === "teacher") return "Giáo viên";
  return "Khách";
}

function isAdminUser() {
  return !!(state.user && state.user.role === "admin");
}

function isTeacherUser() {
  return !!(state.user && state.user.role === "teacher");
}

// Trang chủ only enters edit mode when Admin toggles the header Pencil button
function isHomeEditMode() {
  return isAdminUser() && state.editMode;
}

function populateSchoolYearSelect(selectEl, selectedYear = null) {
  const years = [...(state.realtime.available_school_years || [state.realtime.current_school_year])];
  if (selectedYear && !years.includes(selectedYear)) years.push(selectedYear);
  years.sort((a, b) => b.localeCompare(a));
  selectEl.innerHTML = years
    .map((y) => `<option value="${escapeHtml(y)}">Năm học ${escapeHtml(y)}</option>`)
    .join("");
  selectEl.value = selectedYear || state.realtime.current_school_year;
}

function showToast(msg, type = "info") {
  const wrap = $("#toastContainer");
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(8px)";
    el.style.transition = "0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

async function apiFetch(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (state.token) headers.set("Authorization", `Bearer ${state.token}`);
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Lỗi máy chủ (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/* -------------------- Multi-Page Router -------------------- */
function navigateTo(route, updateHash = true) {
  if (!VALID_ROUTES.includes(route)) route = "trang-chu";
  if (route === "tai-lieu" && !state.user) route = "trang-chu";
  if (route === "quan-tri" && !isAdminUser()) route = "trang-chu";

  state.currentRoute = route;
  if (updateHash && window.location.hash !== `#${route}`) {
    window.location.hash = `#${route}`;
  }

  $$(".page-view").forEach((view) => {
    view.classList.toggle("active", view.id === `page-${route}`);
  });

  $$("#navLinks .nav-link").forEach((link) => {
    link.classList.toggle("active", link.dataset.route === route);
  });

  $("#navLinks").classList.remove("mobile-open");
  $("#accountDropdown").classList.remove("open");
  window.scrollTo({ top: 0, behavior: "instant" });

  // Re-evaluate header toggle visibility (only shown on Trang chủ for Admin!)
  renderAuthUI();

  if (route === "trang-chu") {
    requestAnimationFrame(recalcAllStripShifts);
  }
  if (route === "quan-tri" && isAdminUser()) {
    renderAdminPanel();
    loadAdminData();
  }
  if (route === "tai-lieu" && state.user && !state.documents.length) {
    loadDocuments();
  }
}

/* -------------------- Modals (Bulletproof Background Scroll Lock) -------------------- */
let _isBodyScrollLocked = false;
let _lockedScrollY = 0;

function syncBodyModalLock() {
  const hasOpen =
    $$(".modal-backdrop.open").length > 0 ||
    ($("#lightbox") && $("#lightbox").classList.contains("open"));

  if (hasOpen && !_isBodyScrollLocked) {
    _lockedScrollY = window.scrollY || window.pageYOffset || 0;
    const sbWidth = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.add("modal-open");
    document.body.classList.add("modal-open");
    document.body.style.position = "fixed";
    document.body.style.top = `-${_lockedScrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    if (sbWidth > 0) document.body.style.paddingRight = `${sbWidth}px`;
    _isBodyScrollLocked = true;
  } else if (!hasOpen && _isBodyScrollLocked) {
    document.documentElement.classList.remove("modal-open");
    document.body.classList.remove("modal-open");
    document.body.style.position = "";
    document.body.style.top = "";
    document.body.style.left = "";
    document.body.style.right = "";
    document.body.style.width = "";
    document.body.style.paddingRight = "";
    _isBodyScrollLocked = false;
    window.scrollTo({ top: _lockedScrollY, behavior: "instant" });
  }
}

function guardModalWheel(e) {
  if (!_isBodyScrollLocked) return;
  const scrollable = e.target.closest(".modal-body");
  if (!scrollable) {
    e.preventDefault();
    return;
  }
  const canScroll = scrollable.scrollHeight > scrollable.clientHeight + 1;
  if (!canScroll) {
    e.preventDefault();
    return;
  }
  const atTop = scrollable.scrollTop <= 0 && e.deltaY < 0;
  const atBottom =
    scrollable.scrollTop + scrollable.clientHeight >= scrollable.scrollHeight - 1 && e.deltaY > 0;
  if (atTop || atBottom) {
    e.preventDefault();
  }
}

/* -------------------- Slim Top Modal Progress Bar (Item 5) -------------------- */
const _modalProgTimers = new Map();

function ensureModalProgressBar(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return null;
  const box = modal.querySelector(".modal-box");
  if (!box) return null;
  let wrap = box.querySelector(".modal-top-progress");
  if (!wrap) {
    wrap = document.createElement("div");
    wrap.className = "modal-top-progress";
    wrap.innerHTML = `<div class="modal-top-progress-bar"></div>`;
    box.insertBefore(wrap, box.firstChild);
  }
  return wrap;
}

const modalProgress = {
  start(modalId, initialPct = 22) {
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    clearInterval(_modalProgTimers.get(modalId));
    const bar = wrap.querySelector(".modal-top-progress-bar");
    let cur = initialPct;
    wrap.classList.add("active");
    bar.style.width = `${cur}%`;
    const t = setInterval(() => {
      if (cur < 86) {
        cur += Math.max(1.5, (86 - cur) * 0.14);
        bar.style.width = `${cur.toFixed(1)}%`;
      }
    }, 180);
    _modalProgTimers.set(modalId, t);
  },
  set(modalId, pct) {
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    wrap.classList.add("active");
    const bar = wrap.querySelector(".modal-top-progress-bar");
    bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
  },
  done(modalId) {
    clearInterval(_modalProgTimers.get(modalId));
    _modalProgTimers.delete(modalId);
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    const bar = wrap.querySelector(".modal-top-progress-bar");
    bar.style.width = "100%";
    setTimeout(() => {
      wrap.classList.remove("active");
      setTimeout(() => {
        if (!wrap.classList.contains("active")) bar.style.width = "0%";
      }, 220);
    }, 180);
  },
  fail(modalId) {
    clearInterval(_modalProgTimers.get(modalId));
    _modalProgTimers.delete(modalId);
    const wrap = ensureModalProgressBar(modalId);
    if (!wrap) return;
    wrap.classList.remove("active");
    const bar = wrap.querySelector(".modal-top-progress-bar");
    bar.style.width = "0%";
  },
};

function openModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.add("open");
    const body = el.querySelector(".modal-body");
    if (body) body.scrollTop = 0;
    syncBodyModalLock();
  }
}

function closeModal(id) {
  const el = document.getElementById(id);
  if (el) {
    el.classList.remove("open");
    syncBodyModalLock();
  }
}

/* -------------------- Render: Settings & Branding -------------------- */
function renderSettings() {
  const s = state.settings;
  const dept = s.department_name || "Tổ Toán – Tin";
  const school = s.school_name || "Trường THPT Tôn Thất Tùng – Thành phố Đà Nẵng";
  const shortSchool = school.split("–")[0].trim();
  const year = state.realtime.current_school_year || s.school_year || "2026 - 2027";

  document.title = `Thư Viện Học Liệu Số – ${dept} – ${shortSchool}`;
  $("#headerDeptName").textContent = `${dept} • ${shortSchool}`;
  $("#heroSchoolBadge").textContent = `Năm học ${year} • ${shortSchool}`;
  $("#heroDeptTitle").textContent = dept;
  if (s.hero_desc) $("#heroDescText").textContent = s.hero_desc;

  $("#homeAboutHeading").textContent = `${dept} • ${shortSchool}`;
  $("#homeAboutText").textContent = s.intro || "";
  if (s.about_quote) $("#homeAboutQuote").textContent = `“${s.about_quote.replace(/^[“"]|[”"]$/g, "")}”`;
  $("#warmPhotoCaption").textContent = `Tập thể thầy cô ${dept} • ${shortSchool}`;
  $("#aboutPageIntro").textContent = s.about_page_intro || s.intro || "";

  // Use admin-selected photo or first group photo for warm about card
  const warmPhoto =
    (s.about_photo_url && { image_url: s.about_photo_url }) ||
    state.photos.find((p) => p.category === "20/11") ||
    state.photos[0];
  if (warmPhoto && $("#warmAboutPhoto")) {
    $("#warmAboutPhoto").src = warmPhoto.image_url;
  }

  $("#footerDeptName").textContent = dept;
  $("#footerSchoolName").textContent = school;
  $("#footerSlogan").textContent = s.slogan || "KẾT NỐI TRI THỨC – LAN TỎA SÁNG TẠO – KIẾN TẠO TƯƠNG LAI";
  $("#footerAddress").textContent = s.address || "[Chờ nhà trường cung cấp]";
  $("#footerPhone").textContent = s.phone || "[Chờ cung cấp]";
  $("#footerEmail").textContent = s.email || "[Chờ cung cấp]";
  $("#footerCopyright").textContent = `© 2026 ${dept} – ${shortSchool}`;

  if ($("#setDeptName")) {
    $("#setDeptName").value = dept;
    $("#setSchoolYear").value = year;
    $("#setSchoolName").value = school;
    $("#setSlogan").value = s.slogan || "";
    $("#setAddress").value = s.address || "";
    $("#setPhone").value = s.phone || "";
    $("#setEmail").value = s.email || "";
    $("#setIntro").value = s.intro || "";
  }
}

/* -------------------- Render: Home Hero Slider (Synced with state.photos & Admin selection) -------------------- */
function getConfiguredHeroPhotoIds() {
  try {
    const raw = state.settings.hero_photo_ids;
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => Number(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function renderHeroSlider() {
  const slider = $("#heroSlider");
  const dotsWrap = $("#sliderDots");
  slider.querySelectorAll(".hero-slide").forEach((n) => n.remove());
  dotsWrap.innerHTML = "";

  const configuredIds = getConfiguredHeroPhotoIds();
  let featured = [];
  if (configuredIds.length) {
    const byId = new Map(state.photos.map((p) => [Number(p.id), p]));
    featured = configuredIds.map((id) => byId.get(id)).filter(Boolean);
  }
  if (!featured.length) {
    // Default: first 8 distinct photos from gallery
    const seen = new Set();
    for (const p of state.photos) {
      if (!seen.has(p.image_url)) {
        seen.add(p.image_url);
        featured.push(p);
      }
      if (featured.length >= 8) break;
    }
  }
  if (!featured.length) return;

  featured.forEach((p, idx) => {
    const slide = document.createElement("div");
    slide.className = `hero-slide${idx === 0 ? " active" : ""}`;
    slide.innerHTML = `
      <img src="${p.image_url}" alt="${escapeHtml(p.title)}" />
      <div class="hero-slide-overlay">
        <span class="slide-tag">${escapeHtml(p.category)} • ${escapeHtml(p.school_year || state.realtime.current_school_year)}</span>
        <h3 class="slide-caption">${escapeHtml(p.title)}</h3>
        <span class="slide-date">${formatDateVN(p.event_date)}</span>
      </div>
    `;
    slide.addEventListener("click", () => openLightbox(featured, idx));
    slider.insertBefore(slide, slider.firstChild);

    const dot = document.createElement("button");
    dot.className = `slider-dot${idx === 0 ? " active" : ""}`;
    dot.setAttribute("aria-label", `Ảnh ${idx + 1}`);
    dot.addEventListener("click", () => goToSlide(idx));
    dotsWrap.appendChild(dot);
  });

  state.slideIdx = 0;
  startSlideAutoplay(featured.length);
}

function goToSlide(idx) {
  const slides = $$("#heroSlider .hero-slide");
  const dots = $$("#sliderDots .slider-dot");
  if (!slides.length) return;
  state.slideIdx = (idx + slides.length) % slides.length;
  slides.forEach((s, i) => s.classList.toggle("active", i === state.slideIdx));
  dots.forEach((d, i) => d.classList.toggle("active", i === state.slideIdx));
}

function startSlideAutoplay(count) {
  if (state.slideTimer) clearInterval(state.slideTimer);
  if (count <= 1) return;
  state.slideTimer = setInterval(() => {
    goToSlide(state.slideIdx + 1);
  }, 4500);
}

/* -------------------- Home Activities Order & Visibility (Independent of Ảnh hoạt động tab!) -------------------- */
function getHomeActivitiesConfig() {
  const defaultOrdered = [...state.activities].sort(
    (a, b) => (a.sort_order || 10) - (b.sort_order || 10) || a.id - b.id
  );
  const byName = new Map(defaultOrdered.map((a) => [a.name, a]));
  let saved = [];
  try {
    const raw = state.settings.home_activities_config;
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) saved = parsed;
    }
  } catch {}

  const seen = new Set();
  const result = [];
  for (const item of saved) {
    const name = typeof item === "string" ? item : item && item.name;
    if (!name || seen.has(name) || !byName.has(name)) continue;
    seen.add(name);
    result.push({
      act: byName.get(name),
      visible: typeof item === "object" && item !== null ? item.visible !== false : true,
    });
  }
  for (const act of defaultOrdered) {
    if (!seen.has(act.name)) {
      result.push({ act, visible: true });
    }
  }
  return result;
}

let _homeActDraft = [];

function renderHomeActivitiesModalList() {
  const listEl = $("#homeActOrderList");
  if (!listEl) return;
  if (!_homeActDraft.length) {
    listEl.innerHTML = `<div class="empty-state-box">Chưa có hoạt động nào.</div>`;
    return;
  }
  const total = _homeActDraft.length;
  listEl.innerHTML = _homeActDraft
    .map((item, idx) => {
      const cnt = state.photos.filter((p) => p.category === item.name).length;
      const isVis = item.visible !== false;
      return `
        <div class="home-act-order-row ${isVis ? "" : "is-hidden-home"}">
          <div class="home-act-order-left">
            <div class="reorder-btns">
              <button type="button" class="reorder-btn" data-home-act-move="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="Đưa lên">▲</button>
              <button type="button" class="reorder-btn" data-home-act-move="${idx}" data-dir="1" ${idx === total - 1 ? "disabled" : ""} title="Đưa xuống">▼</button>
            </div>
            <div class="home-act-order-info">
              <div class="home-act-order-name">${escapeHtml(item.name)}</div>
              <div class="home-act-order-meta">${cnt} ảnh • ${isVis ? "Đang hiển thị trên Trang chủ" : "Đã ẩn khỏi Trang chủ"}</div>
            </div>
          </div>
          <button type="button" class="home-act-vis-btn ${isVis ? "" : "is-off"}" data-home-act-vis="${idx}">
            ${isVis ? "Đang hiện" : "Đã ẩn"}
          </button>
        </div>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-home-act-move]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.homeActMove);
      const dir = Number(btn.dataset.dir);
      const j = i + dir;
      if (j < 0 || j >= _homeActDraft.length) return;
      [_homeActDraft[i], _homeActDraft[j]] = [_homeActDraft[j], _homeActDraft[i]];
      renderHomeActivitiesModalList();
    });
  });

  listEl.querySelectorAll("[data-home-act-vis]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.homeActVis);
      _homeActDraft[i].visible = !(_homeActDraft[i].visible !== false);
      renderHomeActivitiesModalList();
    });
  });
}

function openHomeActivitiesModal() {
  _homeActDraft = getHomeActivitiesConfig().map((x) => ({
    name: x.act.name,
    visible: x.visible,
  }));
  renderHomeActivitiesModalList();
  openModal("homeActivitiesModal");
}

/* -------------------- Render: Home Activity Strips (Smart Static Layout for <=3 photos, Marquee for >=4) -------------------- */
function renderHomeCategoryStrips() {
  const container = $("#homeCategoryStrips");
  const showAdminEdit = isHomeEditMode();

  const ordered = getHomeActivitiesConfig()
    .filter((item) => item.visible)
    .map((item) => item.act);

  container.innerHTML = ordered
    .map((act, sIdx) => {
      const catPhotos = state.photos.filter((p) => p.category === act.name);
      const editActBtn = showAdminEdit
        ? `<button type="button" class="icon-edit-square" data-home-edit-act="${escapeHtml(act.name)}" title="Chỉnh sửa ${escapeHtml(act.name)}" aria-label="Chỉnh sửa ${escapeHtml(act.name)}">${ICON_PENCIL}</button>`
        : "";
      const iconJumpBtn = `<button type="button" class="strip-icon-btn" data-jump-gallery="${escapeHtml(act.name)}" title="Xem ${escapeHtml(act.name)}" aria-label="Xem ${escapeHtml(act.name)}">${ICON_ARROW_UP_RIGHT}</button>`;
      const rightActions = `<div style="display:flex; gap:8px; align-items:center;">${editActBtn}${iconJumpBtn}</div>`;

      if (!catPhotos.length) {
        return `
          <div class="strip-block">
            <div class="container">
              <div class="strip-head">
                <div>
                  <h3 class="strip-title">${escapeHtml(act.name)}</h3>
                  ${act.description ? `<p class="strip-desc">${escapeHtml(act.description)}</p>` : ""}
                </div>
                ${rightActions}
              </div>
              <div style="background:#fff; border:1.5px dashed var(--border-light); border-radius:var(--radius-lg); padding:20px 24px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:14px;">
                <span style="color:var(--text-secondary); font-size:0.9rem;">
                  Chuyên mục <strong>${escapeHtml(act.name)}</strong> đang sẵn sàng cập nhật thêm hình ảnh hoạt động mới.
                </span>
                ${iconJumpBtn}
              </div>
            </div>
          </div>
        `;
      }

      // Item 1: Low-photo showcase layout (1-3 photos -> clean static editorial grid, NO fake duplicated marquee!)
      if (catPhotos.length <= 3) {
        const colsClass = `cols-${catPhotos.length}`;
        return `
          <div class="strip-block">
            <div class="container">
              <div class="strip-head">
                <div>
                  <h3 class="strip-title">${escapeHtml(act.name)}</h3>
                  ${act.description ? `<p class="strip-desc">${escapeHtml(act.description)}</p>` : ""}
                </div>
                ${rightActions}
              </div>
              <div class="home-static-grid ${colsClass}">
                ${catPhotos
                  .map(
                    (photo, origIdx) => `
                    <div class="home-static-card" data-strip-cat="${escapeHtml(act.name)}" data-strip-idx="${origIdx}">
                      <img src="${photo.image_url}" alt="${escapeHtml(photo.title)}" loading="lazy" />
                      <div class="home-static-cap">
                        <span class="home-static-year">${escapeHtml((photo.teacher_group && photo.teacher_group !== "__bottom_row__" ? photo.teacher_group : "") || photo.school_year || state.realtime.current_school_year)}</span>
                        <div class="home-static-title">${escapeHtml(photo.title)}</div>
                      </div>
                    </div>
                  `
                  )
                  .join("")}
              </div>
            </div>
          </div>
        `;
      }

      // >= 4 photos: silky-smooth 60fps seamless continuous marquee (2 identical groups -> -50% linear loop!)
      const groupHtml = catPhotos
        .map(
          (photo, origIdx) => `
          <div class="marquee-card" data-strip-cat="${escapeHtml(act.name)}" data-strip-idx="${origIdx}">
            <img src="${photo.image_url}" alt="${escapeHtml(photo.title)}" loading="eager" decoding="async" />
            <div class="marquee-card-cap">
              <span class="marquee-card-cat">${escapeHtml((photo.teacher_group && photo.teacher_group !== "__bottom_row__" ? photo.teacher_group : "") || photo.school_year || state.realtime.current_school_year)}</span>
              <div class="marquee-card-title">${escapeHtml(photo.title)}</div>
            </div>
          </div>
        `
        )
        .join("");

      const glideDuration = Math.max(26, Math.round(catPhotos.length * 6.5));

      return `
        <div class="strip-block">
          <div class="container">
            <div class="strip-head">
              <div>
                <h3 class="strip-title">${escapeHtml(act.name)}</h3>
                ${act.description ? `<p class="strip-desc">${escapeHtml(act.description)}</p>` : ""}
              </div>
              ${rightActions}
            </div>
          </div>

          <div class="marquee-viewport" data-strip-viewport="${sIdx}">
            <div class="marquee-track ${sIdx % 2 === 1 ? "reverse" : ""}" style="--marquee-dur:${glideDuration}s" data-strip-track="${sIdx}">
              <div class="marquee-group">${groupHtml}</div>
              <div class="marquee-group" aria-hidden="true">${groupHtml}</div>
            </div>
          </div>
        </div>
      `;
    })
    .join("");

  container.querySelectorAll(".marquee-card, .home-static-card").forEach((card) => {
    card.addEventListener("click", () => {
      const cat = card.dataset.stripCat;
      const idx = Number(card.dataset.stripIdx);
      const list = state.photos.filter((p) => p.category === cat);
      openLightbox(list, idx);
    });
  });

  container.querySelectorAll("[data-jump-gallery]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.photoCatFilter = btn.dataset.jumpGallery;
      renderGallery();
      navigateTo("hoat-dong");
    });
  });

  container.querySelectorAll("[data-home-edit-act]").forEach((btn) => {
    btn.addEventListener("click", () => openActivityEditor(btn.dataset.homeEditAct));
  });

  requestAnimationFrame(recalcAllStripShifts);
}

let _marqueeObserver = null;

function observeMarquees() {
  if (_marqueeObserver) {
    _marqueeObserver.disconnect();
    _marqueeObserver = null;
  }
  const viewports = $$("[data-strip-viewport]");
  if (!viewports.length || typeof IntersectionObserver === "undefined") return;

  _marqueeObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        const track = entry.target.querySelector(".marquee-track");
        if (track) track.classList.toggle("paused", !entry.isIntersecting);
      });
    },
    { rootMargin: "120px 0px" }
  );
  viewports.forEach((vp) => _marqueeObserver.observe(vp));
}

function recalcAllStripShifts() {
  observeMarquees();
}

/* -------------------- Helper: Match Teacher from state.members (for Thao giảng) -------------------- */
function findMemberByTeacherGroup(label) {
  const raw = String(label || "").split("–")[0].trim().toLowerCase();
  if (!raw) return null;
  const cleaned = raw.replace(/^(cô|thầy)\s+/i, "").trim();
  // 1. Exact full_name match
  let found = state.members.find(
    (m) => m.full_name.trim().toLowerCase() === raw || m.full_name.trim().toLowerCase() === cleaned
  );
  if (found) return found;
  // 2. Match by unique last word (avoid guessing when two teachers share the same last name, e.g. 2 Phươngs!)
  const words = cleaned.split(/\s+/).filter(Boolean);
  const lastWord = words[words.length - 1] || "";
  if (!lastWord) return null;
  const candidates = state.members.filter((m) => {
    const fnWords = m.full_name.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return fnWords[fnWords.length - 1] === lastWord;
  });
  return candidates.length === 1 ? candidates[0] : null;
}

function buildTeacherOptionsHtml(selectedVal = "") {
  const matched = findMemberByTeacherGroup(selectedVal);
  const effectiveVal = matched ? matched.full_name : (selectedVal || "");
  const memberNames = state.members.map((m) => m.full_name);

  let opts = `<option value="">-- Chọn giáo viên thao giảng --</option>`;
  state.members.forEach((m) => {
    const sel = effectiveVal === m.full_name ? "selected" : "";
    opts += `<option value="${escapeHtml(m.full_name)}" ${sel}>${escapeHtml(m.full_name)} (${escapeHtml(m.subject)})</option>`;
  });
  if (effectiveVal && !memberNames.includes(effectiveVal)) {
    opts += `<option value="${escapeHtml(effectiveVal)}" selected>${escapeHtml(effectiveVal)} (Ngoài danh sách)</option>`;
  }
  return opts;
}

function renderAvatarIntoEl(el, teacherName) {
  if (!el) return;
  const m = findMemberByTeacherGroup(teacherName);
  if (m && m.avatar_url) {
    el.style.background = "#ffffff";
    el.innerHTML = `<img src="${m.avatar_url}" alt="${escapeHtml(m.full_name)}" />`;
  } else {
    el.style.background = (m && m.avatar_color) || "#0b2c54";
    el.textContent = getInitials(teacherName || "GV");
  }
}

/* -------------------- Render: Members (Page 2: Giới thiệu tổ — Leadership Cards + Fishbone Roster) -------------------- */
function buildMemberInnerHtml(m, showInlineRoleChip = false) {
  const avatarInner = m.avatar_url
    ? `<img src="${m.avatar_url}" alt="${escapeHtml(m.full_name)}" />`
    : `<div class="member-avatar-initials" style="background:${escapeHtml(m.avatar_color || "#0b2c54")}">${escapeHtml(getInitials(m.full_name))}</div>`;

  const qualText = (m.qualification || "").trim();
  const joinYearText = (m.join_year || "").trim();
  const bioText = (m.bio || "").trim();
  const isIt = String(m.subject || "").toLowerCase().includes("tin");
  const extraCount = (qualText ? 1 : 0) + (joinYearText ? 1 : 0);
  const specsClasses = [
    "member-specs-horizontal",
    extraCount === 0 ? "single-spec" : "",
    !bioText ? "no-bio" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return `
    <div class="member-portrait-col">
      <div class="member-avatar-ring">${avatarInner}</div>
    </div>
    <div class="member-info-col">
      ${showInlineRoleChip ? `<span class="member-role-chip">${escapeHtml(m.position)}</span>` : ""}
      <h3 class="member-name">${escapeHtml(m.full_name)}</h3>
      <div class="${specsClasses}">
        <div class="member-spec-row">
          <span class="member-spec-key">Môn dạy</span>
          <span class="member-spec-val"><span class="member-subject-pill ${isIt ? "is-it" : ""}">${escapeHtml(m.subject)}</span></span>
        </div>
        ${
          qualText
            ? `<div class="member-spec-row">
                 <span class="member-spec-key">Học vị</span>
                 <span class="member-spec-val">${escapeHtml(qualText)}</span>
               </div>`
            : ""
        }
        ${
          joinYearText
            ? `<div class="member-spec-row">
                 <span class="member-spec-key">Vào ngành</span>
                 <span class="member-spec-val member-year-val">${escapeHtml(joinYearText)}</span>
               </div>`
            : ""
        }
      </div>
      ${bioText ? `<p class="member-bio">${escapeHtml(bioText)}</p>` : ""}
    </div>
  `;
}

function buildLeaderCardHtml(m) {
  const tierClass = m.role_rank === 1 ? "tier-head" : "tier-deputy";
  return `
    <article class="member-card ${tierClass} is-featured">
      <span class="leader-top-badge">${escapeHtml(m.position)}</span>
      ${buildMemberInnerHtml(m, false)}
    </article>
  `;
}

function buildRosterSheetHtml(items, showLeaderChips = false) {
  const n = items.length;
  const lastRowStart = n % 2 === 0 ? n - 2 : n - 1;
  return `
    <div class="members-roster-sheet">
      ${items
        .map((m, idx) => {
          const tierClass =
            m.role_rank === 1 ? "tier-head" : m.role_rank === 2 ? "tier-deputy" : "tier-member";
          const isLastRow = idx >= lastRowStart;
          const showChip = showLeaderChips && m.role_rank <= 2;
          return `
            <article class="roster-member-item ${tierClass} ${isLastRow ? "is-last-row" : ""}">
              ${buildMemberInnerHtml(m, showChip)}
            </article>
          `;
        })
        .join("")}
    </div>
  `;
}

function renderMembers() {
  const pillsWrap = $("#memberFilterPills");
  const subjects = Array.from(new Set(state.members.map((m) => m.subject).filter(Boolean)));
  pillsWrap.innerHTML =
    `<button class="pill-btn ${state.memberSubjectFilter === "all" ? "active" : ""}" data-subject="all">Tất cả</button>` +
    subjects
      .map(
        (sub) =>
          `<button class="pill-btn ${state.memberSubjectFilter === sub ? "active" : ""}" data-subject="${escapeHtml(sub)}">${escapeHtml(sub)}</button>`
      )
      .join("");

  pillsWrap.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.memberSubjectFilter = btn.dataset.subject;
      renderMembers();
    });
  });

  const filtered =
    state.memberSubjectFilter === "all"
      ? state.members
      : state.members.filter((m) => m.subject === state.memberSubjectFilter);

  const grid = $("#membersGrid");

  // Tab "Tất cả": Tổ trưởng & Tổ phó featured cards side-by-side on top; Tổ viên grouped into ONE unified fishbone sheet below!
  if (state.memberSubjectFilter === "all") {
    const leaders = filtered.filter((m) => m.role_rank <= 2);
    const regular = filtered.filter((m) => m.role_rank > 2);
    let html = "";
    if (leaders.length) {
      html += `<div class="members-leaders-row">${leaders.map((m) => buildLeaderCardHtml(m)).join("")}</div>`;
    }
    if (leaders.length && regular.length) {
      html += `<div class="members-section-divider"><span>Tổ viên</span></div>`;
    }
    if (regular.length) {
      html += buildRosterSheetHtml(regular, false);
    }
    grid.innerHTML = html;
    return;
  }

  // Subject tabs (Toán học / Tin học): everyone unified on equal horizontal footing inside ONE fishbone sheet!
  grid.innerHTML = buildRosterSheetHtml(filtered, true);
}

function openMemberModal(memberId = null) {
  $("#memberForm").reset();
  $("#memberFormError").classList.add("hidden");
  state.croppedBlobs.member = null;
  $("#memberClearAvatar").value = "0";
  const preview = $("#memberAvatarPreview");
  const delBtn = $("#memberDeleteAvatarBtn");

  if (memberId) {
    const m = state.members.find((x) => x.id === memberId);
    if (!m) return;
    $("#memberModalTitle").textContent = "Cập nhật thông tin & Ảnh giáo viên";
    $("#memberSubmitBtn").textContent = "Lưu cập nhật";
    $("#memberIdInput").value = m.id;
    $("#memberFullName").value = m.full_name || "";
    $("#memberPosition").value = m.position || "Tổ viên";
    $("#memberSubject").value = m.subject || "";
    $("#memberQualification").value = m.qualification || "";
    $("#memberJoinYear").value = m.join_year || "";
    $("#memberBio").value = m.bio || "";
    if (m.avatar_url) {
      preview.innerHTML = `<img src="${m.avatar_url}" alt="" />`;
      delBtn.classList.remove("hidden");
    } else {
      preview.style.background = m.avatar_color || "#0b2c54";
      preview.textContent = getInitials(m.full_name);
      delBtn.classList.add("hidden");
    }
  } else {
    $("#memberModalTitle").textContent = "Thêm giáo viên mới";
    $("#memberSubmitBtn").textContent = "Thêm giáo viên";
    $("#memberIdInput").value = "";
    preview.style.background = "#0b2c54";
    preview.textContent = "GV";
    delBtn.classList.add("hidden");
  }

  openModal("memberModal");
}

/* -------------------- Render: Ảnh hoạt động (Zig-Zag + Teacher-Grouped Dự giờ + Unified Editor!) -------------------- */
function renderGallery() {
  const pillsWrap = $("#photoFilterPills");
  const actNames = state.activities.map((a) => a.name);

  pillsWrap.innerHTML =
    `<button class="pill-btn ${state.photoCatFilter === "all" ? "active" : ""}" data-cat="all">Tất cả</button>` +
    actNames
      .map(
        (name) =>
          `<button class="pill-btn ${state.photoCatFilter === name ? "active" : ""}" data-cat="${escapeHtml(name)}">${escapeHtml(name)}</button>`
      )
      .join("");

  pillsWrap.querySelectorAll(".pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.photoCatFilter = btn.dataset.cat;
      renderGallery();
    });
  });

  const isCategoryView = state.photoCatFilter !== "all";
  const currentAct = state.activities.find((a) => a.name === state.photoCatFilter);
  const filtered = isCategoryView
    ? state.photos.filter((p) => p.category === state.photoCatFilter)
    : state.photos;

  const container = $("#galleryContainer");
  const canEdit = isAdminUser() || isTeacherUser();

  if (!filtered.length) {
    container.innerHTML = `
      <div class="empty-state-box">
        <div class="empty-state-icon">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
        </div>
        <h4 style="margin:0 0 6px; color:var(--navy-950);">Chưa có ảnh trong mục "${escapeHtml(state.photoCatFilter)}"</h4>
        <p style="margin:0 0 16px; color:var(--text-secondary); font-size:0.9rem;">
          ${canEdit ? "Nhấn nút bên dưới để mở trình chỉnh sửa và tải ảnh lên cho hoạt động này." : "Hình ảnh sẽ sớm được tập thể tổ cập nhật trong thời gian tới."}
        </p>
        ${
          canEdit
            ? `<button class="btn btn-accent btn-sm" id="emptyOpenEditorBtn">Chỉnh sửa &amp; thêm ảnh</button>`
            : ""
        }
      </div>
    `;
    const eb = $("#emptyOpenEditorBtn");
    if (eb) eb.addEventListener("click", () => openActivityEditor(state.photoCatFilter));
    return;
  }

  // Group by school year (only years that actually have photos)
  const yearMap = new Map();
  filtered.forEach((p) => {
    const yr = p.school_year || state.realtime.current_school_year;
    if (!yearMap.has(yr)) yearMap.set(yr, []);
    yearMap.get(yr).push(p);
  });
  const sortedYears = Array.from(yearMap.keys()).sort((a, b) => b.localeCompare(a));

  // Keep a lookup map for Lightbox scopes
  const lbRegistry = new Map();

  container.innerHTML = sortedYears
    .map((year) => {
      const photosInYear = yearMap.get(year);

      // 1. Teacher-grouped showcase (Tiết dự giờ)
      if (isCategoryView && currentAct && currentAct.layout_type === "lesson_group") {
        const teacherMap = new Map();
        photosInYear.forEach((p) => {
          const tg = (p.teacher_group || "Giáo viên thao giảng").trim();
          if (!teacherMap.has(tg)) teacherMap.set(tg, []);
          teacherMap.get(tg).push(p);
        });

        const groupsHtml = Array.from(teacherMap.entries())
          .map(([teacherLabel, tPhotos], gIdx) => {
            const scopeKey = `lg_${year}_${gIdx}`;
            lbRegistry.set(scopeKey, tPhotos);
            const firstDate = formatDateVN(tPhotos[0]?.event_date);
            const matchedMember = findMemberByTeacherGroup(teacherLabel);
            const displayName = matchedMember ? matchedMember.full_name : teacherLabel;
            const avatarContent =
              matchedMember && matchedMember.avatar_url
                ? `<img src="${matchedMember.avatar_url}" alt="${escapeHtml(displayName)}" />`
                : escapeHtml(getInitials(displayName.split("–")[0]));
            const metaParts = [];
            if (matchedMember && matchedMember.subject) metaParts.push(matchedMember.subject);
            metaParts.push(firstDate ? "Ngày thao giảng: " + firstDate : "Tiết dạy minh họa");

            return `
              <div class="lesson-teacher-block">
                <div class="lesson-teacher-head">
                  <div class="lesson-teacher-id">
                    <div class="lesson-teacher-avatar" ${matchedMember && !matchedMember.avatar_url ? `style="background:${escapeHtml(matchedMember.avatar_color || "#0b2c54")}"` : ""}>${avatarContent}</div>
                    <div>
                      <h3 class="lesson-teacher-name">${escapeHtml(displayName)}</h3>
                      <div class="lesson-teacher-meta">${escapeHtml(metaParts.join(" • "))}</div>
                    </div>
                  </div>
                </div>
                <div class="lesson-photos-grid">
                  ${tPhotos
                    .map(
                      (p, pIdx) => {
                        const subText = (p.description || "").trim();
                        return `
                      <div class="album-photo-tile" data-lb-scope="${escapeHtml(scopeKey)}" data-lb-idx="${pIdx}">
                        <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
                        <div class="album-tile-overlay">
                          <div class="album-tile-title">${escapeHtml(p.title)}</div>
                          ${subText ? `<div class="album-tile-sub">${escapeHtml(subText)}</div>` : ""}
                        </div>
                      </div>
                    `;
                      }
                    )
                    .join("")}
                </div>
              </div>
            `;
          })
          .join("");

        const yearDate = formatDateVN(photosInYear.find((p) => p.event_date)?.event_date);
        return `
          <section class="year-group-block">
            <div class="year-group-header">
              <div class="year-group-title-wrap">
                <span class="year-pill">Năm học ${escapeHtml(year)}</span>
                ${yearDate ? `<span class="year-count-text">• ${escapeHtml(yearDate)}</span>` : ""}
              </div>
            </div>
            <div class="lesson-groups-wrap">${groupsHtml}</div>
          </section>
        `;
      }

      // 2. Editorial Alternating Zig-Zag Layout (with optional captionless horizontal row at bottom!)
      if (isCategoryView) {
        const regularPhotos = photosInYear.filter((p) => p.teacher_group !== "__bottom_row__");
        const bottomRowPhotos = photosInYear.filter((p) => p.teacher_group === "__bottom_row__");
        const orderedForLb = [...regularPhotos, ...bottomRowPhotos];
        const scopeKey = `zz_${year}`;
        lbRegistry.set(scopeKey, orderedForLb);
        const yearDate = formatDateVN(photosInYear.find((p) => p.event_date)?.event_date);

        const rowsHtml = regularPhotos
          .map((p, idx) => {
            const descText = (p.description || "").trim();
            return `
            <article class="zigzag-row ${idx % 2 === 1 ? "reverse" : ""}">
              <div class="zigzag-media" data-lb-scope="${escapeHtml(scopeKey)}" data-lb-idx="${idx}">
                <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
              </div>
              <div class="zigzag-content">
                <h3 class="zigzag-title">${escapeHtml(p.title)}</h3>
                ${descText ? `<p class="zigzag-desc">${escapeHtml(descText)}</p>` : ""}
              </div>
            </article>
          `;
          })
          .join("");

        const bottomPairHtml = bottomRowPhotos.length
          ? `
            <div class="bottom-photo-pair-row" style="grid-template-columns:repeat(${Math.min(bottomRowPhotos.length, 3)}, 1fr);">
              ${bottomRowPhotos
                .map(
                  (p, bIdx) => `
                  <div class="bottom-pair-tile" data-lb-scope="${escapeHtml(scopeKey)}" data-lb-idx="${regularPhotos.length + bIdx}">
                    <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
                  </div>
                `
                )
                .join("")}
            </div>
          `
          : "";

        return `
          <section class="year-group-block">
            <div class="year-group-header">
              <div class="year-group-title-wrap">
                <span class="year-pill">Năm học ${escapeHtml(year)}</span>
                ${yearDate ? `<span class="year-count-text">• ${escapeHtml(yearDate)}</span>` : ""}
              </div>
            </div>
            <div class="zigzag-list">${rowsHtml}</div>
            ${bottomPairHtml}
          </section>
        `;
      }

      // 3. 'Tất cả' tab: clean year-grouped cards (no cluttered per-card edit icons!)
      const scopeKey = `all_${year}`;
      // Deduplicate visually identical demo images in 'Tất cả' so it stays clean
      const seenUrl = new Set();
      const uniqueYearPhotos = photosInYear.filter((p) => {
        if (seenUrl.has(p.image_url)) return false;
        seenUrl.add(p.image_url);
        return true;
      });
      lbRegistry.set(scopeKey, uniqueYearPhotos);

      const actLayoutMap = new Map(state.activities.map((a) => [a.name, a.layout_type]));
      const cardsHtml = uniqueYearPhotos
        .map((p, idx) => {
          const descText = (p.description || "").trim();
          const isLessonCat = actLayoutMap.get(p.category) === "lesson_group";
          const teacherRight =
            isLessonCat && p.teacher_group && p.teacher_group !== "__bottom_row__"
              ? p.teacher_group
              : "";
          return `
          <article class="photo-card">
            <div class="photo-thumb-wrap" data-lb-scope="${escapeHtml(scopeKey)}" data-lb-idx="${idx}">
              <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
              <span class="photo-cat-badge">${escapeHtml(p.category)}</span>
            </div>
            <div class="photo-body">
              <h3 class="photo-title">${escapeHtml(p.title)}</h3>
              ${descText ? `<p class="photo-desc">${escapeHtml(descText)}</p>` : ""}
              <div class="photo-foot">
                <span>${formatDateVN(p.event_date) || year}</span>
                ${teacherRight ? `<span>${escapeHtml(teacherRight)}</span>` : ""}
              </div>
            </div>
          </article>
        `;
        })
        .join("");

      return `
        <section class="year-group-block">
          <div class="year-group-header">
            <div class="year-group-title-wrap">
              <span class="year-pill">Năm học ${escapeHtml(year)}</span>
            </div>
          </div>
          <div class="gallery-grid">${cardsHtml}</div>
        </section>
      `;
    })
    .join("");

  container.querySelectorAll("[data-lb-scope]").forEach((el) => {
    el.addEventListener("click", () => {
      const list = lbRegistry.get(el.dataset.lbScope) || [];
      openLightbox(list, Number(el.dataset.lbIdx));
    });
  });
}

/* -------------------- Unified Activity Editor Modal (Item 6!) -------------------- */
function openActivityEditor(presetCat = null) {
  state.edDeleteIds = new Set();
  const isAdmin = isAdminUser();
  $("#edTabManageBtn").classList.toggle("hidden", !isAdmin);

  // Switch to Tab A by default
  $$("#activityEditorTabs .pill-btn").forEach((b) =>
    b.classList.toggle("active", b.dataset.edTab === "content")
  );
  $("#edPaneContent").classList.remove("hidden");
  $("#edPaneManage").classList.add("hidden");
  $("#edSaveAllBtn").classList.remove("hidden");

  // Populate activity select
  const actSel = $("#edActivitySelect");
  actSel.innerHTML = state.activities
    .map((a) => `<option value="${escapeHtml(a.name)}">${escapeHtml(a.name)}</option>`)
    .join("");
  if (presetCat && presetCat !== "all" && state.activities.some((a) => a.name === presetCat)) {
    actSel.value = presetCat;
  } else if (state.photoCatFilter !== "all" && state.activities.some((a) => a.name === state.photoCatFilter)) {
    actSel.value = state.photoCatFilter;
  }

  populateSchoolYearSelect($("#edYearSelect"), state.realtime.current_school_year);
  $("#edNewDate").value = new Date().toISOString().slice(0, 10);
  $("#edNewTitle").value = "";
  $("#edNewDesc").value = "";
  const newTeacherSel = $("#edNewTeacher");
  newTeacherSel.innerHTML = buildTeacherOptionsHtml("");
  newTeacherSel.value = "";
  renderAvatarIntoEl($("#edNewTeacherAvatar"), "");
  $("#edNewFiles").value = "";

  renderEditorPhotosList();
  renderEditorActivitiesManage();
  openModal("activityEditorModal");
}

function renderEditorPhotosList() {
  const cat = $("#edActivitySelect").value;
  const yr = $("#edYearSelect").value;
  const act = state.activities.find((a) => a.name === cat);
  const isLesson = act && act.layout_type === "lesson_group";
  $("#edNewTeacherWrap").classList.toggle("hidden", !isLesson);
  const errEl = $("#edUploadError");
  if (errEl) errEl.classList.add("hidden");

  const items = state.photos.filter(
    (p) => p.category === cat && (p.school_year || state.realtime.current_school_year) === yr
  );

  const list = $("#edPhotosList");
  if (!items.length) {
    list.innerHTML = `<div style="padding:18px; text-align:center; color:var(--text-muted); font-size:0.88rem; background:#f8fafc; border-radius:10px;">Chưa có hình ảnh nào trong hoạt động <strong>${escapeHtml(cat)}</strong> – Năm học <strong>${escapeHtml(yr)}</strong>.</div>`;
    return;
  }

  // Item 7: For lesson_group activities, group photos by teacher so Admin edits shared teacher / title / date ONCE,
  // while still customizing each photo's own caption (description)!
  if (isLesson) {
    const groups = new Map();
    items.forEach((p) => {
      const key = (p.teacher_group || "").trim() || "__unassigned__";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(p);
    });

    list.innerHTML = Array.from(groups.entries())
      .map(([gKey, gPhotos], gIdx) => {
        const rep = gPhotos[0];
        const rawTeacher = gKey === "__unassigned__" ? "" : gKey;
        const matchedM = findMemberByTeacherGroup(rawTeacher);
        const tAvatarHtml =
          matchedM && matchedM.avatar_url
            ? `<img src="${matchedM.avatar_url}" alt="${escapeHtml(matchedM.full_name)}" />`
            : escapeHtml(getInitials(rawTeacher || "GV"));

        const subRowsHtml = gPhotos
          .map((p) => {
            const marked = state.edDeleteIds.has(p.id);
            return `
              <div class="ed-lesson-subrow ${marked ? "marked-delete" : ""}" data-ed-photo-id="${p.id}">
                <img class="ed-lesson-subthumb" src="${p.image_url}" alt="" loading="lazy" />
                <div class="field" style="margin:0;">
                  <label style="font-size:0.73rem; margin-bottom:2px;">Chú thích riêng cho ảnh này</label>
                  <textarea class="ed-p-desc" rows="2" placeholder="Nhập chú thích riêng cho ảnh...">${escapeHtml(p.description || "")}</textarea>
                </div>
                <button type="button" class="tbl-icon-btn danger" data-ed-toggle-del="${p.id}" title="${marked ? "Hoàn tác xóa" : "Xóa ảnh này"}">
                  ${marked ? "↩" : ICON_X}
                </button>
              </div>
            `;
          })
          .join("");

        return `
          <div class="ed-lesson-group" data-ed-lesson-group="${gIdx}">
            <div class="ed-lesson-group-head">
              <div class="ed-lesson-group-top">
                <div class="field" style="flex:1; min-width:220px; margin:0;">
                  <label style="font-size:0.75rem; margin-bottom:3px;">Giáo viên phụ trách (áp dụng chung cả nhóm)</label>
                  <div class="teacher-picker-row">
                    <div class="teacher-picker-avatar ed-lg-teacher-avatar">${tAvatarHtml}</div>
                    <select class="ed-lg-teacher">${buildTeacherOptionsHtml(rawTeacher)}</select>
                  </div>
                </div>
                <span class="ed-lesson-count-pill">${gPhotos.length} ảnh</span>
              </div>
              <div class="form-row-2" style="gap:8px;">
                <div class="field" style="margin:0;">
                  <label style="font-size:0.75rem; margin-bottom:3px;">Tiêu đề chung cho cả nhóm ảnh</label>
                  <input class="ed-lg-title" value="${escapeHtml(rep.title || "")}" placeholder="VD: Tiết thao giảng Tin học..." />
                </div>
                <div class="field" style="margin:0;">
                  <label style="font-size:0.75rem; margin-bottom:3px;">Ngày thực hiện chung</label>
                  <input class="ed-lg-date" type="date" value="${escapeHtml(rep.event_date || "")}" />
                </div>
              </div>
            </div>
            <div class="ed-lesson-sublist">${subRowsHtml}</div>
          </div>
        `;
      })
      .join("");

    list.querySelectorAll(".ed-lg-teacher").forEach((sel) => {
      sel.addEventListener("change", () => {
        const avEl = sel.closest(".teacher-picker-row")?.querySelector(".ed-lg-teacher-avatar");
        renderAvatarIntoEl(avEl, sel.value);
      });
    });
  } else {
    const sharedDateVal = (items.find((p) => p.event_date)?.event_date) || "";
    const sharedDateBar = `
      <div class="ed-shared-date-bar">
        <label for="edSharedActivityDate">Ngày diễn ra chung (áp dụng cho toàn bộ ảnh của hoạt động này trong năm học)</label>
        <input id="edSharedActivityDate" type="date" value="${escapeHtml(sharedDateVal)}" />
      </div>
    `;
    list.innerHTML =
      sharedDateBar +
      items
        .map((p) => {
          const marked = state.edDeleteIds.has(p.id);
          return `
          <div class="editor-photo-row ${marked ? "marked-delete" : ""}" data-ed-photo-id="${p.id}">
            <img class="editor-photo-thumb" src="${p.image_url}" alt="" loading="lazy" />
            <div class="form-grid" style="gap:8px;">
              <div class="field">
                <label style="font-size:0.75rem; margin-bottom:3px;">Tiêu đề ảnh</label>
                <input class="ed-p-title" value="${escapeHtml(p.title)}" />
              </div>
              <div class="field">
                <label style="font-size:0.75rem; margin-bottom:3px;">Nội dung chú thích (có thể bỏ trống)</label>
                <textarea class="ed-p-desc" rows="2" placeholder="Để trống nếu không cần chú thích...">${escapeHtml(p.description || "")}</textarea>
              </div>
            </div>
            <button type="button" class="tbl-icon-btn danger" data-ed-toggle-del="${p.id}" title="${marked ? "Hoàn tác xóa" : "Xóa ảnh này"}">
              ${marked ? "↩" : ICON_X}
            </button>
          </div>
        `;
        })
        .join("");
  }

  list.querySelectorAll("[data-ed-toggle-del]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.edToggleDel);
      if (state.edDeleteIds.has(id)) state.edDeleteIds.delete(id);
      else state.edDeleteIds.add(id);
      renderEditorPhotosList();
    });
  });
}

function renderEditorActivitiesManage() {
  if (!isAdminUser()) return;
  const wrap = $("#edActivitiesManageList");
  const total = state.activities.length;
  wrap.innerHTML = state.activities
    .map(
      (a, idx) => `
      <div class="activity-manage-row" data-act-row="${a.id}">
        <div class="reorder-btns">
          <button type="button" class="reorder-btn" data-move-act="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="Đưa lên trước">▲</button>
          <button type="button" class="reorder-btn" data-move-act="${idx}" data-dir="1" ${idx === total - 1 ? "disabled" : ""} title="Đưa xuống sau">▼</button>
        </div>
        <div style="flex:1; display:flex; flex-direction:column; gap:6px; min-width:0;">
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
            <input class="act-edit-name" value="${escapeHtml(a.name)}" placeholder="Tên hoạt động" style="padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.86rem; font-weight:600;" />
            <select class="act-edit-layout" style="padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.84rem;">
              <option value="zigzag" ${a.layout_type === "zigzag" ? "selected" : ""}>Ảnh xen kẽ Trái – Phải</option>
              <option value="lesson_group" ${a.layout_type === "lesson_group" ? "selected" : ""}>Chia theo giáo viên</option>
            </select>
          </div>
          <input class="act-edit-desc" value="${escapeHtml(a.description || "")}" placeholder="Chú thích ngắn gọn hiển thị ở Trang chủ (có thể bỏ trống)..." style="padding:6px 10px; border:1px solid #e2e8f0; border-radius:8px; font-size:0.82rem; color:#475569; background:#f8fafc;" />
        </div>
        <div class="tbl-actions">
          <button type="button" class="tbl-icon-btn" data-save-act="${a.id}" title="Lưu hoạt động">✓</button>
          <button type="button" class="tbl-icon-btn danger" data-del-act="${a.id}" title="Xóa hoạt động">${ICON_X}</button>
        </div>
      </div>
    `
    )
    .join("");

  wrap.querySelectorAll("[data-move-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.moveAct);
      const dir = Number(btn.dataset.dir);
      const target = idx + dir;
      if (target < 0 || target >= state.activities.length) return;
      const arr = [...state.activities];
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      arr.forEach((a, i) => { a.sort_order = i + 1; });
      state.activities = arr;
      renderEditorActivitiesManage();
      renderGallery();
      renderHomeCategoryStrips();
      modalProgress.start("activityEditorModal");
      try {
        await apiFetch("/api/activities/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: arr.map((a) => a.id) }),
        });
        modalProgress.done("activityEditorModal");
      } catch (err) {
        modalProgress.fail("activityEditorModal");
        showToast(err.message, "error");
        await loadPublicData();
        renderEditorActivitiesManage();
      }
    });
  });

  wrap.querySelectorAll("[data-save-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.saveAct);
      const row = btn.closest("[data-act-row]");
      const name = row.querySelector(".act-edit-name").value.trim();
      const layout_type = row.querySelector(".act-edit-layout").value;
      const description = row.querySelector(".act-edit-desc").value.trim();
      modalProgress.start("activityEditorModal");
      try {
        await apiFetch(`/api/activities/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, layout_type, description }),
        });
        await loadPublicData();
        modalProgress.done("activityEditorModal");
        showToast("Đã cập nhật hoạt động!", "success");
        renderEditorActivitiesManage();
      } catch (err) {
        modalProgress.fail("activityEditorModal");
        showToast(err.message, "error");
      }
    });
  });

  wrap.querySelectorAll("[data-del-act]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Xóa danh mục hoạt động này khỏi thanh bộ lọc?")) return;
      try {
        await apiFetch(`/api/activities/${btn.dataset.delAct}`, { method: "DELETE" });
        showToast("Đã xóa danh mục hoạt động.", "success");
        state.photoCatFilter = "all";
        await loadPublicData();
        renderEditorActivitiesManage();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

/* -------------------- Render: Auth & Unified Per-Tab Editing UX (Point 4) -------------------- */
function renderAuthUI() {
  const u = state.user;
  const isAdmin = isAdminUser();
  const isTeacher = isTeacherUser();
  const homeEditActive = isHomeEditMode();

  if (!u) {
    $("#openLoginBtn").classList.remove("hidden");
    $("#avatarMenuWrap").classList.add("hidden");
    $("#editModeToggleBtn").classList.add("hidden");

    $("#navDocsLink").classList.add("hidden");
    $("#navAdminLink").classList.add("hidden");

    $("#openHomeEditorBtn").classList.add("hidden");
    $("#openHeroSliderEditorBtn").classList.add("hidden");
    $("#openHomeAboutEditorBtn").classList.add("hidden");
    $("#homeOpenActivityEditorBtn").classList.add("hidden");
    $("#openAboutIntroEditorBtn").classList.add("hidden");
    $("#openActivityEditorBtn").classList.add("hidden");
    $("#openUploadDocBtn").classList.add("hidden");
    $("#openFolderManagerBtn").classList.add("hidden");

    if (state.currentRoute === "tai-lieu" || state.currentRoute === "quan-tri") {
      navigateTo("trang-chu");
    }
    return;
  }

  $("#openLoginBtn").classList.add("hidden");
  $("#avatarMenuWrap").classList.remove("hidden");

  const avInner = $("#avatarTriggerInner");
  if (u.avatar_url) {
    avInner.innerHTML = `<img src="${u.avatar_url}" alt="${escapeHtml(u.full_name)}" />`;
  } else {
    avInner.textContent = getInitials(u.full_name);
  }

  $("#ddUserName").textContent = u.full_name;
  $("#ddUserHandle").textContent = `@${u.username}`;
  const pill = $("#ddRolePill");
  pill.textContent = roleLabel(u.role);
  pill.className = `account-dd-role-pill role-${u.role}`;
  $("#ddAdminBtn").classList.toggle("hidden", !isAdmin);
  $("#ddStorageBtn").classList.toggle("hidden", !isAdmin);
  $("#ddProfileBtn").classList.toggle("hidden", u.role === "guest");

  // Point 4: Header Pencil↔Eye toggle ONLY shown on Tab Trang chủ for Admin!
  const editBtn = $("#editModeToggleBtn");
  const showHeaderToggle = isAdmin && state.currentRoute === "trang-chu";
  editBtn.classList.toggle("hidden", !showHeaderToggle);
  editBtn.classList.toggle("active", state.editMode);
  if (state.editMode) {
    $("#editModeIcon").innerHTML = ICON_EYE;
    $("#editModeLabel").textContent = "Xem hiển thị";
    editBtn.title = "Quay lại giao diện hiển thị";
  } else {
    $("#editModeIcon").innerHTML = ICON_PENCIL;
    $("#editModeLabel").textContent = "";
    editBtn.title = "Bật chế độ chỉnh sửa Trang chủ";
  }

  // Navigation
  $("#navDocsLink").classList.remove("hidden");
  $("#navAdminLink").classList.toggle("hidden", !isAdmin);

  // Tab 1 (Trang chủ): icon-only pencil buttons visible when Admin toggled Edit Mode
  $("#openHomeEditorBtn").classList.toggle("hidden", !homeEditActive);
  $("#openHeroSliderEditorBtn").classList.toggle("hidden", !homeEditActive);
  $("#openHomeAboutEditorBtn").classList.toggle("hidden", !homeEditActive);
  $("#homeOpenActivityEditorBtn").classList.toggle("hidden", !homeEditActive);

  // Tab 2 (Giới thiệu tổ): Admin can edit intro paragraph directly via icon-only pencil button
  $("#openAboutIntroEditorBtn").classList.toggle("hidden", !isAdmin);

  // Tab 3 (Ảnh hoạt động): single icon-only pencil button visible directly for Admin & GV
  $("#openActivityEditorBtn").classList.toggle("hidden", !(isAdmin || isTeacher));

  // Tab 4 (Kho học liệu): ALWAYS edit-ready by default for Admin & GV + Folder Tree editor for Admin!
  $("#openUploadDocBtn").classList.toggle("hidden", !(isAdmin || isTeacher));
  $("#openFolderManagerBtn").classList.toggle("hidden", !isAdmin);

  if (state.currentRoute === "quan-tri" && !isAdmin) {
    navigateTo("trang-chu");
  }
}

function openHomeEditorModal() {
  const s = state.settings;
  $("#heDeptName").value = s.department_name || "Tổ Toán – Tin";
  $("#heSchoolName").value = s.school_name || "Trường THPT Tôn Thất Tùng – Thành phố Đà Nẵng";
  $("#heHeroDesc").value = s.hero_desc || $("#heroDescText").textContent.trim();
  $("#heIntro").value = s.intro || "";
  $("#heAboutQuote").value = s.about_quote || $("#homeAboutQuote").textContent.replace(/^[“"]|[”"]$/g, "").trim();
  $("#heSlogan").value = s.slogan || "";
  $("#heAddress").value = s.address || "";
  $("#hePhone").value = s.phone || "";
  $("#heEmail").value = s.email || "";

  // Populate photo choices from gallery
  const sel = $("#heAboutPhoto");
  const seen = new Set();
  const uniquePhotos = state.photos.filter((p) => {
    if (seen.has(p.image_url)) return false;
    seen.add(p.image_url);
    return true;
  });
  sel.innerHTML =
    `<option value="">Mặc định (Ảnh 20/11 đầu tiên)</option>` +
    uniquePhotos
      .map((p) => `<option value="${escapeHtml(p.image_url)}">[${escapeHtml(p.category)}] ${escapeHtml(p.title)}</option>`)
      .join("");
  sel.value = s.about_photo_url || "";

  openModal("homeEditorModal");
}

/* -------------------- Hero Slider Photo Picker & Storage Manager (Admin) -------------------- */
function openHeroSliderEditorModal() {
  const configured = getConfiguredHeroPhotoIds();
  if (configured.length) {
    state.heroPickIds = [...configured];
  } else {
    const seen = new Set();
    state.heroPickIds = [];
    for (const p of state.photos) {
      if (!seen.has(p.image_url)) {
        seen.add(p.image_url);
        state.heroPickIds.push(Number(p.id));
      }
      if (state.heroPickIds.length >= 8) break;
    }
  }
  state.heroPickFilter = "all";
  renderHeroPickModal();
  openModal("heroSliderEditorModal");
}

function renderHeroPickModal() {
  const pillsWrap = $("#heroPickCatPills");
  const cats = ["all", ...state.activities.map((a) => a.name)];
  pillsWrap.innerHTML = cats
    .map(
      (c) =>
        `<button type="button" class="pill-btn ${state.heroPickFilter === c ? "active" : ""}" data-hp-cat="${escapeHtml(c)}">${c === "all" ? "Tất cả" : escapeHtml(c)}</button>`
    )
    .join("");
  pillsWrap.querySelectorAll("[data-hp-cat]").forEach((b) => {
    b.addEventListener("click", () => {
      state.heroPickFilter = b.dataset.hpCat;
      renderHeroPickModal();
    });
  });

  const list =
    state.heroPickFilter === "all"
      ? state.photos
      : state.photos.filter((p) => p.category === state.heroPickFilter);

  const selectedSet = new Set(state.heroPickIds);
  const grid = $("#heroPickGrid");
  if (!list.length) {
    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:24px; color:var(--text-muted);">Chưa có ảnh trong mục này.</div>`;
    return;
  }
  grid.innerHTML = list
    .map((p) => {
      const sel = selectedSet.has(Number(p.id));
      return `
        <div class="hero-pick-item ${sel ? "selected" : ""}" data-hp-id="${p.id}">
          <div class="hero-pick-thumb">
            <img src="${p.image_url}" alt="${escapeHtml(p.title)}" loading="lazy" />
            <div class="hero-pick-check">${sel ? "✓" : ""}</div>
          </div>
          <div class="hero-pick-meta">
            <div class="hero-pick-cat">${escapeHtml(p.category)} • ${escapeHtml(p.school_year || "")}</div>
            <div class="hero-pick-title">${escapeHtml(p.title)}</div>
          </div>
        </div>
      `;
    })
    .join("");

  grid.querySelectorAll("[data-hp-id]").forEach((card) => {
    card.addEventListener("click", () => {
      const id = Number(card.dataset.hpId);
      const idx = state.heroPickIds.indexOf(id);
      if (idx >= 0) state.heroPickIds.splice(idx, 1);
      else state.heroPickIds.push(id);
      renderHeroPickModal();
    });
  });
}

function formatBytesVN(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

async function openStorageStatsModal() {
  $("#accountDropdown").classList.remove("open");
  $("#storageStatsBody").innerHTML = `<div style="text-align:center; padding:28px; color:var(--text-muted);">Đang tải số liệu dung lượng...</div>`;
  openModal("storageStatsModal");
  await loadStorageStats();
}

async function loadStorageStats() {
  const body = $("#storageStatsBody");
  try {
    const st = await apiFetch("/api/admin/storage-stats");
    const used = st.total_storage_bytes || 0;
    const limit = st.storage_limit_bytes || 1024 * 1024 * 1024;
    const pct = Math.min(100, (used / limit) * 100);
    const barCls = pct >= 85 ? "danger" : pct >= 65 ? "warn" : "";
    const isCloud = st.mode === "cloud";

    body.innerHTML = `
      <div class="storage-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; flex-wrap:wrap;">
          <strong style="color:var(--navy-950); font-size:0.95rem;">
            ${isCloud ? "Kho tệp Đám mây (Supabase Storage – Gói Free)" : "Kho tệp Tải lên (Local Test)"}
          </strong>
          <span style="font-size:0.86rem; font-weight:800; color:var(--navy-900);">
            ${formatBytesVN(used)} / 1.024 MB (${pct.toFixed(2)}%)
          </span>
        </div>
        <div class="storage-bar-track">
          <div class="storage-bar-fill ${barCls}" style="width:${Math.max(pct, used > 0 ? 1.5 : 0)}%;"></div>
        </div>
        <div style="font-size:0.78rem; color:var(--text-muted);">
          Ảnh đại diện &amp; ảnh hoạt động mới tự động nén sang WebP trước khi lưu. Tài liệu hỗ trợ tối đa 50 MB/tệp.
        </div>
        <div class="storage-buckets-grid">
          <div class="storage-mini-box">
            <div class="storage-mini-label">Ảnh đại diện GV</div>
            <div class="storage-mini-val">${formatBytesVN(st.buckets?.avatars?.bytes)}</div>
            <div class="storage-mini-sub">${st.buckets?.avatars?.count || 0} tệp</div>
          </div>
          <div class="storage-mini-box">
            <div class="storage-mini-label">Ảnh hoạt động mới</div>
            <div class="storage-mini-val">${formatBytesVN(st.buckets?.photos?.bytes)}</div>
            <div class="storage-mini-sub">${st.buckets?.photos?.count || 0} tệp</div>
          </div>
          <div class="storage-mini-box">
            <div class="storage-mini-label">Tài liệu tổ</div>
            <div class="storage-mini-val">${formatBytesVN(st.buckets?.docs?.bytes)}</div>
            <div class="storage-mini-sub">${st.buckets?.docs?.count || 0} tệp</div>
          </div>
        </div>
      </div>

      <div class="storage-card">
        <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; flex-wrap:wrap;">
          <strong style="color:var(--navy-950); font-size:0.92rem;">
            ${isCloud ? "Cơ sở dữ liệu đám mây (Supabase PostgreSQL – 500 MB)" : "Cơ sở dữ liệu cục bộ (SQLite)"}
          </strong>
          <span style="font-size:0.82rem; font-weight:700; color:var(--emerald-600);">
            ${st.db_bytes ? formatBytesVN(st.db_bytes) : "Rất nhẹ (< 1 MB)"}
          </span>
        </div>
        <div class="storage-db-grid">
          <div class="storage-mini-box"><div class="storage-mini-label">Giáo viên</div><div class="storage-mini-val">${st.counts?.members || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Tài khoản</div><div class="storage-mini-val">${st.counts?.users || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Ảnh HĐ</div><div class="storage-mini-val">${st.counts?.photos || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Tài liệu</div><div class="storage-mini-val">${st.counts?.documents || 0}</div></div>
          <div class="storage-mini-box"><div class="storage-mini-label">Nhật ký</div><div class="storage-mini-val">${st.counts?.logs || 0}</div></div>
        </div>
      </div>

      <div class="storage-card" style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap;">
        <div>
          <strong style="color:var(--navy-950); font-size:0.9rem;">Ảnh tĩnh gắn trong mã nguồn (Vercel CDN)</strong>
          <div style="font-size:0.78rem; color:var(--text-muted); margin-top:2px;">
            Các ảnh WebP lưu sẵn trong code chạy trực tiếp qua CDN Vercel, không trừ vào hạn mức 1 GB Supabase.
          </div>
        </div>
        <div style="text-align:right; flex-shrink:0;">
          <div style="font-weight:800; color:var(--navy-900);">${formatBytesVN(st.static_media?.bytes)}</div>
          <div style="font-size:0.76rem; color:var(--text-secondary);">${st.static_media?.count || 0} ảnh WebP</div>
        </div>
      </div>
    `;
  } catch (err) {
    body.innerHTML = `<div class="form-error">${escapeHtml(err.message)}</div>`;
  }
}

/* -------------------- Profile & Password Modals (Item 8!) -------------------- */
function openProfileModal() {
  const u = state.user;
  if (!u) return;
  $("#profileForm").reset();
  $("#profileError").classList.add("hidden");
  state.croppedBlobs.profile = null;
  $("#profileClearAvatar").value = "0";
  $("#profileUsername").value = u.username || "";
  $("#profileFullName").value = u.full_name || "";
  $("#profileEmail").value = u.email || "";

  const isLinkedMember = !!u.member_id;
  $("#profileAvatarBox").classList.toggle("hidden", !isLinkedMember);
  $("#profileTeacherFields").classList.toggle("hidden", !isLinkedMember);
  $("#profileJoinYearField")?.classList.toggle("hidden", !isLinkedMember);
  $("#profileBioField").classList.toggle("hidden", !isLinkedMember);

  if (isLinkedMember) {
    $("#profileSubject").value = u.subject || "";
    $("#profileQualification").value = u.qualification || "";
    if ($("#profileJoinYear")) $("#profileJoinYear").value = u.join_year || "";
    $("#profileBio").value = u.bio || "";
    const prev = $("#profileAvatarPreview");
    const delBtn = $("#profileDeleteAvatarBtn");
    if (u.avatar_url) {
      prev.innerHTML = `<img src="${u.avatar_url}" alt="" />`;
      delBtn.classList.remove("hidden");
    } else {
      prev.textContent = getInitials(u.full_name);
      delBtn.classList.add("hidden");
    }
  }

  $("#accountDropdown").classList.remove("open");
  openModal("profileModal");
}

/* -------------------- Render: Kho học liệu with Left Folder Tree (Item 1, 2, 7!) -------------------- */
const KTDG_TYPES = ["Hướng dẫn ôn tập", "Đề kiểm tra"];
const KTDG_SUBJECTS = ["Môn Toán", "Môn Tin"];

function isKtdgCategory(cat) {
  const s = String(cat || "").toLowerCase();
  return s.includes("kiểm tra") && s.includes("đánh giá");
}

function parseKtdgCode(code) {
  const parts = String(code || "").split("|").map((x) => x.trim());
  const type = KTDG_TYPES.includes(parts[0]) ? parts[0] : KTDG_TYPES[0];
  const subject = KTDG_SUBJECTS.includes(parts[1]) ? parts[1] : KTDG_SUBJECTS[0];
  return { type, subject };
}

function setDocKtdgType(val) {
  const v = KTDG_TYPES.includes(val) ? val : KTDG_TYPES[0];
  if ($("#docKtdgTypeInput")) $("#docKtdgTypeInput").value = v;
  $$("#docKtdgTypeSegs .seg-opt").forEach((b) => {
    b.classList.toggle("active", b.dataset.ktdgTypeOpt === v);
  });
}

function setDocKtdgSubject(val) {
  const v = KTDG_SUBJECTS.includes(val) ? val : KTDG_SUBJECTS[0];
  if ($("#docKtdgSubjectInput")) $("#docKtdgSubjectInput").value = v;
  $$("#docKtdgSubjectSegs .seg-opt").forEach((b) => {
    b.classList.toggle("active", b.dataset.ktdgSubOpt === v);
  });
}

function syncKtdgModalFields(cat) {
  const box = $("#docKtdgFields");
  if (!box) return;
  box.classList.toggle("hidden", !isKtdgCategory(cat));
}

function setDocCategorySeg(cat) {
  $("#docCategoryInput").value = cat;
  $$("#docCategorySegs .seg-opt").forEach((b) => {
    b.classList.toggle("active", b.dataset.docCatOpt === cat);
  });
  syncKtdgModalFields(cat);
}

function getDocFolderNames() {
  if (state.docFolders && state.docFolders.length) {
    return state.docFolders.map((f) => f.name);
  }
  return DOC_CATEGORIES;
}

function renderDocCategorySegs(activeCat) {
  const wrap = $("#docCategorySegs");
  const cats = getDocFolderNames();
  const chosen = cats.includes(activeCat) ? activeCat : (cats[0] || "Biên bản họp tổ");
  wrap.innerHTML = cats
    .map(
      (cat) =>
        `<button type="button" class="seg-opt ${cat === chosen ? "active" : ""}" data-doc-cat-opt="${escapeHtml(cat)}">${escapeHtml(cat)}</button>`
    )
    .join("");
  wrap.querySelectorAll(".seg-opt").forEach((btn) => {
    btn.addEventListener("click", () => setDocCategorySeg(btn.dataset.docCatOpt));
  });
  $("#docCategoryInput").value = chosen;
  syncKtdgModalFields(chosen);
}

function openFolderManagerModal() {
  renderFolderManagerList();
  $("#newFolderNameInput").value = "";
  openModal("folderManagerModal");
}

function renderFolderManagerList() {
  const wrap = $("#folderManagerList");
  if (!state.docFolders.length) {
    wrap.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem;">Chưa có thư mục nào.</div>`;
    return;
  }
  const total = state.docFolders.length;
  wrap.innerHTML = state.docFolders
    .map(
      (f, idx) => `
      <div class="activity-manage-row" data-folder-row="${f.id}">
        <div class="reorder-btns">
          <button type="button" class="reorder-btn" data-move-folder="${idx}" data-dir="-1" ${idx === 0 ? "disabled" : ""} title="Đưa lên trên">▲</button>
          <button type="button" class="reorder-btn" data-move-folder="${idx}" data-dir="1" ${idx === total - 1 ? "disabled" : ""} title="Đưa xuống dưới">▼</button>
        </div>
        <input class="folder-edit-name" value="${escapeHtml(f.name)}" style="flex:1; padding:7px 10px; border:1px solid #cbd5e1; border-radius:8px; font-size:0.88rem; font-weight:600;" />
        <div class="tbl-actions">
          <button type="button" class="tbl-icon-btn" data-save-folder="${f.id}" title="Lưu tên thư mục">✓</button>
          <button type="button" class="tbl-icon-btn danger" data-del-folder="${f.id}" title="Xóa thư mục">${ICON_X}</button>
        </div>
      </div>
    `
    )
    .join("");

  wrap.querySelectorAll("[data-move-folder]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const idx = Number(btn.dataset.moveFolder);
      const dir = Number(btn.dataset.dir);
      const target = idx + dir;
      if (target < 0 || target >= state.docFolders.length) return;
      const arr = [...state.docFolders];
      [arr[idx], arr[target]] = [arr[target], arr[idx]];
      arr.forEach((f, i) => { f.sort_order = i + 1; });
      state.docFolders = arr;
      renderFolderManagerList();
      renderDocuments();
      modalProgress.start("folderManagerModal");
      try {
        await apiFetch("/api/doc-folders/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids: arr.map((f) => f.id) }),
        });
        modalProgress.done("folderManagerModal");
      } catch (err) {
        modalProgress.fail("folderManagerModal");
        showToast(err.message, "error");
        await loadPublicData();
        renderFolderManagerList();
      }
    });
  });

  wrap.querySelectorAll("[data-save-folder]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.saveFolder);
      const row = btn.closest("[data-folder-row]");
      const name = row.querySelector(".folder-edit-name").value.trim();
      try {
        await apiFetch(`/api/doc-folders/${id}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name }),
        });
        showToast("Đã đổi tên thư mục!", "success");
        await loadPublicData();
        await loadDocuments();
        renderFolderManagerList();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });

  wrap.querySelectorAll("[data-del-folder]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Xóa thư mục này khỏi cây thư mục?")) return;
      try {
        await apiFetch(`/api/doc-folders/${btn.dataset.delFolder}`, { method: "DELETE" });
        showToast("Đã xóa thư mục.", "success");
        state.docTreeCat = "all";
        await loadPublicData();
        await loadDocuments();
        renderFolderManagerList();
      } catch (err) {
        showToast(err.message, "error");
      }
    });
  });
}

function getDocFiles(d) {
  if (!d) return [];
  if (Array.isArray(d.files)) return d.files;
  const rawUrl = String(d.file_url || "").trim();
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
    return [{ name: String(d.file_name || "Tệp đính kèm"), url: rawUrl, size: Number(d.file_size || 0) }];
  }
  return [];
}

function renderDocModalFileList(docId = null) {
  const fileBar = $("#docCurrentFileBar");
  if (!fileBar) return;
  const existing = state.docEditExistingFiles || [];
  const added = state.docEditNewFiles || [];
  if (!existing.length && !added.length) {
    fileBar.classList.add("hidden");
    fileBar.innerHTML = "";
    return;
  }

  fileBar.classList.remove("hidden");
  const rows = [];

  existing.forEach((f, idx) => {
    const viewHref = docId ? `/doc-viewer/${docId}?file=${idx}` : f.url;
    rows.push(`
      <div class="doc-file-preview-row">
        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
          <span class="doc-file-preview-tag">Đã lưu</span>
          <span class="doc-file-preview-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        </div>
        <div class="doc-file-preview-actions">
          <a class="btn-modal-cancel" style="padding:4px 10px; font-size:0.78rem; text-decoration:none;" href="${escapeHtml(viewHref)}" target="_blank" rel="noopener">Xem</a>
          <button type="button" class="tbl-icon-btn danger" data-rm-existing-file="${idx}" title="Gỡ tệp này" aria-label="Gỡ tệp">${ICON_X}</button>
        </div>
      </div>
    `);
  });

  added.forEach((f, idx) => {
    rows.push(`
      <div class="doc-file-preview-row">
        <div style="display:flex; align-items:center; gap:8px; min-width:0;">
          <span class="doc-file-preview-tag is-new">Mới chọn</span>
          <span class="doc-file-preview-name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</span>
        </div>
        <div class="doc-file-preview-actions">
          <button type="button" class="tbl-icon-btn danger" data-rm-new-file="${idx}" title="Bỏ chọn tệp này" aria-label="Bỏ chọn">${ICON_X}</button>
        </div>
      </div>
    `);
  });

  fileBar.innerHTML = rows.join("");

  fileBar.querySelectorAll("[data-rm-existing-file]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.rmExistingFile);
      state.docEditExistingFiles.splice(i, 1);
      renderDocModalFileList(docId);
    });
  });

  fileBar.querySelectorAll("[data-rm-new-file]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const i = Number(btn.dataset.rmNewFile);
      state.docEditNewFiles.splice(i, 1);
      renderDocModalFileList(docId);
    });
  });
}

function openDocModal(docId = null) {
  $("#uploadDocForm").reset();
  $("#uploadDocError").classList.add("hidden");
  state.docEditExistingFiles = [];
  state.docEditNewFiles = [];

  const defaultCat = getDocFolderNames()[0] || "Biên bản họp tổ";
  if (docId) {
    const d = state.documents.find((x) => x.id === docId);
    if (!d) return;
    $("#docModalTitle").textContent = "Chỉnh sửa nội dung Tài liệu";
    $("#docSubmitBtn").textContent = "Lưu cập nhật";
    $("#docIdInput").value = d.id;
    renderDocCategorySegs(d.category || defaultCat);
    const parsedKtdg = parseKtdgCode(d.code);
    setDocKtdgType(parsedKtdg.type);
    setDocKtdgSubject(parsedKtdg.subject);
    $("#docTitleInput").value = d.title || "";
    populateSchoolYearSelect($("#docYearInput"), d.school_year || state.realtime.current_school_year);
    $("#docSummaryInput").value = d.summary || "";
    $("#docContentInput").value = d.content || "";
    state.docEditExistingFiles = getDocFiles(d).map((f) => ({ ...f }));
  } else {
    $("#docModalTitle").textContent = "Tải tài liệu";
    $("#docSubmitBtn").textContent = "Lưu vào Kho học liệu";
    $("#docIdInput").value = "";
    renderDocCategorySegs(state.docTreeCat !== "all" ? state.docTreeCat : defaultCat);
    setDocKtdgType(state.docKtdgType);
    setDocKtdgSubject(state.docKtdgSubject);
    populateSchoolYearSelect(
      $("#docYearInput"),
      state.docTreeYear !== "all" ? state.docTreeYear : state.realtime.current_school_year
    );
  }

  renderDocModalFileList(docId);
  openModal("uploadDocModal");
}

function renderDocFolderTree() {
  const treeEl = $("#docFolderTree");
  const docs = state.documents;

  const years = Array.from(
    new Set([
      ...(state.realtime.available_school_years || []),
      ...docs.map((d) => d.school_year || state.realtime.current_school_year),
    ])
  ).sort((a, b) => b.localeCompare(a));

  if (state.expandedYears.size === 0 && years.length) {
    state.expandedYears.add(years[0]);
  }

  let html = `
    <button type="button" class="tree-node-btn ${state.docTreeYear === "all" && state.docTreeCat === "all" ? "active" : ""}" data-tree-year="all" data-tree-cat="all">
      ${ICON_FOLDER}
      <span>Tất cả tài liệu</span>
      <span class="tree-count-badge">${docs.length}</span>
    </button>
  `;

  const folderNames = getDocFolderNames();
  years.forEach((yr) => {
    const docsInYr = docs.filter((d) => (d.school_year || state.realtime.current_school_year) === yr);
    const expanded = state.expandedYears.has(yr);
    const yrActive = state.docTreeYear === yr && state.docTreeCat === "all";

    const catNodes = folderNames.map((cat) => {
      const cnt = docsInYr.filter((d) => d.category === cat).length;
      const isAct = state.docTreeYear === yr && state.docTreeCat === cat;
      return `
        <button type="button" class="tree-node-btn ${isAct ? "active" : ""}" data-tree-year="${escapeHtml(yr)}" data-tree-cat="${escapeHtml(cat)}">
          ${ICON_FOLDER}
          <span style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(cat)}</span>
          <span class="tree-count-badge">${cnt}</span>
        </button>
      `;
    }).join("");

    html += `
      <div>
        <button type="button" class="tree-node-btn ${yrActive ? "active" : ""}" data-tree-toggle="${escapeHtml(yr)}" data-tree-year="${escapeHtml(yr)}" data-tree-cat="all">
          <span class="tree-caret ${expanded ? "expanded" : ""}">${ICON_CHEVRON}</span>
          ${ICON_FOLDER}
          <span>Năm học ${escapeHtml(yr)}</span>
          <span class="tree-count-badge">${docsInYr.length}</span>
        </button>
        <div class="tree-children ${expanded ? "" : "collapsed"}">${catNodes}</div>
      </div>
    `;
  });

  treeEl.innerHTML = html;

  treeEl.querySelectorAll("[data-tree-year]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const yr = btn.dataset.treeYear;
      const cat = btn.dataset.treeCat;
      if (btn.dataset.treeToggle && state.docTreeYear === yr && state.docTreeCat === "all") {
        if (state.expandedYears.has(yr)) state.expandedYears.delete(yr);
        else state.expandedYears.add(yr);
      } else if (yr !== "all") {
        state.expandedYears.add(yr);
      }
      state.docTreeYear = yr;
      state.docTreeCat = cat;
      renderDocuments();
      if (window.innerWidth <= 960 && cat !== "all") {
        const pane = $(".doc-workspace-pane");
        if (pane) {
          const top = pane.getBoundingClientRect().top + window.scrollY - 76;
          window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
        }
      }
    });
  });
}

function renderDocuments() {
  if (!state.user) return;
  renderDocFolderTree();

  // Breadcrumb
  const bcParts = ["Kho học liệu"];
  if (state.docTreeYear !== "all") bcParts.push(`Năm học ${state.docTreeYear}`);
  if (state.docTreeCat !== "all") bcParts.push(state.docTreeCat);
  $("#docBreadcrumb").innerHTML = bcParts
    .map((p, i) => (i === 0 ? escapeHtml(p) : `<span class="sep">/</span> ${escapeHtml(p)}`))
    .join(" ");

  const inKtdg = isKtdgCategory(state.docTreeCat);
  const ktdgBar = $("#docKtdgSubbar");

  const baseInFolder = state.documents.filter((d) => {
    if (state.docTreeYear !== "all" && (d.school_year || state.realtime.current_school_year) !== state.docTreeYear) return false;
    if (state.docTreeCat !== "all" && d.category !== state.docTreeCat) return false;
    return true;
  });

  if (ktdgBar) {
    if (inKtdg) {
      ktdgBar.classList.remove("hidden");
      const typeBtns = KTDG_TYPES.map((t) => {
        const cnt = baseInFolder.filter((d) => parseKtdgCode(d.code).type === t).length;
        const active = state.docKtdgType === t ? "active" : "";
        return `<button type="button" class="ktdg-type-btn ${active}" data-ktdg-type="${escapeHtml(t)}"><span>${escapeHtml(t)}</span><span class="ktdg-count">${cnt}</span></button>`;
      }).join("");

      const subBtns = KTDG_SUBJECTS.map((s) => {
        const cnt = baseInFolder.filter((d) => {
          const p = parseKtdgCode(d.code);
          return p.type === state.docKtdgType && p.subject === s;
        }).length;
        const active = state.docKtdgSubject === s ? "active" : "";
        return `<button type="button" class="ktdg-sub-btn ${active}" data-ktdg-sub="${escapeHtml(s)}">${escapeHtml(s)} (${cnt})</button>`;
      }).join("");

      ktdgBar.innerHTML = `
        <div class="doc-ktdg-left">${typeBtns}</div>
        <div class="doc-ktdg-right">${subBtns}</div>
      `;

      ktdgBar.querySelectorAll("[data-ktdg-type]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.docKtdgType = btn.dataset.ktdgType;
          renderDocuments();
        });
      });
      ktdgBar.querySelectorAll("[data-ktdg-sub]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.docKtdgSubject = btn.dataset.ktdgSub;
          renderDocuments();
        });
      });
    } else {
      ktdgBar.classList.add("hidden");
      ktdgBar.innerHTML = "";
    }
  }

  const q = state.docSearch.trim().toLowerCase();
  const filtered = baseInFolder.filter((d) => {
    if (inKtdg) {
      const p = parseKtdgCode(d.code);
      if (p.type !== state.docKtdgType || p.subject !== state.docKtdgSubject) return false;
    }
    if (q) {
      const hay = `${d.title} ${d.summary} ${d.uploaded_by_name} ${d.category} ${d.school_year} ${d.code || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const listEl = $("#docList");
  if (!filtered.length) {
    listEl.innerHTML = `
      <div class="empty-state-box">
        <h4 style="margin:0 0 6px;">Thư mục này chưa có tài liệu</h4>
        <p style="margin:0; color:var(--text-secondary); font-size:0.9rem;">Chọn thư mục khác bên cây thư mục hoặc đăng tài liệu mới.</p>
      </div>
    `;
    return;
  }

  // Kho học liệu is ALWAYS in edit-ready mode by default for Admin (all docs) & GV (own docs)!
  listEl.innerHTML = filtered
    .map((d) => {
      const canModify =
        isAdminUser() || (isTeacherUser() && d.uploaded_by === state.user.id);
      const docFiles = getDocFiles(d);
      const ktdgBadges =
        !inKtdg && isKtdgCategory(d.category) && d.code
          ? (() => {
              const p = parseKtdgCode(d.code);
              return `<span class="badge badge-code">${escapeHtml(p.type)}</span><span class="badge badge-code">${escapeHtml(p.subject)}</span>`;
            })()
          : "";
      return `
        <article class="doc-item">
          <div class="doc-main">
            <div class="doc-badges">
              <span class="badge badge-cat">${escapeHtml(d.category)}</span>
              ${ktdgBadges}
              <span class="badge badge-code">Năm học ${escapeHtml(d.school_year || state.realtime.current_school_year)}</span>
              ${docFiles.length > 1 ? `<span class="badge badge-files">${docFiles.length} tệp</span>` : ""}
            </div>
            <h4 class="doc-title" data-open-doc="${d.id}">${escapeHtml(d.title)}</h4>
            ${d.summary ? `<p class="doc-summary">${escapeHtml(d.summary)}</p>` : ""}
          </div>
          <div class="doc-actions">
            <a class="btn btn-primary btn-sm" href="/doc-viewer/${d.id}" target="_blank" rel="noopener">Xem tài liệu</a>
            ${
              canModify
                ? `<button type="button" class="tbl-icon-btn" data-edit-doc="${d.id}" title="Chỉnh sửa tài liệu" aria-label="Chỉnh sửa">${ICON_PENCIL}</button>
                   <button type="button" class="tbl-icon-btn danger" data-del-doc="${d.id}" title="Xóa tài liệu" aria-label="Xóa">${ICON_X}</button>`
                : ""
            }
          </div>
        </article>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-open-doc]").forEach((el) => {
    el.addEventListener("click", () => openDocDetail(Number(el.dataset.openDoc)));
  });

  listEl.querySelectorAll("[data-edit-doc]").forEach((btn) => {
    btn.addEventListener("click", () => openDocModal(Number(btn.dataset.editDoc)));
  });

  listEl.querySelectorAll("[data-del-doc]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Bạn có chắc muốn xóa tài liệu này?")) return;
      try {
        await apiFetch(`/api/documents/${btn.dataset.delDoc}`, { method: "DELETE" });
        showToast("Đã xóa tài liệu.", "success");
        await loadDocuments();
      } catch (e) {
        showToast(e.message, "error");
      }
    });
  });
}

function openDocDetail(docId) {
  const d = state.documents.find((x) => x.id === docId);
  if (!d) return;
  const docFiles = getDocFiles(d);

  $("#detailDocBadges").innerHTML = `
    <span class="badge badge-cat">${escapeHtml(d.category)}</span>
    <span class="badge badge-code">Năm học ${escapeHtml(d.school_year || state.realtime.current_school_year)}</span>
    ${docFiles.length > 1 ? `<span class="badge badge-files">${docFiles.length} tệp</span>` : ""}
  `;
  $("#detailDocTitle").textContent = d.title;
  $("#detailDocMeta").innerHTML = `
    <span>Năm học: <strong>${escapeHtml(d.school_year || state.realtime.current_school_year)}</strong></span>
    <span>Người đăng: <strong>${escapeHtml(d.uploaded_by_name)}</strong></span>
  `;

  const filesHtml = docFiles.length
    ? `<div class="doc-detail-files">${docFiles
        .map(
          (f, idx) => `
          <div class="doc-file-preview-row">
            <span class="doc-file-preview-name" title="${escapeHtml(f.name)}">${idx + 1}. ${escapeHtml(f.name)}</span>
            <div class="doc-file-preview-actions">
              <a class="btn-modal-cancel" style="padding:4px 12px; font-size:0.8rem; text-decoration:none;" href="/doc-viewer/${d.id}?file=${idx}" target="_blank" rel="noopener">Xem</a>
            </div>
          </div>`
        )
        .join("")}</div>`
    : "";

  const textBody = d.content || d.summary || "";
  $("#detailDocContent").innerHTML = `${filesHtml}${
    textBody
      ? `<div style="white-space:pre-wrap;">${escapeHtml(textBody)}</div>`
      : docFiles.length
      ? ""
      : `<div style="color:var(--text-muted);">(Tài liệu này chưa có nội dung mô tả.)</div>`
  }`;

  openModal("docDetailModal");
}

/* -------------------- Render: Admin Tables -------------------- */
function openEditUserModal(userId) {
  const u = state.adminUsers.find((x) => x.id === userId);
  if (!u) return;
  $("#editUserForm").reset();
  $("#editUserError").classList.add("hidden");
  $("#editUserId").value = u.id;
  $("#editUserUsername").value = u.username || "";
  $("#editUserFullName").value = u.full_name || "";
  $("#editUserTitle").value = u.title || "";
  $("#editUserPassword").value = "";
  openModal("editUserModal");
}

function renderAdminPanel() {
  if (!state.user || state.user.role !== "admin") return;

  $("#adminMembersTbody").innerHTML = state.members
    .map((m) => {
      const av = m.avatar_url
        ? `<img class="table-avatar-mini" src="${m.avatar_url}" alt="" />`
        : `<span class="table-avatar-mini" style="background:${escapeHtml(m.avatar_color || "#0b2c54")}">${escapeHtml(getInitials(m.full_name))}</span>`;
      return `
        <tr>
          <td>${av}<strong>${escapeHtml(m.full_name)}</strong></td>
          <td>${escapeHtml(m.position)}</td>
          <td>${escapeHtml(m.subject)}</td>
          <td>${escapeHtml(m.qualification || "-")}</td>
          <td>${escapeHtml(m.join_year || "-")}</td>
          <td>
            <div class="tbl-actions">
              <button type="button" class="tbl-icon-btn" data-admin-edit-member="${m.id}" title="Chỉnh sửa thông tin & ảnh" aria-label="Chỉnh sửa">${ICON_PENCIL}</button>
              <button type="button" class="tbl-icon-btn danger" data-del-member="${m.id}" title="Xóa giáo viên" aria-label="Xóa">${ICON_X}</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  $$("[data-admin-edit-member]").forEach((btn) => {
    btn.addEventListener("click", () => openMemberModal(Number(btn.dataset.adminEditMember)));
  });

  $$("[data-del-member]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Xóa giáo viên này khỏi danh sách tổ (và tài khoản liên kết)?")) return;
      try {
        await apiFetch(`/api/members/${btn.dataset.delMember}`, { method: "DELETE" });
        showToast("Đã xóa giáo viên khỏi tổ.", "success");
        await loadPublicData();
        await loadAdminData();
      } catch (e) {
        showToast(e.message, "error");
      }
    });
  });

  $("#adminUsersTbody").innerHTML = state.adminUsers
    .map(
      (u) => `
      <tr>
        <td><code style="font-weight:700; color:var(--navy-900);">${escapeHtml(u.username)}</code></td>
        <td><strong>${escapeHtml(u.full_name)}</strong></td>
        <td><span class="badge ${u.role === "admin" ? "badge-revision" : u.role === "guest" ? "badge-guest" : "badge-cat"}">${roleLabel(u.role)}</span></td>
        <td>${escapeHtml(u.title || "-")}</td>
        <td>
          <div class="tbl-actions">
            <button type="button" class="tbl-icon-btn" data-edit-user="${u.id}" title="Đổi tên đăng nhập / thông tin" aria-label="Chỉnh sửa">${ICON_PENCIL}</button>
            ${
              u.id === state.user.id
                ? ""
                : `<button type="button" class="tbl-icon-btn danger" data-del-user="${u.id}" title="Xóa tài khoản" aria-label="Xóa">${ICON_X}</button>`
            }
          </div>
        </td>
      </tr>
    `
    )
    .join("");

  $$("[data-edit-user]").forEach((btn) => {
    btn.addEventListener("click", () => openEditUserModal(Number(btn.dataset.editUser)));
  });

  $$("[data-del-user]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Xóa tài khoản người dùng này?")) return;
      try {
        await apiFetch(`/api/admin/users/${btn.dataset.delUser}`, { method: "DELETE" });
        showToast("Đã xóa tài khoản.", "success");
        await loadAdminData();
      } catch (e) {
        showToast(e.message, "error");
      }
    });
  });

  $("#adminLogsTbody").innerHTML = state.adminLogs
    .map(
      (l) => `
      <tr>
        <td style="white-space:nowrap;">${escapeHtml(l.created_at)}</td>
        <td><strong>${escapeHtml(l.user_name)}</strong></td>
        <td>${roleLabel(l.user_role)}</td>
        <td>${escapeHtml(l.action)}</td>
        <td>${escapeHtml(l.detail)}</td>
      </tr>
    `
    )
    .join("");
}

/* -------------------- Lightbox -------------------- */
function openLightbox(list, idx) {
  state.lightboxList = list;
  state.lightboxIdx = idx;
  updateLightboxView();
  $("#lightbox").classList.add("open");
  syncBodyModalLock();
}

function updateLightboxView() {
  const item = state.lightboxList[state.lightboxIdx];
  if (!item) return;
  $("#lightboxImg").src = item.image_url;
  $("#lightboxTitle").textContent = `${item.title} (${item.category} • Năm học ${item.school_year || state.realtime.current_school_year})`;
  $("#lightboxDesc").textContent = `${item.description || ""} ${item.event_date ? "• " + formatDateVN(item.event_date) : ""}`;
}

function closeLightbox() {
  $("#lightbox").classList.remove("open");
  syncBodyModalLock();
}

/* -------------------- Instant Cache + Data Loaders (Zero-Delay Hydration!) -------------------- */
function cacheAuthUser(user) {
  try {
    if (user) localStorage.setItem("hls_user", JSON.stringify(user));
    else localStorage.removeItem("hls_user");
  } catch {}
}

function hydrateCachedAuth() {
  if (!state.token) return false;
  try {
    const raw = localStorage.getItem("hls_user");
    if (!raw) return false;
    const u = JSON.parse(raw);
    if (u && u.username) {
      state.user = u;
      renderAuthUI();
      return true;
    }
  } catch {}
  return false;
}

function applyOverviewData(data) {
  if (!data) return;
  state.cloudMode = !!data.cloud_mode;
  state.settings = data.settings || {};
  state.activities = data.activities || [];
  state.docFolders = data.doc_folders || [];
  state.members = data.members || [];
  state.photos = data.photos || [];
  if (data.realtime) state.realtime = data.realtime;

  renderSettings();
  renderHeroSlider();
  renderHomeCategoryStrips();
  renderMembers();
  renderGallery();
  if (state.currentRoute === "quan-tri") renderAdminPanel();
}

function hydrateCachedOverview() {
  try {
    const raw = sessionStorage.getItem("hls_overview_v1");
    if (!raw) return false;
    const data = JSON.parse(raw);
    if (data && data.settings) {
      applyOverviewData(data);
      return true;
    }
  } catch {}
  return false;
}

async function loadPublicData() {
  const data = await apiFetch("/api/public/overview");
  try {
    sessionStorage.setItem("hls_overview_v1", JSON.stringify(data));
  } catch {}
  applyOverviewData(data);
}

/* -------------------- Interactive Circular Avatar Cropper (Drag + Zoom + Canvas Export) -------------------- */
function openAvatarCropper(file, targetKind) {
  const reader = new FileReader();
  reader.onload = () => {
    const imgEl = $("#cropSourceImg");
    imgEl.onload = () => {
      const circleDia = window.innerWidth <= 560 ? 192 : 224;
      const nw = imgEl.naturalWidth || 300;
      const nh = imgEl.naturalHeight || 300;
      const baseScale = Math.max(circleDia / nw, circleDia / nh);
      state.cropper = {
        target: targetKind,
        img: imgEl,
        circleDia,
        scale: baseScale,
        minScale: baseScale,
        x: 0,
        y: 0,
        dragging: false,
        startX: 0,
        startY: 0,
      };
      $("#cropZoomSlider").value = "1";
      updateCropperTransform();
      openModal("avatarCropModal");
    };
    imgEl.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function updateCropperTransform() {
  const c = state.cropper;
  if (!c.img) return;
  const circleRadius = 112;
  const halfW = (c.img.naturalWidth * c.scale) / 2;
  const halfH = (c.img.naturalHeight * c.scale) / 2;
  const maxX = Math.max(0, halfW - circleRadius);
  const maxY = Math.max(0, halfH - circleRadius);
  c.x = Math.max(-maxX, Math.min(maxX, c.x));
  c.y = Math.max(-maxY, Math.min(maxY, c.y));
  c.img.style.transform = `translate(calc(-50% + ${c.x}px), calc(-50% + ${c.y}px)) scale(${c.scale})`;
}

/* -------------------- Balanced Client-Side Image Compression (Sharp + Lightweight) -------------------- */
// Sweet-spot presets:
// - Activity photos: max 1920px Full HD, WebP 84% (JPEG 86% fallback) -> crisp on desktop/lightbox, ~75-85% smaller
// - Teacher avatars: 400x400px, WebP 88% (JPEG 88% fallback) -> Retina sharp, ~15-35 KB
function compressImageFile(file, { maxSide = 1920, quality = 0.84 } = {}) {
  return new Promise((resolve) => {
    if (!file || !file.type || !file.type.startsWith("image/") || file.type === "image/gif") {
      resolve(file);
      return;
    }
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const nw = img.naturalWidth || 0;
        const nh = img.naturalHeight || 0;
        if (!nw || !nh) {
          URL.revokeObjectURL(imgUrl);
          resolve(file);
          return;
        }
        const scale = Math.min(1, maxSide / Math.max(nw, nh));
        const tw = Math.max(1, Math.round(nw * scale));
        const th = Math.max(1, Math.round(nh * scale));

        const canvas = document.createElement("canvas");
        canvas.width = tw;
        canvas.height = th;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, tw, th);

        const tryEncode = (mime, ext, q, fallback) => {
          canvas.toBlob(
            (blob) => {
              if (!blob) {
                if (fallback) fallback();
                else {
                  URL.revokeObjectURL(imgUrl);
                  resolve(file);
                }
                return;
              }
              // Keep original ONLY if extension is standard, didn't need resizing, and compressed blob isn't smaller
              const origExt = (file.name || "").split(".").pop().toLowerCase();
              const isStdExt = ["jpg", "jpeg", "png", "webp"].includes(origExt);
              if (isStdExt && scale >= 1 && blob.size >= file.size) {
                URL.revokeObjectURL(imgUrl);
                resolve(file);
                return;
              }
              const base = (file.name || "photo").replace(/\.[^.]+$/, "");
              const outFile = new File([blob], `${base}.${ext}`, { type: blob.type || mime });
              URL.revokeObjectURL(imgUrl);
              resolve(outFile);
            },
            mime,
            q
          );
        };

        // Prefer WebP (smaller at same sharpness); fall back to JPEG 0.86 if browser doesn't encode WebP
        tryEncode("image/webp", "webp", quality, () =>
          tryEncode("image/jpeg", "jpg", Math.min(0.88, quality + 0.02), null)
        );
      } catch {
        URL.revokeObjectURL(imgUrl);
        resolve(file);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      resolve(file);
    };
    img.src = imgUrl;
  });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error("Không thể đọc dữ liệu tệp."));
    reader.readAsDataURL(blob);
  });
}

async function uploadDirectToSupabase(bucket, fileOrBlob, filenameOverride = null) {
  const fname = filenameOverride || (fileOrBlob && fileOrBlob.name) || "file.bin";
  const contentType = (fileOrBlob && fileOrBlob.type) || "application/octet-stream";

  // 1. Primary path: Direct signed PUT to Supabase Storage (supports up to 50MB files!)
  let directErr = null;
  try {
    const sign = await apiFetch("/api/storage/sign-upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, filename: fname }),
    });
    if (sign && sign.signedUrl) {
      const putRes = await fetch(sign.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: fileOrBlob,
      });
      if (putRes.ok) {
        return {
          publicUrl: sign.publicUrl,
          fileName: fname,
          fileSize: fileOrBlob.size || 0,
        };
      }
      const errTxt = await putRes.text().catch(() => "");
      directErr = new Error(`Supabase Storage (${putRes.status}): ${errTxt.slice(0, 120)}`);
    }
  } catch (e) {
    directErr = e;
  }

  // 2. Automatic bulletproof fallback via same-origin Vercel API for files <= 3.2 MB (bypasses strict school firewall/CORS!)
  if (fileOrBlob && (fileOrBlob.size || 0) <= 3.2 * 1024 * 1024) {
    const base64 = await blobToBase64(fileOrBlob);
    const up = await apiFetch("/api/storage/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ bucket, filename: fname, contentType, base64 }),
    });
    return {
      publicUrl: up.publicUrl,
      fileName: fname,
      fileSize: up.fileSize || fileOrBlob.size || 0,
    };
  }

  throw directErr || new Error("Tải tệp lên đám mây thất bại.");
}

function applyCroppedAvatar() {
  const c = state.cropper;
  if (!c.img || !c.target) return;
  const outSize = 640;
  const circleDia = c.circleDia || 224;
  const ratio = outSize / circleDia;
  const canvas = document.createElement("canvas");
  canvas.width = outSize;
  canvas.height = outSize;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outSize, outSize);

  const drawW = c.img.naturalWidth * c.scale * ratio;
  const drawH = c.img.naturalHeight * c.scale * ratio;
  const dx = outSize / 2 + c.x * ratio - drawW / 2;
  const dy = outSize / 2 + c.y * ratio - drawH / 2;
  ctx.drawImage(c.img, dx, dy, drawW, drawH);

  const finalize = (blob, ext) => {
    state.croppedBlobs[c.target] = blob;
    state.croppedBlobs[`${c.target}Ext`] = ext;
    const prevEl = c.target === "member" ? $("#memberAvatarPreview") : $("#profileAvatarPreview");
    if (prevEl) prevEl.innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Avatar" />`;
    const clearEl = c.target === "member" ? $("#memberClearAvatar") : $("#profileClearAvatar");
    if (clearEl) clearEl.value = "0";
    const delBtn = c.target === "member" ? $("#memberDeleteAvatarBtn") : $("#profileDeleteAvatarBtn");
    if (delBtn) delBtn.classList.remove("hidden");
    closeModal("avatarCropModal");
  };

  canvas.toBlob(
    (webpBlob) => {
      if (webpBlob && webpBlob.type === "image/webp") {
        finalize(webpBlob, "webp");
      } else {
        canvas.toBlob((jpgBlob) => finalize(jpgBlob, "jpg"), "image/jpeg", 0.93);
      }
    },
    "image/webp",
    0.93
  );
}

async function loadDocuments() {
  if (!state.user) return;
  try {
    const data = await apiFetch("/api/documents");
    state.documents = data.documents || [];
    renderDocuments();
  } catch (e) {
    if (e.status === 401) {
      state.user = null;
      state.token = null;
      localStorage.removeItem("hls_token");
      renderAuthUI();
    }
  }
}

async function loadAdminData() {
  if (!state.user || state.user.role !== "admin") return;
  try {
    const data = await apiFetch("/api/admin/users");
    state.adminUsers = data.users || [];
    state.adminLogs = data.logs || [];
    renderAdminPanel();
  } catch (e) {
    console.error(e);
  }
}

async function checkSession() {
  if (!state.token) {
    state.user = null;
    cacheAuthUser(null);
    renderAuthUI();
    return;
  }
  try {
    const res = await apiFetch("/api/auth/me");
    state.user = res.user || null;
  } catch {
    state.user = null;
  }
  cacheAuthUser(state.user);
  if (!state.user) {
    state.token = null;
    localStorage.removeItem("hls_token");
  }
  renderAuthUI();
  if (state.user) {
    // Load documents & admin data in parallel without blocking initial paint!
    const bgTasks = [loadDocuments()];
    if (state.user.role === "admin") {
      bgTasks.push(loadAdminData());
    }
    await Promise.all(bgTasks);
  }
}

/* -------------------- Event Bindings -------------------- */
function bindEvents() {
  window.addEventListener("wheel", guardModalWheel, { passive: false });
  window.addEventListener("touchmove", (e) => {
    if (_isBodyScrollLocked && !e.target.closest(".modal-body")) {
      e.preventDefault();
    }
  }, { passive: false });

  window.addEventListener("scroll", () => {
    $("#siteHeader").classList.toggle("scrolled", window.scrollY > 10);
  });

  window.addEventListener("resize", () => {
    if (state.currentRoute === "trang-chu") recalcAllStripShifts();
  });

  window.addEventListener("hashchange", () => {
    const target = window.location.hash.replace(/^#\/?/, "") || "trang-chu";
    navigateTo(target, false);
  });

  document.addEventListener("click", (e) => {
    const routeEl = e.target.closest("[data-route]");
    if (routeEl) {
      e.preventDefault();
      navigateTo(routeEl.dataset.route);
    }
    // Close account dropdown when clicking outside
    if (!e.target.closest("#avatarMenuWrap")) {
      $("#accountDropdown").classList.remove("open");
    }
    // Close mobile nav drawer when tapping outside
    if (!e.target.closest("#navLinks") && !e.target.closest("#mobileMenuBtn")) {
      $("#navLinks").classList.remove("mobile-open");
    }
  });

  $("#mobileMenuBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#accountDropdown").classList.remove("open");
    $("#navLinks").classList.toggle("mobile-open");
  });

  // Avatar Dropdown toggle
  $("#avatarTriggerBtn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("#navLinks").classList.remove("mobile-open");
    $("#accountDropdown").classList.toggle("open");
  });

  // Touch swipe helper for Hero Slider & Photo Lightbox on mobile
  function attachHorizontalSwipe(el, onSwipeLeft, onSwipeRight) {
    if (!el) return;
    let sx = 0;
    let sy = 0;
    let tracking = false;
    el.addEventListener(
      "touchstart",
      (e) => {
        if (!e.touches || e.touches.length !== 1) return;
        sx = e.touches[0].clientX;
        sy = e.touches[0].clientY;
        tracking = true;
      },
      { passive: true }
    );
    el.addEventListener(
      "touchend",
      (e) => {
        if (!tracking || !e.changedTouches || !e.changedTouches.length) return;
        tracking = false;
        const dx = e.changedTouches[0].clientX - sx;
        const dy = e.changedTouches[0].clientY - sy;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          if (dx < 0) onSwipeLeft();
          else onSwipeRight();
        }
      },
      { passive: true }
    );
  }

  attachHorizontalSwipe(
    $("#heroSlider"),
    () => $("#heroNextBtn")?.click(),
    () => $("#heroPrevBtn")?.click()
  );
  attachHorizontalSwipe(
    $("#lightbox"),
    () => {
      if (state.lightboxList.length > 1) $("#lightboxNext")?.click();
    },
    () => {
      if (state.lightboxList.length > 1) $("#lightboxPrev")?.click();
    }
  );
  $("#ddProfileBtn").addEventListener("click", openProfileModal);
  $("#ddPasswordBtn").addEventListener("click", () => {
    $("#passwordForm").reset();
    $("#passwordError").classList.add("hidden");
    $("#accountDropdown").classList.remove("open");
    openModal("passwordModal");
  });
  $("#ddAdminBtn").addEventListener("click", () => navigateTo("quan-tri"));
  $("#ddStorageBtn").addEventListener("click", openStorageStatsModal);
  $("#refreshStorageStatsBtn").addEventListener("click", loadStorageStats);

  // Hero Slider Photo Picker events
  $("#openHeroSliderEditorBtn").addEventListener("click", openHeroSliderEditorModal);
  $("#heroSliderOpenActEditorBtn").addEventListener("click", () => {
    closeModal("heroSliderEditorModal");
    openActivityEditor();
  });
  $("#heroSliderResetBtn").addEventListener("click", async () => {
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hero_photo_ids: "" }),
      });
      state.settings = res.settings;
      renderHeroSlider();
      closeModal("heroSliderEditorModal");
      showToast("Đã đặt lại ảnh nổi bật đầu trang theo mặc định!", "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  });
  $("#heroSliderSaveBtn").addEventListener("click", async () => {
    if (!state.heroPickIds.length) {
      showToast("Vui lòng chọn ít nhất 1 ảnh (hoặc bấm Mặc định tự động).", "error");
      return;
    }
    const btn = $("#heroSliderSaveBtn");
    btn.disabled = true;
    modalProgress.start("heroSliderEditorModal");
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ hero_photo_ids: JSON.stringify(state.heroPickIds) }),
      });
      state.settings = res.settings;
      renderHeroSlider();
      modalProgress.done("heroSliderEditorModal");
      closeModal("heroSliderEditorModal");
      showToast(`Đã lưu ${state.heroPickIds.length} ảnh nổi bật ở đầu Trang chủ!`, "success");
    } catch (err) {
      modalProgress.fail("heroSliderEditorModal");
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });

  // Delete Avatar buttons (Member modal + Personal Profile modal)
  $("#memberDeleteAvatarBtn").addEventListener("click", () => {
    $("#memberClearAvatar").value = "1";
    state.croppedBlobs.member = null;
    $("#memberAvatarInput").value = "";
    const prev = $("#memberAvatarPreview");
    prev.style.background = "#0b2c54";
    prev.textContent = getInitials($("#memberFullName").value || "GV");
    $("#memberDeleteAvatarBtn").classList.add("hidden");
  });
  $("#profileDeleteAvatarBtn").addEventListener("click", () => {
    $("#profileClearAvatar").value = "1";
    state.croppedBlobs.profile = null;
    $("#profileAvatarInput").value = "";
    const prev = $("#profileAvatarPreview");
    prev.style.background = "#0b2c54";
    prev.textContent = getInitials($("#profileFullName").value || "GV");
    $("#profileDeleteAvatarBtn").classList.add("hidden");
  });

  // Pencil <-> Eye Edit Mode Toggle (Default is always Display Mode)
  $("#editModeToggleBtn").addEventListener("click", () => {
    state.editMode = !state.editMode;
    renderAuthUI();
    renderHomeCategoryStrips();
    renderMembers();
    renderGallery();
    if (state.user) renderDocuments();
    showToast(
      state.editMode
        ? "Đã bật chế độ chỉnh sửa."
        : "Đã quay lại giao diện hiển thị."
    );
  });

  // Homepage Editor modal triggers & save
  $("#openHomeEditorBtn").addEventListener("click", openHomeEditorModal);
  $("#openHomeAboutEditorBtn").addEventListener("click", openHomeEditorModal);
  $("#homeOpenActivityEditorBtn").addEventListener("click", openHomeActivitiesModal);
  $("#homeActOpenFullEditorBtn")?.addEventListener("click", () => {
    closeModal("homeActivitiesModal");
    openActivityEditor();
  });
  $("#saveHomeActOrderBtn")?.addEventListener("click", async () => {
    const btn = $("#saveHomeActOrderBtn");
    btn.disabled = true;
    modalProgress.start("homeActivitiesModal");
    try {
      const cfg = JSON.stringify(_homeActDraft);
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ home_activities_config: cfg }),
      });
      state.settings = res.settings;
      renderHomeCategoryStrips();
      modalProgress.done("homeActivitiesModal");
      closeModal("homeActivitiesModal");
      showToast("Đã lưu thứ tự & ẩn/hiện hoạt động trên Trang chủ!", "success");
    } catch (err) {
      modalProgress.fail("homeActivitiesModal");
      showToast(err.message, "error");
    } finally {
      btn.disabled = false;
    }
  });
  $("#homeEditorForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    modalProgress.start("homeEditorModal");
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      state.settings = res.settings;
      renderSettings();
      modalProgress.done("homeEditorModal");
      closeModal("homeEditorModal");
      showToast("Đã lưu nội dung Trang chủ!", "success");
    } catch (err) {
      modalProgress.fail("homeEditorModal");
      showToast(err.message, "error");
    }
  });

  // Slider arrows
  $("#sliderPrev").addEventListener("click", (e) => {
    e.stopPropagation();
    goToSlide(state.slideIdx - 1);
  });
  $("#sliderNext").addEventListener("click", (e) => {
    e.stopPropagation();
    goToSlide(state.slideIdx + 1);
  });

  // Document category segmented buttons inside modal
  $$("#docCategorySegs .seg-opt").forEach((btn) => {
    btn.addEventListener("click", () => setDocCategorySeg(btn.dataset.docCatOpt));
  });

  // Modals
  $("#openLoginBtn").addEventListener("click", () => {
    const pwd = $("#loginPassword");
    if (pwd) pwd.type = "password";
    openModal("loginModal");
  });
  $("#loginPwdToggleBtn")?.addEventListener("click", () => {
    const pwd = $("#loginPassword");
    if (!pwd) return;
    pwd.type = pwd.type === "password" ? "text" : "password";
  });
  $("#adminOpenAddMemberBtn").addEventListener("click", () => openMemberModal(null));
  $("#openActivityEditorBtn").addEventListener("click", () => openActivityEditor());
  $("#openUploadDocBtn").addEventListener("click", () => openDocModal(null));
  $("#openFolderManagerBtn").addEventListener("click", openFolderManagerModal);

  $("#addFolderForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("#newFolderNameInput").value.trim();
    if (!name) return;
    try {
      await apiFetch("/api/doc-folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      $("#newFolderNameInput").value = "";
      showToast(`Đã thêm thư mục: ${name}`, "success");
      await loadPublicData();
      await loadDocuments();
      renderFolderManagerList();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Circular Avatar Cropper interactions (pointer drag + zoom slider)
  const cropVp = $("#cropViewport");
  cropVp.addEventListener("pointerdown", (e) => {
    if (!state.cropper.img) return;
    state.cropper.dragging = true;
    state.cropper.startX = e.clientX - state.cropper.x;
    state.cropper.startY = e.clientY - state.cropper.y;
    cropVp.setPointerCapture(e.pointerId);
  });
  cropVp.addEventListener("pointermove", (e) => {
    if (!state.cropper.dragging) return;
    state.cropper.x = e.clientX - state.cropper.startX;
    state.cropper.y = e.clientY - state.cropper.startY;
    updateCropperTransform();
  });
  cropVp.addEventListener("pointerup", () => {
    state.cropper.dragging = false;
  });
  $("#cropZoomSlider").addEventListener("input", (e) => {
    const mult = parseFloat(e.target.value) || 1;
    state.cropper.scale = state.cropper.minScale * mult;
    updateCropperTransform();
  });
  $("#cropResetBtn").addEventListener("click", () => {
    state.cropper.scale = state.cropper.minScale;
    state.cropper.x = 0;
    state.cropper.y = 0;
    $("#cropZoomSlider").value = "1";
    updateCropperTransform();
  });
  $("#cropApplyBtn").addEventListener("click", applyCroppedAvatar);

  // Modals: ONLY close via X / Hủy / Đóng buttons (do NOT close when clicking empty backdrop!)
  $$("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
  });

  // Tab 2: Admin edits Giới thiệu tổ intro description
  $("#openAboutIntroEditorBtn").addEventListener("click", () => {
    $("#aboutIntroTextarea").value = state.settings.about_page_intro || state.settings.intro || "";
    openModal("aboutIntroModal");
  });
  $("#aboutIntroForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("#aboutIntroTextarea").value.trim();
    modalProgress.start("aboutIntroModal");
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ about_page_intro: text }),
      });
      state.settings = res.settings;
      renderSettings();
      modalProgress.done("aboutIntroModal");
      closeModal("aboutIntroModal");
      showToast("Đã cập nhật mô tả Giới thiệu tổ!", "success");
    } catch (err) {
      modalProgress.fail("aboutIntroModal");
      showToast(err.message, "error");
    }
  });

  // Live avatar preview for New Teacher picker inside Activity Editor
  $("#edNewTeacher").addEventListener("change", (e) => {
    renderAvatarIntoEl($("#edNewTeacherAvatar"), e.target.value);
  });

  // Unified Activity Editor tabs & selectors
  $$("#activityEditorTabs .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const t = btn.dataset.edTab;
      $$("#activityEditorTabs .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      $("#edPaneContent").classList.toggle("hidden", t !== "content");
      $("#edPaneManage").classList.toggle("hidden", t !== "manage");
      $("#edSaveAllBtn").classList.toggle("hidden", t !== "content");
    });
  });
  $("#edActivitySelect").addEventListener("change", () => {
    state.edDeleteIds = new Set();
    renderEditorPhotosList();
  });
  $("#edYearSelect").addEventListener("change", () => {
    state.edDeleteIds = new Set();
    renderEditorPhotosList();
  });

  // Shared reliable uploader for queued files inside Unified Activity Editor
  async function uploadQueuedActivityPhotos() {
    const filesInput = $("#edNewFiles");
    if (!filesInput.files || !filesInput.files.length) return 0;

    const cat = $("#edActivitySelect").value;
    const act = state.activities.find((a) => a.name === cat);
    const isLesson = act && act.layout_type === "lesson_group";
    const teacherGroup = isLesson ? $("#edNewTeacher").value.trim() : "";

    const rawFiles = Array.from(filesInput.files);
    modalProgress.set("activityEditorModal", 20);
    const compressed = await Promise.all(
      rawFiles.map((f) => compressImageFile(f, { maxSide: 1920, quality: 0.84 }))
    );
    modalProgress.set("activityEditorModal", 45);

    let res;
    if (state.cloudMode) {
      let doneCnt = 0;
      const uploadedItems = await Promise.all(
        compressed.map(async (f) => {
          const up = await uploadDirectToSupabase("photos", f, f.name);
          doneCnt += 1;
          modalProgress.set("activityEditorModal", 45 + Math.round((doneCnt / compressed.length) * 38));
          return { image_url: up.publicUrl, file_name: up.fileName };
        })
      );
      res = await apiFetch("/api/photos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category: cat,
          school_year: $("#edYearSelect").value,
          title: $("#edNewTitle").value.trim(),
          description: $("#edNewDesc").value.trim(),
          event_date: $("#edNewDate").value,
          teacher_group: teacherGroup,
          items: uploadedItems,
        }),
      });
    } else {
      const fd = new FormData();
      fd.append("category", cat);
      fd.append("school_year", $("#edYearSelect").value);
      fd.append("title", $("#edNewTitle").value.trim());
      fd.append("description", $("#edNewDesc").value.trim());
      fd.append("event_date", $("#edNewDate").value);
      fd.append("teacher_group", teacherGroup);
      for (const f of compressed) {
        fd.append("file", f, f.name);
      }
      res = await apiFetch("/api/photos", { method: "POST", body: fd });
    }

    filesInput.value = "";
    $("#edNewTitle").value = "";
    $("#edNewDesc").value = "";
    return res.count || compressed.length;
  }

  // Upload new photos button inside Unified Activity Editor
  $("#edUploadNewBtn").addEventListener("click", async () => {
    const filesInput = $("#edNewFiles");
    const errEl = $("#edUploadError");
    if (errEl) errEl.classList.add("hidden");
    if (!filesInput.files || !filesInput.files.length) {
      showToast("Vui lòng chọn ít nhất 1 tệp hình ảnh.", "error");
      return;
    }
    const uploadBtn = $("#edUploadNewBtn");
    const origLabel = uploadBtn.textContent;
    uploadBtn.disabled = true;
    uploadBtn.textContent = "Đang nén & tải ảnh...";
    modalProgress.start("activityEditorModal", 12);
    try {
      const count = await uploadQueuedActivityPhotos();
      modalProgress.set("activityEditorModal", 90);
      await loadPublicData();
      renderEditorPhotosList();
      modalProgress.done("activityEditorModal");
      showToast(`Đã tải lên ${count} ảnh vào hoạt động!`, "success");
    } catch (err) {
      modalProgress.fail("activityEditorModal");
      if (errEl) {
        errEl.textContent = `Lỗi tải ảnh: ${err.message}`;
        errEl.classList.remove("hidden");
      }
      showToast(err.message, "error");
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = origLabel;
    }
  });

  // Save ALL photo text/delete edits (AND auto-upload any queued #edNewFiles!) — Dirty-only fast parallel save!
  $("#edSaveAllBtn").addEventListener("click", async () => {
    const errEl = $("#edUploadError");
    if (errEl) errEl.classList.add("hidden");
    const saveBtn = $("#edSaveAllBtn");
    const origText = saveBtn.textContent;
    saveBtn.disabled = true;
    saveBtn.textContent = "Đang lưu...";
    modalProgress.start("activityEditorModal", 15);

    try {
      // 1. If user picked new photos in the upload box and clicked "Lưu tất cả thay đổi" directly, upload them too!
      let uploadedCount = 0;
      const filesInput = $("#edNewFiles");
      if (filesInput && filesInput.files && filesInput.files.length) {
        saveBtn.textContent = "Đang tải ảnh mới...";
        uploadedCount = await uploadQueuedActivityPhotos();
      }

      // 2. Collect ONLY modified photos (dirty check against state.photos -> 10x faster saves!)
      const yr = $("#edYearSelect").value;
      const byId = new Map(state.photos.map((p) => [Number(p.id), p]));
      const updates = [];

      // Case A: Grouped teacher cards (lesson_group — shared teacher, title, date + individual description!)
      const lessonGroups = $$("#edPhotosList [data-ed-lesson-group]");
      if (lessonGroups.length) {
        lessonGroups.forEach((grp) => {
          const sharedTeacher = grp.querySelector(".ed-lg-teacher")?.value.trim() || "";
          const sharedTitle = grp.querySelector(".ed-lg-title")?.value.trim() || "";
          const sharedDate = grp.querySelector(".ed-lg-date")?.value || "";
          grp.querySelectorAll("[data-ed-photo-id]").forEach((row) => {
            const id = Number(row.dataset.edPhotoId);
            if (state.edDeleteIds.has(id)) return;
            const desc = row.querySelector(".ed-p-desc")?.value.trim() || "";
            const orig = byId.get(id);
            const changed =
              !orig ||
              (orig.title || "") !== sharedTitle ||
              (orig.event_date || "") !== sharedDate ||
              (orig.description || "") !== desc ||
              (orig.teacher_group || "") !== sharedTeacher ||
              (orig.school_year || "") !== yr;
            if (changed) {
              updates.push({
                id,
                title: sharedTitle || (orig ? orig.title : ""),
                event_date: sharedDate,
                description: desc,
                school_year: yr,
                teacher_group: sharedTeacher,
              });
            }
          });
        });
      } else {
        // Case B: Regular zigzag rows (all photos in this activity-year share the single #edSharedActivityDate!)
        const sharedDateEl = $("#edSharedActivityDate");
        const sharedDate = sharedDateEl ? sharedDateEl.value : "";
        $$("#edPhotosList [data-ed-photo-id]").forEach((row) => {
          const id = Number(row.dataset.edPhotoId);
          if (state.edDeleteIds.has(id)) return;
          const title = row.querySelector(".ed-p-title")?.value.trim() || "";
          const desc = row.querySelector(".ed-p-desc")?.value.trim() || "";
          const orig = byId.get(id);
          const evDate = sharedDateEl ? sharedDate : (orig ? orig.event_date || "" : "");
          const changed =
            !orig ||
            (orig.title || "") !== title ||
            (orig.event_date || "") !== evDate ||
            (orig.description || "") !== desc ||
            (orig.school_year || "") !== yr;
          if (changed) {
            updates.push({
              id,
              title: title || (orig ? orig.title : ""),
              event_date: evDate,
              description: desc,
              school_year: yr,
            });
          }
        });
      }

      const deleteIds = Array.from(state.edDeleteIds);
      if (updates.length || deleteIds.length) {
        saveBtn.textContent = "Đang lưu thay đổi...";
        modalProgress.set("activityEditorModal", 70);
        await apiFetch("/api/photos/batch", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ updates, delete_ids: deleteIds }),
        });
      }

      if (uploadedCount || updates.length || deleteIds.length) {
        modalProgress.set("activityEditorModal", 90);
        await loadPublicData();
      }
      modalProgress.done("activityEditorModal");
      closeModal("activityEditorModal");
      showToast(
        uploadedCount
          ? `Đã tải lên ${uploadedCount} ảnh và lưu toàn bộ thay đổi!`
          : "Đã lưu toàn bộ chỉnh sửa hoạt động!",
        "success"
      );
    } catch (err) {
      modalProgress.fail("activityEditorModal");
      if (errEl) {
        errEl.textContent = `Lỗi lưu thay đổi: ${err.message}`;
        errEl.classList.remove("hidden");
      }
      showToast(err.message, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = origText;
    }
  });

  // Admin: Create new activity inside Unified Editor
  $("#createActivityForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      name: $("#newActName").value.trim(),
      layout_type: $("#newActLayout").value,
      description: $("#newActDesc").value.trim(),
    };
    modalProgress.start("activityEditorModal");
    try {
      await apiFetch("/api/activities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      e.target.reset();
      await loadPublicData();
      modalProgress.done("activityEditorModal");
      showToast(`Đã tạo hoạt động mới: ${payload.name}`, "success");
      openActivityEditor(payload.name);
    } catch (err) {
      modalProgress.fail("activityEditorModal");
      showToast(err.message, "error");
    }
  });

  // Avatar inputs launch the Interactive Circular Cropper!
  $("#memberAvatarInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    openAvatarCropper(file, "member");
  });

  $("#profileAvatarInput").addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    openAvatarCropper(file, "profile");
  });

  // Self-service Profile Save (with top progress bar + cached auth sync!)
  $("#profileForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#profileError");
    errEl.classList.add("hidden");
    modalProgress.start("profileModal");
    try {
      let res;
      if (state.cloudMode) {
        const payload = {
          full_name: $("#profileFullName").value.trim(),
          subject: $("#profileSubject").value.trim(),
          qualification: $("#profileQualification").value.trim(),
          join_year: ($("#profileJoinYear")?.value || "").trim(),
          email: $("#profileEmail").value.trim(),
          bio: $("#profileBio").value.trim(),
          clear_avatar: $("#profileClearAvatar").value === "1",
        };
        const rawAvatar = state.croppedBlobs.profile || ($("#profileAvatarInput").files && $("#profileAvatarInput").files[0]);
        if (rawAvatar) {
          const ext = state.croppedBlobs.profile ? (state.croppedBlobs.profileExt || "webp") : null;
          const up = await uploadDirectToSupabase("avatars", rawAvatar, ext ? `avatar_cropped.${ext}` : rawAvatar.name);
          payload.avatar_url = up.publicUrl;
        }
        res = await apiFetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const fd = new FormData(e.target);
        if (state.croppedBlobs.profile) {
          const ext = state.croppedBlobs.profileExt || "webp";
          fd.set("avatar", state.croppedBlobs.profile, `avatar_cropped.${ext}`);
        }
        res = await apiFetch("/api/profile", { method: "POST", body: fd });
      }
      state.user = res.user;
      cacheAuthUser(state.user);
      state.croppedBlobs.profile = null;
      await loadPublicData();
      renderAuthUI();
      modalProgress.done("profileModal");
      closeModal("profileModal");
      showToast("Đã cập nhật hồ sơ cá nhân!", "success");
    } catch (err) {
      modalProgress.fail("profileModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Self-service Change Password
  $("#passwordForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#passwordError");
    errEl.classList.add("hidden");
    const cur = $("#pwdCurrent").value;
    const nw = $("#pwdNew").value;
    const cf = $("#pwdConfirm").value;
    if (nw !== cf) {
      errEl.textContent = "Mật khẩu xác nhận không khớp.";
      errEl.classList.remove("hidden");
      return;
    }
    modalProgress.start("passwordModal");
    try {
      await apiFetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: cur, new_password: nw }),
      });
      modalProgress.done("passwordModal");
      closeModal("passwordModal");
      showToast("Đã đổi mật khẩu thành công!", "success");
    } catch (err) {
      modalProgress.fail("passwordModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Save Member (Admin — with top progress bar & parallel refresh!)
  $("#memberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#memberFormError");
    errEl.classList.add("hidden");
    const memberId = $("#memberIdInput").value;
    const endpoint = memberId ? `/api/members/${memberId}` : "/api/members";
    modalProgress.start("memberModal");
    try {
      let res;
      if (state.cloudMode) {
        const payload = {
          full_name: $("#memberFullName").value.trim(),
          position: $("#memberPosition").value,
          subject: $("#memberSubject").value.trim(),
          qualification: $("#memberQualification").value.trim(),
          join_year: ($("#memberJoinYear")?.value || "").trim(),
          bio: $("#memberBio").value.trim(),
          clear_avatar: $("#memberClearAvatar").value === "1",
        };
        const rawAvatar = state.croppedBlobs.member || ($("#memberAvatarInput").files && $("#memberAvatarInput").files[0]);
        if (rawAvatar) {
          const ext = state.croppedBlobs.member ? (state.croppedBlobs.memberExt || "webp") : null;
          const up = await uploadDirectToSupabase("avatars", rawAvatar, ext ? `avatar_cropped.${ext}` : rawAvatar.name);
          payload.avatar_url = up.publicUrl;
        }
        res = await apiFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const fd = new FormData(e.target);
        if (state.croppedBlobs.member) {
          const ext = state.croppedBlobs.memberExt || "webp";
          fd.set("avatar", state.croppedBlobs.member, `avatar_cropped.${ext}`);
        }
        res = await apiFetch(endpoint, { method: "POST", body: fd });
      }
      state.croppedBlobs.member = null;
      await Promise.all([loadPublicData(), loadAdminData()]);
      modalProgress.done("memberModal");
      closeModal("memberModal");
      if (!memberId && res.created_account) {
        showToast(
          `Đã thêm GV! Tài khoản tự tạo: ${res.created_account.username} / ${res.created_account.password}`,
          "success"
        );
      } else {
        showToast("Đã cập nhật thông tin & ảnh giáo viên!", "success");
      }
    } catch (err) {
      modalProgress.fail("memberModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Admin: Edit User Account
  $("#editUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#editUserError");
    errEl.classList.add("hidden");
    const uid = $("#editUserId").value;
    const payload = {
      username: $("#editUserUsername").value.trim(),
      full_name: $("#editUserFullName").value.trim(),
      title: $("#editUserTitle").value.trim(),
      password: $("#editUserPassword").value,
    };
    modalProgress.start("editUserModal");
    try {
      await apiFetch(`/api/admin/users/${uid}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      await loadAdminData();
      modalProgress.done("editUserModal");
      closeModal("editUserModal");
      showToast("Đã cập nhật tài khoản thành công!", "success");
    } catch (err) {
      modalProgress.fail("editUserModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Local-only login test helpers (hidden automatically when deployed online!)
  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  const demoBox = $("#demoAccountsBox");
  if (isLocalHost && demoBox) {
    $("#loginUsername").placeholder = "VD: thiluong, thinga, viethoang, admin...";
    $("#loginPassword").placeholder = "Nhập mật khẩu...";
    demoBox.innerHTML = `
      <div class="demo-accounts-title">Điền nhanh tài khoản dùng thử</div>
      <div class="demo-btn-row">
        <button type="button" class="demo-role-btn" data-demo-user="admin" data-demo-pass="admin123">
          <strong>Admin (Kỹ thuật)</strong>
          <span>admin / admin123</span>
        </button>
        <button type="button" class="demo-role-btn" data-demo-user="thiluong" data-demo-pass="12345">
          <strong>Giáo viên tổ</strong>
          <span>thiluong / 12345</span>
        </button>
        <button type="button" class="demo-role-btn" data-demo-user="khach" data-demo-pass="khach123">
          <strong>Khách</strong>
          <span>khach / khach123</span>
        </button>
      </div>
    `;
    demoBox.classList.remove("hidden");
    demoBox.querySelectorAll(".demo-role-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        $("#loginUsername").value = btn.dataset.demoUser;
        $("#loginPassword").value = btn.dataset.demoPass;
        $("#loginError").classList.add("hidden");
      });
    });
  }

  // Login submit (Item 3: STAY ON CURRENT PAGE after login + cache user for 0ms reload hydration!)
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#loginError");
    errEl.classList.add("hidden");
    const username = $("#loginUsername").value.trim();
    const password = $("#loginPassword").value;
    modalProgress.start("loginModal");
    try {
      const data = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      state.token = data.token;
      state.user = data.user;
      state.editMode = false;
      localStorage.setItem("hls_token", data.token);
      cacheAuthUser(data.user);
      modalProgress.done("loginModal");
      closeModal("loginModal");
      $("#loginForm").reset();
      renderAuthUI();
      renderHomeCategoryStrips();
      renderGallery();
      // Load private documents & admin data in background without forcing redirect!
      loadDocuments();
      if (data.user.role === "admin" && state.currentRoute === "quan-tri") {
        loadAdminData();
      }
      showToast(`Đăng nhập thành công (${roleLabel(data.user.role)})`, "success");
    } catch (err) {
      modalProgress.fail("loginModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    }
  });

  // Logout
  $("#logoutBtn").addEventListener("click", async () => {
    try {
      await apiFetch("/api/auth/logout", { method: "POST" });
    } catch {}
    state.user = null;
    state.token = null;
    state.editMode = false;
    state.documents = [];
    localStorage.removeItem("hls_token");
    cacheAuthUser(null);
    $("#accountDropdown").classList.remove("open");
    renderAuthUI();
    renderHomeCategoryStrips();
    renderGallery();
    showToast("Đã đăng xuất khỏi hệ thống.");
  });

  $$("#docKtdgTypeSegs .seg-opt").forEach((btn) => {
    btn.addEventListener("click", () => setDocKtdgType(btn.dataset.ktdgTypeOpt));
  });
  $$("#docKtdgSubjectSegs .seg-opt").forEach((btn) => {
    btn.addEventListener("click", () => setDocKtdgSubject(btn.dataset.ktdgSubOpt));
  });

  // Queue multiple files for document upload / edit
  $("#docFileInput")?.addEventListener("change", (e) => {
    const picked = Array.from(e.target.files || []);
    if (!picked.length) return;
    if (!Array.isArray(state.docEditNewFiles)) state.docEditNewFiles = [];
    picked.forEach((f) => state.docEditNewFiles.push(f));
    e.target.value = "";
    renderDocModalFileList(Number($("#docIdInput").value) || null);
  });

  // Upload or Edit document (supports multiple files + top progress bar!)
  $("#uploadDocForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("#uploadDocError");
    errEl.classList.add("hidden");
    const docId = $("#docIdInput").value;
    const endpoint = docId ? `/api/documents/${docId}` : "/api/documents";
    const submitBtn = $("#docSubmitBtn");
    const origBtnText = submitBtn.textContent;
    submitBtn.disabled = true;
    submitBtn.textContent = "Đang lưu...";
    modalProgress.start("uploadDocModal", 15);
    try {
      const existingFiles = Array.isArray(state.docEditExistingFiles) ? state.docEditExistingFiles : [];
      const newFiles = Array.isArray(state.docEditNewFiles) ? state.docEditNewFiles : [];

      if (state.cloudMode) {
        const uploadedNew = [];
        if (newFiles.length) {
          for (let i = 0; i < newFiles.length; i++) {
            const f = newFiles[i];
            submitBtn.textContent = `Đang tải tệp ${i + 1}/${newFiles.length}...`;
            const pct = 20 + Math.round(((i + 0.5) / newFiles.length) * 60);
            modalProgress.set("uploadDocModal", pct);
            const up = await uploadDirectToSupabase("docs", f, f.name);
            uploadedNew.push({ name: up.fileName, url: up.publicUrl, size: up.fileSize });
          }
          modalProgress.set("uploadDocModal", 84);
        }
        const finalFiles = [...existingFiles, ...uploadedNew];
        const catVal = $("#docCategoryInput").value;
        const codeVal = isKtdgCategory(catVal)
          ? `${$("#docKtdgTypeInput").value}|${$("#docKtdgSubjectInput").value}`
          : "";
        const payload = {
          code: codeVal,
          category: catVal,
          title: $("#docTitleInput").value.trim(),
          school_year: $("#docYearInput").value,
          summary: $("#docSummaryInput").value.trim(),
          content: $("#docContentInput").value.trim(),
          files: finalFiles,
        };
        await apiFetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      } else {
        const catVal = $("#docCategoryInput").value;
        const codeVal = isKtdgCategory(catVal)
          ? `${$("#docKtdgTypeInput").value}|${$("#docKtdgSubjectInput").value}`
          : "";
        const fd = new FormData();
        fd.append("code", codeVal);
        fd.append("category", catVal);
        fd.append("title", $("#docTitleInput").value.trim());
        fd.append("school_year", $("#docYearInput").value);
        fd.append("summary", $("#docSummaryInput").value.trim());
        fd.append("content", $("#docContentInput").value.trim());
        fd.append("existing_files", JSON.stringify(existingFiles));
        newFiles.forEach((f) => fd.append("files", f, f.name));
        await apiFetch(endpoint, { method: "POST", body: fd });
      }
      await loadDocuments();
      modalProgress.done("uploadDocModal");
      closeModal("uploadDocModal");
      e.target.reset();
      state.docEditExistingFiles = [];
      state.docEditNewFiles = [];
      showToast(docId ? "Đã cập nhật nội dung tài liệu!" : "Đã lưu tài liệu mới vào kho!", "success");
    } catch (err) {
      modalProgress.fail("uploadDocModal");
      errEl.textContent = err.message;
      errEl.classList.remove("hidden");
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = origBtnText;
    }
  });

  $("#docSearchInput").addEventListener("input", (e) => {
    state.docSearch = e.target.value;
    renderDocuments();
  });

  // Admin tabs
  $$("#adminTabs .pill-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      $$("#adminTabs .pill-btn").forEach((b) => b.classList.toggle("active", b === btn));
      const t = btn.dataset.tab;
      $("#adminTabMembers").classList.toggle("hidden", t !== "members");
      $("#adminTabUsers").classList.toggle("hidden", t !== "users");
      $("#adminTabSettings").classList.toggle("hidden", t !== "settings");
      $("#adminTabLogs").classList.toggle("hidden", t !== "logs");
    });
  });

  $("#addUserForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiFetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      e.target.reset();
      showToast("Đã cấp tài khoản người dùng mới!", "success");
      await loadAdminData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  $("#settingsForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      const res = await apiFetch("/api/admin/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      state.settings = res.settings;
      renderSettings();
      showToast("Đã cập nhật thông tin tổ & chân trang!", "success");
      await loadAdminData();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  // Lightbox controls
  $("#lightboxClose").addEventListener("click", closeLightbox);
  $("#lightbox").addEventListener("click", (e) => {
    if (e.target === $("#lightbox")) closeLightbox();
  });
  $("#lightboxPrev").addEventListener("click", () => {
    state.lightboxIdx = (state.lightboxIdx - 1 + state.lightboxList.length) % state.lightboxList.length;
    updateLightboxView();
  });
  $("#lightboxNext").addEventListener("click", () => {
    state.lightboxIdx = (state.lightboxIdx + 1) % state.lightboxList.length;
    updateLightboxView();
  });
  window.addEventListener("keydown", (e) => {
    if ($("#lightbox").classList.contains("open")) {
      if (e.key === "Escape") closeLightbox();
      if (e.key === "ArrowLeft") $("#lightboxPrev").click();
      if (e.key === "ArrowRight") $("#lightboxNext").click();
    }
  });
}

/* -------------------- Init (0ms Cached Auth & Overview Hydration + Parallel Fresh Fetch!) -------------------- */
(async function init() {
  bindEvents();
  // 1. Instant 0ms hydration from localStorage/sessionStorage (eliminates login delay flash!)
  hydrateCachedAuth();
  hydrateCachedOverview();
  const initialRoute = window.location.hash.replace(/^#\/?/, "") || "trang-chu";
  navigateTo(initialRoute, false);

  // 2. Refresh live data & verify session in PARALLEL!
  await Promise.all([loadPublicData(), checkSession()]);
})();

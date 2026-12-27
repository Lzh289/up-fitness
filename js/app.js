import { LocalFitnessAgent } from "./agent.js";
import { ANATOMY_SVG_DATA } from "./anatomy-svg.js";
import { getExercises, getRuleDocs } from "./kb.js";
import { DeepSeekClient } from "./llm.js";
import { escapeHtml, renderMarkdown } from "./markdown.js";
import { findAlternatives, generatePlanWithValidation } from "./planner.js";
import { LocalStore } from "./storage.js";
import { BRAND, inferMachineVisual, MACHINE_SVGS, MUSCLE_ATLAS_INFO, THEME_OPTIONS, UI_ICONS } from "./ui-assets.js";
import { compressImageFile, identifyPhotoToDraft } from "./vision.js";

const store = new LocalStore();
const llm = new DeepSeekClient(store);
const agent = new LocalFitnessAgent(store, llm);

const RESISTANCE_LABELS = {
  pin_loaded: "插销配重",
  plate_loaded: "挂片器械",
  cable: "绳索 / 龙门架",
  free_weight: "自由重量",
  rack: "架类 / 史密斯",
  bench: "训练凳",
  bodyweight: "徒手自重",
  cardio: "有氧",
  other: "其他",
};

const GOAL_LABELS = {
  hypertrophy: "增肌塑形",
  fat_loss: "减脂保肌",
  strength: "力量提升",
  general_fitness: "综合体能",
};

const EXP_LABELS = {
  beginner: "新手",
  intermediate: "进阶",
  advanced: "资深",
};

const NON_MUSCLE_SLUGS = new Set(["head", "hair", "hands", "feet", "ankles", "knees"]);

const KB_BADGE_META = {
  programming: { badge: "编排", tag: "周组数 · 渐进超负荷" },
  cardio_and_fat_loss: { badge: "减脂", tag: "有氧 · 干扰效应" },
  warmup_and_recovery: { badge: "恢复", tag: "RAMP 热身 · 减载" },
  rehab_and_load_mgmt: { badge: "康复", tag: "PEACE&LOVE · 8大关节" },
  sports_nutrition_and_supplements: { badge: "营养", tag: "ISSN 补剂 · 饮食横评" },
  mainstream_fitness_consensus: { badge: "共识", tag: "流派争论 · 科学辟谣" },
};

const STARTER_PROMPTS = [
  {
    title: "按我的器械制定周计划",
    sub: "生成课表并导入今日训练",
    prompt: "请根据我目前录入的器械和个人档案，帮我制定一套科学的周训练计划，并生成可直接导入「今日训练」的方案卡片。",
  },
  {
    title: "安排一节 40 分钟加练",
    sub: "快速高效的单日训练",
    prompt: "我今天只有 40 分钟，按我现有器械帮我安排一节高效的单日训练课表，生成可导入卡片。",
  },
  {
    title: "器械排队帮我换动作",
    sub: "匹配同肌群替代方案",
    prompt: "高位下拉现在有人排队，请按我现有可用器械推荐最接近的替代动作，并生成一键替换卡片。",
  },
  {
    title: "查肌酸与科学减脂资料",
    sub: "附权威参考网站链接",
    prompt: "请帮我查一下关于肌酸补充和科学减脂的权威研究与科普资料，给出核心结论并附上可点击的参考网站链接。",
  },
];

const QUICK_PILLS = [
  { label: "定制周计划", prompt: "请根据我现有器械，帮我制定一套可导入「今日训练」的周训练计划。" },
  { label: "今日加练", prompt: "按我现有器械安排一节 40 分钟单日训练，生成可导入卡片。" },
  { label: "换替代动作", prompt: "今天主器械有人排队，帮我找替代器械并生成替换卡片。" },
  { label: "减脂与有氧", prompt: "减脂期间蛋白质、热量缺口和有氧每周怎么配合更保肌？" },
  { label: "护关节调整", prompt: "如果训练时膝盖或肩膀有轻微酸痛，应该怎么判断和降阶？" },
];

const ui = {
  activeTab: "equipment",
  eqFilter: "全部",
  selectedDayIndex: 0,
  activeSession: null,
  sessionSets: [],
  tempSwaps: {},
  expandedItemId: null,
  stepInputs: {},
  showWarmup: false,
  showRationale: false,
  restSecLeft: 0,
  restTimerHandle: null,
  anatomySide: "back",
  selectedMuscle: "lats",
  selectedTrendIdx: 0,
  artifactDayCursor: {},
  chatBusy: false,
  chatAbortController: null,
};

const LIVE_TOOL_STATUS = {
  list_equipment: "正在查看器械库...",
  get_user_profile: "正在核对训练档案...",
  search_fitness_kb: "正在检索训练指南...",
  get_active_plan: "正在查看当前课表...",
  get_recent_logs: "正在读取历史记录...",
  find_alternatives: "正在匹配替代动作...",
  propose_workout_plan: "正在生成并校验课表...",
  propose_exercise_swap: "正在生成替换方案...",
  web_search: "正在联网检索资料...",
  read_webpage: "正在阅读参考网页...",
  log_workout_set: "正在记录训练组...",
  update_equipment_quick: "正在更新器械信息...",
  save_personal_note: "正在保存训练笔记...",
};

const $ = (id) => document.getElementById(id);

function splitList(str) {
  return String(str || "")
    .split(/[,，、\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

let toastTimer = null;
function showToast(msg, duration = 2400) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.remove("hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("hidden"), duration);
}

function openDynamicSheet(title, html, onBind) {
  $("dyn-sheet-title").textContent = title;
  $("dyn-sheet-body").innerHTML = html;
  $("modal-dynamic-sheet").classList.remove("hidden");
  if (onBind) onBind();
}

function closeDynamicSheet() {
  $("modal-dynamic-sheet").classList.add("hidden");
}

function scrollPageToBottom() {
  requestAnimationFrame(() => {
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
  });
}

function autoResizeComposer() {
  const ta = $("chat-input");
  if (!ta) return;
  ta.style.height = "auto";
  ta.style.height = `${Math.min(104, Math.max(36, ta.scrollHeight))}px`;
}

function askCoachWithPrompt(prefill, autoSend = false) {
  switchTab("chat");
  const ta = $("chat-input");
  ta.value = prefill;
  autoResizeComposer();
  if (autoSend) {
    ta.value = "";
    autoResizeComposer();
    sendChatMessage(prefill);
  } else {
    ta.focus();
    scrollPageToBottom();
  }
}

/* ==================== 3 套主题皮肤与昼夜模式 ==================== */
const THEME_META_COLOR = {
  "volt:dark": "#0B0C0F",
  "volt:light": "#F3F4F7",
  "terracotta:light": "#F6F2EB",
  "terracotta:dark": "#12100E",
  "pine:light": "#F3F0E9",
  "pine:dark": "#0D1411",
};

function applyThemeFromSettings() {
  const theme = store.state.settings.theme || "volt";
  const mode = store.state.settings.mode || "dark";
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.mode = mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_META_COLOR[`${theme}:${mode}`] || "#0B0C0F");

  $("btn-quick-theme").innerHTML = UI_ICONS.palette;
  $("btn-quick-mode").innerHTML = mode === "dark" ? UI_ICONS.sun : UI_ICONS.moon;
  const profModeBtn = $("btn-profile-mode");
  if (profModeBtn) profModeBtn.textContent = mode === "dark" ? "切浅色" : "切深色";
}

async function selectTheme(themeId, adoptDefaultMode = true) {
  const opt = THEME_OPTIONS.find((t) => t.id === themeId) || THEME_OPTIONS[0];
  const nextMode = adoptDefaultMode ? opt.defaultMode : store.state.settings.mode || opt.defaultMode;
  await store.updateSettings({ theme: opt.id, mode: nextMode });
  applyThemeFromSettings();
  if (ui.activeTab === "profile") renderProfileTab();
  showToast(`已切换：${opt.name}`);
}

async function toggleDarkMode() {
  const next = (store.state.settings.mode || "dark") === "dark" ? "light" : "dark";
  await store.updateSettings({ mode: next });
  applyThemeFromSettings();
  if (ui.activeTab === "profile") renderProfileTab();
}

function openThemeSheet() {
  const curTheme = store.state.settings.theme || "volt";
  const curMode = store.state.settings.mode || "dark";
  const html = `
    <div class="theme-strip">
      ${THEME_OPTIONS.map(
        (t) => `
          <button data-pick-theme="${t.id}" type="button" class="theme-opt ${t.id === curTheme ? "active" : ""}">
            <div class="swatch-row">${t.swatches.map((c) => `<span class="swatch-dot" style="background:${c}"></span>`).join("")}</div>
            <strong style="font-size:13px">${t.name}</strong>
          </button>
        `
      ).join("")}
    </div>
    <button id="sheet-toggle-mode" type="button" class="btn btn-outline">
      ${curMode === "dark" ? UI_ICONS.sun : UI_ICONS.moon}
      <span>${curMode === "dark" ? "切换为浅色模式" : "切换为深色模式"}</span>
    </button>
  `;
  openDynamicSheet("主题外观", html, () => {
    $("dyn-sheet-body").querySelectorAll("[data-pick-theme]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await selectTheme(btn.dataset.pickTheme, true);
        closeDynamicSheet();
      });
    });
    $("sheet-toggle-mode").addEventListener("click", async () => {
      await toggleDarkMode();
      closeDynamicSheet();
    });
  });
}

/* ==================== UP 启动动画 ==================== */
let splashTimers = [];

function pickNextSplashSlogan() {
  const pool = BRAND.SPLASH_SLOGANS;
  let lastIdx = -1;
  try {
    lastIdx = Number(localStorage.getItem("up_last_slogan_idx") ?? -1);
  } catch (_err) {
    lastIdx = -1;
  }
  let idx = Math.floor(Math.random() * pool.length);
  if (pool.length > 1 && idx === lastIdx) idx = (idx + 1) % pool.length;
  try {
    localStorage.setItem("up_last_slogan_idx", String(idx));
  } catch (_err) {
    // ignore
  }
  return pool[idx];
}

function finishSplashImmediately() {
  for (const t of splashTimers) clearTimeout(t);
  splashTimers = [];
  const splash = $("splash-screen");
  const shell = $("app-shell");
  if (!splash || splash.classList.contains("hidden")) return;
  splash.classList.add("hidden");
  splash.classList.remove("is-playing", "is-exiting");
  shell.classList.remove("app-pre-reveal", "app-pull-in");
}

function playSplashAnimation() {
  const splash = $("splash-screen");
  const shell = $("app-shell");
  if (!splash || !shell) return;

  for (const t of splashTimers) clearTimeout(t);
  splashTimers = [];

  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const slogan = pickNextSplashSlogan();
  $("splash-slogan-cn").textContent = slogan.cn;
  $("splash-slogan-en").textContent = slogan.en;
  $("splash-emblem").innerHTML = BRAND.splashSvg();

  if (reduced) {
    finishSplashImmediately();
    return;
  }

  splash.classList.remove("hidden", "is-playing", "is-exiting");
  shell.classList.remove("app-pull-in");
  shell.classList.add("app-pre-reveal");
  void splash.offsetWidth;
  splash.classList.add("is-playing");

  splashTimers.push(
    setTimeout(() => {
      splash.classList.add("is-exiting");
      shell.classList.remove("app-pre-reveal");
      shell.classList.add("app-pull-in");
    }, 1440)
  );
  splashTimers.push(
    setTimeout(() => {
      splash.classList.add("hidden");
      splash.classList.remove("is-playing", "is-exiting");
      shell.classList.remove("app-pull-in");
    }, 1980)
  );
}

/* ==================== 导航与极简顶栏 ==================== */
function renderStaticIcons() {
  const meta = {
    equipment: ["器械", UI_ICONS.equipment],
    workout: ["训练", UI_ICONS.workout],
    chat: ["UP 教练", UI_ICONS.chat],
    profile: ["我的", UI_ICONS.profile],
  };
  document.querySelectorAll(".nav-item").forEach((btn) => {
    const k = btn.dataset.tab;
    btn.innerHTML = `${meta[k][1]}<span>${meta[k][0]}</span>`;
  });
  $("btn-brand-replay").innerHTML = BRAND.logoSvg(22, "var(--hero-text)", "var(--hero-accent)");
  $("scan-camera-icon").innerHTML = UI_ICONS.camera;
  $("scan-gallery-icon").innerHTML = UI_ICONS.image;
  $("scan-manual-icon").innerHTML = UI_ICONS.plus;
  $("eq-search-icon").innerHTML = UI_ICONS.search;
  $("btn-send-chat").innerHTML = UI_ICONS.send;
  $("btn-clear-chat-top").innerHTML = UI_ICONS.trash;
}

function refreshHeader() {
  const titles = {
    equipment: "器械库",
    workout: "今日训练",
    chat: "UP 教练",
    profile: "我的",
  };
  $("top-page-name").textContent = titles[ui.activeTab];

  // Key 已配好时隐藏提示胶囊，保持顶栏极简克制
  const badge = $("llm-badge");
  if (store.isLlmConfigured()) {
    badge.classList.add("hidden");
  } else {
    badge.classList.remove("hidden");
  }
}

function switchTab(target) {
  ui.activeTab = target;
  document.querySelectorAll(".nav-item").forEach((b) => b.classList.toggle("active", b.dataset.tab === target));
  document.querySelectorAll(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === `tab-${target}`));
  $("main-content").classList.toggle("chat-mode", target === "chat");
  refreshHeader();
  if (target === "equipment") {
    renderEquipmentTab();
    window.scrollTo({ top: 0 });
  } else if (target === "workout") {
    renderWorkoutTab();
    window.scrollTo({ top: 0 });
  } else if (target === "chat") {
    renderChatTab();
  } else if (target === "profile") {
    renderProfileTab();
    window.scrollTo({ top: 0 });
  }
}

/* ==================== Tab 1: 器械库 ==================== */
async function renderEquipmentTab() {
  refreshHeader();
  const kw = $("eq-search-input").value.trim();
  const drafts = store.listPendingDrafts();
  const allItems = store.listEquipment({ keyword: kw });

  const photoMap = new Map();
  const photoIds = new Set([
    ...drafts.map((d) => d.photo_id).filter(Boolean),
    ...allItems.map((e) => e.photo_id).filter(Boolean),
  ]);
  await Promise.all(
    [...photoIds].map(async (pid) => {
      const p = await store.getPhoto(pid);
      if (p) photoMap.set(pid, p);
    })
  );

  // 待确认识别草稿
  const draftsBox = $("drafts-container");
  if (!drafts.length) {
    draftsBox.innerHTML = "";
  } else {
    draftsBox.innerHTML = drafts
      .map((d) => {
        const ex = d.extracted || {};
        const photo = photoMap.get(d.photo_id);
        const thumb = photo?.thumb || photo?.main || "";
        const qHtml = (d.uncertain_questions || []).length
          ? `<div class="warn-box">${d.uncertain_questions.map((q) => `• ${escapeHtml(q)}`).join("<br>")}</div>`
          : "";
        const sHtml = (d.similar_equipment || []).length
          ? `<div class="warn-box">已存在相似器械：${d.similar_equipment.map((s) => escapeHtml(s.name)).join("、")}</div>`
          : "";
        return `
          <div class="card draft-card stack" data-draft-id="${d.id}">
            <div class="row-between">
              <strong style="font-size:14px;color:var(--accent)">确认识别结果</strong>
              <button class="link-btn btn-discard-draft" data-id="${d.id}" type="button">放弃</button>
            </div>
            <div style="display:flex;gap:12px;align-items:flex-start">
              ${thumb ? `<img class="draft-thumb" src="${thumb}" alt="器械照片" />` : `<div class="wo-icon-box">${MACHINE_SVGS.dumbbell}</div>`}
              <div class="stack" style="flex:1;gap:8px">
                <input class="text-input input-sm draft-name" value="${escapeHtml(ex.name || "")}" placeholder="器械名称" />
                <div class="grid-2" style="gap:6px">
                  <select class="text-input input-sm draft-res">
                    ${Object.entries(RESISTANCE_LABELS)
                      .map(([k, label]) => `<option value="${k}" ${ex.resistance_type === k ? "selected" : ""}>${label}</option>`)
                      .join("")}
                  </select>
                  <input class="text-input input-sm draft-zone" value="${escapeHtml(ex.zone || "")}" placeholder="所在区域" />
                </div>
              </div>
            </div>
            ${qHtml}
            ${sHtml}
            <input class="text-input input-sm draft-muscles" value="${escapeHtml((ex.primary_muscles || []).join("、"))}" placeholder="目标肌群" />
            <input class="text-input input-sm draft-exercises" value="${escapeHtml((ex.supported_exercises || []).join("、"))}" placeholder="常用动作" />
            <div class="grid-2" style="gap:8px">
              <input class="text-input input-sm draft-weight" value="${escapeHtml(ex.weight_spec || "")}" placeholder="配重范围" />
              <input class="text-input input-sm draft-seat" value="${escapeHtml(ex.seat_note || "")}" placeholder="座椅刻度" />
            </div>
            <input class="text-input input-sm draft-notes" value="${escapeHtml(ex.notes || "")}" placeholder="备注（可选）" />
            <button class="btn btn-accent btn-confirm-draft" data-id="${d.id}" type="button">${UI_ICONS.check}<span>确认入库</span></button>
          </div>
        `;
      })
      .join("");

    draftsBox.querySelectorAll(".btn-discard-draft").forEach((btn) => {
      btn.addEventListener("click", async () => {
        await store.discardDraft(btn.dataset.id);
        renderEquipmentTab();
      });
    });

    draftsBox.querySelectorAll(".btn-confirm-draft").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const draftId = Number(btn.dataset.id);
        const card = draftsBox.querySelector(`[data-draft-id="${draftId}"]`);
        const original = drafts.find((x) => x.id === draftId)?.extracted || {};
        const payload = {
          name: card.querySelector(".draft-name").value.trim() || "未命名器械",
          aliases: original.aliases || [],
          category: original.category || "machine",
          resistance_type: card.querySelector(".draft-res").value,
          brand_model: original.brand_model || "",
          primary_muscles: splitList(card.querySelector(".draft-muscles").value),
          secondary_muscles: original.secondary_muscles || [],
          movement_patterns: original.movement_patterns || [],
          supported_exercises: splitList(card.querySelector(".draft-exercises").value),
          attachments: original.attachments || [],
          weight_spec: card.querySelector(".draft-weight").value.trim(),
          seat_note: card.querySelector(".draft-seat").value.trim(),
          zone: card.querySelector(".draft-zone").value.trim(),
          status: "available",
          notes: card.querySelector(".draft-notes").value.trim(),
        };
        await store.confirmDraft(draftId, payload);
        showToast(`已入库：${payload.name}`);
        renderEquipmentTab();
      });
    });
  }

  const filters = ["全部", "推类", "拉类", "下肢", "有氧", "徒手", "维修中"];
  $("eq-filter-chips").innerHTML = filters
    .map((f) => `<button data-eqf="${f}" type="button" class="filter-chip ${ui.eqFilter === f ? "active" : ""}">${f}</button>`)
    .join("");
  $("eq-filter-chips").querySelectorAll("[data-eqf]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.eqFilter = btn.dataset.eqf;
      renderEquipmentTab();
    });
  });

  const realCount = allItems.filter((e) => !e.is_builtin).length;
  $("eq-count-badge").textContent = `${realCount} 台`;

  const visibleItems = allItems.filter((eq) => {
    if (ui.eqFilter === "全部") return true;
    if (ui.eqFilter === "维修中") return eq.status === "broken";
    return inferMachineVisual(eq).group === ui.eqFilter;
  });

  const listEl = $("equipment-list");
  if (!visibleItems.length) {
    listEl.innerHTML = `<div class="surface-panel muted" style="grid-column:1/-1;text-align:center;padding:28px 16px">暂无匹配器械</div>`;
    return;
  }

  listEl.innerHTML = visibleItems
    .map((eq) => {
      const vis = inferMachineVisual(eq);
      const photo = photoMap.get(eq.photo_id);
      const thumb = photo?.thumb || photo?.main || "";
      const isBroken = eq.status === "broken";
      const mainMuscle = (eq.primary_muscles || [])[0] || vis.group;
      const seatLabel = eq.seat_note || (eq.is_builtin ? "徒手" : "");
      return `
        <button class="eq-tile" data-open-eq="${eq.id}" type="button">
          <div class="eq-media" style="background:${vis.tint};color:var(--text)">
            <span class="eq-zone-tag">${escapeHtml(eq.zone || vis.group)}</span>
            <span class="eq-status-dot ${isBroken ? "broken" : ""}"></span>
            ${thumb ? `<img src="${thumb}" alt="${escapeHtml(eq.name)}" />` : MACHINE_SVGS[vis.iconKey]}
          </div>
          <div class="eq-tile-body">
            <div>
              <div class="eq-tile-name">${escapeHtml(eq.name)}</div>
              <div class="muted" style="margin-top:3px">
                ${isBroken ? "维修中" : escapeHtml(eq.weight_spec || RESISTANCE_LABELS[eq.resistance_type] || "")}
              </div>
            </div>
            <div class="eq-tile-foot">
              <span class="seat-pill">${escapeHtml(seatLabel)}</span>
              <span class="muscle-mini-tag">${escapeHtml(mainMuscle)}</span>
            </div>
          </div>
        </button>
      `;
    })
    .join("");

  listEl.querySelectorAll("[data-open-eq]").forEach((tile) => {
    tile.addEventListener("click", () => {
      const eq = allItems.find((x) => x.id === Number(tile.dataset.openEq));
      if (eq) openEquipmentDetailSheet(eq, photoMap.get(eq.photo_id));
    });
  });
}

function openEquipmentDetailSheet(eq, photo) {
  const vis = inferMachineVisual(eq);
  const fullImg = photo?.main || photo?.thumb || "";
  const isBroken = eq.status === "broken";
  const html = `
    <div style="border-radius:16px;overflow:hidden;background:${vis.tint};min-height:132px;display:flex;align-items:center;justify-content:center">
      ${fullImg ? `<img src="${fullImg}" alt="${escapeHtml(eq.name)}" style="width:100%;max-height:220px;object-fit:cover;display:block" />` : `<div style="transform:scale(1.35)">${MACHINE_SVGS[vis.iconKey]}</div>`}
    </div>
    <div class="soft-box stack" style="gap:7px">
      <div class="row-between">
        <span class="muted">类型 / 区域</span>
        <strong style="font-size:13px">${escapeHtml(RESISTANCE_LABELS[eq.resistance_type] || eq.resistance_type)}${eq.zone ? ` · ${escapeHtml(eq.zone)}` : ""}</strong>
      </div>
      <div class="row-between">
        <span class="muted">目标肌群</span>
        <strong style="font-size:13px">${escapeHtml((eq.primary_muscles || []).join("、") || "通用")}</strong>
      </div>
      ${eq.weight_spec ? `<div class="row-between"><span class="muted">配重规格</span><strong style="font-size:13px">${escapeHtml(eq.weight_spec)}</strong></div>` : ""}
      ${(eq.supported_exercises || []).length ? `<div class="muted">动作：${escapeHtml(eq.supported_exercises.join(" · "))}</div>` : ""}
      ${eq.notes ? `<div class="muted">${escapeHtml(eq.notes)}</div>` : ""}
    </div>
    <button id="sheet-eq-ask-ai" type="button" class="btn btn-soft btn-sm">
      ${UI_ICONS.sparkles}<span>问 UP 教练发力要点 / 编排动作</span>
    </button>
    ${
      !eq.is_builtin
        ? `<div class="stack" style="gap:8px">
             <label class="field-label">座椅 / 把手刻度
               <input id="sheet-eq-seat" type="text" class="text-input" value="${escapeHtml(eq.seat_note || "")}" placeholder="如：坐垫 4 档" />
             </label>
             <label class="field-label">所在区域
               <input id="sheet-eq-zone" type="text" class="text-input" value="${escapeHtml(eq.zone || "")}" placeholder="如：二楼固定区" />
             </label>
             <button id="sheet-eq-save" type="button" class="btn btn-accent">保存修改</button>
             <div class="grid-2">
               <button id="sheet-eq-status" type="button" class="btn btn-outline btn-sm">${isBroken ? "恢复可用" : "标记维修"}</button>
               <button id="sheet-eq-del" type="button" class="btn btn-danger btn-sm">移除器械</button>
             </div>
           </div>`
        : ""
    }
  `;

  openDynamicSheet(eq.name, html, () => {
    $("sheet-eq-ask-ai")?.addEventListener("click", () => {
      closeDynamicSheet();
      askCoachWithPrompt(`我健身房有「${eq.name}」（ID:${eq.id}），请告诉我标准发力要点，或帮我用它安排一节训练课。`, false);
    });
    $("sheet-eq-save")?.addEventListener("click", async () => {
      await store.updateEquipment(eq.id, {
        seat_note: $("sheet-eq-seat").value.trim(),
        zone: $("sheet-eq-zone").value.trim(),
      });
      closeDynamicSheet();
      showToast("已保存");
      renderEquipmentTab();
    });
    $("sheet-eq-status")?.addEventListener("click", async () => {
      const next = isBroken ? "available" : "broken";
      await store.updateEquipment(eq.id, { status: next });
      closeDynamicSheet();
      showToast(next === "broken" ? "已标记维修中" : "已恢复可用");
      renderEquipmentTab();
    });
    $("sheet-eq-del")?.addEventListener("click", async () => {
      if (!confirm(`移除「${eq.name}」？`)) return;
      await store.removeEquipment(eq.id);
      closeDynamicSheet();
      showToast("已移除");
      renderEquipmentTab();
    });
  });
}

async function handlePhotoSelected(file) {
  if (!file) return;
  const prog = $("identify-progress");
  prog.classList.remove("hidden");
  try {
    const { mainDataUrl, thumbDataUrl } = await compressImageFile(file);
    await identifyPhotoToDraft({ store, llm, mainDataUrl, thumbDataUrl, userHint: "" });
    showToast("识别完成，请确认入库");
    await renderEquipmentTab();
  } catch (err) {
    if (err.code === "LLM_NOT_CONFIGURED") {
      showToast("请先配置 DeepSeek API Key，或直接手动录入", 3600);
      $("man-photo-id").value = err.savedPhotoId || "";
      $("modal-manual-eq").classList.remove("hidden");
    } else {
      showToast(err.message || "识别失败", 3600);
    }
  } finally {
    prog.classList.add("hidden");
  }
}

/* ==================== Tab 2: 今日训练 ==================== */
function startRestTimer(seconds = 90) {
  clearInterval(ui.restTimerHandle);
  ui.restSecLeft = seconds;
  if (ui.activeTab === "workout") renderWorkoutTab();
  ui.restTimerHandle = setInterval(() => {
    ui.restSecLeft -= 1;
    if (ui.restSecLeft <= 0) {
      clearInterval(ui.restTimerHandle);
      ui.restTimerHandle = null;
      ui.restSecLeft = 0;
      navigator.vibrate?.([60, 60, 60]);
      showToast("休息结束，准备下一组", 2800);
    }
    if (ui.activeTab === "workout") {
      const lbl = $("rest-timer-label");
      if (lbl) lbl.textContent = ui.restSecLeft > 0 ? `休息 ${ui.restSecLeft}s` : "90s 组间计时";
    }
  }, 1000);
}

function getStepDraft(item, exName) {
  if (!ui.stepInputs[item.id]) {
    const last = store.getRecentSets({ exercise_name: exName, limit: 1 })[0];
    ui.stepInputs[item.id] = {
      weight: last ? Number(last.weight_kg) : 20,
      reps: last ? Number(last.reps) : 10,
      rir: "",
    };
  }
  return ui.stepInputs[item.id];
}

function renderWorkoutTab() {
  refreshHeader();
  const plan = store.getActivePlan();
  const hero = $("workout-hero-card");
  const daysStrip = $("plan-days-tabs");
  const itemsList = $("plan-items-list");

  if (!plan) {
    hero.innerHTML = `
      <div class="stack" style="gap:16px">
        <div>
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.025em">还没有训练计划</div>
          <div style="font-size:13px;opacity:0.72;margin-top:4px">录入常用器械后，让 UP 为你定制专属课表</div>
        </div>
        <div class="grid-2" style="gap:10px">
          <button id="btn-go-chat-plan" class="btn btn-accent btn-sm" type="button">${UI_ICONS.chat}<span>找 UP 教练定制</span></button>
          <button id="btn-open-plan-modal" class="btn btn-hero-glass btn-sm" type="button">${UI_ICONS.sparkles}<span>快速生成</span></button>
        </div>
      </div>
    `;
    $("btn-go-chat-plan").addEventListener("click", () => {
      askCoachWithPrompt("请根据我已录入的器械和目标，帮我制定一套可直接导入今日训练的周计划。", false);
    });
    $("btn-open-plan-modal").addEventListener("click", () => $("modal-plan-gen").classList.remove("hidden"));
    daysStrip.innerHTML = "";
    itemsList.innerHTML = "";
    return;
  }

  if (ui.selectedDayIndex >= plan.days.length) ui.selectedDayIndex = 0;
  const day = plan.days[ui.selectedDayIndex];
  const totalSets = (day?.items || []).reduce((sum, it) => sum + Number(it.target_sets || 3), 0);
  const doneSets = ui.sessionSets.length;
  const pct = totalSets ? Math.min(100, Math.round((doneSets / totalSets) * 100)) : 0;
  const r = 26;
  const circ = 2 * Math.PI * r;
  const dash = circ * (1 - pct / 100);

  hero.innerHTML = `
    <div class="row-between" style="align-items:flex-start">
      <div style="display:flex;gap:14px;align-items:center">
        <div class="ring-wrap">
          <svg viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="${r}" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="5.5" />
            <circle cx="32" cy="32" r="${r}" fill="none" stroke="var(--hero-accent)" stroke-width="5.5" stroke-linecap="round"
              stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dash.toFixed(1)}" />
          </svg>
          <div class="ring-text">${pct}%</div>
        </div>
        <div>
          <div style="font-size:17px;font-weight:800;letter-spacing:-0.02em;line-height:1.25">${escapeHtml(day?.title || plan.name)}</div>
          <div style="font-size:12.5px;opacity:0.75;margin-top:4px">${doneSets}/${totalSets} 组 · 约 ${day?.estimated_minutes || 50} 分钟</div>
          <div class="hero-pills">
            <span class="hero-pill">${escapeHtml(plan.name)}</span>
          </div>
        </div>
      </div>
      <button id="btn-open-plan-modal" class="btn btn-hero-glass btn-sm" type="button" style="flex-shrink:0">重排</button>
    </div>

    <div class="grid-2" style="gap:10px">
      <button id="btn-toggle-warmup" class="btn btn-hero-glass btn-sm" type="button">${UI_ICONS.flame}<span>RAMP 热身</span></button>
      <button id="btn-start-rest" class="btn btn-accent btn-sm" type="button">
        ${UI_ICONS.timer}
        <span id="rest-timer-label">${ui.restSecLeft > 0 ? `休息 ${ui.restSecLeft}s` : "90s 组间计时"}</span>
      </button>
    </div>

    <div class="row-between" style="padding-top:2px">
      ${
        plan.rationale
          ? `<button id="btn-toggle-rationale" class="link-btn" style="color:var(--hero-text);opacity:0.78" type="button">
               ${ui.showRationale ? "收起计划说明" : "计划说明"}
             </button>`
          : `<span></span>`
      }
      <button id="btn-ai-adjust-day" class="link-btn" style="color:var(--hero-text);opacity:0.88" type="button">
        ${UI_ICONS.sparkles}<span>调整今日课表</span>
      </button>
    </div>

    ${
      ui.showWarmup
        ? `<div style="background:rgba(255,255,255,0.08);padding:12px 14px;border-radius:14px;font-size:12.5px;line-height:1.6">
             <strong>RAMP 热身：</strong>轻有氧 4 分钟 → 目标肌群激活 1–2 组 → 动态松动关节 → 主项递进热身组（40%×5 → 65%×3 → 80%×1）。
           </div>`
        : ""
    }

    ${
      ui.showRationale && plan.rationale
        ? `<div style="background:rgba(255,255,255,0.08);padding:12px 14px;border-radius:14px;font-size:12.5px;line-height:1.6">${renderMarkdown(plan.rationale)}</div>`
        : ""
    }
  `;

  $("btn-open-plan-modal").addEventListener("click", () => $("modal-plan-gen").classList.remove("hidden"));
  $("btn-toggle-warmup").addEventListener("click", () => {
    ui.showWarmup = !ui.showWarmup;
    renderWorkoutTab();
  });
  $("btn-start-rest").addEventListener("click", () => startRestTimer(90));
  $("btn-toggle-rationale")?.addEventListener("click", () => {
    ui.showRationale = !ui.showRationale;
    renderWorkoutTab();
  });
  $("btn-ai-adjust-day").addEventListener("click", () => {
    const names = (day?.items || []).map((i) => i.exercise_name).join("、");
    askCoachWithPrompt(`我想调整今天「${day?.title || "今日训练"}」（${names}），帮我重新出一份可导入方案：`, false);
  });

  daysStrip.innerHTML = plan.days
    .map(
      (d, idx) => `
        <button data-day-idx="${idx}" type="button" class="filter-chip ${idx === ui.selectedDayIndex ? "active" : ""}">
          Day ${d.day_order} · ${escapeHtml(d.title)}
        </button>
      `
    )
    .join("");
  daysStrip.querySelectorAll("[data-day-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.selectedDayIndex = Number(btn.dataset.dayIdx);
      ui.expandedItemId = null;
      renderWorkoutTab();
    });
  });

  if (!day) return;
  const eqById = new Map(store.state.equipment.map((e) => [e.id, e]));

  itemsList.innerHTML = day.items
    .map((item) => {
      const swap = ui.tempSwaps[item.id];
      const eqId = swap ? swap.equipment_id : item.equipment_id;
      const eqObj = eqById.get(eqId) || { name: item.equipment_name, movement_patterns: [item.movement_pattern] };
      const vis = inferMachineVisual(eqObj);
      const eqName = swap ? swap.equipment_name : item.equipment_name;
      const exName = swap ? swap.exercise_name : item.exercise_name;
      const seat = swap ? swap.seat_note : item.equipment_seat_note;

      const doneSets = ui.sessionSets.filter((s) => s.exercise_name === exName);
      const lastRec = store.getRecentSets({ exercise_name: exName, limit: 1 })[0];
      const expanded = ui.expandedItemId === item.id;
      const draft = getStepDraft(item, exName);

      const dotsHtml = Array.from({ length: item.target_sets }, (_, i) =>
        `<span class="set-dot ${i < doneSets.length ? "done" : ""}"></span>`
      ).join("");

      return `
        <div class="wo-card" data-item-id="${item.id}">
          <div style="display:flex;gap:12px;align-items:flex-start">
            <div class="wo-icon-box">${MACHINE_SVGS[vis.iconKey]}</div>
            <div style="flex:1;min-width:0">
              <div class="row-between">
                <strong style="font-size:15px;line-height:1.3">${escapeHtml(exName)}</strong>
                <span class="wo-target-badge">${item.target_sets}×${escapeHtml(item.target_reps)}</span>
              </div>
              <div class="muted" style="margin-top:3px">
                ${escapeHtml(eqName)}${seat ? ` · <strong style="color:var(--gold)">${escapeHtml(seat)}</strong>` : ""} · 休 ${item.rest_sec}s
              </div>
              <div class="row-between" style="margin-top:8px">
                <div class="set-dots">${dotsHtml}${lastRec ? `<span class="muted" style="margin-left:5px">上次 ${lastRec.weight_kg}kg×${lastRec.reps}</span>` : ""}</div>
                <button class="link-btn btn-ask-item-ai" data-ex="${escapeHtml(exName)}" data-eq="${escapeHtml(eqName)}" type="button">
                  ${UI_ICONS.sparkles}<span>问教练</span>
                </button>
              </div>
            </div>
          </div>

          ${item.cues ? `<div class="muted" style="line-height:1.5">${escapeHtml(item.cues)}</div>` : ""}
          ${doneSets.length ? `<div class="soft-box" style="font-size:12px;color:var(--ok);font-weight:700">已记：${doneSets.map((s) => `${s.weight_kg}kg×${s.reps}`).join(" / ")}</div>` : ""}

          <div class="wo-actions">
            <button class="btn btn-outline btn-sm btn-swap-item" data-item-id="${item.id}" type="button">${UI_ICONS.swap}<span>换动作</span></button>
            <button class="btn btn-soft btn-sm btn-toggle-log btn-log-main" data-item-id="${item.id}" type="button">${expanded ? "收起" : `记录第 ${doneSets.length + 1} 组`}</button>
          </div>

          ${
            expanded
              ? `<div class="stack" style="padding-top:10px;border-top:1px dashed var(--border-strong);gap:10px">
                   <div class="stepper-row">
                     <div class="stepper">
                       <button class="stepper-btn btn-step-w" data-id="${item.id}" data-delta="-2.5" type="button">-2.5</button>
                       <input class="stepper-val log-w-in" data-id="${item.id}" type="number" step="0.5" min="0" value="${draft.weight}" style="border:none;background:transparent;color:var(--text);width:54px" aria-label="重量kg" />
                       <button class="stepper-btn btn-step-w" data-id="${item.id}" data-delta="2.5" type="button">+2.5</button>
                     </div>
                     <div class="stepper">
                       <button class="stepper-btn btn-step-r" data-id="${item.id}" data-delta="-1" type="button">-</button>
                       <input class="stepper-val log-r-in" data-id="${item.id}" type="number" min="1" value="${draft.reps}" style="border:none;background:transparent;color:var(--text);width:44px" aria-label="次数" />
                       <button class="stepper-btn btn-step-r" data-id="${item.id}" data-delta="1" type="button">+</button>
                     </div>
                   </div>
                   <button class="btn btn-accent btn-sm btn-commit-set" data-id="${item.id}" data-eq-id="${eqId}" data-ex-name="${escapeHtml(exName)}" data-rest="${item.rest_sec || 90}" type="button">
                     ${UI_ICONS.check}<span>完成第 ${doneSets.length + 1} 组 · ${draft.weight}kg × ${draft.reps}次</span>
                   </button>
                 </div>`
              : ""
          }
        </div>
      `;
    })
    .join("");

  itemsList.querySelectorAll(".btn-ask-item-ai").forEach((btn) => {
    btn.addEventListener("click", () => {
      askCoachWithPrompt(`今天「${btn.dataset.ex}」（${btn.dataset.eq}）想换一个动作，帮我找本馆替代并出替换卡。`, false);
    });
  });

  itemsList.querySelectorAll(".btn-toggle-log").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.itemId);
      ui.expandedItemId = ui.expandedItemId === id ? null : id;
      renderWorkoutTab();
    });
  });

  itemsList.querySelectorAll(".btn-step-w").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.id);
      ui.stepInputs[id].weight = Math.max(0, Number((Number(ui.stepInputs[id].weight) + Number(btn.dataset.delta)).toFixed(1)));
      renderWorkoutTab();
    });
  });
  itemsList.querySelectorAll(".btn-step-r").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = Number(btn.dataset.id);
      ui.stepInputs[id].reps = Math.max(1, Number(ui.stepInputs[id].reps) + Number(btn.dataset.delta));
      renderWorkoutTab();
    });
  });
  itemsList.querySelectorAll(".log-w-in").forEach((inp) => {
    inp.addEventListener("input", () => {
      const id = Number(inp.dataset.id);
      ui.stepInputs[id].weight = Math.max(0, Number(inp.value || 0));
      const span = itemsList.querySelector(`.btn-commit-set[data-id="${id}"] span`);
      const btn = itemsList.querySelector(`.btn-commit-set[data-id="${id}"]`);
      if (span && btn) {
        const doneCount = ui.sessionSets.filter((s) => s.exercise_name === btn.dataset.exName).length;
        span.textContent = `完成第 ${doneCount + 1} 组 · ${ui.stepInputs[id].weight}kg × ${ui.stepInputs[id].reps}次`;
      }
    });
  });
  itemsList.querySelectorAll(".log-r-in").forEach((inp) => {
    inp.addEventListener("input", () => {
      const id = Number(inp.dataset.id);
      ui.stepInputs[id].reps = Math.max(1, Number(inp.value || 1));
      const span = itemsList.querySelector(`.btn-commit-set[data-id="${id}"] span`);
      const btn = itemsList.querySelector(`.btn-commit-set[data-id="${id}"]`);
      if (span && btn) {
        const doneCount = ui.sessionSets.filter((s) => s.exercise_name === btn.dataset.exName).length;
        span.textContent = `完成第 ${doneCount + 1} 组 · ${ui.stepInputs[id].weight}kg × ${ui.stepInputs[id].reps}次`;
      }
    });
  });

  itemsList.querySelectorAll(".btn-commit-set").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const id = Number(btn.dataset.id);
      const exName = btn.dataset.exName;
      const draft = ui.stepInputs[id];
      if (!ui.activeSession) {
        ui.activeSession = await store.startSession({ plan_day_id: day.id, title: day.title });
        updateSessionBar();
      }
      const idx = ui.sessionSets.filter((s) => s.exercise_name === exName).length + 1;
      const saved = await store.addWorkoutSet({
        session_id: ui.activeSession.id,
        equipment_id: Number(btn.dataset.eqId),
        exercise_name: exName,
        set_index: idx,
        weight_kg: Number(draft.weight),
        reps: Number(draft.reps),
      });
      ui.sessionSets.push(saved);
      updateSessionBar();
      if (saved.is_pr) {
        navigator.vibrate?.([25, 45, 35]);
        showToast(`新 PR！${exName} 估算 1RM 达 ${saved.est_1rm} kg`, 3400);
      } else {
        navigator.vibrate?.(18);
        showToast(`已记录第 ${idx} 组`);
      }
      startRestTimer(Number(btn.dataset.rest || 90));
      renderWorkoutTab();
    });
  });

  itemsList.querySelectorAll(".btn-swap-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const itemId = Number(btn.dataset.itemId);
      const item = day.items.find((x) => x.id === itemId);
      if (!item) return;
      const alts = findAlternatives({
        equipment: store.state.equipment,
        profile: store.state.profile,
        movementPattern: item.movement_pattern || "",
        primaryMuscles: day.target_muscles || [],
        excludeEquipmentId: item.equipment_id,
        exerciseName: item.exercise_name,
      });
      const merged = [];
      for (const b of item.backup_items || []) {
        merged.push({
          equipment_id: b.equipment_id,
          equipment_name: b.equipment_name || `#${b.equipment_id}`,
          suggested_exercise: b.exercise_name,
          match_reason: b.note || "同肌群替代",
          seat_note: "",
          zone: "",
        });
      }
      for (const a of alts) {
        if (!merged.some((m) => m.equipment_id === a.equipment_id)) merged.push(a);
      }

      const html = merged.length
        ? merged
            .map(
              (alt) => `
                <div class="soft-box row-between">
                  <div style="min-width:0">
                    <strong style="font-size:13.5px">${escapeHtml(alt.suggested_exercise)}</strong>
                    <div class="muted">${escapeHtml(alt.equipment_name)}${alt.zone ? ` · ${escapeHtml(alt.zone)}` : ""}</div>
                    <div class="muted">${escapeHtml(alt.match_reason)}</div>
                  </div>
                  <button class="btn btn-accent btn-sm btn-pick-swap"
                          data-eq-id="${alt.equipment_id}"
                          data-eq-name="${escapeHtml(alt.equipment_name)}"
                          data-ex-name="${escapeHtml(alt.suggested_exercise)}"
                          data-seat="${escapeHtml(alt.seat_note || "")}"
                          type="button">切换</button>
                </div>
              `
            )
            .join("")
        : `<div class="muted">暂无可用替代器械，可让 UP 教练临场调整。</div>`;

      openDynamicSheet(`替换「${item.exercise_name}」`, html, () => {
        $("dyn-sheet-body").querySelectorAll(".btn-pick-swap").forEach((pick) => {
          pick.addEventListener("click", () => {
            ui.tempSwaps[itemId] = {
              equipment_id: Number(pick.dataset.eqId),
              equipment_name: pick.dataset.eqName,
              exercise_name: pick.dataset.exName,
              seat_note: pick.dataset.seat,
            };
            closeDynamicSheet();
            showToast(`已切换：${pick.dataset.exName}`);
            renderWorkoutTab();
          });
        });
      });
    });
  });
}

function updateSessionBar() {
  const bar = $("active-session-bar");
  if (!ui.activeSession) {
    bar.classList.add("hidden");
    return;
  }
  bar.classList.remove("hidden");
  $("session-title-text").textContent = ui.activeSession.title;
  $("session-sets-count").textContent = `已完成 ${ui.sessionSets.length} 组`;
}

/* ==================== Tab 3: UP 教练（极简纯净阅读 + 无噪音混合卡片） ==================== */
function renderWebToggle() {
  const on = store.state.settings?.webSearchEnabled !== false;
  const btn = $("btn-web-toggle");
  if (!btn) return;
  btn.classList.toggle("active", on);
  btn.setAttribute("aria-pressed", String(on));
  btn.innerHTML = on ? `${UI_ICONS.globe}<span>联网</span>` : `${UI_ICONS.globe}`;
}

async function toggleWebSearch() {
  const next = store.state.settings?.webSearchEnabled === false;
  await store.updateSettings({ webSearchEnabled: next });
  renderWebToggle();
  showToast(next ? "已开启联网" : "已关闭联网");
}

function renderSourcesBlock(sources = []) {
  if (!Array.isArray(sources) || !sources.length) return "";
  return `
    <div class="sources-block">
      <div class="sources-heading">${UI_ICONS.globe}<span>参考来源</span></div>
      <div class="sources-strip">
        ${sources
          .map(
            (s) => `
              <a class="source-card" href="${escapeHtml(s.url)}" target="_blank" rel="noopener noreferrer">
                <div class="source-site-row">
                  <span class="source-site-name">${escapeHtml(s.site_name || "网页")}</span>
                  ${UI_ICONS.externalLink}
                </div>
                <div class="source-title">${escapeHtml(s.title || s.url)}</div>
                ${s.date ? `<div class="muted">${escapeHtml(s.date)}</div>` : ""}
              </a>
            `
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderWorkoutPlanArtifact(msgId, art) {
  const days = art.days || [];
  const activeDayIdx = Math.min(ui.artifactDayCursor[art.id] ?? 0, Math.max(0, days.length - 1));
  const curDay = days[activeDayIdx];
  const isImported = art.status === "imported";
  const isSingleDay = art.mode === "single_day";
  const eqById = new Map(store.state.equipment.map((e) => [e.id, e]));

  const daysTabsHtml =
    days.length > 1
      ? `<div class="chip-strip">
           ${days
             .map(
               (d, i) => `
                 <button type="button" class="filter-chip btn-art-day ${i === activeDayIdx ? "active" : ""}"
                   data-art-id="${escapeHtml(art.id)}" data-day-idx="${i}">
                   Day ${d.day_order} · ${escapeHtml(d.title)}
                 </button>
               `
             )
             .join("")}
         </div>`
      : "";

  const itemsHtml = (curDay?.items || [])
    .map((it) => {
      const eqObj = eqById.get(it.equipment_id) || { name: it.equipment_name, movement_patterns: [it.movement_pattern] };
      const vis = inferMachineVisual(eqObj);
      return `
        <div class="artifact-item-row">
          <div class="artifact-item-icon">${MACHINE_SVGS[vis.iconKey]}</div>
          <div class="artifact-item-main">
            <div class="artifact-item-name">${escapeHtml(it.exercise_name)}</div>
            <div class="muted">
              ${escapeHtml(it.equipment_name)}${it.equipment_seat_note ? ` · ${escapeHtml(it.equipment_seat_note)}` : ""} · 休 ${it.rest_sec}s
            </div>
            ${it.cues ? `<div class="muted" style="margin-top:2px">${escapeHtml(it.cues)}</div>` : ""}
          </div>
          <div class="artifact-item-sets">${it.target_sets}×${escapeHtml(it.target_reps)}</div>
        </div>
      `;
    })
    .join("");

  let actionsHtml = "";
  if (isImported) {
    actionsHtml = `
      <div class="artifact-actions">
        <button type="button" class="btn btn-ok-soft btn-sm btn-primary-act btn-jump-workout" data-day-idx="${art.imported_day_index || 0}">
          ${UI_ICONS.check}<span>已导入 · 去训练</span>${UI_ICONS.arrowRight}
        </button>
      </div>
    `;
  } else if (isSingleDay) {
    actionsHtml = `
      <div class="artifact-actions">
        <button type="button" class="btn btn-accent btn-sm btn-primary-act btn-import-plan"
          data-msg-id="${msgId}" data-art-id="${escapeHtml(art.id)}" data-import-mode="append_day">
          ${UI_ICONS.importPlan}<span>添加到今日训练</span>
        </button>
        <button type="button" class="btn btn-outline btn-sm btn-import-plan"
          data-msg-id="${msgId}" data-art-id="${escapeHtml(art.id)}" data-import-mode="replace_all">
          <span>设为新计划</span>
        </button>
      </div>
    `;
  } else {
    actionsHtml = `
      <div class="artifact-actions">
        <button type="button" class="btn btn-accent btn-sm btn-primary-act btn-import-plan"
          data-msg-id="${msgId}" data-art-id="${escapeHtml(art.id)}" data-import-mode="replace_all_jump">
          ${UI_ICONS.importPlan}<span>导入到今日训练</span>
        </button>
        <button type="button" class="btn btn-outline btn-sm btn-import-plan"
          data-msg-id="${msgId}" data-art-id="${escapeHtml(art.id)}" data-import-mode="replace_all_stay">
          <span>仅保存</span>
        </button>
      </div>
    `;
  }

  return `
    <div class="artifact-card ${isImported ? "imported" : ""}">
      <div class="artifact-head">
        <div class="artifact-head-top">
          <span class="artifact-pill">
            ${isImported ? UI_ICONS.check : UI_ICONS.importPlan}
            <span>${isImported ? "已导入" : isSingleDay ? "单日课表" : "周训练计划"}</span>
          </span>
          <span style="font-size:12px;opacity:0.72">${days.length} 天 · 约 ${curDay?.estimated_minutes || 45} 分</span>
        </div>
        <div class="artifact-title">${escapeHtml(art.name)}</div>
        ${art.rationale ? `<div style="font-size:12px;opacity:0.75">${escapeHtml(art.rationale)}</div>` : ""}
      </div>
      <div class="artifact-body">
        ${daysTabsHtml}
        ${curDay ? `<div class="row-between"><strong style="font-size:13.5px">${escapeHtml(curDay.title)}</strong><span class="muted">${(curDay.target_muscles || []).join(" · ")}</span></div>` : ""}
        <div class="artifact-item-list">${itemsHtml}</div>
        ${actionsHtml}
      </div>
    </div>
  `;
}

function renderSwapArtifact(msgId, art) {
  const isApplied = art.status === "imported";
  return `
    <div class="artifact-card ${isApplied ? "imported" : ""}">
      <div class="artifact-head">
        <div class="artifact-head-top">
          <span class="artifact-pill">
            ${isApplied ? UI_ICONS.check : UI_ICONS.swap}
            <span>${isApplied ? "已替换" : "推荐替换"}</span>
          </span>
          <span style="font-size:12px;opacity:0.72">${escapeHtml(art.equipment_zone || "")}</span>
        </div>
      </div>
      <div class="artifact-body">
        <div class="swap-flow">
          <div class="swap-node">
            <div class="muted">原动作</div>
            <strong style="font-size:13.5px">${escapeHtml(art.target_exercise_name)}</strong>
          </div>
          <div class="swap-arrow">${UI_ICONS.arrowRight}</div>
          <div class="swap-node">
            <div class="muted">替换为</div>
            <strong style="font-size:13.5px;color:var(--accent)">${escapeHtml(art.replacement_exercise_name)}</strong>
          </div>
        </div>
        <div class="muted">
          ${escapeHtml(art.equipment_name)}${art.equipment_seat_note ? ` · ${escapeHtml(art.equipment_seat_note)}` : ""}${art.target_sets ? ` · ${art.target_sets}×${escapeHtml(art.target_reps || "8-12")}` : ""}
        </div>
        ${art.reason ? `<div class="sub-text" style="font-size:12.5px">${escapeHtml(art.reason)}</div>` : ""}
        <div class="artifact-actions">
          ${
            isApplied
              ? `<button type="button" class="btn btn-ok-soft btn-sm btn-primary-act btn-jump-workout" data-day-idx="${art.imported_day_index || 0}">
                   ${UI_ICONS.check}<span>已替换 · 去训练</span>${UI_ICONS.arrowRight}
                 </button>`
              : `<button type="button" class="btn btn-accent btn-sm btn-primary-act btn-apply-swap"
                   data-msg-id="${msgId}" data-art-id="${escapeHtml(art.id)}">
                   ${UI_ICONS.swap}<span>替换到今日训练</span>
                 </button>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderAssistantMessageHtml(m) {
  const hasArtifacts = Array.isArray(m.artifacts) && m.artifacts.length > 0;
  const artifactsHtml = hasArtifacts
    ? m.artifacts
        .map((art) => (art.kind === "workout_plan" ? renderWorkoutPlanArtifact(m.id, art) : renderSwapArtifact(m.id, art)))
        .join("")
    : "";

  return `
    <div class="msg-row assistant" data-msg-id="${m.id}">
      <div class="msg-ai-wrap">
        <span class="msg-ai-sender">${BRAND.logoSvg(15, "var(--muted)", "var(--accent)")}<span>UP 教练</span></span>
        <div class="msg-ai-prose">${renderMarkdown(m.content)}</div>
        ${renderSourcesBlock(m.sources)}
        ${artifactsHtml}
      </div>
    </div>
  `;
}

function ensureQuickBarRendered() {
  const box = $("chat-quick-chips");
  if (!box || box.childElementCount > 0) return;
  box.innerHTML = QUICK_PILLS.map(
    (q, idx) => `<button type="button" class="quick-pill" data-qpill="${idx}">${q.label}</button>`
  ).join("");
  box.querySelectorAll("[data-qpill]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = QUICK_PILLS[Number(btn.dataset.qpill)];
      if (item) sendChatMessage(item.prompt);
    });
  });
}

function renderChatTab() {
  renderWebToggle();
  const msgs = store.state.chatMessages || [];
  const emptyEl = $("chat-empty-state");
  const quickBar = $("chat-quick-bar");
  const feed = $("chat-messages");

  if (!msgs.length) {
    quickBar.classList.add("hidden");
    emptyEl.classList.remove("hidden");
    feed.innerHTML = "";
    emptyEl.innerHTML = `
      <div class="coach-hero-intro">
        <span class="coach-avatar">${BRAND.logoSvg(28, "var(--hero-text)", "var(--hero-accent)")}</span>
        <h2 class="coach-welcome-title">今天想练什么？</h2>
      </div>
      <div class="starter-grid">
        ${STARTER_PROMPTS.map(
          (s, idx) => `
            <button type="button" class="starter-card" data-starter-idx="${idx}">
              <div class="starter-title">${s.title}</div>
              <div class="muted">${s.sub}</div>
            </button>
          `
        ).join("")}
      </div>
    `;
    emptyEl.querySelectorAll("[data-starter-idx]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const item = STARTER_PROMPTS[Number(btn.dataset.starterIdx)];
        if (item) sendChatMessage(item.prompt);
      });
    });
    return;
  }

  emptyEl.classList.add("hidden");
  quickBar.classList.remove("hidden");
  ensureQuickBarRendered();

  feed.innerHTML = msgs
    .map((m) =>
      m.role === "user"
        ? `<div class="msg-row user"><div class="msg-user-bubble">${escapeHtml(m.content)}</div></div>`
        : renderAssistantMessageHtml(m)
    )
    .join("");

  bindChatArtifactEvents(feed);
  scrollPageToBottom();
}

function bindChatArtifactEvents(container) {
  container.querySelectorAll(".btn-art-day").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.artifactDayCursor[btn.dataset.artId] = Number(btn.dataset.dayIdx);
      renderChatTab();
    });
  });

  container.querySelectorAll(".btn-import-plan").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const msgId = Number(btn.dataset.msgId);
      const artId = btn.dataset.artId;
      const importMode = btn.dataset.importMode;
      const msg = (store.state.chatMessages || []).find((m) => m.id === msgId);
      const art = msg?.artifacts?.find((a) => a.id === artId);
      if (!art) return;

      let targetDayIdx = 0;
      let savedPlanId = null;

      if (importMode === "append_day" && art.days?.length) {
        const day0 = art.plan_draft?.days?.[0] || art.days[0];
        const res = await store.importPlanDayToActive(day0, {
          planName: art.name,
          rationale: art.rationale,
          estimatedMinutes: art.days[0]?.estimated_minutes || 45,
        });
        targetDayIdx = res.dayIndex;
        savedPlanId = res.plan?.id || null;
      } else {
        const saved = await store.savePlan(art.plan_draft, art.validation || { ok: true, estimated_minutes_by_day: {} }, true);
        targetDayIdx = 0;
        savedPlanId = saved.id;
      }

      await store.updateChatArtifact(msgId, artId, {
        status: "imported",
        imported_plan_id: savedPlanId,
        imported_day_index: targetDayIdx,
      });

      ui.selectedDayIndex = targetDayIdx;
      ui.tempSwaps = {};
      ui.expandedItemId = null;
      refreshHeader();

      if (importMode === "replace_all_stay") {
        showToast("已导入今日训练");
        renderChatTab();
      } else {
        showToast("已导入，开始训练");
        switchTab("workout");
      }
    });
  });

  container.querySelectorAll(".btn-apply-swap").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const msgId = Number(btn.dataset.msgId);
      const artId = btn.dataset.artId;
      const msg = (store.state.chatMessages || []).find((m) => m.id === msgId);
      const art = msg?.artifacts?.find((a) => a.id === artId);
      if (!art) return;

      const res = await store.applyExerciseSwapToActive({
        targetExerciseName: art.target_exercise_name,
        equipmentId: art.equipment_id,
        replacementExerciseName: art.replacement_exercise_name,
        targetSets: art.target_sets,
        targetReps: art.target_reps,
        restSec: art.rest_sec,
      });

      if (!res.matched) {
        showToast(res.reason, 3200);
        return;
      }

      await store.updateChatArtifact(msgId, artId, {
        status: "imported",
        imported_day_index: res.dayIndex,
      });
      ui.selectedDayIndex = res.dayIndex;
      delete ui.tempSwaps[res.itemId];
      showToast(`已替换为「${art.replacement_exercise_name}」`);
      switchTab("workout");
    });
  });

  container.querySelectorAll(".btn-jump-workout").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.selectedDayIndex = Number(btn.dataset.dayIdx || 0);
      switchTab("workout");
    });
  });
}

function setSendButtonState(streaming) {
  const btn = $("btn-send-chat");
  if (!btn) return;
  btn.disabled = false;
  btn.classList.toggle("is-stop", streaming);
  btn.innerHTML = streaming ? UI_ICONS.stop : UI_ICONS.send;
  btn.setAttribute("aria-label", streaming ? "停止生成" : "发送");
}

async function sendChatMessage(text) {
  const msg = String(text || "").trim();
  if (!msg || ui.chatBusy) return;
  ui.chatBusy = true;
  ui.chatAbortController = new AbortController();
  setSendButtonState(true);

  $("chat-empty-state").classList.add("hidden");
  $("chat-quick-bar").classList.remove("hidden");
  ensureQuickBarRendered();
  const feed = $("chat-messages");

  feed.insertAdjacentHTML("beforeend", `<div class="msg-row user"><div class="msg-user-bubble">${escapeHtml(msg)}</div></div>`);
  const thinkingId = `thinking-${Date.now()}`;
  feed.insertAdjacentHTML(
    "beforeend",
    `<div id="${thinkingId}" class="msg-row assistant">
       <div class="msg-ai-wrap">
         <span class="msg-ai-sender">${BRAND.logoSvg(15, "var(--muted)", "var(--accent)")}<span>UP 教练</span></span>
         <div class="msg-ai-prose" id="${thinkingId}-prose">
           <div class="thinking-pulse">
             <span class="pulse-dots"><span></span><span></span><span></span></span>
             <span id="${thinkingId}-status">思考中...</span>
           </div>
         </div>
       </div>
     </div>`
  );
  scrollPageToBottom();

  let latestStreamText = "";
  let rafScheduled = false;
  const flushStreamUi = () => {
    rafScheduled = false;
    const proseEl = $(`${thinkingId}-prose`);
    if (!proseEl || !latestStreamText) return;
    proseEl.classList.add("streaming-prose");
    proseEl.innerHTML = renderMarkdown(latestStreamText);
    scrollPageToBottom();
  };

  try {
    const res = await agent.chat(msg, {
      signal: ui.chatAbortController.signal,
      onEvent: (ev) => {
        if (ev.type === "tool_start") {
          const st = $(`${thinkingId}-status`);
          if (st) st.textContent = LIVE_TOOL_STATUS[ev.tool] || "正在处理...";
        } else if (ev.type === "text_delta") {
          latestStreamText = ev.fullText;
          if (!rafScheduled) {
            rafScheduled = true;
            requestAnimationFrame(flushStreamUi);
          }
        }
      },
    });
    const savedMsg = store.state.chatMessages[store.state.chatMessages.length - 1];
    const el = $(thinkingId);
    if (el && savedMsg) {
      const flagHtml = res.red_flags?.length
        ? `<div class="danger-box" style="margin-bottom:8px">${UI_ICONS.alert}<span>如出现急性疼痛或不适，请立即停止负重动作，安全优先。</span></div>`
        : "";
      el.outerHTML = flagHtml + renderAssistantMessageHtml(savedMsg);
      bindChatArtifactEvents(feed);
    } else {
      renderChatTab();
    }
    refreshHeader();
    scrollPageToBottom();
  } catch (err) {
    const el = $(thinkingId);
    if (err?.name === "AbortError") {
      if (latestStreamText.trim()) {
        await store.appendChatMessage("user", msg, []);
        await store.appendChatMessage("assistant", `${latestStreamText.trim()}\n\n*(已停止生成)*`, []);
        renderChatTab();
      } else if (el) {
        el.remove();
      }
      showToast("已停止生成");
    } else if (el) {
      if (err.code === "LLM_NOT_CONFIGURED") {
        el.innerHTML = `
          <div class="msg-ai-prose stack" style="gap:10px">
            <div class="sub-text">请先配置 DeepSeek API Key 后开始对话。</div>
            <button type="button" class="btn btn-accent btn-sm btn-chat-open-api">${UI_ICONS.key}<span>前往配置</span></button>
          </div>
        `;
        el.querySelector(".btn-chat-open-api")?.addEventListener("click", openApiSettingsSheet);
      } else {
        el.innerHTML = `<div class="msg-ai-prose"><div class="danger-box">${UI_ICONS.alert}<span>${escapeHtml(err.message)}</span></div></div>`;
      }
      scrollPageToBottom();
    }
  } finally {
    ui.chatBusy = false;
    ui.chatAbortController = null;
    setSendButtonState(false);
  }
}

/* ==================== Tab 4: 我的 ==================== */
function renderAnatomicalSvg(side, activeSlug) {
  const parts = side === "front" ? ANATOMY_SVG_DATA.front : ANATOMY_SVG_DATA.back;
  const outline = side === "front" ? ANATOMY_SVG_DATA.outlines.front : ANATOMY_SVG_DATA.outlines.back;
  const vb = side === "front" ? "40 88 648 1280" : "760 88 648 1280";

  const groupsHtml = parts
    .map((p) => {
      const isDecor = NON_MUSCLE_SLUGS.has(p.slug);
      const isActive = !isDecor && activeSlug === p.slug;
      const fill = isDecor
        ? p.slug === "hair"
          ? "var(--muted)"
          : "var(--surface-2)"
        : isActive
        ? "var(--accent)"
        : "var(--sub)";
      const opacity = isDecor ? (p.slug === "hair" ? "0.45" : "0.55") : isActive ? "1" : "0.38";
      const stroke = isActive ? "var(--text)" : "var(--canvas)";
      const sw = isActive ? "2.6" : "1.8";
      return `<g ${isDecor ? "" : `data-m="${p.slug}" class="muscle-zone"`} fill="${fill}" fill-opacity="${opacity}" stroke="${stroke}" stroke-width="${sw}" stroke-linejoin="round">${p.paths
        .map((d) => `<path d="${d}"/>`)
        .join("")}</g>`;
    })
    .join("");

  return `
    <svg viewBox="${vb}" class="anat-svg">
      <path d="${outline}" fill="var(--canvas)" stroke="var(--border-strong)" stroke-width="3.2" stroke-linejoin="round"/>
      ${groupsHtml}
    </svg>
  `;
}

function renderAnatomySection() {
  document.querySelectorAll(".anat-side-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.side === ui.anatomySide);
  });

  const sideMuscles =
    ui.anatomySide === "front"
      ? [
          ["chest", "胸大肌"],
          ["deltoids", "三角肌"],
          ["biceps", "二头肌"],
          ["abs", "腹直肌"],
          ["obliques", "腹斜肌"],
          ["quadriceps", "股四头肌"],
          ["adductors", "内收肌"],
          ["calves", "小腿"],
        ]
      : [
          ["trapezius", "斜方肌"],
          ["upper-back", "上背肌群"],
          ["lats", "背阔肌"],
          ["lower-back", "竖脊肌"],
          ["deltoids", "三角肌后束"],
          ["triceps", "肱三头肌"],
          ["gluteal", "臀肌"],
          ["hamstring", "腘绳肌"],
          ["calves", "小腿"],
        ];

  $("anatomy-muscle-chips").innerHTML = sideMuscles
    .map(
      ([id, label]) =>
        `<button data-m="${id}" type="button" class="filter-chip ${ui.selectedMuscle === id ? "active" : ""}">${label}</button>`
    )
    .join("");

  const m = MUSCLE_ATLAS_INFO[ui.selectedMuscle] || MUSCLE_ATLAS_INFO.lats;
  $("anatomy-stage").innerHTML = `
    <div class="anat-canvas">${renderAnatomicalSvg(ui.anatomySide, ui.selectedMuscle)}</div>
    <div class="stack" style="gap:9px">
      <div style="font-size:14.5px;font-weight:800;color:var(--accent);line-height:1.3">${escapeHtml(m.name)}</div>
      <div class="sub-text" style="font-size:12px;line-height:1.45">${escapeHtml(m.subs)}</div>
      <div class="stack" style="gap:4px">
        <div class="row-between" style="font-size:11.5px;font-weight:800">
          <span class="muted">维持 ${m.mv}</span>
          <span style="color:var(--ok)">最佳 ${escapeHtml(m.mav)} 组/周</span>
        </div>
        <div class="vol-bar">
          <div style="width:20%;background:var(--border-strong)"></div>
          <div style="width:22%;background:var(--gold)"></div>
          <div style="width:40%;background:var(--ok)"></div>
          <div style="width:18%;background:var(--accent)"></div>
        </div>
        <div class="row-between muted">
          <span>起效 ${m.mev}</span>
          <span>上限 ${m.mrv}</span>
        </div>
      </div>
      <div class="soft-box" style="font-size:12px;line-height:1.5">${escapeHtml(m.tip)}</div>
    </div>
  `;

  $("anatomy-muscle-chips").querySelectorAll("[data-m]").forEach((el) => {
    el.addEventListener("click", () => {
      ui.selectedMuscle = el.dataset.m;
      renderAnatomySection();
    });
  });
  $("anatomy-stage").querySelectorAll(".muscle-zone").forEach((el) => {
    el.addEventListener("click", () => {
      ui.selectedMuscle = el.dataset.m;
      renderAnatomySection();
    });
  });
}

function renderTrendSvg(points = []) {
  const W = 280;
  const H = 92;
  const padX = 16;
  const padY = 16;
  if (!points.length) return "";
  const vals = points.map((p) => p.est_1rm);
  const minV = Math.min(...vals);
  const maxV = Math.max(...vals);
  const span = Math.max(2, maxV - minV);

  const coords = points.map((p, idx) => {
    const x = points.length === 1 ? W / 2 : padX + ((W - padX * 2) * idx) / (points.length - 1);
    const y = H - padY - ((p.est_1rm - minV) / span) * (H - padY * 2);
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), ...p };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"}${c.x},${c.y}`).join(" ");
  const areaPath =
    coords.length > 1
      ? `${linePath} L${coords[coords.length - 1].x},${H - 6} L${coords[0].x},${H - 6} Z`
      : "";

  return `
    <svg class="trend-svg" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="upTrendGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="var(--accent)" stop-opacity="0.28" />
          <stop offset="100%" stop-color="var(--accent)" stop-opacity="0" />
        </linearGradient>
      </defs>
      ${areaPath ? `<path d="${areaPath}" fill="url(#upTrendGrad)" />` : ""}
      ${coords.length > 1 ? `<path d="${linePath}" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />` : ""}
      ${coords
        .map(
          (c, i) =>
            `<circle cx="${c.x}" cy="${c.y}" r="${i === coords.length - 1 ? 4.5 : 3}" fill="var(--accent)" stroke="var(--surface)" stroke-width="1.5" />`
        )
        .join("")}
    </svg>
  `;
}

function renderAnalyticsSection() {
  const el = $("profile-analytics-card");
  if (!el) return;
  const stats = store.getTrainingAnalytics({ days: 7 });
  const volLabel = stats.weekly_volume_kg >= 1000 ? `${(stats.weekly_volume_kg / 1000).toFixed(1)}t` : `${stats.weekly_volume_kg}kg`;

  if (stats.total_sets_all_time === 0) {
    el.innerHTML = `
      <div class="row-between">
        <h2 class="section-title">训练洞察</h2>
        <span class="muted">近 7 天</span>
      </div>
      <div class="stat-trio">
        <div class="stat-cell"><div class="stat-val">0</div><div class="stat-lbl">训练天数</div></div>
        <div class="stat-cell"><div class="stat-val">0</div><div class="stat-lbl">有效组数</div></div>
        <div class="stat-cell"><div class="stat-val">0kg</div><div class="stat-lbl">总容量</div></div>
      </div>
      <div class="muted">记录训练组后，自动生成周肌群容量与估算 1RM 进步曲线。</div>
    `;
    return;
  }

  const activeBars = stats.muscle_buckets.filter((b) => b.sets > 0);
  const displayBars = activeBars.length ? stats.muscle_buckets : stats.muscle_buckets.slice(0, 4);
  const barsHtml = displayBars
    .map((b) => {
      const pct = Math.min(100, Math.round((b.sets / b.mav) * 100));
      const reachedMev = b.sets >= b.mev;
      return `
        <div class="muscle-bar-row">
          <span style="font-weight:700;color:var(--sub)">${b.key}</span>
          <div class="muscle-bar-track">
            <div class="muscle-bar-fill ${reachedMev ? "ok" : ""}" style="width:${pct}%"></div>
          </div>
          <span class="muted" style="text-align:right">${b.sets}/${b.mav}组</span>
        </div>
      `;
    })
    .join("");

  let trendHtml = "";
  if (stats.exercise_trends.length) {
    if (ui.selectedTrendIdx >= stats.exercise_trends.length) ui.selectedTrendIdx = 0;
    const cur = stats.exercise_trends[ui.selectedTrendIdx];
    const deltaSign = cur.delta_1rm > 0 ? `+${cur.delta_1rm}` : `${cur.delta_1rm}`;
    trendHtml = `
      <div class="trend-box">
        <div class="chip-strip">
          ${stats.exercise_trends
            .map(
              (tr, idx) =>
                `<button type="button" data-trend-idx="${idx}" class="filter-chip ${idx === ui.selectedTrendIdx ? "active" : ""}">${escapeHtml(tr.exercise_name)}</button>`
            )
            .join("")}
        </div>
        <div class="row-between">
          <div>
            <span class="muted">估算最高 1RM</span>
            <div style="font-size:18px;font-weight:800;color:var(--accent)">${cur.best_1rm} kg</div>
          </div>
          <div style="text-align:right">
            <span class="muted">累计变化</span>
            <div style="font-size:13.5px;font-weight:800;color:${cur.delta_1rm >= 0 ? "var(--ok)" : "var(--gold)"}">${deltaSign} kg</div>
          </div>
        </div>
        ${renderTrendSvg(cur.points)}
      </div>
    `;
  }

  el.innerHTML = `
    <div class="row-between">
      <h2 class="section-title">训练洞察</h2>
      <span class="muted">近 7 天</span>
    </div>
    <div class="stat-trio">
      <div class="stat-cell"><div class="stat-val accent">${stats.weekly_days}</div><div class="stat-lbl">训练天数</div></div>
      <div class="stat-cell"><div class="stat-val">${stats.weekly_sets}</div><div class="stat-lbl">有效组数</div></div>
      <div class="stat-cell"><div class="stat-val">${volLabel}</div><div class="stat-lbl">总容量</div></div>
    </div>
    <div class="muscle-bar-list">${barsHtml}</div>
    ${trendHtml}
  `;

  el.querySelectorAll("[data-trend-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.selectedTrendIdx = Number(btn.dataset.trendIdx);
      renderAnalyticsSection();
    });
  });
}

function renderProfileTab() {
  const p = store.state.profile;
  const injuries = p.injuries_and_bans || [];

  $("profile-summary-card").innerHTML = `
    <div class="row-between">
      <div>
        <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em">${GOAL_LABELS[p.goal] || p.goal}</div>
        <div style="font-size:12.5px;opacity:0.75;margin-top:4px">${EXP_LABELS[p.experience_level] || p.experience_level} · 每周 ${p.days_per_week} 练 · ${p.session_minutes} 分钟</div>
      </div>
      <button id="btn-edit-profile" class="btn btn-hero-glass btn-sm" type="button">编辑</button>
    </div>
    ${
      injuries.length
        ? `<div class="hero-pills"><span class="hero-pill">${UI_ICONS.shield}<span>保护部位：${escapeHtml(injuries.join("、"))}</span></span></div>`
        : ""
    }
  `;
  $("btn-edit-profile").addEventListener("click", openProfileEditSheet);

  renderAnalyticsSection();

  const curTheme = store.state.settings.theme || "volt";
  $("profile-theme-strip").innerHTML = THEME_OPTIONS.map(
    (t) => `
      <button data-theme-card="${t.id}" type="button" class="theme-opt ${t.id === curTheme ? "active" : ""}">
        <div class="swatch-row">${t.swatches.map((c) => `<span class="swatch-dot" style="background:${c}"></span>`).join("")}</div>
        <strong style="font-size:13px">${t.name}</strong>
      </button>
    `
  ).join("");
  $("profile-theme-strip").querySelectorAll("[data-theme-card]").forEach((btn) => {
    btn.addEventListener("click", () => selectTheme(btn.dataset.themeCard, true));
  });

  renderAnatomySection();

  const ruleDocs = getRuleDocs(store.state.customRules || {});
  $("kb-stats-label").textContent = `${ruleDocs.length} 篇 · ${getExercises().length} 动作`;
  $("kb-bento-grid").innerHTML = ruleDocs
    .map((d) => {
      const m = KB_BADGE_META[d.slug] || { badge: "指南", tag: "" };
      return `
        <button data-open-rule="${d.slug}" type="button" class="kb-card">
          <div class="row-between" style="width:100%">
            <span class="kb-badge">${escapeHtml(m.badge)}</span>
            ${d.is_customized ? `<span class="muted">已改</span>` : ""}
          </div>
          <div>
            <strong style="font-size:13.5px">${escapeHtml(d.title)}</strong>
            <div class="muted" style="margin-top:3px">${escapeHtml(m.tag)}</div>
          </div>
        </button>
      `;
    })
    .join("");
  $("kb-bento-grid").querySelectorAll("[data-open-rule]").forEach((btn) => {
    btn.addEventListener("click", () => openRuleEditorSheet(btn.dataset.openRule));
  });

  const notes = store.state.personalNotes || [];
  $("personal-notes-list").innerHTML = notes.length
    ? notes
        .map(
          (n) => `
            <div class="soft-box stack" style="gap:4px">
              <div class="row-between">
                <strong style="font-size:13px">${escapeHtml(n.topic)}</strong>
                <button class="link-btn btn-del-note" data-id="${n.id}" type="button">删除</button>
              </div>
              <div class="sub-text">${escapeHtml(n.content)}</div>
            </div>
          `
        )
        .join("")
    : `<div class="muted">记录座椅感受、发力习惯，UP 教练会自动记住。</div>`;
  $("personal-notes-list").querySelectorAll(".btn-del-note").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await store.deletePersonalNote(btn.dataset.id);
      renderProfileTab();
    });
  });

  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const isStandalone = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;

  $("profile-settings-list").innerHTML = `
    <button type="button" class="list-row" id="row-api-settings">
      <span class="list-row-icon">${UI_ICONS.key}</span>
      <div class="list-row-body">
        <div class="list-row-title">DeepSeek API 配置</div>
        <div class="muted">${store.isLlmConfigured() ? "已连接" : "未配置"}</div>
      </div>
      <span class="list-row-chevron">${UI_ICONS.chevronRight}</span>
    </button>
    <button type="button" class="list-row" id="row-backup-sheet">
      <span class="list-row-icon">${UI_ICONS.database}</span>
      <div class="list-row-body">
        <div class="list-row-title">数据备份与管理</div>
        <div class="muted">导出、恢复或重置</div>
      </div>
      <span class="list-row-chevron">${UI_ICONS.chevronRight}</span>
    </button>
    ${
      !isNative && !isStandalone
        ? `<button type="button" class="list-row" id="row-pwa-guide">
             <span class="list-row-icon">${UI_ICONS.smartphone}</span>
             <div class="list-row-body">
               <div class="list-row-title">添加到手机桌面</div>
               <div class="muted">全屏使用</div>
             </div>
             <span class="list-row-chevron">${UI_ICONS.chevronRight}</span>
           </button>`
        : ""
    }
    <button type="button" class="list-row" id="row-replay-splash">
      <span class="list-row-icon">${BRAND.logoSvg(18, "var(--text)", "var(--accent)")}</span>
      <div class="list-row-body">
        <div class="list-row-title">重播启动动画</div>
      </div>
      <span class="list-row-chevron">${UI_ICONS.chevronRight}</span>
    </button>
  `;
  $("row-api-settings").addEventListener("click", openApiSettingsSheet);
  $("row-backup-sheet").addEventListener("click", openBackupSheet);
  $("row-pwa-guide")?.addEventListener("click", openPwaInstallSheet);
  $("row-replay-splash").addEventListener("click", playSplashAnimation);
}

function openAddNoteSheet() {
  const html = `
    <form id="sheet-note-form" class="stack">
      <label class="field-label">主题
        <input id="sn-topic" type="text" class="text-input" placeholder="如：坐姿划船机配重偏重" required />
      </label>
      <label class="field-label">记录内容
        <textarea id="sn-content" rows="3" class="text-input" placeholder="如：比平时减 10kg 更有背阔肌发力感" required></textarea>
      </label>
      <button class="btn btn-accent" type="submit">保存笔记</button>
    </form>
  `;
  openDynamicSheet("新增训练笔记", html, () => {
    $("sheet-note-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await store.addPersonalNote({
        topic: $("sn-topic").value.trim(),
        content: $("sn-content").value.trim(),
      });
      closeDynamicSheet();
      showToast("已保存");
      renderProfileTab();
    });
  });
}

function openProfileEditSheet() {
  const p = store.state.profile;
  const html = `
    <form id="sheet-profile-form" class="stack">
      <label class="field-label">训练目标
        <select id="sp-goal" class="text-input">
          <option value="hypertrophy" ${p.goal === "hypertrophy" ? "selected" : ""}>增肌塑形</option>
          <option value="fat_loss" ${p.goal === "fat_loss" ? "selected" : ""}>减脂保肌</option>
          <option value="strength" ${p.goal === "strength" ? "selected" : ""}>力量提升</option>
          <option value="general_fitness" ${p.goal === "general_fitness" ? "selected" : ""}>综合体能</option>
        </select>
      </label>
      <div class="grid-2">
        <label class="field-label">每周天数
          <input id="sp-days" type="number" min="1" max="7" class="text-input" value="${p.days_per_week}" />
        </label>
        <label class="field-label">单次时长（分）
          <input id="sp-min" type="number" min="20" max="150" step="5" class="text-input" value="${p.session_minutes}" />
        </label>
      </div>
      <label class="field-label">训练阶段
        <select id="sp-exp" class="text-input">
          <option value="beginner" ${p.experience_level === "beginner" ? "selected" : ""}>新手</option>
          <option value="intermediate" ${p.experience_level === "intermediate" ? "selected" : ""}>进阶</option>
          <option value="advanced" ${p.experience_level === "advanced" ? "selected" : ""}>资深</option>
        </select>
      </label>
      <label class="field-label">不适 / 保护部位
        <input id="sp-injuries" type="text" class="text-input" value="${escapeHtml((p.injuries_and_bans || []).join("、"))}" placeholder="如：左肩不适、右膝微痛" />
      </label>
      <label class="field-label">不喜欢的动作
        <input id="sp-disliked" type="text" class="text-input" value="${escapeHtml((p.preferences?.disliked_exercises || []).join("、"))}" placeholder="如：波比跳" />
      </label>
      <button class="btn btn-accent" type="submit">保存</button>
    </form>
  `;
  openDynamicSheet("编辑训练档案", html, () => {
    $("sheet-profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await store.updateProfile({
        goal: $("sp-goal").value,
        days_per_week: Number($("sp-days").value),
        session_minutes: Number($("sp-min").value),
        experience_level: $("sp-exp").value,
        injuries_and_bans: splitList($("sp-injuries").value),
        preferences: { disliked_exercises: splitList($("sp-disliked").value) },
      });
      closeDynamicSheet();
      showToast("已保存");
      renderProfileTab();
    });
  });
}

function openRuleEditorSheet(slug) {
  const doc = getRuleDocs(store.state.customRules || {}).find((d) => d.slug === slug);
  if (!doc) return;
  let editMode = false;

  const renderBody = () => {
    const body = $("dyn-sheet-body");
    if (!editMode) {
      body.innerHTML = `
        <div class="row-between">
          <span class="muted">${escapeHtml(doc.summary)}</span>
          <button id="sheet-rule-to-edit" class="btn btn-soft btn-sm" type="button">编辑</button>
        </div>
        <div class="soft-box" style="padding:15px">${renderMarkdown(doc.content)}</div>
      `;
      $("sheet-rule-to-edit").addEventListener("click", () => {
        editMode = true;
        renderBody();
      });
    } else {
      body.innerHTML = `
        <textarea id="sheet-rule-textarea" rows="14" class="text-input code-area">${escapeHtml(doc.content)}</textarea>
        <div class="grid-2">
          <button id="sheet-rule-save" class="btn btn-accent btn-sm" type="button">保存</button>
          <button id="sheet-rule-reset" class="btn btn-outline btn-sm" type="button">恢复默认</button>
        </div>
      `;
      $("sheet-rule-save").addEventListener("click", async () => {
        await store.saveCustomRule(slug, $("sheet-rule-textarea").value);
        closeDynamicSheet();
        showToast("已保存");
        renderProfileTab();
      });
      $("sheet-rule-reset").addEventListener("click", async () => {
        if (!confirm("恢复默认指南？")) return;
        await store.resetCustomRule(slug);
        closeDynamicSheet();
        showToast("已恢复默认");
        renderProfileTab();
      });
    }
  };

  openDynamicSheet(doc.title, "", renderBody);
}

function openApiSettingsSheet() {
  const cfg = store.state.settings;
  const html = `
    <p class="muted" style="margin:0">API Key 仅保存在你的设备本地。</p>
    <form id="sheet-api-form" class="stack">
      <label class="field-label">API Key *
        <input id="s-api-key" type="password" class="text-input" value="${escapeHtml(cfg.apiKey || "")}" placeholder="sk-..." autocomplete="off" />
      </label>
      <div class="grid-2">
        <label class="field-label">对话 / 识图模型
          <input id="s-vision-model" type="text" class="text-input" value="${escapeHtml(cfg.visionModel || "deepseek-flash")}" />
        </label>
        <label class="field-label">排课模型
          <input id="s-planner-model" type="text" class="text-input" value="${escapeHtml(cfg.plannerModel || "deepseek-flash")}" />
        </label>
      </div>
      <label class="field-label">接口地址
        <input id="s-base-url" type="url" class="text-input" value="${escapeHtml(cfg.baseUrl || "https://api.deepseek.com")}" />
      </label>
      <div class="grid-2">
        <button class="btn btn-accent btn-sm" type="submit">保存</button>
        <button id="s-btn-test" class="btn btn-soft btn-sm" type="button">测试连接</button>
      </div>
    </form>
  `;
  openDynamicSheet("DeepSeek API 配置", html, () => {
    const saveForm = async () => {
      const vm = $("s-vision-model").value.trim() || "deepseek-flash";
      await store.updateSettings({
        apiKey: $("s-api-key").value.trim(),
        visionModel: vm,
        chatModel: vm,
        plannerModel: $("s-planner-model").value.trim() || "deepseek-flash",
        baseUrl: $("s-base-url").value.trim() || "https://api.deepseek.com",
      });
      refreshHeader();
      if (ui.activeTab === "profile") renderProfileTab();
    };
    $("sheet-api-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      await saveForm();
      closeDynamicSheet();
      showToast("已保存");
    });
    $("s-btn-test").addEventListener("click", async () => {
      const btn = $("s-btn-test");
      btn.disabled = true;
      try {
        await saveForm();
        await llm.testConnection();
        showToast("连接正常");
      } catch (err) {
        showToast(err.message, 3800);
      } finally {
        btn.disabled = false;
      }
    });
  });
}

async function resetAllDataKeepKey() {
  if (!confirm("确定清空所有器械、计划、打卡与聊天记录？（API Key 与皮肤会保留）")) return;
  const keepSettings = { ...store.state.settings };
  const fresh = new LocalStore(true);
  await fresh.init();
  const bundle = await fresh.exportBackup({ includeApiKey: false });
  bundle.state.settings = { ...bundle.state.settings, ...keepSettings };
  await store.importBackup(bundle);
  ui.activeSession = null;
  ui.sessionSets = [];
  ui.tempSwaps = {};
  ui.expandedItemId = null;
  updateSessionBar();
  applyThemeFromSettings();
  refreshHeader();
  closeDynamicSheet();
  showToast("已清空数据");
  if (ui.activeTab === "equipment") await renderEquipmentTab();
  else if (ui.activeTab === "workout") renderWorkoutTab();
  else if (ui.activeTab === "chat") renderChatTab();
  else renderProfileTab();
}

function openBackupSheet() {
  const html = `
    <p class="muted" style="margin:0">导出包含器械、照片、计划与记录的备份文件（自动去除 API Key）。</p>
    <div class="grid-2">
      <button id="sheet-export-json" class="btn btn-accent btn-sm" type="button">导出备份</button>
      <button id="sheet-import-json" class="btn btn-outline btn-sm" type="button">恢复备份</button>
    </div>
    <button id="sheet-reset-all" class="btn btn-danger btn-sm" type="button" style="margin-top:4px">清空全部数据</button>
  `;
  openDynamicSheet("数据备份与管理", html, () => {
    $("sheet-export-json").addEventListener("click", async () => {
      const bundle = await store.exportBackup({ includeApiKey: false });
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `up-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("开始下载备份");
    });
    $("sheet-import-json").addEventListener("click", () => {
      closeDynamicSheet();
      $("import-backup-input").click();
    });
    $("sheet-reset-all").addEventListener("click", resetAllDataKeepKey);
  });
}

function openPwaInstallSheet() {
  const html = `
    <div class="soft-box stack" style="gap:6px">
      <div class="sub-text" style="line-height:1.7">
        1. 用 Safari 打开本页面；<br>
        2. 点底部 <strong>分享按钮</strong> → 选择 <strong>添加到主屏幕</strong>；<br>
        3. 从桌面图标进入即可全屏使用。
      </div>
    </div>
  `;
  openDynamicSheet("添加到手机桌面", html);
}

/* ==================== 全局事件绑定与启动 ==================== */
function bindEvents() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  $("btn-web-toggle").addEventListener("click", toggleWebSearch);
  $("btn-brand-replay").addEventListener("click", playSplashAnimation);
  $("splash-screen").addEventListener("click", finishSplashImmediately);
  $("btn-quick-theme").addEventListener("click", openThemeSheet);
  $("btn-quick-mode").addEventListener("click", toggleDarkMode);
  $("btn-profile-mode").addEventListener("click", toggleDarkMode);
  $("llm-badge").addEventListener("click", openApiSettingsSheet);
  $("btn-open-note-sheet").addEventListener("click", openAddNoteSheet);

  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => $(btn.dataset.close).classList.add("hidden"));
  });
  document.querySelectorAll(".modal-backdrop").forEach((bg) => {
    bg.addEventListener("click", (e) => {
      if (e.target === bg) bg.classList.add("hidden");
    });
  });

  for (const id of ["camera-photo-input", "gallery-photo-input"]) {
    $(id).addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      handlePhotoSelected(file);
    });
  }

  $("btn-open-manual-eq").addEventListener("click", () => {
    $("man-photo-id").value = "";
    $("manual-eq-form").reset();
    $("modal-manual-eq").classList.remove("hidden");
  });

  $("manual-eq-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const eq = await store.addEquipment({
      name: $("man-name").value.trim(),
      resistance_type: $("man-resistance").value,
      zone: $("man-zone").value.trim(),
      primary_muscles: splitList($("man-muscles").value),
      movement_patterns: splitList($("man-patterns").value),
      supported_exercises: splitList($("man-exercises").value),
      weight_spec: $("man-weight").value.trim(),
      seat_note: $("man-seat").value.trim(),
      notes: $("man-notes").value.trim(),
      photo_id: $("man-photo-id").value || null,
    });
    $("modal-manual-eq").classList.add("hidden");
    showToast(`已添加：${eq.name}`);
    renderEquipmentTab();
  });

  let searchTimer = null;
  $("eq-search-input").addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderEquipmentTab, 180);
  });

  $("plan-gen-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const prog = $("plan-gen-progress");
    const btn = $("btn-submit-plan-gen");
    prog.classList.remove("hidden");
    btn.disabled = true;
    try {
      await generatePlanWithValidation({
        store,
        llm,
        customInstruction: $("plan-custom-instruction").value.trim(),
        autoActivate: true,
      });
      ui.selectedDayIndex = 0;
      ui.tempSwaps = {};
      ui.expandedItemId = null;
      $("modal-plan-gen").classList.add("hidden");
      showToast("训练计划已生成");
      renderWorkoutTab();
    } catch (err) {
      showToast(err.message, 4000);
    } finally {
      prog.classList.add("hidden");
      btn.disabled = false;
    }
  });

  $("btn-finish-session").addEventListener("click", async () => {
    if (!ui.activeSession) return;
    await store.finishSession(ui.activeSession.id, { duration_min: 50 });
    ui.activeSession = null;
    ui.sessionSets = [];
    updateSessionBar();
    showToast("今日已 UP");
    renderWorkoutTab();
  });

  const chatInput = $("chat-input");
  chatInput.addEventListener("input", autoResizeComposer);
  chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      $("chat-form").requestSubmit();
    }
  });
  $("chat-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (ui.chatBusy) {
      ui.chatAbortController?.abort();
      return;
    }
    const text = chatInput.value;
    chatInput.value = "";
    autoResizeComposer();
    await sendChatMessage(text);
  });
  $("btn-clear-chat-top").addEventListener("click", async () => {
    if (!confirm("开始新对话？")) return;
    await store.clearChat();
    renderChatTab();
  });

  document.querySelectorAll(".anat-side-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      ui.anatomySide = btn.dataset.side;
      ui.selectedMuscle = btn.dataset.side === "front" ? "chest" : "lats";
      renderAnatomySection();
    });
  });

  $("import-backup-input").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      await store.importBackup(JSON.parse(await file.text()));
      applyThemeFromSettings();
      refreshHeader();
      showToast("备份已恢复");
      if (ui.activeTab === "equipment") renderEquipmentTab();
      else if (ui.activeTab === "workout") renderWorkoutTab();
      else if (ui.activeTab === "chat") renderChatTab();
      else renderProfileTab();
    } catch (err) {
      showToast(`导入失败：${err.message}`, 3600);
    }
  });
}

function registerPwaServiceWorker() {
  const isNative = Boolean(window.Capacitor?.isNativePlatform?.());
  const isSecure = location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1";
  if (isNative || !isSecure || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

async function bootstrap() {
  await store.init();
  registerPwaServiceWorker();
  renderStaticIcons();
  applyThemeFromSettings();
  renderWebToggle();
  bindEvents();
  refreshHeader();
  playSplashAnimation();
  await renderEquipmentTab();
}

bootstrap();

const DB_NAME = "FitnessAgentLocalDB";
const DB_VERSION = 1;
const STATE_KEY = "main_state";

export function nowIso() {
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function createDefaultState() {
  const now = nowIso();
  return {
    schemaVersion: 1,
    nextIds: {
      equipment: 2,
      draft: 1,
      plan: 1,
      planDay: 1,
      planItem: 1,
      session: 1,
      set: 1,
      note: 1,
      chat: 1,
      audit: 1,
    },
    settings: {
      apiKey: "",
      baseUrl: "https://api.deepseek.com",
      visionModel: "deepseek-flash",
      chatModel: "deepseek-flash",
      plannerModel: "deepseek-flash",
      webSearchEnabled: true,
      theme: "volt",
      mode: "dark",
      brandVersion: 2,
    },
    profile: {
      goal: "hypertrophy",
      days_per_week: 3,
      session_minutes: 60,
      experience_level: "beginner",
      injuries_and_bans: [],
      preferences: { disliked_exercises: [] },
      updated_at: now,
    },
    equipment: [
      {
        id: 1,
        name: "徒手 / 自重",
        aliases: ["徒手", "自重", "bodyweight", "瑜伽垫"],
        category: "bodyweight",
        resistance_type: "bodyweight",
        brand_model: "内置通用",
        primary_muscles: ["胸", "核心", "腿", "背", "肩"],
        secondary_muscles: ["三头", "二头", "臀"],
        movement_patterns: ["horizontal_push", "squat", "hinge", "single_leg", "core", "vertical_pull"],
        supported_exercises: ["标准 / 上斜俯卧撑", "徒手深蹲", "箭步蹲", "臀桥", "死虫式 / 鸟狗式", "侧平板支撑"],
        attachments: [],
        weight_spec: "自重",
        seat_note: "",
        zone: "任意空地",
        photo_id: null,
        status: "available",
        is_builtin: true,
        notes: "系统内置：确保在器械较少或排队时始终可安排自重与核心动作。",
        created_at: now,
        updated_at: now,
      },
    ],
    drafts: [],
    plans: [],
    sessions: [],
    sets: [],
    personalNotes: [],
    customRules: {}, // slug -> custom markdown text
    chatMessages: [],
    conversationSummary: "",
    summarizedUpToId: 0,
    auditLogs: [],
  };
}

export function estimateOneRepMax(weightKg, reps) {
  const w = Number(weightKg || 0);
  const r = Number(reps || 0);
  if (w <= 0 || r <= 0) return 0;
  if (r === 1) return Number(w.toFixed(1));
  return Number((w * (1 + Math.min(r, 30) / 30)).toFixed(1));
}

class MemoryDriver {
  constructor() {
    this.kv = new Map();
    this.photos = new Map();
  }
  async init() {}
  async getState() {
    const raw = this.kv.get(STATE_KEY);
    return raw ? structuredClone(raw) : null;
  }
  async saveState(state) {
    this.kv.set(STATE_KEY, structuredClone(state));
  }
  async savePhoto(id, photoObj) {
    this.photos.set(id, structuredClone(photoObj));
  }
  async getPhoto(id) {
    return this.photos.get(id) || null;
  }
  async getAllPhotos() {
    return Object.fromEntries(this.photos.entries());
  }
  async deletePhoto(id) {
    this.photos.delete(id);
  }
  async clearPhotos() {
    this.photos.clear();
  }
}

class IndexedDBDriver {
  constructor() {
    this.db = null;
  }
  async init() {
    if (this.db) return;
    this.db = await new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("kv")) db.createObjectStore("kv");
        if (!db.objectStoreNames.contains("photos")) db.createObjectStore("photos");
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  _tx(storeName, mode, fn) {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async getState() {
    return (await this._tx("kv", "readonly", (s) => s.get(STATE_KEY))) || null;
  }
  async saveState(state) {
    await this._tx("kv", "readwrite", (s) => s.put(state, STATE_KEY));
  }
  async savePhoto(id, photoObj) {
    await this._tx("photos", "readwrite", (s) => s.put(photoObj, id));
  }
  async getPhoto(id) {
    return (await this._tx("photos", "readonly", (s) => s.get(id))) || null;
  }
  async getAllPhotos() {
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction("photos", "readonly");
      const store = tx.objectStore("photos");
      const out = {};
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          out[cursor.key] = cursor.value;
          cursor.continue();
        } else {
          resolve(out);
        }
      };
      req.onerror = () => reject(req.error);
    });
  }
  async deletePhoto(id) {
    await this._tx("photos", "readwrite", (s) => s.delete(id));
  }
  async clearPhotos() {
    await this._tx("photos", "readwrite", (s) => s.clear());
  }
}

export class LocalStore {
  constructor(forceMemory = false) {
    this.driver =
      !forceMemory && typeof indexedDB !== "undefined"
        ? new IndexedDBDriver()
        : new MemoryDriver();
    this.state = null;
    this.photoCache = new Map();
  }

  async init() {
    await this.driver.init();
    const existing = await this.driver.getState();
    if (existing) {
      const defaults = createDefaultState();
      this.state = {
        ...defaults,
        ...existing,
        nextIds: { ...defaults.nextIds, ...(existing.nextIds || {}) },
        settings: { ...defaults.settings, ...(existing.settings || {}) },
        profile: { ...defaults.profile, ...(existing.profile || {}) },
      };
      // 升级到 UP 品牌默认皮肤（碳纤柠黄 · 深），仅迁移一次，后续尊重用户手动切换
      if ((existing.settings?.brandVersion || 0) < 2) {
        this.state.settings.theme = "volt";
        this.state.settings.mode = "dark";
        this.state.settings.brandVersion = 2;
        await this.persist();
      }
    } else {
      this.state = createDefaultState();
      await this.persist();
    }
    return this.state;
  }

  async persist() {
    await this.driver.saveState(this.state);
  }

  nextId(bucket) {
    const id = this.state.nextIds[bucket] || 1;
    this.state.nextIds[bucket] = id + 1;
    return id;
  }

  isLlmConfigured() {
    const k = (this.state.settings.apiKey || "").trim();
    return Boolean(k) && k !== "sk-your-deepseek-api-key";
  }

  async updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    await this.persist();
    return this.state.settings;
  }

  async updateProfile(profileData) {
    this.state.profile = {
      ...this.state.profile,
      ...profileData,
      updated_at: nowIso(),
    };
    await this.persist();
    return this.state.profile;
  }

  async savePhoto(mainDataUrl, thumbDataUrl) {
    const id = `photo_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const obj = { main: mainDataUrl, thumb: thumbDataUrl, created_at: nowIso() };
    await this.driver.savePhoto(id, obj);
    this.photoCache.set(id, obj);
    return id;
  }

  async getPhoto(photoId) {
    if (!photoId) return null;
    if (this.photoCache.has(photoId)) return this.photoCache.get(photoId);
    const obj = await this.driver.getPhoto(photoId);
    if (obj) this.photoCache.set(photoId, obj);
    return obj;
  }

  listEquipment({ status = "", keyword = "", includeBuiltin = true } = {}) {
    let items = this.state.equipment.filter((e) => {
      if (status) return e.status === status;
      return e.status !== "removed";
    });
    if (!includeBuiltin) items = items.filter((e) => !e.is_builtin);
    const kw = (keyword || "").trim().toLowerCase();
    if (kw) {
      items = items.filter((it) =>
        [
          it.name,
          ...(it.aliases || []),
          ...(it.primary_muscles || []),
          ...(it.secondary_muscles || []),
          ...(it.supported_exercises || []),
          it.zone || "",
          it.notes || "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(kw)
      );
    }
    return [...items].sort((a, b) => Number(a.is_builtin) - Number(b.is_builtin) || b.id - a.id);
  }

  async addEquipment(payload) {
    const now = nowIso();
    const item = {
      id: this.nextId("equipment"),
      name: (payload.name || "未命名器械").trim(),
      aliases: payload.aliases || [],
      category: payload.category || "machine",
      resistance_type: payload.resistance_type || "pin_loaded",
      brand_model: payload.brand_model || "",
      primary_muscles: payload.primary_muscles || [],
      secondary_muscles: payload.secondary_muscles || [],
      movement_patterns: payload.movement_patterns || [],
      supported_exercises: payload.supported_exercises || [],
      attachments: payload.attachments || [],
      weight_spec: payload.weight_spec || "",
      seat_note: payload.seat_note || "",
      zone: payload.zone || "",
      photo_id: payload.photo_id || null,
      status: payload.status || "available",
      is_builtin: false,
      notes: payload.notes || "",
      created_at: now,
      updated_at: now,
    };
    this.state.equipment.push(item);
    await this.persist();
    return item;
  }

  async updateEquipment(id, patch) {
    const eq = this.state.equipment.find((e) => e.id === Number(id));
    if (!eq) throw new Error("器械不存在");
    if (eq.is_builtin && (patch.status === "broken" || patch.status === "removed")) {
      throw new Error("系统内置徒手项不可停用");
    }
    Object.assign(eq, patch, { updated_at: nowIso() });
    await this.persist();
    return eq;
  }

  async removeEquipment(id) {
    const eq = this.state.equipment.find((e) => e.id === Number(id));
    if (!eq) throw new Error("器械不存在");
    if (eq.is_builtin) throw new Error("系统内置徒手项不可删除");
    eq.status = "removed";
    eq.updated_at = nowIso();
    await this.persist();
    return true;
  }

  async addDraft({ photo_id, user_hint, extracted, uncertain_questions, similar_equipment }) {
    const draft = {
      id: this.nextId("draft"),
      photo_id: photo_id || null,
      user_hint: user_hint || "",
      extracted,
      uncertain_questions: uncertain_questions || [],
      similar_equipment: similar_equipment || [],
      status: "pending",
      confirmed_equipment_id: null,
      created_at: nowIso(),
    };
    this.state.drafts.unshift(draft);
    await this.persist();
    return draft;
  }

  listPendingDrafts() {
    return this.state.drafts.filter((d) => d.status === "pending");
  }

  async confirmDraft(draftId, payload) {
    const draft = this.state.drafts.find((d) => d.id === Number(draftId));
    if (!draft) throw new Error("草稿不存在");
    if (draft.status === "confirmed") throw new Error("草稿已确认入库");
    const eq = await this.addEquipment({ ...payload, photo_id: draft.photo_id });
    draft.status = "confirmed";
    draft.confirmed_equipment_id = eq.id;
    await this.persist();
    return eq;
  }

  async discardDraft(draftId) {
    const draft = this.state.drafts.find((d) => d.id === Number(draftId));
    if (!draft) return;
    draft.status = "discarded";
    await this.persist();
  }

  getActivePlan() {
    const active = this.state.plans.find((p) => p.is_active);
    if (!active) return null;
    const eqMap = new Map(this.state.equipment.map((e) => [e.id, e]));
    return {
      ...active,
      days: (active.days || []).map((day) => ({
        ...day,
        items: (day.items || []).map((it) => {
          const eq = eqMap.get(it.equipment_id);
          return {
            ...it,
            equipment_name: eq ? eq.name : `#${it.equipment_id}`,
            equipment_zone: eq ? eq.zone : "",
            equipment_seat_note: eq ? eq.seat_note : "",
            equipment_status: eq ? eq.status : "available",
            backup_items: (it.backup_items || []).map((b) => ({
              ...b,
              equipment_name: eqMap.get(b.equipment_id)?.name || `#${b.equipment_id}`,
            })),
          };
        }),
      })),
    };
  }

  async savePlan(planDraft, validation, activate = true) {
    const maxVersion = this.state.plans.reduce((acc, p) => Math.max(acc, p.version || 0), 0);
    if (activate) {
      for (const p of this.state.plans) p.is_active = false;
    }
    const plan = {
      id: this.nextId("plan"),
      name: planDraft.name || "专属周训练计划",
      version: maxVersion + 1,
      is_active: Boolean(activate),
      rationale: planDraft.rationale || "",
      validation_summary: validation,
      created_at: nowIso(),
      days: [...(planDraft.days || [])]
        .sort((a, b) => a.day_order - b.day_order)
        .map((d) => ({
          id: this.nextId("planDay"),
          day_order: d.day_order,
          title: d.title,
          target_muscles: d.target_muscles || [],
          estimated_minutes: validation.estimated_minutes_by_day?.[d.day_order] || 50,
          items: (d.items || []).map((it, idx) => ({
            id: this.nextId("planItem"),
            sort_order: idx + 1,
            exercise_name: it.exercise_name,
            movement_pattern: it.movement_pattern || "",
            equipment_id: Number(it.equipment_id),
            target_sets: Number(it.target_sets || 3),
            target_reps: String(it.target_reps || "8-12"),
            target_rir: String(it.target_rir || "1-2"),
            rest_sec: Number(it.rest_sec || 90),
            backup_items: (it.backup_items || []).map((b) => ({
              exercise_name: b.exercise_name,
              equipment_id: Number(b.equipment_id),
              note: b.note || "",
            })),
            cues: it.cues || "",
          })),
        })),
    };
    this.state.plans.unshift(plan);
    await this.persist();
    return this.getActivePlan() || plan;
  }

  async startSession({ plan_day_id = null, title = "" } = {}) {
    const today = todayIso();
    const session = {
      id: this.nextId("session"),
      plan_day_id,
      title: title || `${today} 训练`,
      workout_date: today,
      duration_min: 0,
      energy_and_pain_note: "",
      status: "in_progress",
      created_at: nowIso(),
    };
    this.state.sessions.unshift(session);
    await this.persist();
    return session;
  }

  async addWorkoutSet({ session_id, equipment_id, exercise_name, set_index, weight_kg, reps, rir = null, note = "" }) {
    const eq = this.state.equipment.find((e) => e.id === Number(equipment_id));
    if (!eq) throw new Error(`未找到 equipment_id=${equipment_id}`);
    const cleanName = String(exercise_name).trim();
    const w = Number(weight_kg || 0);
    const r = Number(reps || 0);
    const est1rm = estimateOneRepMax(w, r);

    const priorSets = this.state.sets.filter((s) => s.exercise_name === cleanName && Number(s.weight_kg) > 0);
    const prevBest1rm = priorSets.reduce((best, s) => Math.max(best, estimateOneRepMax(s.weight_kg, s.reps)), 0);
    const isPr = priorSets.length > 0 && est1rm > prevBest1rm;

    const row = {
      id: this.nextId("set"),
      session_id: Number(session_id),
      equipment_id: Number(equipment_id),
      equipment_name: eq.name,
      exercise_name: cleanName,
      set_index: Number(set_index || 1),
      weight_kg: w,
      reps: r,
      rir: rir === null || rir === "" || rir === undefined ? null : Number(rir),
      note: String(note || "").trim(),
      est_1rm: est1rm,
      is_pr: isPr,
      workout_date: todayIso(),
      created_at: nowIso(),
    };
    this.state.sets.unshift(row);
    await this.persist();
    return { ...row, prev_best_1rm: prevBest1rm };
  }

  async finishSession(sessionId, { duration_min = 50, energy_and_pain_note = "" } = {}) {
    const s = this.state.sessions.find((x) => x.id === Number(sessionId));
    if (!s) throw new Error("训练会话不存在");
    s.status = "completed";
    s.duration_min = Number(duration_min || 0);
    s.energy_and_pain_note = energy_and_pain_note;
    await this.persist();
    return s;
  }

  getRecentSets({ exercise_name = "", limit = 12 } = {}) {
    const kw = (exercise_name || "").trim().toLowerCase();
    let list = this.state.sets;
    if (kw) list = list.filter((s) => s.exercise_name.toLowerCase().includes(kw));
    return list.slice(0, limit);
  }

  async addPersonalNote({ topic, content, equipment_id = null, tags = [] }) {
    const eq = equipment_id ? this.state.equipment.find((e) => e.id === Number(equipment_id)) : null;
    const note = {
      id: this.nextId("note"),
      equipment_id: equipment_id ? Number(equipment_id) : null,
      equipment_name: eq ? eq.name : "",
      topic: String(topic).trim(),
      content: String(content).trim(),
      tags,
      created_at: nowIso(),
    };
    this.state.personalNotes.unshift(note);
    await this.persist();
    return note;
  }

  async deletePersonalNote(id) {
    this.state.personalNotes = this.state.personalNotes.filter((n) => n.id !== Number(id));
    await this.persist();
  }

  async saveCustomRule(slug, content) {
    this.state.customRules[slug] = content;
    await this.persist();
  }

  async resetCustomRule(slug) {
    delete this.state.customRules[slug];
    await this.persist();
  }

  async importPlanDayToActive(dayDraft, { planName = "AI 定制训练计划", rationale = "", estimatedMinutes = 45 } = {}) {
    const active = this.state.plans.find((p) => p.is_active) || this.state.plans[0];
    const buildItems = (items = []) =>
      items.map((it, idx) => ({
        id: this.nextId("planItem"),
        sort_order: idx + 1,
        exercise_name: it.exercise_name,
        movement_pattern: it.movement_pattern || "",
        equipment_id: Number(it.equipment_id),
        target_sets: Number(it.target_sets || 3),
        target_reps: String(it.target_reps || "8-12"),
        target_rir: String(it.target_rir || "1-2"),
        rest_sec: Number(it.rest_sec || 90),
        backup_items: (it.backup_items || []).map((b) => ({
          exercise_name: b.exercise_name,
          equipment_id: Number(b.equipment_id),
          note: b.note || "",
        })),
        cues: it.cues || "",
      }));

    if (!active) {
      const saved = await this.savePlan(
        {
          name: planName,
          rationale,
          days: [
            {
              day_order: 1,
              title: dayDraft.title || "AI 定制训练日",
              target_muscles: dayDraft.target_muscles || [],
              items: dayDraft.items || [],
            },
          ],
        },
        { ok: true, estimated_minutes_by_day: { 1: estimatedMinutes } },
        true
      );
      return { plan: saved, dayIndex: 0 };
    }

    const nextOrder = active.days.reduce((m, d) => Math.max(m, Number(d.day_order || 0)), 0) + 1;
    const newDay = {
      id: this.nextId("planDay"),
      day_order: nextOrder,
      title: dayDraft.title || `AI 加练日 ${nextOrder}`,
      target_muscles: dayDraft.target_muscles || [],
      estimated_minutes: estimatedMinutes,
      items: buildItems(dayDraft.items || []),
    };
    active.days.push(newDay);
    if (rationale && !active.rationale.includes(rationale)) {
      active.rationale = active.rationale ? `${active.rationale}\n\n[AI 追加日] ${rationale}` : rationale;
    }
    await this.persist();
    return { plan: this.getActivePlan(), dayIndex: active.days.length - 1 };
  }

  async applyExerciseSwapToActive({ targetExerciseName = "", equipmentId, replacementExerciseName, targetSets = null, targetReps = null, restSec = null }) {
    const active = this.state.plans.find((p) => p.is_active) || this.state.plans[0];
    if (!active) return { matched: false, reason: "当前没有激活的训练计划" };
    const eq = this.state.equipment.find((e) => e.id === Number(equipmentId) && e.status === "available");
    if (!eq) return { matched: false, reason: `器械 #${equipmentId} 不存在或不可用` };

    const targetKw = String(targetExerciseName || "").trim().toLowerCase();
    for (let dIdx = 0; dIdx < active.days.length; dIdx++) {
      const day = active.days[dIdx];
      const item = day.items.find((it) => {
        const name = String(it.exercise_name || "").toLowerCase();
        return targetKw && (name === targetKw || name.includes(targetKw) || targetKw.includes(name));
      });
      if (item) {
        item.exercise_name = String(replacementExerciseName || item.exercise_name).trim();
        item.equipment_id = eq.id;
        if (targetSets !== null && targetSets !== undefined) item.target_sets = Number(targetSets);
        if (targetReps) item.target_reps = String(targetReps);
        if (restSec !== null && restSec !== undefined) item.rest_sec = Number(restSec);
        await this.persist();
        return { matched: true, dayIndex: dIdx, itemId: item.id, plan: this.getActivePlan() };
      }
    }
    return { matched: false, reason: `未在当前计划中找到「${targetExerciseName}」` };
  }

  async appendChatMessage(role, content, tool_trace = [], extra = {}) {
    const msg = {
      id: this.nextId("chat"),
      role,
      content,
      tool_trace,
      response_kind: extra.response_kind || (extra.artifacts?.length ? "mixed" : "text"),
      artifacts: extra.artifacts || [],
      sources: extra.sources || [],
      created_at: nowIso(),
    };
    this.state.chatMessages.push(msg);
    if (this.state.chatMessages.length > 80) {
      this.state.chatMessages = this.state.chatMessages.slice(-80);
    }
    await this.persist();
    return msg;
  }

  async updateChatArtifact(messageId, artifactId, patch = {}) {
    const msg = this.state.chatMessages.find((m) => m.id === Number(messageId));
    if (!msg || !Array.isArray(msg.artifacts)) return null;
    const art = msg.artifacts.find((a) => a.id === artifactId);
    if (!art) return null;
    Object.assign(art, patch);
    await this.persist();
    return art;
  }

  getTrainingAnalytics({ days = 7 } = {}) {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - (Math.max(1, Number(days)) - 1));
    const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;

    const eqMap = new Map(this.state.equipment.map((e) => [e.id, e]));
    const recentSets = this.state.sets.filter((s) => (s.workout_date || "") >= cutoffIso);
    const activeDates = new Set(recentSets.map((s) => s.workout_date).filter(Boolean));
    const weeklyVolumeKg = Math.round(
      recentSets.reduce((sum, s) => sum + Math.max(0, Number(s.weight_kg || 0)) * Math.max(0, Number(s.reps || 0)), 0)
    );

    const muscleBuckets = [
      { key: "胸", mev: 8, mav: 16, sets: 0, re: /胸|卧推|夹胸|俯卧撑|chest|push/i },
      { key: "背", mev: 10, mav: 18, sets: 0, re: /背|下拉|划船|引体|斜方|lat|row|pull/i },
      { key: "腿臀", mev: 10, mav: 18, sets: 0, re: /腿|蹲|臀|硬拉|倒蹬|提踵|股四|腘绳|squat|hinge|leg/i },
      { key: "肩", mev: 8, mav: 16, sets: 0, re: /肩|推举|平举|面拉|三角肌|delt|shoulder/i },
      { key: "手臂", mev: 6, mav: 14, sets: 0, re: /二头|三头|弯举|臂屈伸|下压|bicep|tricep/i },
      { key: "核心", mev: 4, mav: 12, sets: 0, re: /腹|核心|平板|死虫|卷腹|core|abs/i },
    ];

    for (const s of recentSets) {
      const eq = eqMap.get(s.equipment_id);
      const hay = [s.exercise_name, ...(eq?.primary_muscles || []), ...(eq?.movement_patterns || [])].join(" ");
      for (const b of muscleBuckets) {
        if (b.re.test(hay)) {
          b.sets += 1;
          break;
        }
      }
    }

    // 统计各动作按日期聚合的估算 1RM 趋势（按记录数排序取前 6 个）
    const byExercise = new Map();
    for (const s of [...this.state.sets].reverse()) {
      const e1rm = estimateOneRepMax(s.weight_kg, s.reps);
      if (e1rm <= 0) continue;
      if (!byExercise.has(s.exercise_name)) byExercise.set(s.exercise_name, new Map());
      const dateMap = byExercise.get(s.exercise_name);
      const d = s.workout_date || todayIso();
      const prev = dateMap.get(d);
      if (!prev || e1rm > prev.est_1rm) {
        dateMap.set(d, { date: d, est_1rm: e1rm, weight_kg: Number(s.weight_kg), reps: Number(s.reps) });
      }
    }

    const exerciseTrends = [...byExercise.entries()]
      .map(([name, dMap]) => {
        const points = [...dMap.values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-12);
        const best1rm = points.reduce((m, p) => Math.max(m, p.est_1rm), 0);
        const first1rm = points[0]?.est_1rm || best1rm;
        const latest1rm = points[points.length - 1]?.est_1rm || best1rm;
        return {
          exercise_name: name,
          points,
          best_1rm: best1rm,
          latest_1rm: latest1rm,
          delta_1rm: Number((latest1rm - first1rm).toFixed(1)),
        };
      })
      .sort((a, b) => b.points.length - a.points.length || b.best_1rm - a.best_1rm)
      .slice(0, 6);

    return {
      weekly_days: activeDates.size,
      weekly_sets: recentSets.length,
      weekly_volume_kg: weeklyVolumeKg,
      total_sets_all_time: this.state.sets.length,
      muscle_buckets: muscleBuckets.map(({ key, mev, mav, sets }) => ({ key, mev, mav, sets })),
      exercise_trends: exerciseTrends,
    };
  }

  getTelemetrySummary() {
    const logs = this.state.auditLogs || [];
    const okLogs = logs.filter((l) => l.status === "ok");
    const avgLatency = okLogs.length ? Math.round(okLogs.reduce((s, l) => s + Number(l.latency_ms || 0), 0) / okLogs.length) : 0;
    const ttftLogs = okLogs.filter((l) => Number(l.ttft_ms || 0) > 0);
    const avgTtft = ttftLogs.length ? Math.round(ttftLogs.reduce((s, l) => s + Number(l.ttft_ms || 0), 0) / ttftLogs.length) : avgLatency;
    const totalTokens = logs.reduce((s, l) => s + Number(l.prompt_tokens || 0) + Number(l.completion_tokens || 0), 0);
    return {
      total_calls: logs.length,
      ok_calls: okLogs.length,
      error_calls: logs.length - okLogs.length,
      avg_latency_ms: avgLatency,
      avg_ttft_ms: avgTtft,
      total_tokens: totalTokens,
    };
  }

  async saveConversationSummary(summary, upToId) {
    this.state.conversationSummary = String(summary || "").trim();
    this.state.summarizedUpToId = Number(upToId || 0);
    await this.persist();
  }

  async clearChat() {
    this.state.chatMessages = [];
    this.state.conversationSummary = "";
    this.state.summarizedUpToId = 0;
    await this.persist();
  }

  async logAudit(entry) {
    this.state.auditLogs.unshift({
      id: this.nextId("audit"),
      created_at: nowIso(),
      ...entry,
    });
    if (this.state.auditLogs.length > 50) {
      this.state.auditLogs = this.state.auditLogs.slice(0, 50);
    }
    await this.persist();
  }

  async exportBackup({ includeApiKey = false } = {}) {
    const photos = await this.driver.getAllPhotos();
    const stateCopy = structuredClone(this.state);
    if (!includeApiKey && stateCopy.settings) {
      stateCopy.settings.apiKey = "";
    }
    return {
      app: "fitness-agent-android",
      exportedAt: nowIso(),
      state: stateCopy,
      photos,
    };
  }

  async importBackup(bundle) {
    if (!bundle || !bundle.state || !Array.isArray(bundle.state.equipment)) {
      throw new Error("备份文件格式不正确");
    }
    const currentKey = this.state.settings?.apiKey || "";
    const defaults = createDefaultState();
    this.state = {
      ...defaults,
      ...bundle.state,
      nextIds: { ...defaults.nextIds, ...(bundle.state.nextIds || {}) },
      settings: {
        ...defaults.settings,
        ...(bundle.state.settings || {}),
        apiKey: bundle.state.settings?.apiKey || currentKey,
      },
      profile: { ...defaults.profile, ...(bundle.state.profile || {}) },
    };
    await this.persist();
    await this.driver.clearPhotos();
    this.photoCache.clear();
    const photos = bundle.photos || {};
    for (const [pid, pobj] of Object.entries(photos)) {
      await this.driver.savePhoto(pid, pobj);
      this.photoCache.set(pid, pobj);
    }
    return true;
  }
}

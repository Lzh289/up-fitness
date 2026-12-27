export const BRAND = {
  name: "UP",
  coachName: "UP 教练",
  tagline: "每天，再向上一点。",
  SPLASH_SLOGANS: [
    { cn: "每天，再向上一点。", en: "A LITTLE FURTHER UP, EVERY DAY." },
    { cn: "日进一步，步步向上。", en: "ONE STEP FURTHER, UP EVERY DAY." },
    { cn: "把每一天，练成向上的曲线。", en: "TURN EVERY DAY INTO AN UPWARD CURVE." },
    { cn: "今天，比昨天再 UP 一点。", en: "BETTER THAN YESTERDAY. UP EVERY DAY." },
    { cn: "保持向上，日日如常。", en: "STAY UP. DAY BY DAY." },
    { cn: "日日练，日日上。", en: "SHOW UP. GO UP." },
    { cn: "每一组蓄力，都是为了向上突破。", en: "EVERY SET COILS FOR THE BREAKTHROUGH." },
    { cn: "不靠一时热血，只靠每天向上。", en: "NOT HYPE. JUST STEADY UP." },
    { cn: "今天的汗水，是明天的起点。", en: "TODAY'S WORK IS TOMORROW'S BASELINE." },
    { cn: "科学进阶，日日攀升。", en: "TRAIN SMART. CLIMB EVERY DAY." },
  ],
  logoSvg(size = 24, ringColor = "currentColor", arrowColor = "var(--hero-accent)") {
    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" fill="none" aria-hidden="true">
      <path d="M47.8 20.8A20 20 0 1 1 20.8 16.2" stroke="${ringColor}" stroke-opacity="0.62" stroke-width="5.8" stroke-linecap="round"/>
      <path d="M32 43V20" stroke="${arrowColor}" stroke-width="6.6" stroke-linecap="round"/>
      <path d="M22.5 28.5L32 18.5L41.5 28.5" stroke="${arrowColor}" stroke-width="6.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`;
  },
  splashSvg() {
    return `<svg class="splash-emblem-svg" viewBox="0 0 120 120" fill="none" aria-hidden="true">
      <circle class="splash-pulse-ring" cx="60" cy="60" r="36" stroke="var(--accent)" stroke-width="2" />
      <g class="splash-ring-group">
        <path class="splash-ring-arc" d="M89.6 39.6A37.5 37.5 0 1 1 39.0 31.0" stroke="var(--text)" stroke-opacity="0.42" stroke-width="9" stroke-linecap="round"/>
      </g>
      <g class="splash-trail-group">
        <line class="splash-trail-line" x1="60" y1="84" x2="60" y2="34" stroke="var(--accent)" stroke-width="4" stroke-linecap="round"/>
        <line class="splash-trail-side" x1="48" y1="74" x2="48" y2="46" stroke="var(--accent)" stroke-width="2" stroke-linecap="round"/>
        <line class="splash-trail-side" x1="72" y1="74" x2="72" y2="46" stroke="var(--accent)" stroke-width="2" stroke-linecap="round"/>
      </g>
      <g class="splash-arrow-group">
        <path d="M60 80V37" stroke="var(--accent)" stroke-width="10" stroke-linecap="round"/>
        <path d="M42.5 53.5L60 35L77.5 53.5" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
    </svg>`;
  },
};

export const THEME_OPTIONS = [
  {
    id: "volt",
    name: "碳纤柠黄",
    desc: "UP 主打 · 竞技硬核",
    defaultMode: "dark",
    swatches: ["#101114", "#1A1C21", "#D6F33A", "#4DC47E"],
  },
  {
    id: "terracotta",
    name: "哑光赤陶",
    desc: "精品工作室 · 温润高级",
    defaultMode: "light",
    swatches: ["#F6F3ED", "#1E1C1A", "#C64B30", "#2B7554"],
  },
  {
    id: "pine",
    name: "松柏古铜",
    desc: "黑金私教 · 沉稳轻奢",
    defaultMode: "light",
    swatches: ["#F4F1EA", "#173A2E", "#B07D37", "#2D7A56"],
  },
];

export const MACHINE_SVGS = {
  chest_press: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="10" y="12" width="12" height="36" rx="3" opacity="0.28" fill="currentColor"/><path d="M16 12v38M10 22h12M10 30h12M10 38h12"/><path d="M22 20h18l8 10"/><path d="M22 30h14l10 6"/><path d="M30 46h18M34 46v-12l-6-4"/><circle cx="48" cy="30" r="2.5" fill="currentColor"/></svg>`,
  lat_pulldown: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 52V12h30v6"/><rect x="10" y="24" width="10" height="22" rx="2" opacity="0.25" fill="currentColor"/><path d="M10 30h10M10 36h10M10 42h10"/><circle cx="44" cy="18" r="3"/><path d="M44 21v7M30 28h28M30 28l-3 4M58 28l3 4"/><path d="M36 50h16M40 42h8"/></svg>`,
  leg_press: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 50h40"/><path d="M16 50l10-14 14 2"/><path d="M22 36l26-20"/><path d="M44 12l10 14" stroke-width="3.5"/><circle cx="38" cy="24" r="6" opacity="0.25" fill="currentColor"/><circle cx="38" cy="24" r="6"/><circle cx="38" cy="24" r="2" fill="currentColor"/></svg>`,
  row_machine: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M10 48h44"/><path d="M18 48V24l8 6v18"/><path d="M26 30h16l6-10"/><rect x="44" y="18" width="10" height="24" rx="2" opacity="0.25" fill="currentColor"/><circle cx="38" cy="28" r="3" fill="currentColor"/><path d="M26 42h12"/></svg>`,
  dumbbell: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 32h24" stroke-width="4"/><rect x="13" y="18" width="7" height="28" rx="3" opacity="0.28" fill="currentColor"/><rect x="13" y="18" width="7" height="28" rx="3"/><rect x="6" y="23" width="6" height="18" rx="2.5"/><rect x="44" y="18" width="7" height="28" rx="3" opacity="0.28" fill="currentColor"/><rect x="44" y="18" width="7" height="28" rx="3"/><rect x="52" y="23" width="6" height="18" rx="2.5"/></svg>`,
  bike_cardio: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="44" cy="40" r="10" opacity="0.22" fill="currentColor"/><circle cx="44" cy="40" r="10"/><path d="M14 50h38"/><path d="M22 48l10-18h12"/><path d="M20 26h10M42 20h10l-4 10"/><circle cx="30" cy="42" r="4"/></svg>`,
  bodyweight: `<svg viewBox="0 0 64 64" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="44" width="48" height="6" rx="3" opacity="0.28" fill="currentColor"/><circle cx="44" cy="22" r="4"/><path d="M14 40l14-12 12 4 8 8M28 28l-2 12"/></svg>`,
};

export const UI_ICONS = {
  equipment: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8"/></svg>`,
  workout: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  chat: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  profile: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>`,
  camera: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>`,
  sun: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  timer: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M5 3 2 6M22 6l-3-3M10 2h4"/></svg>`,
  swap: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16"/></svg>`,
  shield: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  palette: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`,
  sparkles: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/></svg>`,
  send: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/></svg>`,
  flame: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  check: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`,
  arrowRight: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>`,
  chevronRight: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>`,
  key: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/></svg>`,
  database: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M3 5v14a9 3 0 0 0 18 0V5"/><path d="M3 12a9 3 0 0 0 18 0"/></svg>`,
  trash: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
  plus: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  image: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/></svg>`,
  importPlan: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m8 11 4 4 4-4"/><path d="M8 5H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-4"/></svg>`,
  alert: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  flask: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v7.31"/><path d="M14 9.3V2"/><path d="M8.5 2h7"/><path d="M14 9.3a6.5 6.5 0 1 1-4 0"/><path d="M5.52 16h12.96"/></svg>`,
  globe: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
  externalLink: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  smartphone: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/></svg>`,
  search: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
  note: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`,
  stop: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="3"/></svg>`,
};

/**
 * 根据器械名称、阻力类型、动作模式与主肌群智能匹配专属矢量图标、主题软底色和筛选分组。
 */
export function inferMachineVisual(eq = {}) {
  const hay = [
    eq.name || "",
    ...(eq.aliases || []),
    ...(eq.primary_muscles || []),
    ...(eq.movement_patterns || []),
    ...(eq.supported_exercises || []),
    eq.resistance_type || "",
    eq.category || "",
  ]
    .join(" ")
    .toLowerCase();

  if (eq.is_builtin || eq.resistance_type === "bodyweight" || /徒手|自重|瑜伽/.test(hay)) {
    return { iconKey: "bodyweight", group: "徒手", tint: "var(--surface-2)" };
  }
  if (eq.resistance_type === "cardio" || /单车|跑步|椭圆|楼梯|有氧|cardio|bike|treadmill/.test(hay)) {
    return { iconKey: "bike_cardio", group: "有氧", tint: "var(--gold-soft)" };
  }
  if (/划船|row|horizontal_pull/.test(hay)) {
    return { iconKey: "row_machine", group: "拉类", tint: "var(--ok-soft)" };
  }
  if (/下拉|引体|龙门|绳索|vertical_pull|pulldown|cable/.test(hay)) {
    return { iconKey: "lat_pulldown", group: "拉类", tint: "var(--ok-soft)" };
  }
  if (/倒蹬|腿举|深蹲|腿屈伸|腿弯举|臀|小腿|squat|hinge|leg|quad|hamstring/.test(hay)) {
    return { iconKey: "leg_press", group: "下肢", tint: "var(--gold-soft)" };
  }
  if (/哑铃|杠铃|壶铃|free_weight|dumbbell|barbell/.test(hay)) {
    return { iconKey: "dumbbell", group: /背|拉/.test(hay) ? "拉类" : "推类", tint: "var(--accent-soft)" };
  }
  if (/推胸|夹胸|蝴蝶|推肩|卧推|push|chest|shoulder/.test(hay)) {
    return { iconKey: "chest_press", group: "推类", tint: "var(--accent-soft)" };
  }
  return { iconKey: "dumbbell", group: "推类", tint: "var(--accent-soft)" };
}

export const MUSCLE_ATLAS_INFO = {
  chest: { name: "胸大肌 (Pectoralis Major)", subs: "锁骨部(上胸) · 胸骨部(中胸) · 腹部(下胸)", mv: 4, mev: 8, mav: "12–18", mrv: 22, tip: "30° 上斜配平推全覆盖，大臂与躯干呈 45°–60° 护肩。" },
  deltoids: { name: "三角肌 (Deltoids)", subs: "前束 · 中束(肩宽) · 后束(肩关节平衡)", mv: 4, mev: 8, mav: "14–20", mrv: 26, tip: "中束必配侧平举，后束配面拉/反向蝴蝶机维持拉:推 ≥ 1.5:1。" },
  trapezius: { name: "斜方肌 (Trapezius 上/中/下)", subs: "上斜方(提肩胛) · 中斜方(后缩) · 下斜方(下沉稳肩)", mv: 4, mev: 6, mav: "10–16", mrv: 22, tip: "宽距胸托划船练中斜方，面拉与 Y 举强化下斜方改善圆肩与肩撞击。" },
  "upper-back": { name: "冈下肌 / 大圆肌 / 菱形肌", subs: "冈下肌与小圆肌(肩袖外旋) · 大圆肌 · 菱形肌", mv: 4, mev: 8, mav: "12–18", mrv: 24, tip: "肩胛骨核心稳定与上背立体度关键：绳索面拉、外旋与宽距水平划船精准命中。" },
  lats: { name: "背阔肌 (Latissimus Dorsi)", subs: "上部纤维(宽握下拉) · 下部纤维(贴身窄距划船/单臂下拉)", mv: 6, mev: 10, mav: "14–20", mrv: 25, tip: "垂直下拉拉宽 + 贴身矢状面划船/直臂下压打透下背阔，先沉肩再屈肘。" },
  "lower-back": { name: "竖脊肌 (Erector Spinae 下背)", subs: "髂肋肌 · 最长肌 · 棘肌（脊柱抗屈曲稳定）", mv: 2, mev: 4, mav: "6–10", mrv: 14, tip: "RDL 与深蹲已有强等长刺激；腰痛敏感者优先胸托划船 + McGill Big 3 替代大负荷硬拉。" },
  biceps: { name: "肱二头肌 & 肱肌 (Biceps)", subs: "长头(上斜拉长位) · 短头(牧师凳) · 深层肱肌(锤式)", mv: 4, mev: 6, mav: "10–16", mrv: 22, tip: "上斜哑铃弯举拉长长头，对握锤式弯举补肱肌厚度且最护腕肘。" },
  triceps: { name: "肱三头肌 (Triceps 长/外/内三头)", subs: "长头(双关节过头伸展) · 外侧头 · 内侧头", mv: 4, mev: 6, mav: "10–16", mrv: 22, tip: "三头占上臂 2/3 体积；必须包含过头臂屈伸拉长长头 + 双头绳下压。" },
  forearm: { name: "前臂屈伸肌群 (Forearms)", subs: "肱桡肌 · 腕屈肌 · 腕伸肌", mv: 0, mev: 4, mav: "6–12", mrv: 18, tip: "网球/高尔夫球肘人群重拉背配助力带，并用 3-0-3 慢速轻重量腕伸屈康复。" },
  abs: { name: "腹直肌 (Rectus Abdominis)", subs: "上部与下部腱划分块 · 抗脊柱伸展", mv: 0, mev: 4, mav: "8–14", mrv: 18, tip: "跪姿绳索卷腹方便渐进负重；腰痛者优先死虫式/平板支撑抗伸展。" },
  obliques: { name: "腹内外斜肌 & 前锯肌 (Obliques)", subs: "腹外斜肌 · 腹内斜肌 · 前锯肌(稳肩胛)", mv: 0, mev: 4, mav: "6–12", mrv: 16, tip: "侧平板支撑与帕洛夫抗旋转推举 (Pallof Press) 高效安全，少做高速负重扭腰。" },
  gluteal: { name: "臀肌复合体 (臀大肌 & 臀中肌)", subs: "臀大肌(伸髋主动力) · 臀中/小肌(防骨盆倾斜与膝内扣)", mv: 4, mev: 6, mav: "10–16", mrv: 20, tip: "长长度(分腿蹲/RDL) + 缩短峰值(臀推)互补；强化臀中肌是改善膝前痛 PFPS 的核心。" },
  quadriceps: { name: "股四头肌 (Quadriceps 四头)", subs: "股直肌(双关节) · 股外侧肌 · 股内侧肌 VMO · 股中间肌", mv: 6, mev: 8, mav: "12–18", mrv: 20, tip: "深蹲/倒蹬练三头 + 坐姿腿屈伸补盲双关节股直肌；下蹲膝顺脚尖不内扣。" },
  adductors: { name: "大腿内收肌群 (Adductors)", subs: "大收肌(功能上的第四伸髋肌) · 长短收肌", mv: 0, mev: 4, mav: "6–12", mrv: 16, tip: "深幅度深蹲、宽距倒蹬与 RDL 已高度征召，髋内收机可针对性强化。" },
  hamstring: { name: "腘绳肌 (Hamstrings 四束)", subs: "股二头肌长头/短头 · 半腱肌 · 半膜肌", mv: 4, mev: 6, mav: "10–16", mrv: 20, tip: "必须兼顾髋铰链(RDL)与坐姿腿弯举（坐姿预拉长且唯一能覆盖股二头短头）。" },
  calves: { name: "小腿三头肌 (腓肠肌 & 比目鱼肌)", subs: "腓肠肌内外侧头(伸膝快肌) · 比目鱼肌(屈膝慢肌)", mv: 4, mev: 8, mav: "12–16", mrv: 20, tip: "站姿提踵 + 坐姿提踵双覆盖；底端停顿 1–2 秒消除跟腱弹性反冲。" },
  neck: { name: "颈后深浅肌群 (Neck)", subs: "头夹肌 · 胸锁乳突肌 · 颈椎稳定", mv: 0, mev: 2, mav: "4–8", mrv: 12, tip: "保持脊柱中立与等长抗阻即可，避免暴力过度后仰挤压颈椎。" },
  tibialis: { name: "胫骨前肌 (Tibialis Anterior)", subs: "踝背屈减速缓冲 · 防胫骨前痛", mv: 0, mev: 2, mav: "4–8", mrv: 12, tip: "靠墙勾脚背屈提胫可有效降低跑步与跳跃时的膝踝冲击。" },
};

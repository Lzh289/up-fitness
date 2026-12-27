import { DEFAULT_KB_DATA } from "./kb-data.js";

export const ACUTE_RED_FLAG_KEYWORDS = [
  "剧痛",
  "锐痛",
  "刺痛",
  "撕裂感",
  "麻木",
  "发麻",
  "腿麻",
  "脚麻",
  "手麻",
  "放射痛",
  "放射到",
  "电击痛",
  "过电感",
  "头晕",
  "眩晕",
  "眼前发黑",
  "胸闷",
  "胸痛",
  "呼吸困难",
  "拉伤",
  "扭伤",
  "肿胀",
  "淤血",
  "打软腿",
  "发软",
  "交锁",
  "卡顿",
  "弹响伴疼",
  "弹响伴痛",
  "突然弹响",
  "夜间痛醒",
  "大小便异常",
];

const KEYWORD_HINTS = [
  "胸", "上胸", "下胸", "背", "背阔", "斜方", "肩", "肩袖", "中束", "后束", "前锯肌",
  "腿", "股四", "股直肌", "腘绳", "臀", "臀中肌", "内收肌", "二头", "三头", "小腿", "胫前", "核心", "腹横肌",
  "热身", "ramp", "拉伸", "有氧", "zone 2", "hiit", "单车", "跑步", "爬坡",
  "减脂", "体脂", "增肌", "营养", "蛋白", "亮氨酸", "热量", "tdee", "碳水", "脂肪", "纤维", "水合", "电解质", "refeed", "平台期", "neat", "重组",
  "补剂", "肌酸", "咖啡因", "蛋白粉", "鱼油", "omega-3", "丙氨酸", "瓜氨酸", "胶原蛋白", "维生素d", "镁", "bcaa", "左旋肉碱", "促睾",
  "轻断食", "16+8", "16:8", "生酮", "碳水循环", "欺骗餐", "空腹有氧", "局部减脂", "合成窗口",
  "恢复", "睡眠", "doms", "酸痛", "冰浴", "减载", "deload",
  "康复", "疼痛", "peace", "love", "jill cook", "keith baar", "应力松弛", "silbernagel", "等长", "hsr", "mcgill", "pfps", "髌股", "腰痛", "网球肘", "跟腱", "髋", "fai", "颈椎", "拉伤",
  "容量", "高容量", "低容量", "分数计组", "fractional", "mev", "mav", "mrv", "rir", "力竭", "拉长位", "半程", "全程", "渐进", "分化", "超级组", "组间", "休息", "固定器械", "自由重量", "流派", "共识", "辟谣",
];

export function getMuscles() {
  return DEFAULT_KB_DATA.muscles;
}

export function getExercises() {
  return DEFAULT_KB_DATA.exercises;
}

export function getInjuryRules() {
  return DEFAULT_KB_DATA.injuryRules;
}

export function getRuleDocs(customRules = {}) {
  return DEFAULT_KB_DATA.ruleDocs.map((doc) => {
    const content = typeof customRules[doc.slug] === "string" ? customRules[doc.slug] : doc.content;
    return {
      ...doc,
      content,
      is_customized: typeof customRules[doc.slug] === "string",
      char_count: content.length,
    };
  });
}

export function getRuleDoc(slug, customRules = {}) {
  return getRuleDocs(customRules).find((d) => d.slug === slug) || null;
}

export function getApplicableInjuryRules(injuries = []) {
  if (!injuries || !injuries.length) return [];
  const joined = injuries.join(" ").toLowerCase();
  return getInjuryRules().filter((rule) =>
    (rule.match_keywords || []).some((kw) => joined.includes(kw.toLowerCase()))
  );
}

export function detectRedFlags(text = "") {
  if (!text) return [];
  return ACUTE_RED_FLAG_KEYWORDS.filter((kw) => text.includes(kw));
}

function splitTerms(query = "") {
  const raw = String(query)
    .split(/[\s,，、/+]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const expanded = [...raw];
  for (const term of raw) {
    for (const kw of KEYWORD_HINTS) {
      if (term.includes(kw) && !expanded.includes(kw)) expanded.push(kw);
    }
  }
  return expanded;
}

export function searchKnowledge({
  query = "",
  movementPattern = "",
  muscle = "",
  injuries = [],
  topic = "",
  personalNotes = [],
  customRules = {},
} = {}) {
  const terms = splitTerms(query);
  const topicClean = (topic || "").trim().toLowerCase();

  const matchedMuscles = getMuscles().filter((m) => {
    const hay = [
      m.id,
      m.name,
      ...(m.aliases || []),
      ...(m.subdivisions || []).map((s) => `${s.name} ${s.function} ${s.training_cue}`),
      m.biomechanics_notes || "",
    ]
      .join(" ")
      .toLowerCase();
    if (muscle && !hay.includes(muscle.toLowerCase())) return false;
    if (terms.length && !terms.some((t) => hay.includes(t))) return false;
    return true;
  });

  const matchedExercises = getExercises().filter((ex) => {
    if (movementPattern && ex.movement_pattern !== movementPattern) return false;
    if (muscle) {
      const allM = [
        ...(ex.primary_muscles || []),
        ...(ex.secondary_muscles || []),
        ...(ex.target_subdivisions || []),
      ].join(" ");
      if (!allM.includes(muscle)) return false;
    }
    const hay = [
      ex.name,
      ex.movement_pattern,
      ...(ex.aliases || []),
      ...(ex.primary_muscles || []),
      ...(ex.target_subdivisions || []),
      ...(ex.secondary_muscles || []),
      ...(ex.equipment_keywords || []),
      ex.cues || "",
    ]
      .join(" ")
      .toLowerCase();
    if (terms.length && !terms.some((t) => hay.includes(t))) return false;
    return true;
  });

  const topicMap = {
    programming: ["programming"],
    cardio_fat_loss: ["cardio_and_fat_loss"],
    cardio_and_fat_loss: ["cardio_and_fat_loss"],
    warmup_recovery: ["warmup_and_recovery"],
    warmup_and_recovery: ["warmup_and_recovery"],
    rehab: ["rehab_and_load_mgmt"],
    rehab_and_load_mgmt: ["rehab_and_load_mgmt"],
    nutrition: ["sports_nutrition_and_supplements"],
    supplements: ["sports_nutrition_and_supplements"],
    sports_nutrition_and_supplements: ["sports_nutrition_and_supplements"],
    consensus: ["mainstream_fitness_consensus"],
    mainstream_fitness_consensus: ["mainstream_fitness_consensus"],
  };
  const allowedSlugs = new Set(topicMap[topicClean] || DEFAULT_KB_DATA.ruleDocs.map((d) => d.slug));

  const scoredSections = [];
  for (const doc of getRuleDocs(customRules)) {
    if (!allowedSlugs.has(doc.slug) || !doc.content) continue;
    const sections = doc.content
      .split(/\n(?=##\s)/)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sec of sections) {
      const firstLine = (sec.split("\n")[0] || "").toLowerCase();
      const lower = sec.toLowerCase();
      let score = 0;
      if (!terms.length) {
        score = 1;
      } else {
        for (const t of terms) {
          if (firstLine.includes(t)) score += 4;
          else if (lower.includes(t)) score += 2;
        }
      }
      if (score > 0) {
        scoredSections.push({
          score,
          item: {
            doc_slug: doc.slug,
            doc_title: doc.title,
            section_heading: (sec.split("\n")[0] || "").replace(/^#+\s*/, "").trim(),
            content: sec,
          },
        });
      }
    }
  }
  scoredSections.sort((a, b) => b.score - a.score);

  const injuryTerms = [...(injuries || [])];
  if (query) injuryTerms.push(query);
  const matchedInjuries = getApplicableInjuryRules(injuryTerms);

  const matchedNotes = terms.length
    ? personalNotes.filter((n) => {
        const hay = `${n.topic} ${n.content} ${n.equipment_name || ""} ${(n.tags || []).join(" ")}`.toLowerCase();
        return terms.some((t) => hay.includes(t));
      })
    : personalNotes.slice(0, 8);

  return {
    muscles: matchedMuscles.slice(0, 4),
    exercises: matchedExercises.slice(0, 10),
    rule_sections: scoredSections.slice(0, 5).map((s) => s.item),
    injury_rules: matchedInjuries,
    personal_notes: matchedNotes.slice(0, 8),
  };
}

export function buildPlannerContext({ goal = "hypertrophy", experienceLevel = "beginner", injuries = [], customRules = {} } = {}) {
  const parts = [];
  const prog = getRuleDoc("programming", customRules);
  if (prog?.content) parts.push(`### 【抗阻科学编排规则】\n${prog.content}`);

  const anatomyLines = ["### 【人体主要肌群亚区覆盖与周容量地标参考】"];
  for (const m of getMuscles()) {
    const vl = m.volume_landmarks_weekly_sets || {};
    const subs = (m.subdivisions || []).map((s) => s.name).join(" / ");
    anatomyLines.push(
      `- ${m.name}（亚区：${subs}）：MEV=${vl.mev}，MAV=${vl.mav}，MRV=${vl.mrv}；频率 ${m.optimal_frequency_per_week}。要点：${m.biomechanics_notes}`
    );
  }
  parts.push(anatomyLines.join("\n"));

  const cardio = getRuleDoc("cardio_and_fat_loss", customRules);
  if (cardio?.content) {
    if (goal === "fat_loss" || goal === "general_fitness") {
      parts.push(`### 【有氧安排与科学减脂规则（当前目标=${goal} 重点遵循）】\n${cardio.content}`);
    } else {
      parts.push(
        "### 【有氧并发与保肌摘要】\n" +
          "- 优先低冲击向心主导有氧（单车/椭圆机/爬坡走），减少跑步对下肢力量的干扰。\n" +
          "- 同次进馆必须先力量、后 Zone 2 有氧（20–30 分钟）；最佳方案为不同天或间隔 ≥3–6 小时。"
      );
    }
  }

  parts.push(
    "### 【RAMP 热身与减载提醒（请融入计划 rationale）】\n" +
      "- 每次训练前执行 RAMP（3-5分钟升温 → 目标肌群激活 → 动态松动，禁训前 >60 秒静态拉伸 → 主项 40%/65%/80% 金字塔递进热身组）。\n" +
      `- 当前经验等级=${experienceLevel}：连续 4–8 周临近 MRV 或连续 2 次表现下滑/关节隐痛时安排 1 周减载（组数砍半保重量、RIR 3–4）。\n` +
      "- 增肌/力量期避免训后立刻冰浴（会钝化 mTOR 信号）；恢复第一优先级为 7–9 小时睡眠与达标蛋白质。"
  );

  if (injuries && injuries.length) {
    const rehab = getRuleDoc("rehab_and_load_mgmt", customRules);
    if (rehab?.content) {
      parts.push(`### 【用户存在部位不适（${injuries.join(", ")}），必须遵守运动康复与疼痛监控原则】\n${rehab.content}`);
    }
  }

  return parts.join("\n\n");
}

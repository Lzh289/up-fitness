import { buildPlannerContext, getApplicableInjuryRules, getExercises } from "./kb.js";
import { validatePlanDraft } from "./validator.js";

const PLANNER_SYSTEM_PROMPT = `你是一名循证运动科学私人教练兼康复负荷管理顾问，负责根据用户所在健身房的【真实可用器械清单】、用户个人档案和本地深度循证健身知识库，制定 100% 可执行的周训练计划。

必须严格遵守以下硬性约束（App 本地代码会逐条校验，违反会被打回）：
1. 每个动作的 equipment_id 以及 backup_items 里的每个 equipment_id，都必须严格来自下方提供的 available_equipment 列表中的整数 id，严禁编造或使用列表之外的器械！
2. 严禁安排命中用户伤病或黑名单关键词的动作；若用户存在部位不适，必须遵循 Silbernagel 疼痛监控原则与对应分期安全替代方案。
3. 严格控制单日工作组数与预计耗时（每组约按 45秒+组间休息 估算，另含热身8分钟），不要安排练不完的离谱课表。
4. 运用解剖与生物力学原则：多关节复合动作在前、孤立与核心在后；在现有器械允许下尽量实现亚区与双关节互补；每个主要动作尽量配 1~2 个来自 available_equipment 的排队平替 (backup_items)。
5. 在 rationale 字段中，用简洁分点写清：(a) 分化逻辑与各主要肌群周有效组数（对应 MEV/MAV 地标）；(b) 每次课 8–10 分钟 RAMP 热身与主项递进热身提示；(c) 结合当前目标的有氧安排及恢复/减载建议。
6. 只输出合法 JSON 对象，结构如下：
{
  "name": "例如：3天全身增肌计划（基于本馆器械）",
  "rationale": "简洁说明分化理由、容量地标、RAMP热身、有氧与恢复建议",
  "days": [
    {
      "day_order": 1,
      "title": "全身 A（水平推 + 垂直拉 + 蹲类）",
      "target_muscles": ["胸", "背阔肌", "股四头肌"],
      "items": [
        {
          "exercise_name": "坐姿器械推胸",
          "movement_pattern": "horizontal_push",
          "equipment_id": 2,
          "target_sets": 3,
          "target_reps": "8-12",
          "target_rir": "1-2",
          "rest_sec": 90,
          "backup_items": [
            {"exercise_name": "俯卧撑", "equipment_id": 1, "note": "推胸机排队时自重平替"}
          ],
          "cues": "沉肩收紧肩胛骨，把手对准中下胸"
        }
      ]
    }
  ]
}`;

export function findAlternatives({
  equipment = [],
  profile = {},
  movementPattern = "",
  primaryMuscles = [],
  excludeEquipmentId = null,
  exerciseName = "",
}) {
  const available = equipment.filter((e) => e.status === "available");
  const injuryRules = getApplicableInjuryRules(profile.injuries_and_bans || []);
  const bannedKws = injuryRules.flatMap((r) => (r.banned_exercise_keywords || []).map((k) => k.toLowerCase()));

  let targetPattern = (movementPattern || "").trim();
  const targetMuscles = new Set(primaryMuscles || []);

  if (exerciseName && (!targetPattern || targetMuscles.size === 0)) {
    for (const ex of getExercises()) {
      const names = [ex.name, ...(ex.aliases || [])];
      if (names.some((n) => exerciseName.includes(n) || n.includes(exerciseName))) {
        if (!targetPattern) targetPattern = ex.movement_pattern || "";
        if (targetMuscles.size === 0) {
          for (const m of ex.primary_muscles || []) targetMuscles.add(m);
        }
        break;
      }
    }
  }

  const candidates = [];
  for (const eq of available) {
    if (excludeEquipmentId !== null && Number(eq.id) === Number(excludeEquipmentId)) continue;
    let score = 0;
    const reasons = [];

    if (targetPattern && (eq.movement_patterns || []).includes(targetPattern)) {
      score += 5;
      reasons.push(`同动作模式(${targetPattern})`);
    }
    const overlap = (eq.primary_muscles || []).filter((m) => targetMuscles.has(m));
    if (overlap.length) {
      score += 3 * overlap.length;
      reasons.push(`同主肌群(${overlap.join(",")})`);
    } else {
      const secOverlap = (eq.secondary_muscles || []).filter((m) => targetMuscles.has(m));
      if (secOverlap.length) {
        score += 1;
        reasons.push(`覆盖协同肌群(${secOverlap.join(",")})`);
      }
    }
    if (score <= 0) continue;

    const safeExercises = (eq.supported_exercises || []).filter(
      (name) => !bannedKws.some((kw) => name.toLowerCase().includes(kw))
    );
    const suggested = safeExercises[0] || `${eq.name}替代训练`;
    if (!eq.is_builtin) score += 1;

    candidates.push({
      score,
      item: {
        equipment_id: eq.id,
        equipment_name: eq.name,
        resistance_type: eq.resistance_type,
        zone: eq.zone || "",
        seat_note: eq.seat_note || "",
        suggested_exercise: suggested,
        supported_exercises: safeExercises.slice(0, 4),
        match_reason: reasons.join("；"),
        score,
      },
    });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, 5).map((c) => c.item);
}

export async function generatePlanWithValidation({
  store,
  llm,
  customInstruction = "",
  autoActivate = true,
  maxRetries = 2,
}) {
  const profile = store.state.profile;
  const availableEq = store.listEquipment({ status: "available" }).map((e) => ({
    id: e.id,
    name: e.name,
    resistance_type: e.resistance_type,
    primary_muscles: e.primary_muscles,
    movement_patterns: e.movement_patterns,
    supported_exercises: e.supported_exercises,
    attachments: e.attachments,
    weight_spec: e.weight_spec,
    seat_note: e.seat_note,
    notes: e.notes,
  }));

  const kbBrief = buildPlannerContext({
    goal: profile.goal,
    experienceLevel: profile.experience_level,
    injuries: profile.injuries_and_bans || [],
    customRules: store.state.customRules || {},
  });
  const injuryRules = getApplicableInjuryRules(profile.injuries_and_bans || []);
  const personalNotes = (store.state.personalNotes || []).slice(0, 15).map((n) => ({
    equipment: n.equipment_name,
    topic: n.topic,
    content: n.content,
  }));

  const contextPayload = {
    user_profile: profile,
    available_equipment: availableEq,
    applicable_injury_rules: injuryRules,
    personal_notes: personalNotes,
    custom_instruction: String(customInstruction || "").trim(),
  };

  const messages = [
    { role: "system", content: PLANNER_SYSTEM_PROMPT },
    {
      role: "user",
      content:
        `【自建循证健身知识库（排课必须遵循）】\n${kbBrief}\n\n` +
        `【当前约束与可用器械数据】\n${JSON.stringify(contextPayload, null, 2)}\n\n` +
        "请严格按以上可用器械 ID、解剖亚区覆盖逻辑与循证规则生成完整周训练计划 JSON。",
    },
  ];

  let lastValidation = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const raw = await llm.chatJson({
      messages,
      purpose: `plan_generate_try_${attempt + 1}`,
    });
    const validation = validatePlanDraft(raw, {
      equipment: store.state.equipment,
      profile,
    });
    lastValidation = validation;
    if (validation.ok) {
      const saved = await store.savePlan(raw, validation, autoActivate);
      return { plan: saved, validation, attempts: attempt + 1 };
    }
    messages.push({ role: "assistant", content: JSON.stringify(raw) });
    messages.push({
      role: "user",
      content:
        "你刚生成的计划未通过本地代码硬校验，请仅修正以下错误并重新输出完整合法 JSON：\n" +
        validation.errors.map((e) => `- ${e}`).join("\n"),
    });
  }

  throw new Error(
    `计划连续多次未通过库存/安全校验：${(lastValidation?.errors || ["未知校验错误"]).join("；")}`
  );
}

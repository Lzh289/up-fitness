import { getApplicableInjuryRules } from "./kb.js";

export function estimateDayMinutes(items = []) {
  if (!items || !items.length) return 0;
  let totalSec = 8 * 60; // RAMP 热身 8 分钟
  for (const item of items) {
    const sets = Number(item.target_sets || 3);
    const rest = Number(item.rest_sec || 90);
    totalSec += sets * (45 + rest) + 120;
  }
  return Math.max(15, Math.round(totalSec / 60));
}

export function validatePlanDraft(plan, { equipment = [], profile = {} }) {
  const allEq = new Map(equipment.map((e) => [Number(e.id), e]));
  const availableEq = new Map(
    equipment.filter((e) => e.status === "available").map((e) => [Number(e.id), e])
  );

  const injuries = profile.injuries_and_bans || [];
  const injuryRules = getApplicableInjuryRules(injuries);
  const bannedKeywords = [];
  for (const rule of injuryRules) {
    bannedKeywords.push(...(rule.banned_exercise_keywords || []));
  }
  const disliked = profile.preferences?.disliked_exercises || [];
  if (Array.isArray(disliked)) {
    bannedKeywords.push(...disliked.map((x) => String(x).trim()).filter(Boolean));
  }

  const errors = [];
  const warnings = [];
  const estimatedMinutesByDay = {};

  if (!plan || !Array.isArray(plan.days) || !plan.days.length) {
    return {
      ok: false,
      errors: ["计划至少需要包含 1 个训练日。"],
      warnings,
      estimated_minutes_by_day: estimatedMinutesByDay,
    };
  }

  const sessionMin = Number(profile.session_minutes || 60);
  const maxAllowedMinutes = Math.floor(sessionMin * 1.3);
  const exp = profile.experience_level || "beginner";
  const maxSetsPerDay = exp === "beginner" ? 22 : exp === "intermediate" ? 26 : 30;

  for (const day of plan.days) {
    if (!Array.isArray(day.items) || !day.items.length) {
      errors.push(`第 ${day.day_order} 天（${day.title || "未命名"}）没有任何训练动作。`);
      continue;
    }

    let totalSets = 0;
    for (const item of day.items) {
      const eqId = Number(item.equipment_id);
      totalSets += Number(item.target_sets || 3);

      if (!allEq.has(eqId)) {
        errors.push(`第 ${day.day_order} 天动作「${item.exercise_name}」引用了不存在的 equipment_id=${eqId}。`);
      } else if (!availableEq.has(eqId)) {
        const st = allEq.get(eqId).status;
        errors.push(`第 ${day.day_order} 天动作「${item.exercise_name}」引用的器械「${allEq.get(eqId).name}」当前状态为 ${st}，不可安排。`);
      }

      for (const b of item.backup_items || []) {
        const bId = Number(b.equipment_id);
        if (!availableEq.has(bId)) {
          errors.push(`第 ${day.day_order} 天动作「${item.exercise_name}」的平替「${b.exercise_name}」引用了不可用的 equipment_id=${bId}。`);
        }
      }

      const exLower = String(item.exercise_name || "").toLowerCase();
      for (const kw of bannedKeywords) {
        if (kw && exLower.includes(kw.toLowerCase())) {
          errors.push(`第 ${day.day_order} 天动作「${item.exercise_name}」命中伤病或黑名单禁忌关键词「${kw}」，必须更换更安全动作。`);
        }
      }
    }

    const estMin = estimateDayMinutes(day.items);
    estimatedMinutesByDay[day.day_order] = estMin;

    if (totalSets > maxSetsPerDay) {
      errors.push(`第 ${day.day_order} 天总工作组数为 ${totalSets} 组，超出当前经验等级上限（${maxSetsPerDay} 组），请精简容量。`);
    }
    if (estMin > maxAllowedMinutes) {
      errors.push(`第 ${day.day_order} 天预计耗时 ${estMin} 分钟，显著超出设定的 ${sessionMin} 分钟上限（最大容忍 ${maxAllowedMinutes} 分钟）。`);
    } else if (estMin > sessionMin + 5) {
      warnings.push(`第 ${day.day_order} 天预计耗时约 ${estMin} 分钟，略高于设定的 ${sessionMin} 分钟。`);
    }
  }

  if (plan.days.length !== Number(profile.days_per_week || 3)) {
    warnings.push(`生成了 ${plan.days.length} 个训练日，与档案设定的每周 ${profile.days_per_week} 天略有差异。`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    estimated_minutes_by_day: estimatedMinutesByDay,
  };
}

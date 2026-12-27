export const MOVEMENT_PATTERNS = [
  "horizontal_push",
  "vertical_push",
  "horizontal_pull",
  "vertical_pull",
  "squat",
  "hinge",
  "single_leg",
  "chest_isolation",
  "shoulder_isolation",
  "rear_delt_pull",
  "quad_isolation",
  "hamstring_isolation",
  "hip_abduction",
  "elbow_flexion",
  "elbow_extension",
  "calf_isolation",
  "core",
  "cardio",
  "rehab_shoulder",
];

const VALID_RESISTANCE = new Set([
  "free_weight",
  "cable",
  "pin_loaded",
  "plate_loaded",
  "bodyweight",
  "cardio",
  "rack",
  "bench",
  "other",
]);

export const VISION_SYSTEM_PROMPT = `你是资深健身房器械识别专家。请根据用户拍摄的健身房器械照片（及可选文字提示），提取严格的结构化 JSON，用于“AI 预填 + 人工 3 秒确认”入库流程。

规则：
1. 只能输出一个合法的 JSON 对象，不要包含额外解释文本。
2. 看不清或存在相近器械歧义时（例如上斜推胸 vs 平推、双臂独立 vs 联动、腿屈伸 vs 坐姿腿弯举、配重范围、是否带 V 把/双头绳），请把疑问放进 uncertain_questions 数组中，不要瞎猜编造品牌或具体重量。
3. resistance_type 只能取以下枚举之一：
   free_weight, cable, pin_loaded, plate_loaded, bodyweight, cardio, rack, bench, other
4. movement_patterns 从以下标准动作模式中选择最贴合的 1~4 项：
   ${MOVEMENT_PATTERNS.join(", ")}

必须输出如下 JSON 结构：
{
  "name": "简洁中文器械标准名，例如：坐姿插销推胸机 / 高位下拉机 / 史密斯架",
  "aliases": ["常见别名1", "常见别名2"],
  "category": "machine / rack / free_weight / cable / bench / cardio / accessory",
  "resistance_type": "pin_loaded",
  "brand_model": "若铭牌清晰则填写品牌型号，看不清留空字符串",
  "primary_muscles": ["主要肌群中文名，如 胸、背阔肌、股四头肌"],
  "secondary_muscles": ["次要肌群中文名"],
  "movement_patterns": ["horizontal_push"],
  "supported_exercises": ["在这台器械上最常见可做的 2~5 个中文动作名"],
  "attachments": ["能看到的把手或附件，如 宽握横杆、双头绳、无则空数组"],
  "weight_spec": "配重片/哑铃/插销特征描述，看不清写 待确认",
  "zone": "如果能从背景看出区域或用户提示了位置可填写，否则留空",
  "notes": "一句话补充结构特点（如单双臂独立、可调角度、靠背位置等）",
  "confidence": 0.85,
  "uncertain_questions": ["需要用户 3 秒确认的问题1，没有则空数组"]
}`;

/**
 * 使用 Canvas 重绘压缩图片：同时自动转正并彻底剥离 EXIF/GPS 隐私信息。
 */
export function compressImageFile(file, maxEdge = 1280, thumbEdge = 360) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const drawResized = (limit, quality) => {
        let { width, height } = img;
        if (Math.max(width, height) > limit) {
          const scale = limit / Math.max(width, height);
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        return canvas.toDataURL("image/jpeg", quality);
      };
      resolve({
        mainDataUrl: drawResized(maxEdge, 0.82),
        thumbDataUrl: drawResized(thumbEdge, 0.74),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("无法读取该图片，请重拍或换一张常见 JPG/PNG 照片"));
    };
    img.src = objectUrl;
  });
}

function toStrList(val) {
  if (Array.isArray(val)) return val.map((x) => String(x).trim()).filter(Boolean);
  if (typeof val === "string" && val.trim()) return [val.trim()];
  return [];
}

export function normalizeExtraction(raw = {}) {
  const resType = VALID_RESISTANCE.has(String(raw.resistance_type || "").trim())
    ? String(raw.resistance_type).trim()
    : "other";
  const patternSet = new Set(MOVEMENT_PATTERNS);
  const extracted = {
    name: String(raw.name || "未命名器械").trim(),
    aliases: toStrList(raw.aliases),
    category: String(raw.category || "machine").trim(),
    resistance_type: resType,
    brand_model: String(raw.brand_model || "").trim(),
    primary_muscles: toStrList(raw.primary_muscles),
    secondary_muscles: toStrList(raw.secondary_muscles),
    movement_patterns: toStrList(raw.movement_patterns).filter((p) => patternSet.has(p)),
    supported_exercises: toStrList(raw.supported_exercises),
    attachments: toStrList(raw.attachments),
    weight_spec: String(raw.weight_spec || "").trim(),
    seat_note: "",
    zone: String(raw.zone || "").trim(),
    status: "available",
    notes: String(raw.notes || "").trim(),
    confidence: Number(raw.confidence || 0.75),
  };
  return {
    extracted,
    questions: toStrList(raw.uncertain_questions),
  };
}

export function findSimilarEquipment(equipmentList, { name, primary_muscles = [], movement_patterns = [] }) {
  const candName = String(name || "").trim().toLowerCase();
  const candMuscles = new Set(primary_muscles);
  const candPatterns = new Set(movement_patterns);
  const matches = [];

  for (const item of equipmentList) {
    if (item.is_builtin || item.status === "removed") continue;
    let score = 0;
    const existName = String(item.name || "").toLowerCase();
    if (candName && (candName.includes(existName) || existName.includes(candName))) score += 4;
    if ((item.movement_patterns || []).some((p) => candPatterns.has(p))) score += 2;
    if ((item.primary_muscles || []).some((m) => candMuscles.has(m))) score += 1;
    if (score >= 3) {
      matches.push({
        score,
        info: {
          id: item.id,
          name: item.name,
          zone: item.zone || "",
          status: item.status,
          reason: "名称或动作模式高度相似，请确认是否为同一台器械",
        },
      });
    }
  }
  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 3).map((m) => m.info);
}

export async function identifyPhotoToDraft({ store, llm, mainDataUrl, thumbDataUrl, userHint = "" }) {
  const photoId = await store.savePhoto(mainDataUrl, thumbDataUrl);
  const existingSummary = store
    .listEquipment({ includeBuiltin: false })
    .slice(0, 40)
    .map((e) => `#${e.id} ${e.name}(${e.zone || "未标区"})`);

  let userPrompt = "请识别这张健身器械照片并按规定 JSON 格式输出。";
  if (userHint.trim()) userPrompt += `\n用户补充提示：${userHint.trim()}`;
  if (existingSummary.length) {
    userPrompt += `\n本健身房已录入器械参考（用于判断别名与可能重复）：${existingSummary.join(", ")}`;
  }

  try {
    const rawJson = await llm.visionJson({
      imageDataUrl: mainDataUrl,
      systemPrompt: VISION_SYSTEM_PROMPT,
      userPrompt,
    });
    const { extracted, questions } = normalizeExtraction(rawJson);
    const similar = findSimilarEquipment(store.state.equipment, extracted);
    return await store.addDraft({
      photo_id: photoId,
      user_hint: userHint.trim(),
      extracted,
      uncertain_questions: questions,
      similar_equipment: similar,
    });
  } catch (err) {
    err.savedPhotoId = photoId;
    throw err;
  }
}

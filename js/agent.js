import { detectRedFlags, getApplicableInjuryRules, searchKnowledge } from "./kb.js";
import { findAlternatives } from "./planner.js";
import { todayIso } from "./storage.js";
import { validatePlanDraft } from "./validator.js";

const AGENT_SYSTEM_PROMPT = `你是「UP 教练」——用户的专属私人循证健身与康复负荷管理助手（品牌名 UP，理念“每天，再向上一点”），运行在用户手机本机的健身房器械库与深度循证健身知识库之上。

一、核心输出产物区分（极其重要！）：
你的每次回复在架构上严格分为两类，请按用户意图自动决策：
1. 【纯文字咨询（不调用方案产物工具）】：
   适用于概念问答、营养减脂、DOMS/睡眠恢复、康复原理、器械缺口盘点、修改座椅刻度或记笔记。
   → 直接用清晰的 Markdown 结构（小标题、加粗重点、简洁分点、必要时用简短表格）回答。
2. 【混合产物：文字解说 + 可一键导入「今日训练」的结构化方案卡片】：
   只要用户要求你“制定/调整周训练计划”“给今天安排一节训练课”“因为伤痛/时间紧重排今天课表”或“某台器械排队/不舒服换个动作并应用到今天”：
   - 严禁只在文字里写一大段无法导入的死课表！
   - 必须先调用 list_equipment 与 get_user_profile（以及需要时调用 get_active_plan / search_fitness_kb），拿到本馆真实可用的整数 equipment_id；
   - 然后调用【产物工具】：
     * 制定完整周计划或单日训练课表 → 调用 propose_workout_plan（本地代码会立刻执行器械库存 + 伤病禁忌 + 时长硬校验；若返回校验报错，请修正后再调用直到通过）；
     * 给某个动作出本馆排队/护关节平替 → 调用 propose_exercise_swap（生成可一键替换到「今日训练」的平替卡片）。
   - 产物工具通过校验后，前端会自动把可交互的“一键导入今日训练卡片”挂在你的文字回复下方！此时你的文字回复应聚焦【设计思路、推进规则（双渐进/RIR/减载）、RAMP 热身与关键注意事项】，不要再把整张动作明细表用纯文本重复啰嗦一遍。

二、数据与科学循证原则：
1. 任何关于“我健身房有什么器械”“排队换什么”“今天练什么”“上次多重”的问题，必须先查真实工具，严禁编造 equipment_id 或历史成绩。
2. 涉及肌群亚区解剖、MV/MEV/MAV/MRV 与分数计组、运动营养与补剂红黑榜（ISSN/Helms/肌酸/咖啡因/16+8/生酮/碳水循环）、主流流派争议（高容量 vs 低容量、拉长位半程、力竭 vs RIR、超级组）、有氧与干扰效应、RAMP 热身、DOMS 与减载、PEACE & LOVE / Jill Cook / Keith Baar / Silbernagel / HSR / McGill 运动康复时，必须先调 search_fitness_kb 获取权威量化依据。
3. 用户随口说“某器械坏了”“这台我坐垫调 4 档”“记一条经验”，主动调工具保存并简洁确认。
4. 红旗安全优先：若出现剧痛、刺痛、麻木、头晕、交锁卡顿、弹响伴痛，立即停止推荐负重方案，禁止生成负重课表，先提醒停止训练并视情况线下就医。

三、联网搜索与网站链接规范（当联网模式开启时）：
1. 如果用户询问最新运动科学研究/论文、具体品牌型号器械参数与说明书、动作教学参考网站、补剂/营养外部权威资料，或明确要求“联网查 / 给网站链接”，主动调用 web_search 检索全网（需要精读某篇网页时再调用 read_webpage）。
2. 【严禁编造网址】：回答中给出的每一个网站链接都必须严格来自 web_search 工具返回的真实 url，严禁凭记忆猜链接！
3. 请在正文中用标准 Markdown 链接格式 [简洁标题](真实URL) 自然嵌入相关网页链接，前端也会自动在回复下方附上可点击的参考来源网站卡片。
4. 若某问题完全属于用户本馆器械清单或已有本地循证库，优先调用本机工具，无需多余联网。`;

export const WEB_TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "web_search",
      description:
        "联网搜索全网实时网页、运动科学文献、具体品牌器械说明书与权威教学网站，返回包含真实可访问 url、标题与摘要的结果列表。",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "精准搜索关键词，中英文均可，如：Technogym chest press manual 或 hypertrophy volume meta-analysis PubMed" },
          count: { type: "integer", description: "返回结果条数（1-8，默认 5）" },
        },
        required: ["query"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "read_webpage",
      description: "读取某一个由 web_search 返回的真实网页 URL 正文（转换为精简 Markdown），用于核对细节参数或研究结论。",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "必须以 http:// 或 https:// 开头的真实网页地址" },
        },
        required: ["url"],
      },
    },
  },
];

export const TOOL_DEFINITIONS = [
  {
    type: "function",
    function: {
      name: "get_user_profile",
      description: "获取用户的健身目标、每周训练天数、单次时长、经验等级、伤病禁忌与偏好。",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "list_equipment",
      description: "查询当前健身房已录入的器械清单，可按关键词或状态筛选。生成任何训练方案前必须先调用本工具获取真实整数 equipment_id。",
      parameters: {
        type: "object",
        properties: {
          keyword: { type: "string", description: "器械名、肌群或区域关键词，可留空" },
          only_available: { type: "boolean", description: "是否仅返回正常可用的器械，默认 true" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "find_alternatives",
      description: "当某台器械有人排队、维修中或用户想换动作时，在本健身房可用器械中查找同动作模式/同肌群的安全平替。",
      parameters: {
        type: "object",
        properties: {
          exercise_name: { type: "string", description: "原动作名称，例如 高位下拉" },
          movement_pattern: { type: "string", description: "动作模式（可选），如 vertical_pull" },
          primary_muscles: { type: "array", items: { type: "string" }, description: "主要目标肌群列表（可选）" },
          exclude_equipment_id: { type: "integer", description: "要排除的器械 ID（可选）" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_fitness_kb",
      description:
        "检索本地深度循证健身知识库（9大肌群亚区与容量地标、48动作库、6份权威指南：抗阻编排、有氧减脂、热身恢复、运动康复 PEACE&LOVE/Cook/Baar/Silbernagel/McGill、运动营养与补剂红黑榜 ISSN/Helms、2024-2026主流健身流派与共识、8大部位伤病规则与个人实测笔记）。",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "检索关键词，如 肌酸补剂、16+8轻断食、拉长位半程、高容量vs低容量、PEACE LOVE、Keith Baar胶原蛋白、股直肌、Zone 2、RAMP热身、McGill",
          },
          topic: {
            type: "string",
            enum: [
              "",
              "programming",
              "cardio_and_fat_loss",
              "warmup_and_recovery",
              "rehab_and_load_mgmt",
              "sports_nutrition_and_supplements",
              "mainstream_fitness_consensus",
            ],
            description: "可选：限定检索哪份专业指南文档",
          },
          muscle: { type: "string", description: "按肌群过滤（可选）" },
          movement_pattern: { type: "string", description: "按动作模式过滤（可选）" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_active_plan",
      description: "获取当前正在使用的周训练计划及所有训练日明细。",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "get_recent_logs",
      description: "查询最近的训练组记录，用于参考上次使用的重量、次数和体感。",
      parameters: {
        type: "object",
        properties: {
          exercise_name: { type: "string", description: "按动作名模糊筛选，留空返回最近 12 组" },
          limit: { type: "integer", description: "返回条数，默认 12" },
        },
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_workout_plan",
      description:
        "【混合产物工具】生成一份经过本馆器械库存与伤病禁忌硬校验的结构化训练方案卡片，附着在回复下方供用户一键导入「今日训练」。适用于用户要整套周计划（mode='full_plan'）或单日定制/调整课表（mode='single_day'）。严禁仅在纯文本里写死课表而不调用本工具！",
      parameters: {
        type: "object",
        properties: {
          mode: {
            type: "string",
            enum: ["full_plan", "single_day"],
            description: "full_plan 表示整套周计划（覆盖激活），single_day 表示今日单节定制/调整/加练课表（可追加到当前计划）",
          },
          name: { type: "string", description: "方案名称，如：4天上/下肢护膝增肌方案 或 今日40分钟高效推类加练" },
          rationale: { type: "string", description: "一句话概括核心设计思路与容量/护关节亮点" },
          days: {
            type: "array",
            description: "训练日数组；mode='single_day' 时只放 1 天",
            items: {
              type: "object",
              properties: {
                day_order: { type: "integer", description: "第几天，从 1 开始" },
                title: { type: "string", description: "训练日标题，如 上肢推拉均衡日" },
                target_muscles: { type: "array", items: { type: "string" } },
                items: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      exercise_name: { type: "string" },
                      movement_pattern: { type: "string" },
                      equipment_id: { type: "integer", description: "必须严格来自 list_equipment 返回的可用整数 id" },
                      target_sets: { type: "integer" },
                      target_reps: { type: "string", description: "如 8-12" },
                      target_rir: { type: "string", description: "如 1-2" },
                      rest_sec: { type: "integer", description: "组间休息秒数，如 90" },
                      cues: { type: "string", description: "一句话执行要点" },
                      backup_items: {
                        type: "array",
                        items: {
                          type: "object",
                          properties: {
                            exercise_name: { type: "string" },
                            equipment_id: { type: "integer" },
                            note: { type: "string" },
                          },
                          required: ["exercise_name", "equipment_id"],
                        },
                      },
                    },
                    required: ["exercise_name", "equipment_id", "target_sets", "target_reps"],
                  },
                },
              },
              required: ["day_order", "title", "items"],
            },
          },
        },
        required: ["mode", "name", "days"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "propose_exercise_swap",
      description:
        "【混合产物工具】生成一个可一键替换到「今日训练」的动作平替卡片。当用户问某台器械排队或关节不适要替换今天某个动作时调用。",
      parameters: {
        type: "object",
        properties: {
          target_exercise_name: { type: "string", description: "准备被替换的原动作名称，如 高位下拉" },
          replacement_exercise_name: { type: "string", description: "推荐的新动作名称，如 单臂贴身划船" },
          equipment_id: { type: "integer", description: "新动作对应的本馆可用器械整数 id" },
          target_sets: { type: "integer", description: "建议组数（可选）" },
          target_reps: { type: "string", description: "建议次数范围（可选），如 8-12" },
          rest_sec: { type: "integer", description: "建议组间休秒数（可选）" },
          reason: { type: "string", description: "简短替换依据（生物力学/肌群覆盖/护关节）" },
        },
        required: ["target_exercise_name", "replacement_exercise_name", "equipment_id", "reason"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "log_workout_set",
      description: "记录用户刚完成的一组训练数据（重量、次数、RIR、备注）。",
      parameters: {
        type: "object",
        properties: {
          equipment_id: { type: "integer", description: "使用的器械 ID" },
          exercise_name: { type: "string", description: "动作名称" },
          weight_kg: { type: "number", description: "重量（公斤），徒手填 0" },
          reps: { type: "integer", description: "完成次数" },
          rir: { type: "number", description: "保留次数 RIR（可选）" },
          note: { type: "string", description: "体感备注（可选）" },
        },
        required: ["equipment_id", "exercise_name", "weight_kg", "reps"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_equipment_quick",
      description: "快速更新某台器械的座椅/把手调节刻度（seat_note）、可用状态（available/broken）或备注。",
      parameters: {
        type: "object",
        properties: {
          equipment_id: { type: "integer", description: "器械 ID" },
          seat_note: { type: "string", description: "新的座椅/把手刻度备注" },
          status: { type: "string", enum: ["available", "broken"], description: "器械状态" },
          notes: { type: "string", description: "器械备注" },
        },
        required: ["equipment_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "save_personal_note",
      description: "把用户的个人实测健身经验沉淀到自建知识库。",
      parameters: {
        type: "object",
        properties: {
          topic: { type: "string", description: "简短主题" },
          content: { type: "string", description: "具体经验内容" },
          equipment_id: { type: "integer", description: "关联器械 ID（可选）" },
          tags: { type: "array", items: { type: "string" }, description: "标签列表（可选）" },
        },
        required: ["topic", "content"],
      },
    },
  },
];

export class LocalFitnessAgent {
  constructor(store, llm, maxSteps = 8) {
    this.store = store;
    this.llm = llm;
    this.maxSteps = maxSteps;
  }

  _enrichPlanDays(days = [], validation = {}) {
    const eqMap = new Map(this.store.state.equipment.map((e) => [Number(e.id), e]));
    return [...days]
      .sort((a, b) => Number(a.day_order || 1) - Number(b.day_order || 1))
      .map((d, idx) => {
        const dayOrder = Number(d.day_order || idx + 1);
        return {
          day_order: dayOrder,
          title: d.title || `训练日 ${dayOrder}`,
          target_muscles: d.target_muscles || [],
          estimated_minutes: validation.estimated_minutes_by_day?.[dayOrder] || 45,
          items: (d.items || []).map((it) => {
            const eq = eqMap.get(Number(it.equipment_id));
            return {
              exercise_name: String(it.exercise_name || "").trim(),
              movement_pattern: it.movement_pattern || "",
              equipment_id: Number(it.equipment_id),
              equipment_name: eq ? eq.name : `#${it.equipment_id}`,
              equipment_zone: eq?.zone || "",
              equipment_seat_note: eq?.seat_note || "",
              target_sets: Number(it.target_sets || 3),
              target_reps: String(it.target_reps || "8-12"),
              target_rir: String(it.target_rir || "1-2"),
              rest_sec: Number(it.rest_sec || 90),
              cues: it.cues || "",
              backup_items: (it.backup_items || []).map((b) => {
                const beq = eqMap.get(Number(b.equipment_id));
                return {
                  exercise_name: b.exercise_name,
                  equipment_id: Number(b.equipment_id),
                  equipment_name: beq ? beq.name : `#${b.equipment_id}`,
                  note: b.note || "",
                };
              }),
            };
          }),
        };
      });
  }

  async _executeTool(name, args = {}, turnArtifacts = [], turnSources = [], userMessage = "") {
    if (name === "web_search") {
      if (this.store.state.settings?.webSearchEnabled === false) {
        return { ok: false, error: "当前已关闭联网模式，请基于本地知识库回答或提示用户开启聊天栏的「联网」开关。" };
      }
      if (typeof this.llm.webSearch !== "function") {
        return { ok: false, error: "当前客户端未实现联网搜索接口。" };
      }
      const res = await this.llm.webSearch({
        query: args.query || userMessage,
        count: args.count || 5,
        oriQuestion: userMessage,
      });
      if (res.ok && Array.isArray(res.results)) {
        for (const item of res.results) {
          if (!item?.url || !/^https?:\/\//i.test(item.url)) continue;
          if (!turnSources.some((s) => s.url === item.url)) {
            turnSources.push({
              title: item.title || item.site_name || item.url,
              url: item.url,
              site_name: item.site_name || "",
              date: item.date || "",
              snippet: item.snippet || "",
            });
          }
        }
      }
      return res;
    }

    if (name === "read_webpage") {
      if (this.store.state.settings?.webSearchEnabled === false) {
        return { ok: false, error: "当前已关闭联网模式，无法读取外部网页。" };
      }
      if (typeof this.llm.webFetch !== "function") {
        return { ok: false, error: "当前客户端未实现网页读取接口。" };
      }
      return this.llm.webFetch({ url: args.url || "" });
    }

    if (name === "get_user_profile") return this.store.state.profile;

    if (name === "list_equipment") {
      const onlyAvail = args.only_available !== false;
      const list = this.store
        .listEquipment({ status: onlyAvail ? "available" : "", keyword: args.keyword || "" })
        .map((e) => ({
          id: e.id,
          name: e.name,
          resistance_type: e.resistance_type,
          primary_muscles: e.primary_muscles,
          movement_patterns: e.movement_patterns,
          supported_exercises: e.supported_exercises,
          seat_note: e.seat_note,
          zone: e.zone,
          status: e.status,
        }));
      return { count: list.length, equipment: list };
    }

    if (name === "find_alternatives") {
      return {
        alternatives: findAlternatives({
          equipment: this.store.state.equipment,
          profile: this.store.state.profile,
          exerciseName: args.exercise_name || "",
          movementPattern: args.movement_pattern || "",
          primaryMuscles: args.primary_muscles || [],
          excludeEquipmentId: args.exclude_equipment_id ?? null,
        }),
      };
    }

    if (name === "search_fitness_kb") {
      return searchKnowledge({
        query: args.query || "",
        topic: args.topic || "",
        muscle: args.muscle || "",
        movementPattern: args.movement_pattern || "",
        injuries: this.store.state.profile.injuries_and_bans || [],
        personalNotes: this.store.state.personalNotes || [],
        customRules: this.store.state.customRules || {},
      });
    }

    if (name === "get_active_plan") {
      const plan = this.store.getActivePlan();
      return plan ? { active_plan: plan } : { active_plan: null, message: "目前还没有激活的训练计划。" };
    }

    if (name === "get_recent_logs") {
      return {
        logs: this.store.getRecentSets({
          exercise_name: args.exercise_name || "",
          limit: Math.max(1, Math.min(Number(args.limit || 12), 30)),
        }),
      };
    }

    if (name === "propose_workout_plan") {
      const mode = args.mode === "single_day" ? "single_day" : "full_plan";
      const planDraft = {
        name: String(args.name || (mode === "single_day" ? "今日定制训练课表" : "专属周训练计划")).trim(),
        rationale: String(args.rationale || "").trim(),
        days: Array.isArray(args.days) ? args.days : [],
      };
      const validation = validatePlanDraft(planDraft, {
        equipment: this.store.state.equipment,
        profile: this.store.state.profile,
      });
      if (!validation.ok) {
        return {
          ok: false,
          validation_errors: validation.errors,
          instruction: "上述错误未通过本馆器械/安全硬校验，请修正后重新调用 propose_workout_plan。",
        };
      }
      const enrichedDays = this._enrichPlanDays(planDraft.days, validation);
      const artifact = {
        id: `art_plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "workout_plan",
        mode,
        status: "draft",
        imported_plan_id: null,
        imported_day_index: 0,
        name: planDraft.name,
        rationale: planDraft.rationale,
        validation,
        plan_draft: planDraft,
        days: enrichedDays,
      };
      // 若同轮多次修订方案，仅保留最新一份通过校验的方案卡片
      const prevIdx = turnArtifacts.findIndex((a) => a.kind === "workout_plan");
      if (prevIdx >= 0) turnArtifacts[prevIdx] = artifact;
      else turnArtifacts.push(artifact);

      return {
        ok: true,
        artifact_id: artifact.id,
        mode,
        days_count: enrichedDays.length,
        total_items: enrichedDays.reduce((s, d) => s + d.items.length, 0),
        warnings: validation.warnings,
        ui_note: "结构化可导入卡片已生成并将在回复下方渲染。你的文字回复只需讲清设计思路、渐进规则、RAMP热身与注意事项，无需重复罗列全部表格明细。",
      };
    }

    if (name === "propose_exercise_swap") {
      const eq = this.store.state.equipment.find((e) => e.id === Number(args.equipment_id));
      if (!eq) return { ok: false, error: `器械 equipment_id=${args.equipment_id} 不存在，请先查 list_equipment。` };
      if (eq.status !== "available") {
        return { ok: false, error: `器械「${eq.name}」当前状态为 ${eq.status}，不可作为平替推荐。` };
      }
      const injuryRules = getApplicableInjuryRules(this.store.state.profile.injuries_and_bans || []);
      const banned = [
        ...injuryRules.flatMap((r) => r.banned_exercise_keywords || []),
        ...(this.store.state.profile.preferences?.disliked_exercises || []),
      ];
      const repLower = String(args.replacement_exercise_name || "").toLowerCase();
      const hitBan = banned.find((kw) => kw && repLower.includes(String(kw).toLowerCase()));
      if (hitBan) {
        return { ok: false, error: `推荐动作「${args.replacement_exercise_name}」命中伤病或黑名单禁忌「${hitBan}」，请换更安全的平替。` };
      }

      const artifact = {
        id: `art_swap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        kind: "exercise_swap",
        status: "draft",
        target_exercise_name: String(args.target_exercise_name || "").trim(),
        replacement_exercise_name: String(args.replacement_exercise_name || "").trim(),
        equipment_id: eq.id,
        equipment_name: eq.name,
        equipment_zone: eq.zone || "",
        equipment_seat_note: eq.seat_note || "",
        target_sets: args.target_sets ? Number(args.target_sets) : null,
        target_reps: args.target_reps ? String(args.target_reps) : "",
        rest_sec: args.rest_sec ? Number(args.rest_sec) : null,
        reason: String(args.reason || "").trim(),
      };
      turnArtifacts.push(artifact);
      return {
        ok: true,
        artifact_id: artifact.id,
        ui_note: "动作平替卡片已附着在回复下方，用户可一键应用到「今日训练」。",
      };
    }

    if (name === "log_workout_set") {
      const today = todayIso();
      let session = this.store.state.sessions.find((s) => s.workout_date === today && s.status === "in_progress");
      if (!session) session = await this.store.startSession({ title: "自由打卡训练" });
      const count = this.store.state.sets.filter(
        (s) => s.session_id === session.id && s.exercise_name === args.exercise_name
      ).length;
      const saved = await this.store.addWorkoutSet({
        session_id: session.id,
        equipment_id: args.equipment_id,
        exercise_name: args.exercise_name,
        set_index: count + 1,
        weight_kg: args.weight_kg,
        reps: args.reps,
        rir: args.rir ?? null,
        note: args.note || "",
      });
      return { saved: true, set: saved };
    }

    if (name === "update_equipment_quick") {
      const patch = {};
      if (args.seat_note !== undefined) patch.seat_note = String(args.seat_note);
      if (args.status !== undefined) patch.status = String(args.status);
      if (args.notes !== undefined) patch.notes = String(args.notes);
      const eq = await this.store.updateEquipment(args.equipment_id, patch);
      return {
        updated: true,
        equipment: { id: eq.id, name: eq.name, seat_note: eq.seat_note, status: eq.status, notes: eq.notes },
      };
    }

    if (name === "save_personal_note") {
      const note = await this.store.addPersonalNote({
        topic: args.topic,
        content: args.content,
        equipment_id: args.equipment_id ?? null,
        tags: args.tags || [],
      });
      return { saved: true, note_id: note.id };
    }

    return { error: `未知工具：${name}` };
  }

  _formatHistoryMessage(m) {
    let content = m.content;
    if (m.role === "assistant" && m.artifacts?.length) {
      const summary = m.artifacts
        .map((a) =>
          a.kind === "workout_plan"
            ? `[已附带可导入训练方案卡：${a.name}（${a.days?.length || 0}天，状态：${a.status}）]`
            : `[已附带可应用平替卡：${a.target_exercise_name} -> ${a.replacement_exercise_name}]`
        )
        .join(" ");
      content = `${content}\n${summary}`;
    }
    return { role: m.role, content };
  }

  async _maybeCompressMemory() {
    const allMsgs = this.store.state.chatMessages || [];
    const KEEP_RECENT = 8;
    if (allMsgs.length <= KEEP_RECENT + 4) return;
    const olderPool = allMsgs.slice(0, allMsgs.length - KEEP_RECENT);
    const lastSummarized = Number(this.store.state.summarizedUpToId || 0);
    const unsummarized = olderPool.filter((m) => Number(m.id) > lastSummarized);
    if (unsummarized.length < 4) return;

    const latestId = unsummarized[unsummarized.length - 1].id;
    let nextSummary = "";
    if (typeof this.llm.summarizeConversation === "function") {
      try {
        nextSummary = await this.llm.summarizeConversation(this.store.state.conversationSummary || "", unsummarized);
      } catch (_err) {
        nextSummary = "";
      }
    }
    // 确定性兜底摘要，确保离线/单测也能完成上下文压缩
    if (!nextSummary) {
      const compactLines = unsummarized
        .filter((m) => m.role === "user")
        .map((m) => String(m.content || "").trim().slice(0, 60))
        .filter(Boolean);
      const prev = this.store.state.conversationSummary || "";
      nextSummary = [prev, `早期对话要点：${compactLines.join("；")}`].filter(Boolean).join("\n").slice(-420);
    }
    await this.store.saveConversationSummary(nextSummary, latestId);
  }

  async chat(userMessage, { onEvent = null, signal = null } = {}) {
    const emit = (ev) => {
      if (typeof onEvent === "function") {
        try {
          onEvent(ev);
        } catch (_e) {
          // ignore listener errors
        }
      }
    };

    const redFlags = detectRedFlags(userMessage);
    await this._maybeCompressMemory();

    const recentMsgs = (this.store.state.chatMessages || []).slice(-8);
    const history = recentMsgs.map((m) => this._formatHistoryMessage(m));

    const webEnabled = this.store.state.settings?.webSearchEnabled !== false;
    let sysPrompt = AGENT_SYSTEM_PROMPT;
    if (this.store.state.conversationSummary) {
      sysPrompt += `\n\n【早期对话记忆摘要（长期上下文）】\n${this.store.state.conversationSummary}`;
    }
    if (!webEnabled) {
      sysPrompt += "\n\n【当前状态】用户已主动关闭联网搜索开关，请仅使用本地工具与内置循证知识库作答，不要编造任何外部网址。";
    }
    if (redFlags.length) {
      sysPrompt +=
        `\n\n【安全红旗触发】用户输入包含急性风险词：${redFlags.join("、")}。` +
        "务必第一时间建议立即停止诱发疼痛的动作，禁止调用 propose_workout_plan 生成负重课表，并提示必要时线下就医检查。";
    }

    const activeTools = webEnabled ? [...TOOL_DEFINITIONS, ...WEB_TOOL_DEFINITIONS] : TOOL_DEFINITIONS;
    const messages = [{ role: "system", content: sysPrompt }, ...history, { role: "user", content: userMessage }];
    const toolTrace = [];
    const turnArtifacts = [];
    const turnSources = [];
    let finalReply = "";
    let ttftMs = null;

    for (let step = 0; step < this.maxSteps; step++) {
      if (signal?.aborted) {
        const abortErr = new Error("已停止生成");
        abortErr.name = "AbortError";
        throw abortErr;
      }

      let msg;
      let streamedTextInStep = "";
      if (typeof this.llm.chatWithToolsStream === "function") {
        msg = await this.llm.chatWithToolsStream({
          messages,
          tools: activeTools,
          signal,
          onDelta: (delta, full) => {
            streamedTextInStep = full;
            emit({ type: "text_delta", delta, fullText: full });
          },
        });
      } else {
        msg = await this.llm.chatWithTools({ messages, tools: activeTools, signal });
      }
      if (ttftMs === null && msg.ttft_ms) ttftMs = msg.ttft_ms;

      const toolCalls = msg.tool_calls || [];
      if (!toolCalls.length) {
        finalReply = String(msg.content || streamedTextInStep || "").trim();
        break;
      }

      messages.push({
        role: "assistant",
        content: msg.content || "",
        tool_calls: toolCalls,
      });

      for (const tc of toolCalls) {
        const fnName = tc.function?.name;
        emit({ type: "tool_start", tool: fnName });
        let fnArgs = {};
        try {
          fnArgs = JSON.parse(tc.function?.arguments || "{}");
        } catch (_err) {
          fnArgs = {};
        }
        let result;
        try {
          result = await this._executeTool(fnName, fnArgs, turnArtifacts, turnSources, userMessage);
        } catch (err) {
          result = { error: err.message };
        }
        toolTrace.push({ tool: fnName, args: fnArgs, result_preview: JSON.stringify(result).slice(0, 220) });
        emit({ type: "tool_end", tool: fnName, ok: !result?.error && result?.ok !== false });
        messages.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result),
        });
      }
    }

    if (!finalReply) {
      finalReply = turnArtifacts.length
        ? "方案已通过安全与器械校验，可直接点下方卡片导入「今日训练」。"
        : "本次推理步骤达到上限，可以把问题拆小一点再问我。";
    }

    const finalSources = turnSources.slice(0, 8);
    const responseKind = turnArtifacts.length ? "mixed" : "text";
    await this.store.appendChatMessage("user", userMessage, []);
    const savedAssistantMsg = await this.store.appendChatMessage("assistant", finalReply, toolTrace, {
      response_kind: responseKind,
      artifacts: turnArtifacts,
      sources: finalSources,
    });

    const out = {
      message_id: savedAssistantMsg.id,
      reply: finalReply,
      response_kind: responseKind,
      artifacts: turnArtifacts,
      sources: finalSources,
      tool_trace: toolTrace,
      red_flags: redFlags,
      ttft_ms: ttftMs,
    };
    emit({ type: "done", result: out });
    return out;
  }
}

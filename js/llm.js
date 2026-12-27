export class LLMNotConfiguredError extends Error {
  constructor(message = "请先在「我的/设置」中填入你的 DeepSeek API Key。") {
    super(message);
    this.code = "LLM_NOT_CONFIGURED";
  }
}

export function extractJsonObject(text) {
  let cleaned = String(text || "").trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  }
  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  } catch (_err) {
    // fallback slice
  }
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start !== -1 && end > start) {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
  }
  throw new Error(`无法从模型回复解析有效 JSON：${cleaned.slice(0, 180)}`);
}

export class DeepSeekClient {
  constructor(store, customFetch = null) {
    this.store = store;
    this.customFetch = customFetch;
  }

  _requireConfig() {
    if (!this.store.isLlmConfigured()) {
      throw new LLMNotConfiguredError();
    }
    return this.store.state.settings;
  }

  async _fetchWithRetry(url, options, { maxRetries = 2, signal = null } = {}) {
    const fetchFn = this.customFetch || globalThis.fetch.bind(globalThis);
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (signal?.aborted) {
        const abortErr = new Error("已停止生成");
        abortErr.name = "AbortError";
        throw abortErr;
      }
      try {
        const res = await fetchFn(url, { ...options, signal: signal || undefined });
        // 仅对 429 限流或 5xx 瞬时故障做指数退避重试
        if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
          const delayMs = Math.min(2400, 450 * 2 ** attempt + Math.floor(Math.random() * 180));
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        return res;
      } catch (err) {
        if (err?.name === "AbortError" || signal?.aborted) {
          const abortErr = new Error("已停止生成");
          abortErr.name = "AbortError";
          throw abortErr;
        }
        lastErr = err;
        if (attempt < maxRetries) {
          const delayMs = Math.min(2000, 400 * 2 ** attempt);
          await new Promise((r) => setTimeout(r, delayMs));
          continue;
        }
        throw err;
      }
    }
    throw lastErr || new Error("网络请求失败");
  }

  async _requestCompletion(body, purpose, { signal = null } = {}) {
    const cfg = this._requireConfig();
    const base = (cfg.baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
    const url = `${base}/chat/completions`;

    const t0 = Date.now();
    try {
      const res = await this._fetchWithRetry(
        url,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${cfg.apiKey.trim()}`,
          },
          body: JSON.stringify(body),
        },
        { maxRetries: 2, signal }
      );
      const text = await res.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (_err) {
        data = { raw: text };
      }

      const latency_ms = Date.now() - t0;
      if (!res.ok) {
        const msg = data?.error?.message || data?.detail || text.slice(0, 200) || `HTTP ${res.status}`;
        await this.store.logAudit({
          purpose,
          model: body.model,
          latency_ms,
          status: "error",
          error_message: msg,
        });
        throw new Error(`DeepSeek API 错误 (${res.status})：${msg}`);
      }

      const usage = data.usage || {};
      await this.store.logAudit({
        purpose,
        model: body.model,
        latency_ms,
        ttft_ms: latency_ms,
        prompt_tokens: usage.prompt_tokens || 0,
        completion_tokens: usage.completion_tokens || 0,
        status: "ok",
        error_message: "",
      });
      return data.choices?.[0]?.message || {};
    } catch (err) {
      if (err instanceof LLMNotConfiguredError) throw err;
      throw err;
    }
  }

  _consumeSseLine(line, acc, onDelta, t0) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.startsWith("data:")) return;
    const payload = trimmed.slice(5).trim();
    if (!payload || payload === "[DONE]") return;
    let chunk;
    try {
      chunk = JSON.parse(payload);
    } catch (_err) {
      return;
    }
    if (chunk.usage) acc.usage = chunk.usage;
    const delta = chunk.choices?.[0]?.delta;
    if (!delta) return;

    if (typeof delta.content === "string" && delta.content.length > 0) {
      if (acc.ttft_ms === null) acc.ttft_ms = Date.now() - t0;
      acc.content += delta.content;
      if (typeof onDelta === "function") onDelta(delta.content, acc.content);
    }

    if (Array.isArray(delta.tool_calls)) {
      if (acc.ttft_ms === null) acc.ttft_ms = Date.now() - t0;
      for (const tc of delta.tool_calls) {
        const idx = Number(tc.index ?? acc.toolCallsMap.size);
        let entry = acc.toolCallsMap.get(idx);
        if (!entry) {
          entry = {
            id: tc.id || `tc_${Date.now()}_${idx}`,
            type: tc.type || "function",
            function: { name: "", arguments: "" },
          };
          acc.toolCallsMap.set(idx, entry);
        }
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.function.name += tc.function.name;
        if (tc.function?.arguments) entry.function.arguments += tc.function.arguments;
      }
    }
  }

  async chatWithToolsStream({
    messages,
    tools = [],
    purpose = "agent_chat",
    model = null,
    temperature = 0.3,
    onDelta = null,
    signal = null,
  }) {
    const cfg = this._requireConfig();
    const targetModel = model || cfg.chatModel || "deepseek-flash";
    const base = (cfg.baseUrl || "https://api.deepseek.com").replace(/\/+$/, "");
    const url = `${base}/chat/completions`;
    const body = {
      model: targetModel,
      temperature,
      messages,
      stream: true,
      stream_options: { include_usage: true },
    };
    if (tools && tools.length) {
      body.tools = tools;
      body.tool_choice = "auto";
    }

    const t0 = Date.now();
    const res = await this._fetchWithRetry(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${cfg.apiKey.trim()}`,
        },
        body: JSON.stringify(body),
      },
      { maxRetries: 2, signal }
    );

    if (!res.ok) {
      // 某些第三方中转站不支持 stream_options，退回普通非流式请求确保兼容
      if (res.status === 400 || res.status === 422 || res.status === 501) {
        const fallbackBody = { ...body };
        delete fallbackBody.stream;
        delete fallbackBody.stream_options;
        const msg = await this._requestCompletion(fallbackBody, purpose, { signal });
        if (msg.content && typeof onDelta === "function") onDelta(msg.content, msg.content);
        return msg;
      }
      const errText = await res.text();
      let errData = {};
      try {
        errData = JSON.parse(errText);
      } catch (_e) {
        errData = {};
      }
      const errMsg = errData?.error?.message || errText.slice(0, 200) || `HTTP ${res.status}`;
      await this.store.logAudit({
        purpose,
        model: targetModel,
        latency_ms: Date.now() - t0,
        status: "error",
        error_message: errMsg,
      });
      throw new Error(`DeepSeek API 错误 (${res.status})：${errMsg}`);
    }

    const contentType = String(res.headers?.get?.("content-type") || "").toLowerCase();
    const acc = { content: "", toolCallsMap: new Map(), usage: {}, ttft_ms: null };

    if (contentType.includes("text/event-stream") && res.body && typeof res.body.getReader === "function") {
      const reader = res.body.getReader();
      const decoder = new TextDecoder("utf-8");
      let buffer = "";
      try {
        while (true) {
          if (signal?.aborted) {
            await reader.cancel().catch(() => {});
            const abortErr = new Error("已停止生成");
            abortErr.name = "AbortError";
            throw abortErr;
          }
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || "";
          for (const line of lines) {
            this._consumeSseLine(line, acc, onDelta, t0);
          }
        }
        buffer += decoder.decode();
        if (buffer.trim()) {
          for (const line of buffer.split(/\r?\n/)) {
            this._consumeSseLine(line, acc, onDelta, t0);
          }
        }
      } finally {
        reader.releaseLock?.();
      }
    } else {
      const rawText = await res.text();
      if (rawText.includes("data:")) {
        for (const line of rawText.split(/\r?\n/)) {
          this._consumeSseLine(line, acc, onDelta, t0);
        }
      } else {
        let parsed = {};
        try {
          parsed = JSON.parse(rawText);
        } catch (_e) {
          parsed = {};
        }
        const msg = parsed.choices?.[0]?.message || {};
        acc.content = String(msg.content || "");
        acc.usage = parsed.usage || {};
        acc.ttft_ms = Date.now() - t0;
        if (acc.content && typeof onDelta === "function") onDelta(acc.content, acc.content);
        if (Array.isArray(msg.tool_calls)) {
          msg.tool_calls.forEach((tc, idx) => acc.toolCallsMap.set(idx, tc));
        }
      }
    }

    const latency_ms = Date.now() - t0;
    const toolCalls = [...acc.toolCallsMap.entries()].sort((a, b) => a[0] - b[0]).map(([, tc]) => tc);
    await this.store.logAudit({
      purpose,
      model: targetModel,
      latency_ms,
      ttft_ms: acc.ttft_ms ?? latency_ms,
      prompt_tokens: acc.usage?.prompt_tokens || 0,
      completion_tokens: acc.usage?.completion_tokens || 0,
      status: "ok",
      error_message: "",
    });
    return {
      content: acc.content,
      tool_calls: toolCalls,
      ttft_ms: acc.ttft_ms ?? latency_ms,
      latency_ms,
      usage: acc.usage || {},
    };
  }

  async summarizeConversation(prevSummary, messagesToCompress) {
    const cfg = this._requireConfig();
    const transcript = messagesToCompress
      .map((m) => `${m.role === "user" ? "用户" : "UP教练"}：${String(m.content || "").slice(0, 320)}`)
      .join("\n");
    const msg = await this._requestCompletion(
      {
        model: cfg.chatModel || "deepseek-flash",
        temperature: 0.1,
        max_tokens: 280,
        messages: [
          {
            role: "system",
            content:
              "将以下健身教练对话压缩成不超过 220 字的事实摘要，仅保留：用户明确提到的伤病不适、动作偏好、已确认的训练计划决定与重要数值，禁止编造。",
          },
          {
            role: "user",
            content: `${prevSummary ? `【已有摘要】\n${prevSummary}\n\n` : ""}【新增待压缩对话】\n${transcript}`,
          },
        ],
      },
      "memory_compress"
    );
    return String(msg.content || "").trim();
  }

  async visionJson({ imageDataUrl, systemPrompt, userPrompt, model = null }) {
    const cfg = this._requireConfig();
    const targetModel = model || cfg.visionModel || "deepseek-flash";
    const msg = await this._requestCompletion(
      {
        model: targetModel,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: systemPrompt },
          {
            role: "user",
            content: [
              { type: "text", text: userPrompt },
              { type: "image_url", image_url: { url: imageDataUrl } },
            ],
          },
        ],
      },
      "vision_identify"
    );
    return extractJsonObject(msg.content || "");
  }

  async chatJson({ messages, purpose = "plan_generate", model = null, temperature = 0.2 }) {
    const cfg = this._requireConfig();
    const targetModel = model || cfg.plannerModel || "deepseek-flash";
    const msg = await this._requestCompletion(
      {
        model: targetModel,
        temperature,
        response_format: { type: "json_object" },
        messages,
      },
      purpose
    );
    return extractJsonObject(msg.content || "");
  }

  async chatWithTools({ messages, tools = [], purpose = "agent_chat", model = null, temperature = 0.3 }) {
    const cfg = this._requireConfig();
    const targetModel = model || cfg.chatModel || "deepseek-flash";
    const body = {
      model: targetModel,
      temperature,
      messages,
    };
    if (tools && tools.length) {
      body.tools = tools;
      body.tool_choice = "auto";
    }
    return this._requestCompletion(body, purpose);
  }

  _toolRootBase(cfg) {
    return (cfg.baseUrl || "https://api.deepseek.com").replace(/\/+$/, "").replace(/\/v1$/i, "");
  }

  async _fallbackPublicWebSearch(query, count = 5) {
    const fetchFn = this.customFetch || globalThis.fetch.bind(globalThis);
    const q = String(query || "").trim();
    const limit = Math.max(1, Math.min(Number(count || 5), 8));
    const results = [];

    const tasks = [
      // 1. 中文维基百科开放搜索（官方 origin=* 支持 CORS）
      fetchFn(
        `https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=${Math.min(limit, 3)}&utf8=1&format=json&origin=*`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          for (const item of data?.query?.search || []) {
            const title = String(item.title || "").trim();
            if (!title) continue;
            results.push({
              title,
              url: `https://zh.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(" ", "_"))}`,
              snippet: String(item.snippet || "").replace(/<[^>]+>/g, ""),
              summary: String(item.snippet || "").replace(/<[^>]+>/g, ""),
              site_name: "维基百科",
              date: String(item.timestamp || "").slice(0, 10),
            });
          }
        })
        .catch(() => {}),
      // 2. Europe PMC / PubMed 运动科学与康复文献开放 API（官方支持 CORS）
      fetchFn(
        `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(q)}&format=json&pageSize=${Math.min(limit, 3)}`
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          for (const item of data?.resultList?.result || []) {
            const title = String(item.title || "").trim();
            const url = item.pmid
              ? `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/`
              : item.doi
              ? `https://doi.org/${item.doi}`
              : "";
            if (!title || !url) continue;
            results.push({
              title,
              url,
              snippet: `${item.journalTitle || "PubMed"} (${item.pubYear || ""}) · ${item.authorString || ""}`.trim(),
              summary: `${item.journalTitle || "PubMed"} (${item.pubYear || ""}) · ${item.authorString || ""}`.trim(),
              site_name: item.pmid ? "PubMed" : "Europe PMC",
              date: String(item.firstPublicationDate || item.pubYear || ""),
            });
          }
        })
        .catch(() => {}),
    ];

    await Promise.all(tasks);
    return results.slice(0, limit);
  }

  async _postDeepSeekTool(toolName, payload) {
    const cfg = this._requireConfig();
    const fetchFn = this.customFetch || globalThis.fetch.bind(globalThis);
    const rootBase = this._toolRootBase(cfg);
    const directUrl = `${rootBase}/v1/tools/${toolName}`;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey.trim()}`,
    };
    const bodyStr = JSON.stringify(payload);

    try {
      return await fetchFn(directUrl, { method: "POST", headers, body: bodyStr });
    } catch (err) {
      // 本机浏览器调试时，如果直连因浏览器 CORS 被拦截，自动回退同源 dev-server 转发
      const host = globalThis.location?.hostname || "";
      if (!this.customFetch && (host === "127.0.0.1" || host === "localhost")) {
        return await fetchFn(`/__deepseek_tools/${toolName}`, {
          method: "POST",
          headers: { ...headers, "X-Upstream-Base": rootBase },
          body: bodyStr,
        });
      }
      throw err;
    }
  }

  async webSearch({ query, count = 5, oriQuestion = "", needContent = false }) {
    this._requireConfig();
    const safeCount = Math.max(1, Math.min(Number(count || 5), 10));
    const t0 = Date.now();

    try {
      const res = await this._postDeepSeekTool("search", {
        type: "text",
        query: String(query || "").trim(),
        count: safeCount,
        ori_question: String(oriQuestion || query || "").trim(),
        need_content: Boolean(needContent),
      });
      const text = await res.text();
      let data = {};
      try {
        data = JSON.parse(text);
      } catch (_err) {
        data = {};
      }

      if (res.ok && Array.isArray(data.results)) {
        const cleaned = data.results
          .filter((r) => r && /^https?:\/\//i.test(String(r.url || "")))
          .slice(0, safeCount)
          .map((r) => {
            let host = r.site_name || "";
            if (!host) {
              try {
                host = new URL(r.url).hostname.replace(/^www\./, "");
              } catch (_e) {
                host = "网页";
              }
            }
            return {
              title: String(r.title || host).trim(),
              url: String(r.url).trim(),
              snippet: String(r.snippet || "").trim().slice(0, 260),
              summary: String(r.summary || r.snippet || "").trim().slice(0, 700),
              content: needContent ? String(r.content || "").slice(0, 3500) : "",
              site_name: String(host).trim(),
              date: String(r.date || "").trim(),
            };
          });
        await this.store.logAudit({
          purpose: "web_search",
          model: "deepseek_tools_search",
          latency_ms: Date.now() - t0,
          status: "ok",
          error_message: "",
        });
        return { ok: true, engine: "deepseek_search", query, results: cleaned };
      }
      throw new Error(data?.error?.message || `HTTP ${res.status}`);
    } catch (primaryErr) {
      // 当非官方代理或浏览器 CORS 限制导致官方工具接口不可达时，自动降级至公开无密钥学术/百科接口
      const fallbackResults = await this._fallbackPublicWebSearch(query, safeCount);
      await this.store.logAudit({
        purpose: "web_search",
        model: "public_fallback",
        latency_ms: Date.now() - t0,
        status: fallbackResults.length ? "ok" : "error",
        error_message: primaryErr.message || "",
      });
      if (fallbackResults.length) {
        return {
          ok: true,
          engine: "public_fallback",
          note: `官方搜索接口暂不可用（${primaryErr.message}），已切换公开百科/PubMed 文献源`,
          query,
          results: fallbackResults,
        };
      }
      return {
        ok: false,
        engine: "none",
        error: `联网搜索暂不可用：${primaryErr.message}`,
        results: [],
      };
    }
  }

  async webFetch({ url }) {
    this._requireConfig();
    const targetUrl = String(url || "").trim();
    if (!/^https?:\/\//i.test(targetUrl)) {
      return { ok: false, error: "仅支持读取 http/https 网址" };
    }
    const t0 = Date.now();
    try {
      const res = await this._postDeepSeekTool("fetch", { url: targetUrl });
      const text = await res.text();
      const data = JSON.parse(text);
      if (!res.ok) throw new Error(data?.error?.message || `HTTP ${res.status}`);
      await this.store.logAudit({
        purpose: "web_fetch",
        model: "deepseek_tools_fetch",
        latency_ms: Date.now() - t0,
        status: "ok",
        error_message: "",
      });
      return {
        ok: true,
        url: targetUrl,
        title: String(data.title || "").trim(),
        content: String(data.content || "").slice(0, 6000),
      };
    } catch (err) {
      await this.store.logAudit({
        purpose: "web_fetch",
        model: "deepseek_tools_fetch",
        latency_ms: Date.now() - t0,
        status: "error",
        error_message: err.message || "",
      });
      return { ok: false, url: targetUrl, error: `读取网页失败：${err.message}` };
    }
  }

  async testConnection() {
    const cfg = this._requireConfig();
    const msg = await this._requestCompletion(
      {
        model: cfg.chatModel || "deepseek-flash",
        max_tokens: 16,
        messages: [{ role: "user", content: "回复 OK" }],
      },
      "connection_test"
    );
    return (msg.content || "OK").trim();
  }
}

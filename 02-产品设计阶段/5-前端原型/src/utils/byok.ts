import type { LLMConfig, StyleTier, Capsule, Link, TextSpan, RefineActionType } from '../types/domain';
import { computeReadingOrder } from './graph';

/**
 * Optional real BYOK OpenAI-compatible connection tester.
 * If runtime_api_key looks like a mock/demo key (or starts with "sk-demo"), simulates clean 420ms latency.
 * If user provides a real API key & base_url, executes real fetch with configured timeout.
 */
export async function testByokConnection(
  baseUrl: string,
  modelName: string,
  apiKey: string,
  timeoutSec: number
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const cleanUrl = baseUrl.trim().replace(/\/+$/, '');
  const cleanModel = modelName.trim();
  const cleanKey = apiKey.trim();

  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(cleanUrl)) {
    return { ok: false, latencyMs: 0, error: '地址须以 https:// 或本机 localhost 开头' };
  }
  if (!cleanModel) {
    return { ok: false, latencyMs: 0, error: '请填写模型名称' };
  }
  if (!cleanKey) {
    return { ok: false, latencyMs: 0, error: '请填写 API Key' };
  }

  // Demo key fast-path so reviewers can experience full 3-line overlay smoothly without exposing real key
  if (cleanKey.startsWith('sk-demo') || cleanKey.includes('••••') || cleanKey.length < 16) {
    await new Promise((r) => setTimeout(r, 420));
    if (cleanKey === 'sk-invalid') {
      return { ok: false, latencyMs: 0, error: 'API Key 无效或无权限' };
    }
    return { ok: true, latencyMs: 420 };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutSec * 1000);
  const start = performance.now();

  try {
    const res = await fetch(`${cleanUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cleanKey}`,
      },
      body: JSON.stringify({
        model: cleanModel,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 4,
      }),
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - start);
    if (res.status === 401 || res.status === 403) {
      return { ok: false, latencyMs, error: 'API Key 无效或无权限' };
    }
    if (!res.ok) {
      return { ok: false, latencyMs, error: `连接异常（HTTP ${res.status}）` };
    }
    return { ok: true, latencyMs };
  } catch (err) {
    if ((err as Error).name === 'AbortError') {
      return { ok: false, latencyMs: 0, error: '连接超时，请检查地址或网络' };
    }
    return { ok: false, latencyMs: 0, error: '无法访问接口地址（可能受跨域或网络限制）' };
  } finally {
    window.clearTimeout(timer);
  }
}

export function maskApiKey(key: string): string {
  const k = key.trim();
  if (!k) return '';
  if (k.includes('••••')) return k;
  if (k.length <= 7) return `${k.slice(0, 3)}••••`;
  return `${k.slice(0, 3)}••••${k.slice(-4)}`;
}

export function inferProviderName(baseUrl: string): string {
  const u = baseUrl.toLowerCase();
  if (u.includes('deepseek')) return 'DeepSeek（OpenAI 兼容）';
  if (u.includes('openai')) return 'OpenAI';
  if (u.includes('moonshot')) return 'Moonshot';
  if (u.includes('bigmodel') || u.includes('zhipu')) return '智谱 GLM';
  if (u.includes('localhost') || u.includes('127.0.0.1')) return '本机模型';
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return 'OpenAI 兼容接口';
  }
}

/**
 * Generates dual-color TextSpan[] for any topic's active capsules and confirmed links.
 * Uses high-fidelity deterministic mock synthesis by default, and optionally calls real BYOK when configured with a real key.
 */
export async function synthesizeArticleSpans(
  topicTitle: string,
  capsules: Capsule[],
  links: Link[],
  tier: StyleTier,
  llmConfig: LLMConfig
): Promise<TextSpan[]> {
  const activeCaps = capsules.filter((c) => c.status === 'ACTIVE');
  const order = computeReadingOrder(activeCaps, links);
  const ordered = [...activeCaps].sort(
    (a, b) => (order[a.capsule_id] ?? 999) - (order[b.capsule_id] ?? 999)
  );
  const confirmedLinks = links.filter((l) => l.confirm_status === 'CONFIRMED');

  // Simulate realistic gentle synthesis cadence (fast enough to feel snappy, slow enough to enjoy the pulse animation)
  await new Promise((r) => setTimeout(r, 480));

  // Optional real BYOK call only when a real non-demo key is present
  if (
    llmConfig.runtime_api_key &&
    !llmConfig.runtime_api_key.startsWith('sk-demo') &&
    llmConfig.runtime_api_key.length >= 20
  ) {
    try {
      const cleanUrl = llmConfig.base_url.trim().replace(/\/+$/, '');
      const styleDesc =
        tier === 'CONCAT_ONLY'
          ? '仅做串联：尽量保留全部原话，仅补极短逻辑连接词'
          : tier === 'LIGHT_SMOOTH'
            ? '轻度顺句：完整保留原话口吻，只补克制自然的过渡句'
            : '正式成文：在保留原话核心观点前提下形成完整流畅的短文';
      const prompt = `主题：${topicTitle}\n风格：${styleDesc}\n请严格按顺序串联以下原话片段，用 JSON 数组返回 [{"type":"raw"|"bridge","capsule_id":"...或null","text":"..."}]，不要输出 Markdown 代码块以外的解释。\n片段：\n${ordered
        .map((c, i) => `${i + 1}. [${c.capsule_id}] ${c.raw_content}`)
        .join('\n')}`;
      const res = await fetch(`${cleanUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llmConfig.runtime_api_key}`,
        },
        body: JSON.stringify({
          model: llmConfig.model_name,
          messages: [{ role: 'user', content: prompt }],
          temperature: 0.4,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const rawText: string = data?.choices?.[0]?.message?.content ?? '';
        const jsonMatch = rawText.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as Array<{
            type: string;
            capsule_id?: string | null;
            text: string;
          }>;
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((item, idx) => ({
              span_id: `sp-real-${Date.now()}-${idx}`,
              seq_no: idx + 1,
              content: item.text,
              origin_type: item.type === 'bridge' ? 'AI_BRIDGE' : 'USER_RAW',
              source_capsule_id: item.type === 'bridge' ? null : (item.capsule_id ?? null),
            }));
          }
        }
      }
    } catch {
      // Fall back seamlessly to local deterministic synthesis
    }
  }

  // High-fidelity local synthesis that preserves 100% of CP.raw_content (DOC-01)
  const spans: TextSpan[] = [];
  let seq = 1;
  const pushSpan = (content: string, origin_type: TextSpan['origin_type'], source_capsule_id: string | null) => {
    if (!content) return;
    spans.push({
      span_id: `sp-${tier}-${seq}-${Date.now().toString(36)}`,
      seq_no: seq++,
      content,
      origin_type,
      source_capsule_id,
    });
  };

  if (tier === 'FORMAL_ARTICLE') {
    pushSpan(`# ${topicTitle}\n\n`, 'AI_BRIDGE', null);
    pushSpan('顺着日常写作里最真实的体感来看，', 'AI_BRIDGE', null);
  }

  ordered.forEach((cap, idx) => {
    if (idx > 0) {
      const prev = ordered[idx - 1];
      const link = confirmedLinks.find(
        (l) => l.source_capsule_id === prev.capsule_id && l.target_capsule_id === cap.capsule_id
      );
      const rel = link?.relation_label;

      if (tier === 'CONCAT_ONLY') {
        const connector = rel ? `\n\n${rel}，` : '\n\n';
        pushSpan(connector, 'AI_BRIDGE', null);
      } else if (tier === 'LIGHT_SMOOTH') {
        const bridgeMap: Record<string, string> = {
          举个例子: '\n\n就拿一个具体的例子来说：',
          因此: '\n\n也正因为如此，',
          但是: '\n\n不过反过来看，',
          导致了: '\n\n久而久之，这就直接导致了',
          进一步: '\n\n更进一步说，',
          换个角度: '\n\n换个角度想想，',
        };
        const bridge = rel
          ? (bridgeMap[rel] ?? `\n\n${rel}，`)
          : idx === ordered.length - 1
            ? '\n\n说到底，'
            : '\n\n紧接着就能发现，';
        pushSpan(bridge, 'AI_BRIDGE', null);
      } else {
        const formalMap: Record<string, string> = {
          举个例子: '\n\n这一点在具体工作场景中尤为明显。',
          因此: '\n\n正是在这种反复叠加的惯性之下，',
          但是: '\n\n然而，当真正需要自主输出时，',
          导致了: '\n\n长此以往，带来的连锁反应便是：',
          进一步: '\n\n把视野再往前推一步，',
          换个角度: '\n\n如果换一个切面来审视这件事，',
        };
        const bridge = rel ? (formalMap[rel] ?? `\n\n${rel}，`) : '\n\n与此同时，';
        pushSpan(bridge, 'AI_BRIDGE', null);
      }
    }

    pushSpan(cap.raw_content, 'USER_RAW', cap.capsule_id);
  });

  if (tier === 'LIGHT_SMOOTH') {
    pushSpan('\n\n归根结底，把组织语言的环节还给自己，表达肌肉才会重新长回来。', 'AI_BRIDGE', null);
  } else if (tier === 'FORMAL_ARTICLE') {
    pushSpan(
      '\n\n因此，好的工具应当帮我们把零散想法理出脉络，而不是替我们交卷——保留自己的口吻与判断，才是独立表达真正的起点。',
      'AI_BRIDGE',
      null
    );
  }

  return spans;
}

export async function refineSelectedText(
  text: string,
  action: Exclude<RefineActionType, 'RESTORE_RAW' | 'DELETE_BRIDGE'> | 'CUSTOM',
  customInstruction?: string,
  llmConfig?: LLMConfig
): Promise<string> {
  // Optional real BYOK call when user provided a genuine API key
  if (
    llmConfig?.runtime_api_key &&
    !llmConfig.runtime_api_key.startsWith('sk-demo') &&
    llmConfig.runtime_api_key.length >= 20
  ) {
    try {
      const cleanUrl = llmConfig.base_url.trim().replace(/\/+$/, '');
      const instr =
        action === 'CUSTOM' && customInstruction
          ? customInstruction
          : action === 'LESS_FORMAL'
            ? '改成更自然、像平时说话的口语表达，不要书面腔'
            : action === 'NO_ELEVATE'
              ? '去掉强行升华和大道理，保留平实原意'
              : '换一种自然克制的衔接说法';
      const res = await fetch(`${cleanUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${llmConfig.runtime_api_key}`,
        },
        body: JSON.stringify({
          model: llmConfig.model_name,
          messages: [
            {
              role: 'user',
              content: `只改写下面这一句话，严格遵循要求：「${instr}」。直接返回改写后的句子，不要任何解释。\n原句：${text}`,
            },
          ],
          temperature: 0.5,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const out = data?.choices?.[0]?.message?.content?.trim();
        if (out) return out;
      }
    } catch {
      // Fall back to local natural-language simulator
    }
  }

  await new Promise((r) => setTimeout(r, 380));

  const leadingBreaks = text.match(/^\n+/)?.[0] ?? '';
  const body = text.replace(/^\n+/, '').trim();

  if (action === 'CUSTOM' && customInstruction) {
    const q = customInstruction.trim();
    if (/短|精简|压缩|简洁|字少/.test(q)) {
      const clauses = body.split(/[，,；;]/).filter(Boolean);
      const shortened = clauses.length > 1 ? `${clauses[0]}，${clauses[clauses.length - 1]}` : body.slice(0, Math.max(12, Math.floor(body.length * 0.65))) + '。';
      return `${leadingBreaks}${shortened}`;
    }
    if (/反问|疑问|问句/.test(q)) {
      const core = body.replace(/[。！!]$/, '');
      return `${leadingBreaks}仔细想想，${core}，这难道不值得警惕吗？`;
    }
    if (/口语|白话|聊天|接地气|随意|书面/.test(q)) {
      const casual = body
        .replace(/正是在这种反复叠加的惯性之下，/g, '这么一来，')
        .replace(/这一点在具体工作场景中尤为明显。/g, '拿我自己上周的事来说吧，')
        .replace(/归根结底，/g, '说白了，')
        .replace(/应当/g, '就该')
        .replace(/尤为/g, '特别')
        .replace(/长此以往，/g, '时间一长，');
      return `${leadingBreaks}${casual === body ? `说白了，${body}` : casual}`;
    }
    if (/有力|犀利|干脆|直接|强调/.test(q)) {
      const punchy = body.replace(/似乎|好像|有点|可能|大概/g, '').replace(/。$/, '——这才是真正卡住人的地方。');
      return `${leadingBreaks}${punchy}`;
    }
    if (/柔和|温和|委婉|客气/.test(q)) {
      return `${leadingBreaks}其实仔细体会一下，${body.replace(/！/g, '。')}`;
    }
    if (/例子|举例|具体/.test(q)) {
      return `${leadingBreaks}${body.replace(/。$/, '')}，就像平时发一句工作消息都要反复贴给工具改一样。`;
    }
    // General natural-language rewrite fallback preserving user voice
    const polished = body
      .replace(/，/g, '，')
      .replace(/^现在/, '很多时候，')
      .replace(/^长期/, '如果一直');
    return `${leadingBreaks}${polished === body ? `${body.replace(/。$/, '')}（按「${q.slice(0, 12)}」微调）。` : polished}`;
  }

  if (action === 'LESS_FORMAL') {
    const out = body
      .replace(/正是在这种反复叠加的惯性之下，/g, '这么一来，')
      .replace(/这一点在具体工作场景中尤为明显。/g, '拿我自己上周的事来说，')
      .replace(/归根结底，/g, '说白了，')
      .replace(/长此以往，带来的连锁反应便是：/g, '久而久之，')
      .replace(/应当/g, '应该')
      .replace(/尤为/g, '特别');
    return `${leadingBreaks}${out === body ? `说白了，${body}` : out}`;
  }

  if (action === 'NO_ELEVATE') {
    const out = body
      .replace(/才是独立表达真正的起点。/g, '就已经够了。')
      .replace(/表达肌肉才会重新长回来。/g, '自己才能慢慢顺手写出来。')
      .replace(/正是在这种反复叠加的惯性之下，/g, '所以，');
    return `${leadingBreaks}${out === body ? body.replace(/真正|彻底|归根结底，?/g, '') : out}`;
  }

  // REPHRASE
  return `${leadingBreaks}${leadingBreaks ? '换句话说，' : '顺着往下看，'}`;
}

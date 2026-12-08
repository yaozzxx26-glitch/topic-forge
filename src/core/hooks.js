/**
 * Hook formulas: the twelve openings that actually survive the scroll.
 *
 * Every entry is a pattern a content operator can read, name, and reuse. The
 * point is not to grade taste — it is to turn "这个开头有点平" into "你用的是
 * 场景代入，缺的是悬念缺口，换第 4 条试试".
 */
import { charCount, firstChars, describe, clamp } from './text.js';

/**
 * Reduce a title to the noun phrase a template can actually hold.
 *
 * "同样做表格，同事 10 分钟交，我做了两小时" must become "做表格", not the
 * whole sentence — otherwise every suggestion reads like a machine wedged the
 * original headline into a sentence and called it advice.
 */
export function coreOf(title) {
  let text = String(title ?? '').trim();
  text = text.replace(/^(教你|告诉|分享|聊聊|说说|讲讲|如何|怎么|怎样|同样是|关于|为什么)/, '');
  text = text.replace(/^(使用|用)(一个|一个月|这套|这)?/, '');
  // Take the first clause: it usually carries the object, not the commentary.
  const firstClause = text.split(/[，,。！？!?；;：:]/)[0]?.trim() ?? '';
  if (firstClause.length >= 2) text = firstClause;
  text = text.replace(/^[0-9一二三四五六七八九十两]+\s*(个|条|步|种|招|点)\s*/, '');
  text = text.replace(/[，,。！？!?：:\s]+$/, '').trim();
  if (charCount(text) > 12) {
    text = [...text].slice(0, 12).join('') + '…';
  }
  return text.length >= 2 ? text : String(title ?? '').trim();
}

export const HOOKS = [
  {
    id: 'counter-intuitive',
    name: '反常识颠覆',
    pattern: /(你以为|其实不|根本不是|恰恰相反|搞错|想错|都错了|未必|反了|不是你想的|反倒|反而|居然|竟然)/,
    weight: 1.0,
    why: '推翻观众已有的判断，制造"我原来错了"的紧张感，注意力被迫停留。',
    rewrite: (t) => `你以为「${t}」靠的是努力？其实是顺序。`,
  },
  {
    id: 'specific-number',
    name: '数字具体化',
    pattern: /(\d+\s*(个|条|步|天|个月|年|次|种|招|点|倍|万|块|元|小时|分钟|%)|[一二三四五六七八九十两]+\s*(个|条|步|天|次|种|招|点))/,
    weight: 0.9,
    why: '数字把模糊承诺变成可交付的清单，观众能预判"看完得到什么"。',
    rewrite: (t) => `「${t}」，我只用了 3 步。`,
  },
  {
    id: 'identity-call',
    name: '身份指认',
    pattern: /(如果你是|身为|作为一个|我们这种|像我这样|月薪|上班族|学生党|宝妈|新手|小白|转行|应届|社恐|内向|普通人|打工人|女生|男生)/,
    weight: 0.95,
    why: '直接点名人群，被点名的人会自动停下，没被点名的也不觉得被排斥。',
    rewrite: (t) => `刚开始做「${t}」的新手，先别急着买课。`,
  },
  {
    id: 'curiosity-gap',
    name: '悬念缺口',
    pattern: /(最后一点|最后一个|最关键|最重要|我差点|没想到|万万没想到|后面|接下来才是|重点是|那天|之后|直到|原来|才明白|才知道)/,
    weight: 0.95,
    why: '承诺后文有信息，制造"不看就漏"的缺口，是拉完播最直接的杠杆。',
    rewrite: (t) => `「${t}」最容易被忽略的一步，很多人第一条就做错了。`,
  },
  {
    id: 'conflict',
    name: '冲突对立',
    pattern: /(别再|千万别|我劝你|不要|停止|戒掉|远离|拒绝|别再用|别再买|劝退)/,
    weight: 0.9,
    why: '否定式主张天然带对立面，评论区会自己吵起来，互动率跟着涨。',
    rewrite: (t) => `别再这样「${t}」了，我试过，代价不小。`,
  },
  {
    id: 'loss-aversion',
    name: '损失恐惧',
    pattern: /(再不做|再不学|就会|将失去|白费|浪费|亏|后悔|晚了|来不及|错过|掉队)/,
    weight: 0.85,
    why: '损失比收益更能驱动行动，但用多了会显得焦虑营销，注意配比。',
    rewrite: (t) => `再拖下去，你在「${t}」上花的时间就白费了。`,
  },
  {
    id: 'result-first',
    name: '结果前置',
    pattern: /(我用|我靠|我花了|看完你|照做|用了|做到|坚持|30 天|一个月|一周|21 天)/,
    weight: 1.0,
    why: '先给结果再讲过程，用"证据"换信任，是最抗质疑的开头结构。',
    rewrite: (t) => `我用 21 天把「${t}」跑通了，过程全在这。`,
  },
  {
    id: 'direct-question',
    name: '提问直击',
    pattern: /(为什么|凭什么|怎么会|是不是|有没有|你还在|还在用|还在做|难道)/,
    weight: 0.8,
    why: '问句在脑内强制补全答案，是最低成本的注意力钩子，但泛问句会失效。',
    rewrite: (t) => `为什么你越努力，「${t}」反而越糟？`,
  },
  {
    id: 'scene',
    name: '场景代入',
    pattern: /(加班|深夜|凌晨|地铁|工位|出租屋|通勤|周末|开会|下班|早上|晚上|半夜|办公室)/,
    weight: 0.85,
    why: '具体场景比抽象概念更容易唤起身体记忆，观众会"看见自己"。',
    rewrite: (t) => `凌晨一点，我还在为「${t}」改第三版。`,
  },
  {
    id: 'urgency',
    name: '时效稀缺',
    pattern: /(刚刚|今天|昨天|最近|这两天|现在|限时|最后一波|马上|今年|这周)/,
    weight: 0.7,
    why: '时间限定提升"现在就得看"的紧迫感，但过期即失效，适合追热点。',
    rewrite: (t) => `这周刚出的变化，直接影响了「${t}」。`,
  },
  {
    id: 'contrast-gap',
    name: '对比落差',
    pattern: /(别人|有的人|同事|同学|同样|一样是|而我|你却|差距|差别|区别|对比)/,
    weight: 0.85,
    why: '把观众放进比较关系里，落差感会自动生成"为什么他可以"的追问。',
    rewrite: (t) => `同样做「${t}」，同事三个月出结果，我卡了半年。`,
  },
  {
    id: 'authority',
    name: '权威背书',
    pattern: /(做了\s*\d+\s*年|干了\s*\d+\s*年|内行|行业|资深|老板|大厂|面试官|HR|老师|专家|数据显示|报告)/,
    weight: 0.75,
    why: '身份或数据背书降低怀疑成本，但空喊"资深"没人信，要有可验证细节。',
    rewrite: (t) => `做了 6 年「${t}」，我见过的坑比方法多。`,
  },
];

export const HOOK_INDEX = new Map(HOOKS.map((hook) => [hook.id, hook]));

/**
 * Which formulas a title uses, where in the string each one fires, and the
 * matched evidence. Position matters: the same pattern in the first 15
 * characters is a real hook, at character 40 it is not.
 */
export function detectHooks(text) {
  const source = typeof text === 'string' ? text : '';
  const found = [];
  for (const hook of HOOKS) {
    const match = source.match(hook.pattern);
    if (!match) continue;
    const index = typeof match.index === 'number' ? match.index : source.indexOf(match[0]);
    found.push({
      id: hook.id,
      name: hook.name,
      weight: hook.weight,
      index,
      evidence: match[0],
      inOpening: index < 15,
      why: hook.why,
    });
  }
  return found.sort((a, b) => a.index - b.index);
}

/** Hook ids only — the compact representation stored in datasets. */
export function hookIds(text) {
  return detectHooks(text).map((hook) => hook.id);
}

/**
 * 0..100 hook strength. Rewards: at least one formula inside the opening
 * window, several distinct formulas, and concrete numbers. Punishes: an
 * opening with no formula at all (the common failure).
 */
export function hookScore(text) {
  const hooks = detectHooks(text);
  const stats = describe(text);
  const opening = firstChars(text, 15);
  const openingStats = describe(opening);

  const openingHooks = hooks.filter((hook) => hook.inOpening);
  let score = 0;

  // Base: the strongest formula that fires inside the opening window.
  const openingWeight = openingHooks.reduce((best, hook) => Math.max(best, hook.weight), 0);
  score += openingWeight * 48;

  // A formula that only fires after character 15 is worth much less.
  const lateWeight = hooks
    .filter((hook) => !hook.inOpening)
    .reduce((best, hook) => Math.max(best, hook.weight), 0);
  score += lateWeight * 14;

  // Breadth: two compatible formulas beat one repeated formula.
  const distinct = new Set(hooks.map((hook) => hook.id)).size;
  score += Math.min(2, Math.max(0, distinct - 1)) * 11;

  // Concreteness: a number in the opening is the cheapest credibility signal.
  if (openingStats.numbers > 0) score += 12;
  else if (stats.numbers > 0) score += 6;

  // Sharpness: short clauses read faster; long clauses stall the eye.
  if (openingStats.chars > 0 && openingStats.chars <= 18) score += 5;
  if (openingStats.avgClause > 14) score -= 8;

  // A question or an ellipsis in the opening creates an open loop.
  if (openingStats.questions > 0) score += 5;
  if (openingStats.ellipsis > 0) score += 5;

  // No formula at all is the single most common reason a title dies.
  if (hooks.length === 0) score -= 8;

  return clamp(Math.round(score));
}

/** Which formulas this title does NOT use — the actual writing advice. */
export function missingHooks(text) {
  const used = new Set(hookIds(text));
  return HOOKS.filter((hook) => !used.has(hook.id));
}

/**
 * Concrete rewrites for a title that scores low. Each suggestion is a template
 * filled with the *core* of the topic, so the output is a sentence a person can
 * shoot, not a label like "add a hook".
 */
export function suggestHooks(topic, limit = 3) {
  const title = typeof topic === 'string' ? topic.trim() : '';
  if (!title) return [];
  const core = coreOf(title);
  const missing = missingHooks(title);
  return missing
    .slice()
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map((hook) => ({
      id: hook.id,
      name: hook.name,
      example: hook.rewrite(core),
      why: hook.why,
    }));
}

/** How balanced a whole content plan is across the twelve formulas. */
export function hookCoverage(titles) {
  const counts = new Map(HOOKS.map((hook) => [hook.id, 0]));
  const total = titles.length;
  for (const title of titles) {
    for (const id of new Set(hookIds(title))) {
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
  }
  return HOOKS.map((hook) => {
    const count = counts.get(hook.id) ?? 0;
    return {
      id: hook.id,
      name: hook.name,
      count,
      share: total ? count / total : 0,
      weight: hook.weight,
    };
  }).sort((a, b) => b.count - a.count);
}

/** Longest run of titles that reuse the same dominant formula — variety check. */
export function formulaRepetition(titles) {
  let longest = 0;
  let current = 0;
  let previous = null;
  for (const title of titles) {
    const hooks = detectHooks(title);
    const dominant = hooks.length ? hooks[0].id : null;
    if (dominant !== null && dominant === previous) current += 1;
    else current = dominant === null ? 0 : 1;
    previous = dominant;
    longest = Math.max(longest, current);
  }
  return longest;
}

/** Rough read time for the opening window, used by the retention estimate. */
export function openingReadMs(text) {
  return Math.round(charCount(firstChars(text, 15)) * 180);
}

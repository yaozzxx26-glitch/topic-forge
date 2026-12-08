/**
 * The scorecard.
 *
 * Six dimensions, each returning a number AND the evidence that produced it.
 * A score without evidence is just another opinion; the point of the tool is
 * that you can argue with it — "这个共鸣分凭什么 40" 应该有答案。
 */
import { describe, clamp, soften } from './text.js';
import { hookScore, detectHooks, suggestHooks } from './hooks.js';
import { primaryType, normalizeFormat, detectTypes, sectorSaturation } from './taxonomy.js';

export const DIMENSIONS = [
  {
    id: 'hook',
    name: '钩子强度',
    weight: 0.3,
    question: '前 3 秒能不能让人停下来？',
  },
  {
    id: 'resonance',
    name: '共鸣度',
    weight: 0.2,
    question: '观众会不会觉得"这说的就是我"？',
  },
  {
    id: 'information',
    name: '信息密度',
    weight: 0.15,
    question: '看完能拿走什么具体的东西？',
  },
  {
    id: 'retention',
    name: '完播潜力',
    weight: 0.2,
    question: '中段会不会掉人？',
  },
  {
    id: 'feasibility',
    name: '可执行性',
    weight: 0.1,
    question: '以你现在的条件，拍得出来吗？',
  },
  {
    id: 'differentiation',
    name: '差异化',
    weight: 0.05,
    question: '这条赛道里，它凭什么被记住？',
  },
];

export const DIMENSION_INDEX = new Map(DIMENSIONS.map((dimension) => [dimension.id, dimension]));

export const DEFAULT_WEIGHTS = Object.fromEntries(
  DIMENSIONS.map((dimension) => [dimension.id, dimension.weight]),
);

/** Normalise a weight map so it always sums to 1. */
export function normalizeWeights(weights = {}) {
  const merged = { ...DEFAULT_WEIGHTS, ...weights };
  const total = Object.values(merged).reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  if (total <= 0) return { ...DEFAULT_WEIGHTS };
  return Object.fromEntries(
    Object.entries(merged).map(([key, value]) => [key, (Number.isFinite(value) ? value : 0) / total]),
  );
}

/* ------------------------------------------------------------- dimensions */

/**
 * Resonance is not additive. One precisely named person ("月薪 8000 的女生")
 * beats four vague pain words, so the strongest signal sets the floor and the
 * other signals only add a bonus — capped, so a title cannot brute-force the
 * dimension by stuffing keywords.
 */
function scoreResonance(text, stats) {
  const evidence = [];
  const signals = [];

  const identity = stats.identity >= 3 ? 75 : stats.identity === 2 ? 65 : stats.identity === 1 ? 50 : 0;
  const pain = stats.pain >= 3 ? 68 : stats.pain === 2 ? 58 : stats.pain === 1 ? 45 : 0;
  const emotion = stats.emotion >= 3 ? 62 : stats.emotion === 2 ? 52 : stats.emotion === 1 ? 38 : 0;
  const scene = stats.scene >= 3 ? 65 : stats.scene === 2 ? 55 : stats.scene === 1 ? 40 : 0;

  if (identity) {
    signals.push({ value: identity, label: `身份词 ${stats.identity} 处（${stats.identityWords.slice(0, 3).join('、')}）` });
  }
  if (pain) {
    signals.push({ value: pain, label: `痛点词 ${stats.pain} 处（${stats.painWords.slice(0, 3).join('、')}）` });
  }
  if (emotion) {
    signals.push({ value: emotion, label: `情绪词 ${stats.emotion} 处（${stats.emotionWords.slice(0, 3).join('、')}）` });
  }
  if (scene) {
    signals.push({ value: scene, label: `场景词 ${stats.scene} 处（${stats.sceneWords.slice(0, 3).join('、')}）` });
  }

  if (signals.length === 0) {
    evidence.push('没有人群、痛点、情绪或场景，这条内容在跟空气说话');
    return { value: 16, evidence };
  }

  signals.sort((a, b) => b.value - a.value);
  evidence.push(...signals.map((signal) => signal.label));

  let score = signals[0].value;
  score += Math.min(27, (signals.length - 1) * 9);

  // Second person is the cheapest way to talk *to* someone instead of *about* something.
  const secondPerson = (text.match(/你|您/g) ?? []).length;
  if (secondPerson > 0) {
    score += Math.min(16, secondPerson * 8);
    evidence.push(`出现"你" ${secondPerson} 次`);
  }

  return { value: clamp(Math.round(score)), evidence };
}

function scoreInformation(text, stats) {
  const evidence = [];
  let score = 0;

  if (stats.numbers > 0) {
    score += Math.min(34, stats.numbers * 14);
    evidence.push(`具体数字 ${stats.numbers} 个（${stats.numberTokens.slice(0, 3).join('、')}）`);
  }
  if (stats.action > 0) {
    score += Math.min(30, soften(stats.action, 1) * 0.3);
    evidence.push(`动作词 ${stats.action} 处（${stats.actionWords.slice(0, 3).join('、')}）`);
  }
  const types = detectTypes(text);
  if (types.some((type) => type.id === 'tutorial' || type.id === 'info-gap' || type.id === 'myth-bust')) {
    score += 16;
    evidence.push(`结构上是"${types[0].name}"，天然带信息交付`);
  }
  if (stats.chars < 10) {
    score -= 12;
    evidence.push('标题太短，几乎没有承诺任何信息');
  }
  if (evidence.length === 0) {
    evidence.push('没数字、没动作词、没结构化类型，观众拿不走东西');
    score = 22;
  }
  return { value: clamp(Math.round(score)), evidence };
}

function scoreRetention(text, stats, topic) {
  const type = primaryType(text);
  const evidence = [];
  let score = type.retentionBase;
  evidence.push(`内容类型「${type.name}」的完播基线约 ${type.retentionBase}`);

  const hooks = detectHooks(text);
  if (hooks.length >= 2) {
    score += 8;
    evidence.push('同时挂了两条以上钩子，前 10 秒有多重理由留下');
  } else if (hooks.length === 1) {
    score += 3;
  } else {
    score -= 10;
    evidence.push('没有钩子，前 3 秒没有任何留人理由');
  }

  // Open loops are the mechanism that carries people through the middle.
  if (stats.ellipsis > 0 || /为什么|结果|最后|接下来/.test(text)) {
    score += 7;
    evidence.push('存在悬念/因果指向，中段有继续看的牵引');
  }

  const duration = Number(topic?.duration);
  if (Number.isFinite(duration) && duration > 0) {
    if (duration > 60 && type.id !== 'story') {
      score -= 9;
      evidence.push(`预计 ${duration}s 偏长，而「${type.name}」撑不住这个时长`);
    } else if (duration >= 20 && duration <= 45) {
      score += 5;
      evidence.push(`预计 ${duration}s 落在同类内容的舒适区`);
    }
  }

  if (stats.avgClause > 16) {
    score -= 6;
    evidence.push('句子偏长，读起来费劲，容易在开头就被划走');
  }
  return { value: clamp(Math.round(score)), evidence };
}

function scoreFeasibility(topic) {
  const format = normalizeFormat(topic?.format);
  const scenes = Number(topic?.scenes);
  const talent = Boolean(topic?.talent);
  const props = Number(topic?.props);
  const evidence = [];
  let score = 100 - format.cost * 55;
  evidence.push(`形式「${format.name}」成本系数 ${format.cost.toFixed(2)}`);

  if (Number.isFinite(scenes) && scenes > 0) {
    if (scenes >= 5) {
      score -= 18;
      evidence.push(`${scenes} 个场景，转场成本高`);
    } else if (scenes >= 3) {
      score -= 8;
      evidence.push(`${scenes} 个场景，需要一次完整的场地调度`);
    } else {
      score += 4;
      evidence.push(`${scenes} 个场景，一天内可以拍完`);
    }
  }
  if (talent) {
    score -= 10;
    evidence.push('需要真人出镜，受表达状态影响');
  }
  if (Number.isFinite(props) && props >= 4) {
    score -= 12;
    evidence.push(`${props} 件道具/素材需要准备`);
  }
  return { value: clamp(Math.round(score)), evidence };
}

function scoreDifferentiation(text, topic) {
  const saturation = Number.isFinite(Number(topic?.saturation))
    ? clamp(Number(topic.saturation) * 100)
    : sectorSaturation(topic?.sector) * 100;
  const evidence = [`赛道「${topic?.sector || '未标注'}」饱和度 ${Math.round(saturation)}%`];
  let score = 100 - saturation;

  const type = primaryType(text);
  if (type.id === 'myth-bust' || type.id === 'info-gap') {
    score += 8;
    evidence.push(`「${type.name}」在饱和赛道里仍有穿透力`);
  }
  const stats = describe(text);
  if (stats.numbers > 0 && stats.pain > 0) {
    score += 6;
    evidence.push('既有具体数据又有痛点，比同赛道的情绪空转更具体');
  }
  return { value: clamp(Math.round(score)), evidence };
}

/* ------------------------------------------------------------------ grade */

/**
 * Score a single topic. `weights` lets a calibrated model from the user's own
 * history replace the defaults — that is the difference between "我猜的" and
 * "我的数据说的".
 */
export function scoreTopic(topic, options = {}) {
  const title = typeof topic === 'string' ? topic : String(topic?.title ?? '');
  const row = typeof topic === 'object' && topic ? topic : { title };
  const weights = normalizeWeights(options.weights);

  const stats = describe(title);
  const type = primaryType(title);
  const format = normalizeFormat(row.format);

  const hook = { value: hookScore(title), evidence: [] };
  const hooks = detectHooks(title);
  hook.evidence =
    hooks.length > 0
      ? hooks.map(
          (item) =>
            `${item.inOpening ? '前 15 字内' : `第 ${item.index} 字处`}命中「${item.name}」：${item.evidence}`,
        )
      : ['十二种钩子公式一个都没命中'];

  const dimensions = {
    hook,
    resonance: scoreResonance(title, stats),
    information: scoreInformation(title, stats),
    retention: scoreRetention(title, stats, row),
    feasibility: scoreFeasibility(row),
    differentiation: scoreDifferentiation(title, row),
  };

  const total = DIMENSIONS.reduce((sum, dimension) => {
    return sum + dimensions[dimension.id].value * weights[dimension.id];
  }, 0);

  return {
    topic: row,
    title,
    type: type,
    typeName: type.name,
    format,
    stats,
    hooks,
    dimensions,
    weights,
    total: Math.round(total * 10) / 10,
    grade: gradeOf(total),
  };
}

export function gradeOf(total) {
  if (total >= 78) return { letter: 'S', label: '值得立刻排期' };
  if (total >= 68) return { letter: 'A', label: '可拍，开头再改一版' };
  if (total >= 58) return { letter: 'B', label: '选题成立，缺一个强钩子' };
  if (total >= 48) return { letter: 'C', label: '先放着，等更好的角度' };
  return { letter: 'D', label: '换个选题' };
}

/** The single weakest dimension — what to fix first. */
export function weakestDimension(scored) {
  let worst = null;
  for (const dimension of DIMENSIONS) {
    const value = scored.dimensions[dimension.id].value;
    if (!worst || value < worst.value) worst = { id: dimension.id, name: dimension.name, value };
  }
  return worst;
}

/** Actionable next step, derived from the weakest dimension. */
export function adviceFor(scored) {
  const worst = weakestDimension(scored);
  const map = {
    hook: `钩子强度只有 ${worst.value}。先把开头 15 字换成一条公式，最快的选择见「改写建议」。`,
    resonance: `共鸣度只有 ${worst.value}。标题里没有人、没有"你"、没有具体处境，观众代入不进来。`,
    information: `信息密度只有 ${worst.value}。加一个具体数字或一个可执行动作，别只说"很重要"。`,
    retention: `完播潜力只有 ${worst.value}。中段没有牵引，补一个悬念或缩短时长。`,
    feasibility: `可执行性只有 ${worst.value}。这条现在的成本高于你的产能，降级成口播或拆成两条。`,
    differentiation: `差异化只有 ${worst.value}。赛道已经很挤，这个角度换个人也能讲，需要一个只有你能讲的细节。`,
  };
  return map[worst.id];
}

/** Score a batch and return it sorted the way a team would actually work it. */
export function scoreAll(topics, options = {}) {
  return topics.map((topic) => scoreTopic(topic, options));
}

/**
 * Everything a view needs about one topic in a single object: the scorecard plus
 * the weakest dimension, the one-line advice and the rewrite suggestions. Kept
 * in core so the views never have to recompute it (and so the tests can build
 * the exact shape the views expect).
 */
export function describeTopic(scored, { suggestions = 2 } = {}) {
  return {
    ...scored,
    weakest: weakestDimension(scored),
    advice: adviceFor(scored),
    suggestions: suggestHooks(scored.title, suggestions),
  };
}

/** scoreAll + describeTopic, in the order the board renders. */
export function describeAll(topics, options = {}) {
  return scoreAll(topics, options).map((scored) => describeTopic(scored, options));
}

/**
 * Text primitives for Chinese short-video copy.
 *
 * No segmentation library: a dependency-free tool that needs `npm install`
 * before it can analyse a headline is useless for a working content team.
 * Chinese titles are short and formulaic, so character-class heuristics and
 * keyword tables get us most of the way — and stay explainable, which matters
 * more than accuracy here. Every number this module returns can be traced back
 * to a pattern the user can read.
 */

export const PAIN_WORDS = [
  '焦虑', '内耗', '踩坑', '翻车', '后悔', '浪费', '卡住', '卡在', '崩溃', '难受',
  '纠结', '白干', '做不完', '来不及', '越来越', '总是', '一直', '永远', '每次',
  '拖延', '害怕', '不敢', '不会', '搞不懂', '没效果', '没起色', '被坑', '亏',
];

export const IDENTITY_WORDS = [
  '打工人', '上班族', '学生党', '宝妈', '新手', '小白', '转行', '应届', '实习生',
  '老板', '个体', '创业者', '自由职业', '中年', '女生', '男生', '社恐', '内向',
  '普通人', '月薪', '年薪', '大厂', '小县城', '农村', '二本', '专科', '已婚',
];

export const EMOTION_WORDS = [
  '爽', '破防', '治愈', '上头', '离谱', '逆天', '绝了', '离谱', '离谱',
  '笑死', '气死', '累死', '爱了', '真香', '震惊', '不敢相信', '委屈', '心酸',
  '尴尬', '丢人', '骄傲', '庆幸', '遗憾', '暖心',
];

export const CONTRAST_WORDS = [
  '但', '却', '其实', '反而', '然而', '不过', '偏偏', '结果', '没想到', '竟然',
  '居然', '一样', '区别', '对比', '差别', '而', '不是', '别再', '别再', '千万别',
];

export const TIME_WORDS = [
  '刚刚', '今天', '昨天', '最近', '现在', '马上', '今年', '上个月', '这几天',
  '三天', '一周', '一个月', '半年', '一年', '30 天', '7 天', '第一次', '最后一次',
];

export const SCENE_WORDS = [
  '加班', '深夜', '凌晨', '地铁', '工位', '出租屋', '通勤', '周末', '开会', '下班',
  '早上', '晚上', '半夜', '办公室', '会议室', '食堂', '宿舍', '通勤路上', '下班后',
  '回家', '上周', '周末晚上', '早上七点', '晚上十点', '机场', '高铁',
];

export const ACTION_WORDS = [
  '教你', '学会', '搞定', '拿下', '抄作业', '照做', '记住', '收藏', '存下',
  '试一次', '照这个', '三步', '一分钟', '直接', '立刻', '马上',
];

const CN_DIGITS = '零一二三四五六七八九十百千万两';

/** Count characters the way a script reader counts them (CJK = 1, emoji = 1). */
export function charCount(text) {
  if (typeof text !== 'string') return 0;
  return [...text].length;
}

export function sentences(text) {
  if (typeof text !== 'string') return [];
  return text
    .split(/[。！？!?；;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

export function clauses(text) {
  if (typeof text !== 'string') return [];
  return text
    .split(/[，,、。！？!?；;：:\n\s]+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/** The first `n` characters — the window a viewer actually reads before scrolling. */
export function firstChars(text, n = 15) {
  if (typeof text !== 'string') return '';
  return [...text].slice(0, n).join('');
}

/** Every numeric token, Arabic or Chinese, so "3 个方法" and "三个方法" agree. */
export function numberTokens(text) {
  if (typeof text !== 'string') return [];
  const arabic = text.match(/\d+(?:\.\d+)?%?/g) ?? [];
  const chinese = [];
  const re = new RegExp(`[${CN_DIGITS}]+(?:个|条|步|天|年|月|周|次|种|招|点|倍|万|亿|块|元|岁|人|小时|分钟)`, 'g');
  let match;
  while ((match = re.exec(text)) !== null) chinese.push(match[0]);
  return [...arabic, ...chinese];
}

export function countHits(text, words) {
  if (typeof text !== 'string' || !text) return { count: 0, hits: [] };
  const hits = [];
  for (const word of words) {
    let index = text.indexOf(word);
    while (index !== -1) {
      hits.push({ word, index });
      index = text.indexOf(word, index + word.length);
    }
  }
  hits.sort((a, b) => a.index - b.index);
  return { count: hits.length, hits };
}

/**
 * Shape of a piece of copy. These are the features that actually separate a
 * scrolled-past title from a watched one: concrete numbers, a question mark,
 * a reversal, short clauses.
 */
export function describe(text) {
  const chars = charCount(text);
  const sents = sentences(text);
  const parts = clauses(text);
  const numbers = numberTokens(text);
  const pain = countHits(text, PAIN_WORDS);
  const identity = countHits(text, IDENTITY_WORDS);
  const emotion = countHits(text, EMOTION_WORDS);
  const contrast = countHits(text, CONTRAST_WORDS);
  const time = countHits(text, TIME_WORDS);
  const action = countHits(text, ACTION_WORDS);
  const scene = countHits(text, SCENE_WORDS);

  const avgClause = parts.length ? parts.reduce((sum, part) => sum + charCount(part), 0) / parts.length : 0;
  const punctuation = (text.match(/[，,。！？!?：:…—~、]/g) ?? []).length;

  return {
    text,
    chars,
    sentences: sents.length,
    clauses: parts.length,
    avgClause,
    numbers: numbers.length,
    numberTokens: numbers,
    questions: (text.match(/[？?]/g) ?? []).length,
    exclamations: (text.match(/[！!]/g) ?? []).length,
    ellipsis: (text.match(/…|\.{3,}|——/g) ?? []).length,
    punctuationDensity: chars ? punctuation / chars : 0,
    pain: pain.count,
    painWords: pain.hits.map((hit) => hit.word),
    identity: identity.count,
    identityWords: identity.hits.map((hit) => hit.word),
    emotion: emotion.count,
    emotionWords: emotion.hits.map((hit) => hit.word),
    contrast: contrast.count,
    contrastWords: contrast.hits.map((hit) => hit.word),
    time: time.count,
    timeWords: time.hits.map((hit) => hit.word),
    action: action.count,
    actionWords: action.hits.map((hit) => hit.word),
    scene: scene.count,
    sceneWords: scene.hits.map((hit) => hit.word),
    opening: firstChars(text, 15),
  };
}

/** Clamp helper shared by the scoring modules. */
export function clamp(value, min = 0, max = 100) {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

/** Map a raw signal count onto 0..100 with diminishing returns. */
export function soften(count, half = 2) {
  if (!Number.isFinite(count) || count <= 0) return 0;
  return clamp((count / (count + half)) * 100);
}

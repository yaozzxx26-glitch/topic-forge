/**
 * Taxonomy: what kind of video this is, how it is shot, and how crowded the
 * beat is. Kept as data so a team can edit the tables without touching logic.
 */

export const TOPIC_TYPES = [
  {
    id: 'info-gap',
    name: '信息差',
    pattern: /(内行|行业|真相|没人告诉|潜规则|行规|才知道|不对外|内部|门道|套路)/,
    retentionBase: 58,
    production: 0.5,
    note: '观众为"知道别人不知道的"而停留，开头必须暗示信息不对称。',
  },
  {
    id: 'resonance',
    name: '情绪共鸣',
    pattern: /(我妈|我爸|朋友|同事|男朋友|女朋友|分手|结婚|催婚|回家|过年|童年|遗憾|心疼|想哭|破防)/,
    retentionBase: 62,
    production: 0.4,
    note: '共鸣型靠"这说的就是我"，完播看情绪推进节奏，不看信息量。',
  },
  {
    id: 'painkiller',
    name: '痛点解决',
    pattern: /(怎么办|如何解决|教你|搞定|摆脱|解决|告别|治好|再也不|一招|秘诀)/,
    retentionBase: 55,
    production: 0.6,
    note: '最强转化型内容，必须在前 3 秒把痛点说得比观众自己更准。',
  },
  {
    id: 'myth-bust',
    name: '反常识科普',
    pattern: /(误区|真相是|其实不|别再信|假的|谣言|错的|颠覆|不一定|未必)/,
    retentionBase: 66,
    production: 0.7,
    note: '天然高完播，但必须给得出证据，否则评论区会当场拆台。',
  },
  {
    id: 'identity',
    name: '身份认同',
    pattern: /(打工人|社恐|内向|宝妈|学生党|中年|普通家庭|小镇|二本|专科|00 后|90 后|月薪|女生|男生|普通人|新手|小白|转行|应届|实习生|打工|上班族)/,
    retentionBase: 60,
    production: 0.35,
    note: '人群越具体，传播越窄但越深；泛身份（"年轻人"）几乎无效。',
  },
  {
    id: 'curiosity',
    name: '猎奇',
    pattern: /(居然|竟然|第一次见|没想到|离谱|刷新|活久见|奇|怪|奇葩)/,
    retentionBase: 64,
    production: 0.75,
    note: '靠"不会吧"驱动，生命周期短，适合冲量不适合养号。',
  },
  {
    id: 'tutorial',
    name: '教程清单',
    pattern: /(步骤|教程|清单|模板|流程|攻略|保姆级|手把手|全流程|怎么弄|怎么做|\d+\s*步|一步|总结了|条建议|条经验|条清单|自查表)/,
    retentionBase: 52,
    production: 0.55,
    note: '收藏率高、完播率低，是典型的"存档型"内容，别拿完播考核它。',
  },
  {
    id: 'story',
    name: '故事叙事',
    pattern: /(那天|当时|后来|结果|那年|有一次|认识|遇到|经历|故事|终于|那一刻|凌晨|想明白|醒悟|改到第)/,
    retentionBase: 61,
    production: 0.8,
    note: '叙事型最吃结构，没有转折就是流水账，完播全靠中段那个"结果"。',
  },
  {
    id: 'review',
    name: '对比测评',
    pattern: /(对比|哪个好|测评|实测|横评|值不值|差别|选哪个|翻车|复测)/,
    retentionBase: 57,
    production: 0.85,
    note: '结论要前置，观众不想等 40 秒才知道该买哪个。',
  },
  {
    id: 'opinion',
    name: '观点输出',
    pattern: /(我认为|我觉得|观点|说白了|本质|根本原因|清醒|别再骗|实话|一条都没|其实最|劝你|这届)/,
    retentionBase: 54,
    production: 0.3,
    note: '成本最低的一类，全靠立场是否够硬，软观点等于没有观点。',
  },
  {
    id: 'general',
    name: '通用表达',
    // Matches nothing on purpose: this is the fallback bucket, and it exists so
    // a shapeless title is reported as shapeless instead of being misfiled as
    // an opinion piece.
    pattern: /$^/,
    retentionBase: 46,
    production: 0.3,
    note: '没命中任何具体类型：没有人、没有冲突、没有信息承诺，通常就是"随便聊聊"。',
  },
];

export const TYPE_INDEX = new Map(TOPIC_TYPES.map((type) => [type.id, type]));

export const FORMATS = [
  { id: 'talking-head', name: '口播', cost: 0.15, note: '一部手机 + 一面墙，成本最低，但吃表达和字幕。' },
  { id: 'skit', name: '情景剧', cost: 0.75, note: '要演员、要机位、要剪辑节奏，涨粉快但产能低。' },
  { id: 'screen', name: '屏幕录制', cost: 0.25, note: '工具/软件类首选，可信度高，注意字号和鼠标轨迹。' },
  { id: 'vlog', name: '实拍 vlog', cost: 0.6, note: '场景多、光线难控，适合有人设积累的账号。' },
  { id: 'montage', name: '混剪', cost: 0.35, note: '素材依赖强，注意版权，节奏必须比原片快。' },
  { id: 'graphic', name: '图文 / 版式', cost: 0.3, note: '信息密度高，适合清单和对比，注意每屏只讲一件事。' },
];

export const FORMAT_INDEX = new Map(FORMATS.map((format) => [format.id, format]));

/**
 * How crowded a beat is, 0..1. These are starting points, not verdicts: the
 * real number should come from the team's own observations, and the UI lets
 * you override per topic.
 */
export const SECTOR_SATURATION = new Map([
  ['职场', 0.85],
  ['副业', 0.9],
  ['情感', 0.8],
  ['美妆', 0.88],
  ['教育', 0.7],
  ['数码', 0.72],
  ['美食', 0.78],
  ['健身', 0.75],
  ['财经', 0.68],
  ['母婴', 0.6],
  ['旅行', 0.65],
  ['宠物', 0.62],
  ['家居', 0.58],
  ['穿搭', 0.82],
  ['读书', 0.5],
  ['效率工具', 0.55],
]);

export const DEFAULT_SATURATION = 0.65;

export function sectorSaturation(sector) {
  if (!sector) return DEFAULT_SATURATION;
  const key = String(sector).trim();
  if (SECTOR_SATURATION.has(key)) return SECTOR_SATURATION.get(key);
  for (const [name, value] of SECTOR_SATURATION) {
    if (key.includes(name)) return value;
  }
  return DEFAULT_SATURATION;
}

/** Which topic types the copy leans toward, by pattern hits. */
export function detectTypes(text) {
  const source = typeof text === 'string' ? text : '';
  const found = [];
  for (const type of TOPIC_TYPES) {
    const match = source.match(type.pattern);
    if (match) {
      found.push({ id: type.id, name: type.name, evidence: match[0], note: type.note });
    }
  }
  return found;
}

/** The single dominant type; falls back to `general` when nothing matches. */
export function primaryType(text) {
  const found = detectTypes(text);
  if (found.length === 0) return TYPE_INDEX.get('general');
  // Types listed earlier in TOPIC_TYPES are more specific, so they win ties.
  const order = new Map(TOPIC_TYPES.map((type, index) => [type.id, index]));
  found.sort((a, b) => (order.get(a.id) ?? 99) - (order.get(b.id) ?? 99));
  return TYPE_INDEX.get(found[0].id) ?? TYPE_INDEX.get('general');
}

export function normalizeFormat(format) {
  if (!format) return FORMAT_INDEX.get('talking-head');
  const key = String(format).trim().toLowerCase();
  if (FORMAT_INDEX.has(key)) return FORMAT_INDEX.get(key);
  for (const item of FORMATS) {
    if (item.name === format || key.includes(item.id) || String(format).includes(item.name)) return item;
  }
  return FORMAT_INDEX.get('talking-head');
}

/**
 * Input parsing. Three formats, one shape.
 *
 * A content team lives in spreadsheets, so CSV has to work — including quoted
 * fields with commas inside, which is the first thing a naive `split(',')`
 * gets wrong. JSONL stays for tooling. Every parse returns the same envelope:
 * `{ items, errors, format }`, and one broken row never takes the batch down.
 */

export const TOPIC_ALIASES = {
  title: ['title', '标题', '选题', '题目', '文案', 'hook', '开头'],
  sector: ['sector', '赛道', '领域', '行业', 'category', '类目'],
  format: ['format', '形式', '拍摄形式', '体裁'],
  duration: ['duration', '时长', '秒数', 'duration_s', 'seconds'],
  scenes: ['scenes', '场景', '场景数', 'locations'],
  talent: ['talent', '出镜', '真人', '需要出镜', 'on_camera'],
  props: ['props', '道具', '素材', '道具数'],
  saturation: ['saturation', '饱和度', '竞争度'],
  note: ['note', '备注', 'notes', '说明'],
};

export const HISTORY_ALIASES = {
  title: ['title', '标题', '选题', '文案'],
  completion: ['completion', 'completion_rate', '完播率', '完播', 'retention'],
  plays: ['plays', 'play', '播放', '播放量', 'views'],
  likes: ['likes', 'like', '点赞', '点赞量'],
  date: ['date', '日期', '发布时间', 'published'],
  format: ['format', '形式', '拍摄形式'],
  sector: ['sector', '赛道', '领域'],
};

/* ------------------------------------------------------------------- csv */

/** RFC4180-ish splitter: quoted fields, doubled quotes, CRLF. */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  let i = 0;
  const source = String(text ?? '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  while (i < source.length) {
    const char = source[i];
    if (inQuotes) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i += 1;
        continue;
      }
      field += char;
      i += 1;
      continue;
    }
    if (char === '"') {
      inQuotes = true;
      i += 1;
      continue;
    }
    if (char === ',') {
      row.push(field);
      field = '';
      i += 1;
      continue;
    }
    if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
      continue;
    }
    field += char;
    i += 1;
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((line) => line.some((cell) => String(cell).trim() !== ''));
}

/* --------------------------------------------------------------- envelope */

function pick(row, aliases) {
  for (const key of aliases) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') return row[key];
  }
  // Case-insensitive sweep, because spreadsheets love capitalisation.
  const lower = new Map(Object.keys(row).map((key) => [key.trim().toLowerCase(), key]));
  for (const key of aliases) {
    const actual = lower.get(key.toLowerCase());
    if (actual && String(row[actual]).trim() !== '') return row[actual];
  }
  return undefined;
}

function normalizeRecord(raw, aliases) {
  const record = {};
  for (const [field, list] of Object.entries(aliases)) {
    const value = pick(raw, list);
    if (value !== undefined) record[field] = typeof value === 'string' ? value.trim() : value;
  }
  return record;
}

const TRUTHY = new Set(['1', 'true', 'yes', 'y', '是', '需要', '有', '真']);

function toBool(value) {
  if (typeof value === 'boolean') return value;
  if (value === undefined || value === null || value === '') return false;
  return TRUTHY.has(String(value).trim().toLowerCase());
}

function toNumber(value) {
  if (value === undefined || value === null || value === '') return undefined;
  const number = Number(String(value).replace(/[%,\s]/g, ''));
  return Number.isFinite(number) ? number : undefined;
}

/** Detect the format, then hand off to the right branch. */
export function detectFormat(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed) return 'empty';
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) return 'jsonl-or-array';

  // A real CSV needs a header row: without column names the fields are unnameable.
  // So the rule is simple — recognised header => csv, anything else => one title
  // per line. Deciding by commas alone would misfire on Chinese titles, which are
  // full of 、and ，.
  const first = trimmed.split(/\r?\n/)[0] ?? '';
  const cells = first.split(/[,，\t]/).map((cell) => cell.trim().toLowerCase());
  const known = new Set(
    [...Object.values(TOPIC_ALIASES), ...Object.values(HISTORY_ALIASES)]
      .flat()
      .map((alias) => String(alias).toLowerCase()),
  );
  if (cells.length > 1 && cells.some((cell) => known.has(cell))) return 'csv';
  return 'plain';
}

/**
 * One title per line, which is how people actually paste a topic list.
 * Optional trailing columns are pipe separated:
 * `标题 | 赛道 | 形式 | 时长(秒) | 场景数`.
 */
function parsePlain(text, aliases) {
  const items = [];
  const errors = [];
  const lines = String(text ?? '').replace(/\r\n?/g, '\n').split('\n');
  lines.forEach((raw, index) => {
    const line = raw.trim();
    if (!line || line.startsWith('#')) return;
    const cells = line.split(/\s*[|｜\t]\s*/);
    const record = normalizeRecord(
      {
        title: cells[0],
        sector: cells[1],
        format: cells[2],
        duration: cells[3],
        scenes: cells[4],
      },
      aliases,
    );
    if (!record.title) {
      errors.push({ line: index + 1, message: '这一行标题为空' });
      return;
    }
    items.push(record);
  });
  return { items, errors, format: 'plain' };
}

function parseJSONLike(text, aliases, kind) {
  const items = [];
  const errors = [];
  const trimmed = String(text ?? '').trim();
  let format = 'jsonl';

  if (trimmed.startsWith('[')) {
    try {
      const array = JSON.parse(trimmed);
      format = 'json-array';
      array.forEach((row, index) => {
        if (!row || typeof row !== 'object') {
          errors.push({ line: index + 1, message: '不是对象' });
          return;
        }
        const record = normalizeRecord(row, aliases);
        if (!record.title) errors.push({ line: index + 1, message: '缺少标题字段' });
        else items.push(record);
      });
      return { items, errors, format };
    } catch (error) {
      errors.push({ line: 1, message: `JSON 数组解析失败：${error.message}` });
      return { items, errors, format };
    }
  }

  const lines = trimmed.split('\n');
  lines.forEach((line, index) => {
    const raw = line.trim();
    if (!raw || raw.startsWith('#')) return;
    try {
      const row = JSON.parse(raw);
      if (!row || typeof row !== 'object') {
        errors.push({ line: index + 1, message: '不是对象' });
        return;
      }
      const record = normalizeRecord(row, aliases);
      if (!record.title) {
        errors.push({ line: index + 1, message: '缺少标题字段（title / 标题）' });
        return;
      }
      items.push(record);
    } catch (error) {
      errors.push({ line: index + 1, message: `JSON 解析失败：${error.message}` });
    }
  });
  return { items, errors, format };
}

function parseCSVLike(text, aliases) {
  const rows = parseCSV(text);
  const items = [];
  const errors = [];
  if (rows.length === 0) return { items, errors, format: 'csv' };

  const header = rows[0].map((cell) => String(cell).trim());
  if (header.length === 0) return { items, errors, format: 'csv' };

  // Require a title-ish column, otherwise we would happily parse garbage.
  const hasTitle = Object.keys(aliases).includes('title')
    ? TOPIC_ALIASES.title.some((alias) => header.some((column) => column.toLowerCase() === alias.toLowerCase()))
      || HISTORY_ALIASES.title.some((alias) => header.some((column) => column.toLowerCase() === alias.toLowerCase()))
    : true;
  if (!hasTitle && aliases.title) {
    errors.push({ line: 1, message: `表头里没有标题列，实际表头：${header.join(' | ')}` });
    return { items, errors, format: 'csv' };
  }

  rows.slice(1).forEach((cells, index) => {
    const row = {};
    header.forEach((column, columnIndex) => {
      row[column] = cells[columnIndex] ?? '';
    });
    const record = normalizeRecord(row, aliases);
    if (!record.title) {
      errors.push({ line: index + 2, message: '这一行标题为空' });
      return;
    }
    items.push(record);
  });
  return { items, errors, format: 'csv' };
}

/** Topics: the things you are deciding whether to shoot. */
export function parseTopics(text, { requireTitle = true } = {}) {
  const format = detectFormat(text);
  let result;
  if (format === 'empty') return { items: [], errors: [{ line: 0, message: '输入为空' }], format: 'empty' };
  if (format === 'csv') result = parseCSVLike(text, TOPIC_ALIASES);
  else if (format === 'plain') result = parsePlain(text, TOPIC_ALIASES);
  else result = parseJSONLike(text, TOPIC_ALIASES, 'topics');

  const items = [];
  const errors = [...result.errors];
  const seen = new Map();
  for (const record of result.items) {
    if (requireTitle && !record.title) continue;
    const key = record.title.trim();
    if (seen.has(key)) {
      errors.push({ line: seen.get(key), message: `标题重复，已跳过：${key}` });
      continue;
    }
    seen.set(key, items.length + 1);
    items.push({
      id: `t${items.length + 1}`,
      title: key,
      sector: record.sector ?? '',
      format: record.format ?? '口播',
      duration: toNumber(record.duration),
      scenes: toNumber(record.scenes),
      talent: toBool(record.talent),
      props: toNumber(record.props),
      saturation: toNumber(record.saturation),
      note: record.note ?? '',
    });
  }
  return { items, errors, format: result.format };
}

/** History: what already happened, used for calibration. */
export function parseHistory(text) {
  const format = detectFormat(text);
  if (format === 'empty') return { items: [], errors: [{ line: 0, message: '输入为空' }], format: 'empty' };
  if (format === 'plain') {
    // A bare title list cannot calibrate anything: we need the completion rate.
    return {
      items: [],
      errors: [{ line: 1, message: '历史数据需要表头，例如：title,completion,plays,likes,date,format,sector' }],
      format: 'plain',
    };
  }
  const result = format === 'csv' ? parseCSVLike(text, HISTORY_ALIASES) : parseJSONLike(text, HISTORY_ALIASES, 'history');

  const items = [];
  const errors = [...result.errors];
  for (const record of result.items) {
    const completion = toNumber(record.completion);
    if (!record.title) continue;
    if (completion === undefined) {
      errors.push({ line: items.length + 2, message: `缺少完播率：${record.title}` });
      continue;
    }
    items.push({
      title: record.title,
      completion,
      plays: toNumber(record.plays),
      likes: toNumber(record.likes),
      date: record.date ?? '',
      format: record.format ?? '',
      sector: record.sector ?? '',
    });
  }
  return { items, errors, format: result.format };
}

/* ----------------------------------------------------------------- export */

export function topicsToJSONL(topics) {
  return topics.map((topic) => JSON.stringify(topic)).join('\n') + '\n';
}

export function topicsToCSV(topics) {
  const header = ['title', 'sector', 'format', 'duration', 'scenes', 'talent', 'props', 'saturation', 'note'];
  const escape = (value) => {
    const text = value === undefined || value === null ? '' : String(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [header.join(',')];
  for (const topic of topics) {
    lines.push(header.map((key) => escape(topic[key])).join(','));
  }
  return lines.join('\n') + '\n';
}

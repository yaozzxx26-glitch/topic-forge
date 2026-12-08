/**
 * Export renderers. The Markdown file is the deliverable people actually hand
 * to a client or paste into a doc, so it is written to be read on its own —
 * no reliance on the tool being open next to it.
 */

import { DIMENSIONS } from '../core/score.js';
import { fixed, pct } from './format.js';

export function downloadText(filename, text, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Revoke on the next tick: Safari needs the URL alive while the click lands.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function stamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function fileStamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0');
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(
    date.getHours(),
  )}${pad(date.getMinutes())}`;
}

export function markdownFilename(date = new Date()) {
  return `topic-plan-${fileStamp(date)}.md`;
}

/** The full plan: verdict first, then the reasoning, then the calendar. */
export function buildMarkdown(state, report) {
  const lines = [];
  const { ranked, slots, average, weights, weightsSource, calibration, diversity, capacity } = report;

  lines.push('# 短视频选题计划');
  lines.push('');
  lines.push(`> 生成时间 ${stamp()} · 共 ${ranked.length} 条选题 · 每周 ${state.config.perWeek} 条`);
  lines.push('');

  lines.push('## 一、结论');
  lines.push('');
  lines.push(`- 平均分 **${fixed(average.total, 1)}**，B 级以上 **${average.strongCount}** 条。`);
  lines.push(
    `- 整批最弱的是 **${average.weakestName}**（均分 ${fixed(average.weakestValue, 0)}），这是普遍短板，优先补。`,
  );
  lines.push(
    `- 权重来源：${weightsSource === 'calibrated' ? '你的历史完播数据校准' : '默认权重（未接入历史数据）'}。`,
  );
  if (capacity.shortfall > 0) {
    lines.push(
      `- 按每周 ${state.config.hoursPerWeek} 小时的预算，产能缺口 **${capacity.shortfall}** 条，建议先砍掉 D 级。`,
    );
  }
  lines.push('');

  lines.push('## 二、排行');
  lines.push('');
  lines.push('| # | 标题 | 类型 | 形式 | 总分 | 等级 | 最弱维度 |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- |');
  ranked.forEach((item, index) => {
    lines.push(
      `| ${index + 1} | ${item.title.replace(/\|/g, '\\|')} | ${item.typeName} | ${item.format.name} | ${fixed(
        item.total,
        1,
      )} | ${item.grade.letter} | ${item.weakest.name} ${item.weakest.value} |`,
    );
  });
  lines.push('');

  lines.push('## 三、重点选题拆解');
  lines.push('');
  for (const item of ranked.slice(0, 5)) {
    lines.push(`### ${item.title}`);
    lines.push('');
    lines.push(`- 得分 \`${fixed(item.total, 1)}\`（${item.grade.letter}）· ${item.grade.label}`);
    lines.push(`- 类型：${item.typeName} · 形式：${item.format.name}`);
    lines.push(
      `- 维度：${DIMENSIONS.map(
        (dimension) => `${dimension.name} ${item.dimensions[dimension.id].value}`,
      ).join(' / ')}`,
    );
    lines.push(`- 最该改：${item.advice}`);
    if (item.hooks.length > 0) {
      lines.push(
        `- 已命中钩子：${item.hooks
          .map((hook) => `${hook.name}${hook.inOpening ? '（开头）' : `（第 ${hook.index} 字）`}`)
          .join('、')}`,
      );
    }
    if (item.suggestions.length > 0) {
      lines.push('- 改写参考：');
      for (const suggestion of item.suggestions) {
        lines.push(`  - **${suggestion.name}**：${suggestion.example}`);
      }
    }
    lines.push('');
  }

  lines.push('## 四、排期');
  lines.push('');
  lines.push('| 序号 | 日期 | 周次 | 选题 | 类型 | 分数 |');
  lines.push('| --- | --- | --- | --- | --- | --- |');
  for (const slot of slots) {
    lines.push(
      `| ${slot.slot} | ${slot.date} | 第 ${slot.week} 周 | ${slot.item.title.replace(/\|/g, '\\|')}${
        slot.swappedForVariety ? ' ⇄' : ''
      } | ${slot.item.typeName} | ${fixed(slot.item.total, 1)} |`,
    );
  }
  lines.push('');
  lines.push('> ⇄ 表示为了内容多样性，把分数略低但类型不同的一条换上来。');
  lines.push('');

  lines.push('## 五、类型分布');
  lines.push('');
  for (const type of diversity.types) {
    lines.push(`- ${type.name}：${type.count} 条（${pct(type.share, 0)}）`);
  }
  if (diversity.warnings.length > 0) {
    lines.push('');
    for (const warning of diversity.warnings) lines.push(`> ⚠ ${warning}`);
  }
  lines.push('');

  lines.push('## 附录：评分口径');
  lines.push('');
  lines.push('| 维度 | 权重 |');
  lines.push('| --- | --- |');
  for (const dimension of DIMENSIONS) {
    lines.push(`| ${dimension.name} | ${pct(weights[dimension.id], 0)} |`);
  }
  lines.push('');
  if (calibration && calibration.ok) {
    lines.push(
      `权重由 ${calibration.sampleSize} 条历史视频的完播率反推（置信度：${calibration.confidence}），基线中位完播 ${pct(
        calibration.base,
        1,
      )}。`,
    );
    lines.push('');
    if (calibration.notes && calibration.notes.length > 0) {
      for (const note of calibration.notes) lines.push(`- ${note}`);
      lines.push('');
    }
  }
  lines.push('---');
  lines.push('');
  lines.push('由 Topic Forge 生成 · 分数用于排序与找短板，不预测流量。');

  return `${lines.join('\n')}\n`;
}

/** Flat CSV so the plan can be pasted into a content spreadsheet. */
export function buildCSV(report) {
  const header = [
    'slot',
    'date',
    'week',
    'title',
    'type',
    'format',
    'total',
    'grade',
    'weakest',
    'swapped_for_variety',
  ];
  const rows = report.slots.map((slot) => [
    slot.slot,
    slot.date,
    slot.week,
    slot.item.title,
    slot.item.typeName,
    slot.item.format.name,
    fixed(slot.item.total, 1),
    slot.item.grade.letter,
    `${slot.item.weakest.name} ${slot.item.weakest.value}`,
    slot.swappedForVariety ? 'yes' : 'no',
  ]);

  const escape = (value) => {
    const text = String(value ?? '');
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };

  return `${[header, ...rows].map((row) => row.map(escape).join(',')).join('\n')}\n`;
}

/** Everything, so a session can be reopened or diffed later. */
export function buildJSON(state, report) {
  return `${JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      config: state.config,
      weights: report.weights,
      weightsSource: report.weightsSource,
      calibration: report.calibration
        ? {
            ok: report.calibration.ok,
            sampleSize: report.calibration.sampleSize,
            confidence: report.calibration.confidence,
            base: report.calibration.base,
            notes: report.calibration.notes,
          }
        : null,
      topics: report.ranked.map((item) => ({
        title: item.title,
        type: item.typeName,
        format: item.format.id,
        total: item.total,
        grade: item.grade.letter,
        dimensions: Object.fromEntries(
          DIMENSIONS.map((dimension) => [dimension.id, item.dimensions[dimension.id].value]),
        ),
        hooks: item.hooks.map((hook) => hook.id),
        advice: item.advice,
      })),
      schedule: report.slots.map((slot) => ({
        slot: slot.slot,
        date: slot.date,
        week: slot.week,
        title: slot.item.title,
        swappedForVariety: slot.swappedForVariety,
      })),
      diversity: {
        types: report.diversity.types,
        warnings: report.diversity.warnings,
      },
    },
    null,
    2,
  )}\n`;
}

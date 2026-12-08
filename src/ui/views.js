/**
 * Views are pure functions of state → HTML string. No DOM access, no events:
 * `app.js` owns interaction, this file owns markup. That split is what makes
 * the render tests possible without a browser.
 */

import { DIMENSIONS } from '../core/score.js';
import { HOOKS } from '../core/hooks.js';
import { barList, distributionBar, liftList, radarChart, weightCompare } from './charts.js';
import {
  barWidth,
  chips,
  dimensionVerdict,
  durationText,
  escapeHtml,
  fixed,
  gradeClass,
  pct,
  scoreTone,
  truncate,
} from './format.js';

const CONFIDENCE_LABEL = {
  high: '高（≥30 条样本）',
  medium: '中（15–29 条样本）',
  low: '低（样本偏少）',
  none: '无',
};

/* ------------------------------------------------------------------- setup */

export function viewSetup(state) {
  const itemCount = state.items.length;
  const historyCount = state.history.length;
  const perWeek = state.config.perWeek;
  const weeksNeeded = itemCount > 0 ? Math.ceil(itemCount / Math.max(1, perWeek)) : 0;

  return `
  <div class="page__head">
    <h1>把选题拆开，看它到底行不行</h1>
    <p>
      粘贴一批标题，工具会按六个维度打分，指出最该改的那一处，并用你自己的历史完播数据校准权重。
      全部计算在浏览器里完成，选题不会离开这台机器。
    </p>
  </div>

  <div class="grid grid--setup">
    <div class="grid">
      <section class="card">
        <div class="card__head">
          <h2>① 选题清单</h2>
          <p>一行一条，也可以贴 JSONL / CSV</p>
        </div>
        <div class="card__body">
          <label class="field">
            <span class="field__label">
              标题列表
              <span class="field__hint">${itemCount > 0 ? `已解析 ${itemCount} 条` : '至少 3 条才有意思'}</span>
            </span>
            <textarea id="topics-input" spellcheck="false" placeholder="打工人下班后的 3 小时，决定了三年后的差距
月薪 8000 的女生，怎么在一年内存下 5 万
我刚被裁员那天，反倒松了口气">${escapeHtml(state.topicsText)}</textarea>
          </label>

          <div class="dropzone" id="topics-drop">
            <span>把 <code>.txt</code> / <code>.jsonl</code> / <code>.csv</code> 拖进来，或点右边选择文件</span>
            <span class="btnrow">
              <button class="btn" data-action="pick-topics">选择文件</button>
              <button class="btn btn--ghost" data-action="load-sample">载入示例</button>
            </span>
          </div>
          <input type="file" id="topics-file" accept=".txt,.jsonl,.json,.csv,.md" hidden />
          <div class="validation" id="topics-validation">${renderValidation(state.items, state.errors)}</div>
        </div>
      </section>

      <section class="card">
        <div class="card__head">
          <h2>② 历史数据 <span class="chip">可选</span></h2>
          <p>有它才能校准权重</p>
        </div>
        <div class="card__body">
          <label class="field">
            <span class="field__label">
              已发布视频的完播率
              <span class="field__hint">CSV：title,completion${historyCount > 0 ? ` · 已解析 ${historyCount} 条` : ''}</span>
            </span>
            <textarea id="history-input" spellcheck="false" placeholder="title,completion,format
打工人下班后的 3 小时,0.52,talking-head
月薪 8000 的女生,0.47,talking-head">${escapeHtml(state.historyText)}</textarea>
          </label>
          <div class="dropzone" id="history-drop">
            <span>不给也行 —— 那就按默认权重打分</span>
            <span class="btnrow">
              <button class="btn" data-action="pick-history">选择文件</button>
              <button class="btn btn--ghost" data-action="load-history-sample">载入示例</button>
            </span>
          </div>
          <input type="file" id="history-file" accept=".csv,.jsonl,.json,.txt" hidden />
          <div class="validation" id="history-validation">${renderValidation(state.history, state.historyErrors)}</div>
        </div>
      </section>

      <section class="card">
        <div class="card__head">
          <h2>③ 产能</h2>
          <p>排期按这个节奏排</p>
        </div>
        <div class="card__body">
          <div class="row">
            <label class="field">
              <span class="field__label">每周几条</span>
              <input type="number" id="per-week" min="1" max="14" value="${perWeek}" />
            </label>
            <label class="field">
              <span class="field__label">每周工时</span>
              <input type="number" id="hours-per-week" min="1" max="80" value="${state.config.hoursPerWeek}" />
            </label>
            <label class="field">
              <span class="field__label">从哪天开始</span>
              <input type="date" id="start-date" value="${escapeHtml(state.config.startDate)}" />
            </label>
          </div>
          <label class="field" style="margin-bottom:0">
            <span class="field__label">
              权重来源
              <span class="field__hint">${historyCount >= 5 ? '历史数据够用，建议校准' : '历史不足 5 条时校准没意义'}</span>
            </span>
            <select id="weights-mode">
              <option value="default"${state.config.weightsMode === 'default' ? ' selected' : ''}>用默认权重</option>
              <option value="calibrated"${state.config.weightsMode === 'calibrated' ? ' selected' : ''}${
                historyCount < 5 ? ' disabled' : ''
              }>用我的历史数据校准</option>
            </select>
          </label>
          <div class="btnrow" style="margin-top:18px">
            <button class="btn btn--primary" data-action="score"${itemCount === 0 ? ' disabled' : ''}>
              开始拆解${itemCount > 0 ? `（${itemCount} 条）` : ''}
            </button>
            <button class="btn btn--ghost" data-action="reset">清空</button>
          </div>
          ${
            itemCount > 0
              ? `<p class="inline-note">按每周 ${perWeek} 条，这 ${itemCount} 条要排 ${weeksNeeded} 周；工时预算 ${state.config.hoursPerWeek} 小时/周。</p>`
              : ''
          }
        </div>
      </section>
    </div>

    <div class="grid">
      <section class="card">
        <div class="card__head"><h2>六个维度</h2></div>
        <div class="card__body guide">
          <ol class="steps">
            ${DIMENSIONS.map(
              (dimension) =>
                `<li><b>${escapeHtml(dimension.name)}</b>（默认 ${pct(dimension.weight, 0)}）
                  ${escapeHtml(dimension.question ?? '')}</li>`,
            ).join('')}
          </ol>
          <hr class="hr" />
          <p class="small muted" style="margin:0">
            分数高不代表一定爆，只代表在<b>能被写出来的层面</b>没有明显短板。真实的标签页数据永远比任何模型更可信，
            所以这个工具留着「用历史校准」这个入口。
          </p>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h2>钩子公式</h2><p>共 ${HOOKS.length} 条</p></div>
        <div class="card__body">
          ${chips(HOOKS.map((hook) => hook.name))}
          <p class="small muted" style="margin:10px 0 0">
            标题命中公式会在评分时加权；一条都没命中，开头基本靠运气。
          </p>
        </div>
      </section>

      <section class="card">
        <div class="card__head"><h2>支持格式</h2></div>
        <div class="card__body small muted">
          <p><b>纯文本</b>：一行一个标题。</p>
          <p><b>CSV</b>：表头含 <code>title</code>（必需）、<code>format</code>、<code>sector</code>、<code>duration</code>、<code>scenes</code>、<code>talent</code>、<code>props</code>、<code>note</code>。</p>
          <p style="margin:0"><b>JSONL</b>：每行一个对象，字段同上。</p>
        </div>
      </section>
    </div>
  </div>`;
}

/** Shown under the inputs: parse errors on the left, a summary when clean. */
export function renderValidation(items, errors) {
  const blocks = [];

  if (errors && errors.length > 0) {
    const preview = errors.slice(0, 4);
    blocks.push(
      ...preview.map(
        (error) =>
          `<div class="validation__line"><b>第 ${error.line ?? '?'} 行</b><span>${escapeHtml(error.message)}</span></div>`,
      ),
    );
    if (errors.length > preview.length) {
      blocks.push(
        `<div class="validation__line"><b>+${errors.length - preview.length}</b><span>还有更多解析失败的行</span></div>`,
      );
    }
  }

  if (items && items.length > 0) {
    const types = new Map();
    for (const item of items) {
      const key = item.sector ?? '未标注赛道';
      types.set(key, (types.get(key) ?? 0) + 1);
    }
    const sectors = [...types.entries()].map(([name, count]) => `${name} ${count}`).join(' · ');
    blocks.push(
      `<div class="validation__line validation__line--ok"><b>${items.length}</b><span>条选题解析成功${
        sectors ? ` · ${escapeHtml(sectors)}` : ''
      }</span></div>`,
    );
  }

  return blocks.join('');
}

/* ------------------------------------------------------------------- board */

export function viewBoard(state, report) {
  const { ranked, average, weights, defaults, weightsSource, calibration } = report;
  const top = ranked.slice(0, 12);
  const radar = radarChart(
    DIMENSIONS.map((dimension) => ({
      name: dimension.name,
      value: average.dimensions[dimension.id],
      weight: weights[dimension.id],
    })),
  );

  const calibrationBlock = calibration && calibration.ok
    ? `<section class="card">
        <div class="card__head">
          <h2>权重校准</h2>
          <p>置信度 ${escapeHtml(CONFIDENCE_LABEL[calibration.confidence] ?? calibration.confidence)}</p>
        </div>
        <div class="card__body">
          ${weightCompare(weights, defaults)}
          <p class="inline-note">灰条是默认权重，紫条是你的数据给出的权重。</p>
          <hr class="hr" />
          <div class="section__title">钩子公式实测表现</div>
          ${liftList(
            (calibration.byHook ?? [])
              .filter((row) => row.count >= 2 && Number.isFinite(row.lift))
              .slice(0, 6)
              .map((row) => ({ name: row.name, lift: row.lift, count: row.count })),
          )}
          ${
            calibration.notes && calibration.notes.length > 0
              ? `<hr class="hr" />${calibration.notes
                  .map((note) => `<div class="notice notice--info">${escapeHtml(note)}</div>`)
                  .join('')}`
              : ''
          }
        </div>
      </section>`
    : `<section class="card">
        <div class="card__head"><h2>权重校准</h2><p>${
          state.history.length >= 5 ? '未启用' : '样本不足'
        }</p></div>
        <div class="card__body small muted">
          <p>${
            state.history.length >= 5
              ? '你已经录入了历史数据，但在「产能」里选的是默认权重。切到校准模式，会按你自己的完播数据重新分配六个维度的比重。'
              : '至少录 5 条已发布视频的完播率，才能反推哪几个维度真正影响你的账号。样本越多越可信，30 条以上算高置信度。'
          }</p>
        </div>
      </section>`;

  return `
  <div class="page__head">
    <h1>拆解结果</h1>
    <p>
      ${ranked.length} 条选题，按加权总分排序。点任意一行看这一条为什么得这个分、开头该怎么改。
      当前权重来源：<b>${weightsSource === 'calibrated' ? '你的历史数据' : '默认权重'}</b>。
    </p>
  </div>

  <div class="tiles">
    <div class="tile">
      <div class="tile__label">选题数</div>
      <div class="tile__value">${ranked.length}</div>
      <div class="tile__sub">${report.slots.length} 个排期槽位</div>
    </div>
    <div class="tile">
      <div class="tile__label">平均分</div>
      <div class="tile__value">${fixed(average.total, 1)}</div>
      <div class="tile__sub">最高 ${fixed(ranked[0]?.total ?? 0, 1)} / 最低 ${fixed(
    ranked[ranked.length - 1]?.total ?? 0,
    1,
  )}</div>
    </div>
    <div class="tile">
      <div class="tile__label">最弱维度</div>
      <div class="tile__value" style="font-size:19px">${escapeHtml(average.weakestName)}</div>
      <div class="tile__sub">均分 ${fixed(average.weakestValue, 0)} —— 整批的通病</div>
    </div>
    <div class="tile${
      average.strongCount >= Math.ceil(ranked.length / 2) ? '' : ' tile--warn'
    }">
      <div class="tile__label">B 级以上</div>
      <div class="tile__value">${average.strongCount}<span class="muted" style="font-size:15px">/${ranked.length}</span></div>
      <div class="tile__sub">${pct(average.strongCount / Math.max(1, ranked.length), 0)} 值得近期开拍</div>
    </div>
  </div>

  <div class="grid grid--board">
    <div class="grid">
      <section class="card">
        <div class="card__head"><h2>维度画像</h2><p>全批均值</p></div>
        <div class="card__body">
          ${radar}
          <p class="inline-note" style="text-align:center">括号里的百分比是当前权重</p>
        </div>
      </section>
      ${calibrationBlock}
    </div>

    <section class="card">
      <div class="card__head">
        <h2>排行</h2>
        <p>点行看详情</p>
      </div>
      <div class="card__body" style="padding-top:10px">
        <table class="table">
          <thead>
            <tr>
              <th style="width:34px">#</th>
              <th>标题</th>
              <th style="width:52px">等级</th>
              <th class="num" style="width:60px">总分</th>
              <th style="width:120px">最弱项</th>
            </tr>
          </thead>
          <tbody>
            ${ranked
              .map(
                (item, index) => `<tr data-action="open-topic" data-id="${item.index}">
                <td class="rank">${index + 1}</td>
                <td class="title-cell">
                  <b>${escapeHtml(item.title)}</b>
                  <span>${escapeHtml(item.typeName)} · ${escapeHtml(item.format.name)} · ${
                    item.stats.chars
                  } 字</span>
                </td>
                <td><span class="grade grade--${gradeClass(item.grade.letter)}">${item.grade.letter}</span></td>
                <td class="num score">${fixed(item.total, 1)}</td>
                <td class="small muted">${escapeHtml(item.weakest.name)} ${item.weakest.value}</td>
              </tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  </div>

  <div class="btnrow" style="margin-top:20px">
    <button class="btn btn--primary" data-action="go-plan">查看排期 →</button>
    <button class="btn" data-action="export-md">导出 Markdown 报告</button>
    <button class="btn" data-action="export-csv">导出 CSV</button>
    <button class="btn btn--ghost" data-action="export-json">导出 JSON</button>
    <button class="btn btn--ghost" data-action="back-setup">改输入</button>
  </div>`;
}

/* -------------------------------------------------------------------- plan */

export function viewPlan(state, report) {
  const { slots, diversity, capacity } = report;
  const top = slots.slice(0, 40);

  return `
  <div class="page__head">
    <h1>排期</h1>
    <p>
      按每周 ${state.config.perWeek} 条往下排，同类选题挨得太近时会自动换一条分数接近的上去（标 ⇄）。
      目标是观众刷到的下一条，不是这一批里最好的一条。
    </p>
  </div>

  <div class="tiles">
    <div class="tile">
      <div class="tile__label">排期长度</div>
      <div class="tile__value">${slots.length}</div>
      <div class="tile__sub">${slots.length > 0 ? `${slots[0].date} → ${slots[slots.length - 1].date}` : '—'}</div>
    </div>
    <div class="tile">
      <div class="tile__label">周更</div>
      <div class="tile__value">${state.config.perWeek}</div>
      <div class="tile__sub">${state.config.hoursPerWeek} 小时/周 · 单条约 ${fixed(
    state.config.hoursPerWeek / Math.max(1, state.config.perWeek),
    1,
  )} 小时</div>
    </div>
    <div class="tile">
      <div class="tile__label">因多样性换位</div>
      <div class="tile__value">${slots.filter((slot) => slot.swappedForVariety).length}</div>
      <div class="tile__sub">让相邻两条不是同一类型</div>
    </div>
    <div class="tile${capacity.shortfall > 0 ? ' tile--warn' : ''}">
      <div class="tile__label">产能缺口</div>
      <div class="tile__value">${capacity.shortfall > 0 ? capacity.shortfall : '0'}</div>
      <div class="tile__sub">${
        capacity.shortfall > 0 ? `按预算只能拍 ${capacity.capacity} 条` : '产能覆盖全部选题'
      }</div>
    </div>
  </div>

  <div class="grid" style="grid-template-columns:minmax(0,1fr)">
    <section class="card">
      <div class="card__head"><h2>内容类型分布</h2><p>共 ${diversity.total} 条</p></div>
      <div class="card__body">
        ${distributionBar(diversity.types, { total: diversity.total })}
        ${
          diversity.warnings.length > 0
            ? `<div style="margin-top:14px">${diversity.warnings
                .map((warning) => `<div class="notice notice--warn">${escapeHtml(warning)}</div>`)
                .join('')}</div>`
            : '<div class="notice notice--good" style="margin-top:14px">类型分布均衡，没有连续同类堆积。</div>'
        }
      </div>
    </section>

    <section class="card">
      <div class="card__head"><h2>发布计划</h2><p>点行看详情</p></div>
      <div class="card__body" style="padding-top:8px">
        <div class="slots">
          ${top
            .map(
              (slot) => `<div class="slot" data-action="open-topic" data-id="${slot.item.index}">
              <span class="slot__n">${slot.slot}</span>
              <span class="slot__date">${slot.date}<span class="slot__week">第 ${slot.week} 周</span></span>
              <span class="slot__title">
                <span class="chip chip--${scoreTone(slot.item.total)}" style="padding:0 6px">${escapeHtml(
                  slot.item.typeName,
                )}</span>
                ${escapeHtml(truncate(slot.item.title, 40))}
                ${slot.swappedForVariety ? '<span class="slot__swap" title="为多样性换位">⇄</span>' : ''}
              </span>
              <span class="slot__score">${fixed(slot.item.total, 1)}</span>
            </div>`,
            )
            .join('')}
        </div>
        ${
          slots.length > top.length
            ? `<p class="inline-note">只显示前 ${top.length} 条，导出后可以看全量。</p>`
            : ''
        }
      </div>
    </section>
  </div>

  <div class="btnrow" style="margin-top:20px">
    <button class="btn btn--primary" data-action="export-md">导出 Markdown 计划</button>
    <button class="btn" data-action="export-csv">导出 CSV</button>
    <button class="btn btn--ghost" data-action="go-board">← 回到排行</button>
  </div>`;
}

/* ------------------------------------------------------------------- topic */

export function viewTopic(state, report, id) {
  const item = report.ranked.find((entry) => String(entry.index) === String(id));
  if (!item) return notFound('这条选题不在当前结果里，可能输入已经改过了。');

  const dimensions = DIMENSIONS.map((dimension) => ({
    name: dimension.name,
    value: item.dimensions[dimension.id].value,
    weight: report.weights[dimension.id],
  }));

  const hookRows = item.hooks.map((hook) => ({
    label: `${hook.name}${hook.inOpening ? '' : '（靠后）'}`,
    value: hook.weight * 100,
    display: hook.inOpening ? '开头' : `第 ${hook.index} 字`,
    tone: 'accent',
  }));

  const position = report.ranked.findIndex((entry) => entry.index === item.index);
  const prev = report.ranked[position - 1];
  const next = report.ranked[position + 1];

  return `
  <div class="page__head">
    <p class="small muted" style="margin-bottom:8px">
      <a href="#/board">排行榜</a> / 第 ${position + 1} 名
    </p>
  </div>

  <section class="card">
    <div class="card__body">
      <div class="detail__head">
        <div style="min-width:0">
          <h1 class="detail__title">${escapeHtml(item.title)}</h1>
          <div>
            <span class="chip">${escapeHtml(item.typeName)}</span>
            <span class="chip">${escapeHtml(item.format.name)}</span>
            ${item.topic.sector ? `<span class="chip">${escapeHtml(item.topic.sector)}</span>` : ''}
            <span class="chip">${durationText(item.topic.duration ?? 35)}</span>
            <span class="chip">${item.stats.chars} 字</span>
            <span class="chip">平均 ${fixed(item.stats.avgClause, 1)} 字/句</span>
          </div>
        </div>
        <div class="detail__score">
          <b style="color:var(--grade-${gradeClass(item.grade.letter)})">${fixed(item.total, 1)}</b>
          <span class="grade grade--${gradeClass(item.grade.letter)}" style="width:auto;padding:2px 8px">${
            item.grade.letter
          } · ${escapeHtml(item.grade.label)}</span>
        </div>
      </div>

      <div class="notice notice--info" style="margin-top:18px">
        <b>最该改的一处：</b>${escapeHtml(item.advice)}
      </div>

      <div class="detail__grid">
        <div>
          <div class="section">
            <div class="section__title">六维得分</div>
            ${DIMENSIONS.map((dimension) => {
              const cell = item.dimensions[dimension.id];
              return `<div style="margin-bottom:10px">
                <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:3px">
                  <span>${escapeHtml(dimension.name)}
                    <span class="muted small">× ${pct(report.weights[dimension.id], 0)}</span></span>
                  <span class="mono">${cell.value}
                    <span class="muted">${dimensionVerdict(cell.value)}</span></span>
                </div>
                <div class="barlist__track" style="height:7px">
                  <span class="barlist__fill barlist__fill--accent" style="${barWidth(cell.value)}"></span>
                </div>
                <div class="small muted" style="margin-top:3px">${escapeHtml(
                  (cell.evidence ?? []).slice(0, 3).join('；'),
                )}</div>
              </div>`;
            }).join('')}
          </div>

          <div class="section">
            <div class="section__title">改写参考</div>
            ${
              item.suggestions.length === 0
                ? '<p class="small muted">十二种公式已经命中过了，没有能再加的钩子。</p>'
                : item.suggestions
                    .map(
                      (suggestion) => `<div class="rewrite">
                    <div class="rewrite__formula">${escapeHtml(suggestion.name)}</div>
                    <div class="rewrite__text">${escapeHtml(suggestion.example)}</div>
                    <div class="rewrite__why">${escapeHtml(suggestion.why)}</div>
                  </div>`,
                    )
                    .join('')
            }
          </div>
        </div>

        <div>
          <section class="card" style="box-shadow:none">
            <div class="card__body">
              ${radarChart(dimensions, { size: 240 })}
            </div>
          </section>

          <div class="section">
            <div class="section__title">命中的钩子</div>
            ${
              hookRows.length === 0
                ? '<div class="notice notice--bad">一个都没命中 —— 开头完全靠内容本身撑。</div>'
                : barList(hookRows, { max: 100 })
            }
          </div>

          <div class="section">
            <div class="section__title">元信息</div>
            <dl class="kv">
              <dt>类型</dt><dd>${escapeHtml(item.typeName)}</dd>
              <dt>拍摄形式</dt><dd>${escapeHtml(item.format.name)}</dd>
              <dt>成本系数</dt><dd class="mono">${fixed(item.format.cost, 2)}</dd>
              <dt>字数</dt><dd class="mono">${item.stats.chars}</dd>
              <dt>分句</dt><dd class="mono">${item.stats.clauses} 段</dd>
              <dt>数字</dt><dd class="mono">${item.stats.numbers}</dd>
              ${
                item.topic.scenes
                  ? `<dt>场景数</dt><dd class="mono">${item.topic.scenes}</dd>`
                  : ''
              }
            </dl>
            ${item.topic.note ? `<p class="small muted" style="margin-top:10px">${escapeHtml(item.topic.note)}</p>` : ''}
            <p class="small muted" style="margin-top:10px">${escapeHtml(item.type.note)}</p>
          </div>
        </div>
      </div>
    </div>
  </section>

  <div class="btnrow" style="margin-top:20px">
    ${prev ? `<button class="btn" data-action="open-topic" data-id="${prev.index}">← 上一条</button>` : ''}
    ${next ? `<button class="btn" data-action="open-topic" data-id="${next.index}">下一条 →</button>` : ''}
    <button class="btn btn--ghost" data-action="go-board">回到排行榜</button>
  </div>`;
}

/* ------------------------------------------------------------------ errors */

export function notFound(message = '这个地址不存在。') {
  return `<div class="empty">
    <h2>走错地方了</h2>
    <p>${escapeHtml(message)}</p>
    <button class="btn btn--primary" data-action="back-setup">回到输入页</button>
  </div>`;
}

/* ------------------------------------------------------------------ tabs */

export function viewTabs(active, { hasResult = false } = {}) {
  const tabs = [
    { id: 'setup', label: '输入', href: '#/setup', enabled: true },
    { id: 'board', label: '拆解', href: '#/board', enabled: hasResult },
    { id: 'plan', label: '排期', href: '#/plan', enabled: hasResult },
  ];

  return tabs
    .map(
      (tab) =>
        `<${
          tab.enabled ? 'a' : 'span'
        } class="tab${tab.id === active ? ' is-active' : ''}" ${
          tab.enabled ? `href="${tab.href}"` : 'aria-disabled="true"'
        }>${escapeHtml(tab.label)}</${tab.enabled ? 'a' : 'span'}>`,
    )
    .join('');
}


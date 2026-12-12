#!/usr/bin/env node
/**
 * 存档 bug 组合测试：把各类「坏档」缺陷两两/三三组合，跑完整管线看会不会崩。
 *
 * 用法：
 *   node tools/combo_test.js            # 默认跑两两组合
 *   node tools/combo_test.js --triple   # 再加三连组合（更慢）
 *   node tools/combo_test.js --max 300  # 限制用例数
 *
 * 管线：构造坏档 → loadFile → renderAll → validateSquad → health → 体检 → 修复
 *       → 导出往返 → 再体检，任何一步抛错/超时/结果不一致都算失败。
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(path.join(__dirname, '..', 'node_modules', 'jsdom'));

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const TRIPLE = args.includes('--triple');
const MAX = Number(args[args.indexOf('--max') + 1]) || 0;

/* ---------------- 缺陷生成器 ---------------- */
// 每个缺陷：{ id, desc, apply(doc, rnd) }，可能抛错（那就是致命）
const DEFECTS = [];

function add(id, desc, fn) { DEFECTS.push({ id, desc, apply: fn }); }

const rowsOf = (d) => d.tables.gameplayers.rows;
function safeParse(txt, dflt) {
  try { const v = JSON.parse(txt); return v == null ? dflt : v; } catch (e) { return dflt; }
}
const sqOf = (d) => {
  const v = safeParse(((d.tables.squads || {}).rows || [])[0] && d.tables.squads.rows[0][1], null);
  if (!v || !v.squad_data) throw new Error('skip');
  return v;
};

add('meta_null', '某个 meta 字段是字符串 "null"', (d) => {
  d.meta.iml_finance_v1 = 'null';
});
add('meta_broken_json', 'meta 是半截 JSON', (d) => {
  d.meta.iml_world_v1 = d.meta.iml_world_v1.slice(0, 40);
});
add('meta_number', 'meta 是数字', (d) => {
  d.meta.iml_coach_v1 = 12345;
});
add('meta_missing', '删掉几个 meta', (d) => {
  delete d.meta.iml_growth_v1;
  delete d.meta.iml_youth_v1;
  delete d.meta.iml_market_v1;
});
add('meta_empty_obj', 'meta 是空对象', (d) => {
  d.meta.iml_world_v1 = '{}';
  d.meta.iml_finance_v1 = '{}';
});
add('meta_crlf', 'meta 里有换行/转义', (d) => {
  d.meta.iml_calendar_v1 = JSON.stringify({ v: 1, log: [{ date: '2026-07-01', text: 'a\nb\tc' }] });
});

add('player_bad_json', '某球员行 JSON 坏掉', (d) => {
  rowsOf(d)[3][2] = '{"name":"x",';
});
add('player_not_json', '某球员行是纯文本', (d) => {
  rowsOf(d)[5][2] = 'hello';
});
add('player_short_row', '球员行字段不够', (d) => {
  rowsOf(d)[7] = [rowsOf(d)[7][0]];
});
add('player_null_row', '球员行是 null', (d) => {
  rowsOf(d)[9] = null;
});
add('player_dup_number', '号码重复', (d) => {
  const p = safeParse(rowsOf(d)[0][2], {}); p.number = 7;
  rowsOf(d)[0][2] = JSON.stringify(p);
  const q = safeParse(rowsOf(d)[1][2], {}); q.number = 7;
  rowsOf(d)[1][2] = JSON.stringify(q);
});
add('player_ca_huge', 'CA/PA 超大', (d) => {
  rowsOf(d).forEach((r) => {
    const p = safeParse(r[2], null);
    if (!p) return;
    if (p._iml_ca) { p._iml_ca.ca = 9999; p._iml_ca.pa = 38000; }
    r[2] = JSON.stringify(p);
  });
});
add('player_ca_negative', 'CA/PA 负数', (d) => {
  const p = safeParse(rowsOf(d)[2][2], {});
  p._iml_ca = { ca: -5, pa: -1 };
  rowsOf(d)[2][2] = JSON.stringify(p);
});
add('player_no_params', 'parameters 缺失/超短', (d) => {
  const p = safeParse(rowsOf(d)[4][2], {});
  p.parameters = [1, 2];
  rowsOf(d)[4][2] = JSON.stringify(p);
});
add('player_empty_name', '名字是空/超长', (d) => {
  const p = safeParse(rowsOf(d)[6][2], {});
  p.name = '';
  rowsOf(d)[6][2] = JSON.stringify(p);
  const q = safeParse(rowsOf(d)[8][2], {});
  q.name = 'X'.repeat(500);
  rowsOf(d)[8][2] = JSON.stringify(q);
});
add('player_dup_id', '球员 id 重复', (d) => {
  const r = rowsOf(d)[10];
  rowsOf(d).push([r[0], r[1], r[2], r[3], r[4]]);
});

add('squad_empty', '阵容为空', (d) => {
  const s = sqOf(d); s.squad_data.player_list = [];
  d.tables.squads.rows[0][1] = JSON.stringify(s);
});
add('squad_bad_json', '阵容 JSON 坏掉', (d) => {
  d.tables.squads.rows[0][1] = '{"squad_data":';
});
add('squad_missing_id', '阵容里有不存在的球员', (d) => {
  const s = sqOf(d);
  s.squad_data.player_list.push({ gameplayer_id: { id: 999999999, serial: 1 }, uniform_number: 77 });
  d.tables.squads.rows[0][1] = JSON.stringify(s);
});
add('squad_dup_entry', '同一球员进阵容两次', (d) => {
  const s = sqOf(d);
  s.squad_data.player_list.push(JSON.parse(JSON.stringify(s.squad_data.player_list[0])));
  d.tables.squads.rows[0][1] = JSON.stringify(s);
});
add('squad_over_cap', '阵容超上限', (d) => {
  const s = sqOf(d);
  const extra = rowsOf(d).slice(0, 12).map((r, i) => ({ gameplayer_id: { id: Number(r[0]), serial: i }, uniform_number: 80 + i }));
  s.squad_data.player_list = s.squad_data.player_list.concat(extra);
  d.tables.squads.rows[0][1] = JSON.stringify(s);
});
add('squad_no_data', '阵容缺 squad_data', (d) => {
  d.tables.squads.rows[0][1] = '{}';
});
add('squad_number_str', '号码是字符串', (d) => {
  const s = sqOf(d);
  s.squad_data.player_list[0].uniform_number = '10';
  d.tables.squads.rows[0][1] = JSON.stringify(s);
});

add('world_no_clubs', '世界库没有 clubs', (d) => {
  d.meta.iml_world_v1 = JSON.stringify({ v: 1 });
});
add('world_team_missing', '世界库没有本队', (d) => {
  const w = safeParse(d.meta.iml_world_v1, { clubs: {} });
  w.clubs = w.clubs || {};
  delete w.clubs[String(d.summary.team)];
  d.meta.iml_world_v1 = JSON.stringify(w);
});
add('world_cap_str', '球队上限是字符串', (d) => {
  const w = safeParse(d.meta.iml_world_v1, { clubs: {} });
  w.clubs = w.clubs || {};
  (w.clubs[String(d.summary.team)] || (w.clubs[String(d.summary.team)] = {})).n = '35';
  d.meta.iml_world_v1 = JSON.stringify(w);
});
add('world_lg_bad', '某联赛库 JSON 坏', (d) => {
  const k = Object.keys(d.meta).find((x) => x.startsWith('iml_world_lg_'));
  if (k) d.meta[k] = '{"players":';
});

add('fin_negative', '预算/工资帽是负数', (d) => {
  const f = safeParse(d.meta.iml_finance_v1, {});
  f.budget = -99999;
  d.meta.iml_finance_v1 = JSON.stringify(f);
  const w = safeParse(d.meta.iml_world_v1, { clubs: {} });
  (w.clubs[String(d.summary.team)] || (w.clubs[String(d.summary.team)] = {})).wage_cap = -1;
  d.meta.iml_world_v1 = JSON.stringify(w);
});
add('fin_huge_float', '预算超大浮点', (d) => {
  const f = safeParse(d.meta.iml_finance_v1, {});
  f.budget = 9999999999950096.5;
  d.meta.iml_finance_v1 = JSON.stringify(f);
});
add('fin_ledger_broken', '流水数组里混入非对象', (d) => {
  const f = safeParse(d.meta.iml_finance_v1, {});
  f.ledger = [null, 1, 'x', { season: 1, amount: 'abc' }];
  d.meta.iml_finance_v1 = JSON.stringify(f);
});

add('stats_bad_cols', '统计表列缺失', (d) => {
  d.tables.iml_player_ratings.cols = ['a', 'b'];
});
add('stats_rows_not_array', '统计行不是数组', (d) => {
  const t = d.tables.iml_rating_rounds;
  t.rows = [null, 1, 'x'].concat(t.rows.slice(0, 3));
});
add('stats_future_season', '统计跨到未来赛季', (d) => {
  const t = d.tables.iml_player_ratings;
  const si = t.cols.indexOf('season'), fi = t.cols.indexOf('fixture');
  t.rows = t.rows.map((r) => { const c = r.slice(); c[si] = 9; c[fi] = 40; return c; });
});

add('summary_missing', 'summary 缺字段', (d) => {
  d.summary = {};
});
add('schema_old', 'schema 版本是 5', (d) => {
  d.schema = 5;
});
add('tables_missing_squads', '缺阵容表', (d) => {
  delete d.tables.squads;
});

/* ---------------- 组合 ---------------- */
function combos(list, k) {
  const out = [];
  (function rec(start, cur) {
    if (cur.length === k) { out.push(cur.slice()); return; }
    for (let i = start; i < list.length; i++) { cur.push(list[i]); rec(i + 1, cur); cur.pop(); }
  })(0, []);
  return out;
}

/* ---------------- 评测 ---------------- */
let BASE = null;

function clone(o) { return JSON.parse(JSON.stringify(o)); }

async function runCase(win, api, defects) {
  const doc = clone(BASE);
  const applied = [];
  for (const d of defects) {
    try { d.apply(doc); applied.push(d.id); }
    catch (e) {
      // 前置条件不满足（比如 meta 已经是 null）→ 跳过这个缺陷，不算失败
      applied.push(d.id + '(skip)');
    }
  }

  const state = api.state;
  try {
    state.doc = doc;
    state.rawText = JSON.stringify(doc);
    state.snapText = state.rawText;
    if (win.state) { /* page 内部 state */ }
  } catch (e) { return { ok: false, stage: 'state', err: e.message }; }

  const steps = [];
  const guard = (name, fn) => {
    try { fn(); return true; }
    catch (e) { steps.push(name + ': ' + (e && e.message)); return false; }
  };

  let ok = true;
  ok = guard('renderAll', () => win.renderAll()) && ok;
  ok = guard('validateSquad', () => win.validateSquad(doc)) && ok;
  ok = guard('health', () => { if (win.health) win.health(doc); }) && ok;
  ok = guard('mlAuditMaps', () => { if (win.mlAuditMaps) win.mlAuditMaps(doc); }) && ok;
  ok = guard('inspect', () => { if (win.mlInspectSave) win.mlInspectSave(doc); }) && ok;
  ok = guard('repair', () => { if (win.mlRepairSave) win.mlRepairSave(doc); }) && ok;
  ok = guard('inspect2', () => { if (win.mlInspectSave) win.mlInspectSave(doc); }) && ok;

  let roundtrip = true;
  try {
    const txt = api.serialize(doc);
    const back = api.parseSave(txt);
    roundtrip = JSON.stringify(back) === JSON.stringify(doc);
  } catch (e) { steps.push('serialize: ' + e.message); roundtrip = false; ok = false; }

  if (!ok || !roundtrip) {
    return { ok: false, stage: steps.join(' | ') || (roundtrip ? '?' : 'export-roundtrip'), defects: applied };
  }
  return { ok: true };
}

(async function main() {
  const baseRaw = fs.readFileSync(path.join(ROOT, 'realsaves2/manu-s1.imlsave'));
  BASE = JSON.parse(baseRaw.toString('utf8'));

  let html = fs.readFileSync(path.join(ROOT, 'dist/assets/index.html'), 'utf8');
  const hook = fs.readFileSync(path.join(ROOT, 'dist/assets/hook.js'), 'utf8');
  html = html.replace('</body>', '<script>/*ML73_HOOK*/' + hook + '<\/script></body>');
  const vc = new VirtualConsole();
  vc.on('jsdomError', () => { });
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://app.ml73.local/index.html', virtualConsole: vc });
  const win = dom.window;
  await new Promise((r) => setTimeout(r, 1500));
  const api = win.__73ML__;

  const pairs = combos(DEFECTS, 2);
  const triples = TRIPLE ? combos(DEFECTS, 3) : [];
  let cases = pairs.concat(triples);
  if (MAX) cases = cases.slice(0, MAX);

  console.log(`缺陷类型 ${DEFECTS.length} 种 · 用例 ${cases.length} 个${TRIPLE ? '（含三连）' : ''}`);
  const t0 = Date.now();
  const fails = new Map();
  let done = 0;

  for (const c of cases) {
    const r = await runCase(win, api, c);
    done++;
    if (!r.ok) {
      const key = (r.defects || c.map((x) => x.id)).join(' + ') + ' → ' + (r.err || r.stage);
      fails.set(key, (fails.get(key) || 0) + 1);
    }
    if (done % 100 === 0) process.stdout.write(`  ${done}/${cases.length}\r`);
  }

  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`\n跑完 ${done} 个用例，用时 ${secs}s，失败 ${Array.from(fails.values()).reduce((a, b) => a + b, 0)} 个（去重 ${fails.size} 类）`);
  if (fails.size) {
    console.log('\n失败明细（按出现次数）:');
    Array.from(fails.entries()).sort((a, b) => b[1] - a[1]).slice(0, 30)
      .forEach(([k, n]) => console.log(`  [${n}] ${k}`));
    process.exitCode = 1;
  } else {
    console.log('✅ 所有组合都没崩');
  }
  process.exit(process.exitCode || 0);
})();

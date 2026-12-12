/* 73ML 自动跑测：把页面脚本放进 jsdom，用生成器造样本，随机调用 UI 背后的函数，
   每一步都检查「不抛异常 + 存档结构仍然合法 + 不变量成立」。
   用法：
     node tools/fuzz.js                 # 默认 40 个种子
     node tools/fuzz.js 200             # 200 个种子
     node tools/fuzz.js --seed 37       # 只跑某个种子并打印步骤
     node tools/fuzz.js --json          # 机器可读结果
*/
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(require('path').join(__dirname,'..','node_modules','jsdom'));
const { makeSave, rng } = require('./sample.js');

const ROOT = path.resolve(__dirname, '..');
const HTML = process.env.ML73_HTML || path.join(ROOT, 'extracted/assets/index.html');
const HOOK = process.env.ML73_HOOK || path.join(ROOT, 'extracted/assets/hook.js');
const FIX = process.env.ML73_FIX || path.join(ROOT, 'assets/ml73-v141.js');

/* ---------- 1. 启动页面 ---------- */
function boot() {
  let html = fs.readFileSync(HTML, 'utf8');
  const parts = [];
  if (fs.existsSync(HOOK)) parts.push('<script>/*ML73_HOOK*/' + fs.readFileSync(HOOK, 'utf8') + '<\/script>');
  if (fs.existsSync(FIX)) parts.push('<script>' + fs.readFileSync(FIX, 'utf8') + '<\/script>');
  if (parts.length && !html.includes('ML73_LINKED')) {
    html = html.replace('</body>', parts.join('') + '</body>');
  }
  const errors = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push('jsdomError: ' + (e && e.message)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://app.ml73.local/index.html', virtualConsole: vc });
  return { dom, win: dom.window, errors };
}

/* ---------- 2. 不变量 ---------- */
function scanNumbers(obj, path, bad, depth) {
  if (bad.length > 30 || depth > 12) return;
  if (typeof obj === 'number') {
    if (!Number.isFinite(obj)) bad.push('非有限数字：' + path + ' = ' + obj);
    return;
  }
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    for (let i = 0; i < Math.min(obj.length, 200); i++) scanNumbers(obj[i], path + '[' + i + ']', bad, depth + 1);
    return;
  }
  Object.keys(obj).forEach((k) => scanNumbers(obj[k], path ? path + '.' + k : k, bad, depth + 1));
}

function checkInvariants(win, doc) {
  const bad = [];
  scanNumbers(doc, 'doc', bad, 0);
  // a. 能被序列化并重新解析
  let text;
  try { text = JSON.stringify(doc); } catch (e) { return ['JSON 序列化失败：' + e.message]; }
  try { win.parseSave(text); } catch (e) { bad.push('parseSave 失败：' + e.message); }

  // b. 球员表行结构
  const gp = doc.tables && doc.tables.gameplayers;
  if (!gp || !Array.isArray(gp.rows)) bad.push('gameplayers.rows 缺失');
  else {
    const ids = new Set();
    gp.rows.forEach((r, i) => {
      if (!Array.isArray(r) || r.length < 3) { bad.push('gameplayers 第 ' + i + ' 行结构异常'); return; }
      if (typeof r[0] !== 'number' && typeof r[0] !== 'string') bad.push('gameplayers 第 ' + i + ' 行 id 异常');
      if (ids.has(String(r[0]))) bad.push('gameplayers id 重复：' + r[0]);
      ids.add(String(r[0]));
      if (typeof r[2] !== 'string') bad.push('gameplayers 第 ' + i + ' 行 json 不是字符串');
      else { try { JSON.parse(r[2]); } catch (e) { bad.push('gameplayers 第 ' + i + ' 行 json 解析失败'); } }
    });
  }

  // c. meta 里所有 iml_* 必须是合法 JSON 字符串
  Object.keys(doc.meta || {}).forEach((k) => {
    if (k.indexOf('iml_') !== 0 && k.indexOf('my_') !== 0) return;
    const v = doc.meta[k];
    if (typeof v !== 'string') { bad.push('meta.' + k + ' 不是字符串'); return; }
    try { JSON.parse(v); } catch (e) { bad.push('meta.' + k + ' 不是合法 JSON'); }
  });

  // d. 阵容引用必须能在球员表里找到
  try {
    const sq = JSON.parse(doc.tables.squads.rows[0][1]);
    const list = sq.squad_data.player_list || [];
    list.forEach((e) => {
      const id = String((e.gameplayer_id || {}).id);
      if (!gp.rows.some((r) => String(r[0]) === id)) bad.push('阵容引用了不存在的球员 #' + id);
      if (!(Number(e.uniform_number) > 0)) bad.push('阵容里 ' + id + ' 号球员球衣号无效：' + e.uniform_number);
    });
    const nums = list.map((e) => Number(e.uniform_number));
    const dup = nums.filter((n, i) => nums.indexOf(n) !== i);
    if (dup.length) bad.push('球衣号重复：' + Array.from(new Set(dup)).join(','));
  } catch (e) { bad.push('阵容表解析失败：' + e.message); }
  return bad;
}

/* ---------- 2.5 脏样本 ---------- */
function damage(doc, r) {
  const kinds = [];
  const keys = Object.keys(doc.meta || {});
  const n = 1 + Math.floor(r() * 3);
  for (let i = 0; i < n && keys.length; i++) {
    const k = keys[Math.floor(r() * keys.length)];
    const mode = Math.floor(r() * 4);
    if (mode === 0) { delete doc.meta[k]; kinds.push('del:' + k); }
    else if (mode === 1) { doc.meta[k] = '{oops'; kinds.push('bad:' + k); }
    else if (mode === 2) { doc.meta[k] = 'null'; kinds.push('null:' + k); }
    else { doc.meta[k] = '[]'; kinds.push('arr:' + k); }
  }
  if (r() < 0.4) {
    const mode = Math.floor(r() * 4);
    if (mode === 0) { delete doc.tables.squads; kinds.push('del:squads'); }
    else if (mode === 1) { doc.tables.gameplayers.rows = []; kinds.push('empty:rows'); }
    else if (mode === 2) {
      const i = Math.floor(r() * Math.max(1, doc.tables.gameplayers.rows.length));
      if (doc.tables.gameplayers.rows[i]) { doc.tables.gameplayers.rows[i][2] = '{broken'; kinds.push('bad:playerjson'); }
    } else {
      doc.tables.squads.rows[0][1] = JSON.stringify({ squad_data: { player_list: [
        { gameplayer_id: { id: 999999 }, uniform_number: 'x' },
        { gameplayer_id: {}, uniform_number: 1 }
      ] } });
      kinds.push('squad:ghost');
    }
  }
  if (r() < 0.5) {
    doc.summary = doc.summary || {};
    const t = Math.floor(r() * 4);
    if (t === 0) delete doc.summary.team;
    else if (t === 1) doc.summary.round = 'abc';
    else if (t === 2) doc.summary.date = 'not-a-date';
    else doc.summary.season = null;
    kinds.push('summary:' + t);
  }
  return kinds;
}

/* ---------- 3. 动作库 ---------- */
const ACTIONS = [
  ['setBudget', (w, d, r) => w.setBudget(d, Math.round(r() * 500))],
  ['setCoachCash', (w, d, r) => w.setCoachCash(d, Math.round(r() * 1e8))],
  ['setWageCap', (w, d, r) => w.setWageCap(d, Math.round(r() * 5000))],
  ['setRound', (w, d, r) => w.setRound(d, 1 + Math.floor(r() * 40))],
  ['setWageAll', (w, d, r) => w.setWageAll(d, Math.round(r() * 40))],
  ['setOvrAll', (w, d, r) => w.setOvrAll(d, Math.round(r() * 200))],
  ['setStatsAll', (w, d, r) => w.setStatsAll(d, Math.round(r() * 120))],
  ['setContractAll', (w, d, r) => w.setContractAll(d, 1 + Math.floor(r() * 8))],
  ['setAgeAll', (w, d, r) => w.setAgeAll(d, { age: 16 + Math.floor(r() * 20) })],
  ['setCaPa', (w, d, r) => w.setCaPa(d, { paMin: Math.round(r() * 200), caMin: Math.round(r() * 120) })],
  ['applySkillAll', (w, d, r) => { try { w.applySkillAll(d, 'throughPassing', r() > 0.5); } catch (e) { throw e; } }],
  ['applyPositionAll', (w, d, r) => { try { w.applyPositionAll(d, 'CF', r() > 0.5); } catch (e) { throw e; } }],
  ['fixDupNumbers', (w, d) => w.fixDupNumbers(d)],
  ['renumberSquad', (w, d, r) => w.renumberSquad(d, 1 + Math.floor(r() * 5))],
  ['marketExtend', (w, d, r) => w.marketExtend(d, Math.round(r() * 30))],
  ['marketClear', (w, d) => w.marketClear(d)],
  ['youthApply', (w, d, r) => w.youthApply(d, { paMin: Math.round(r() * 200), tier: Math.floor(r() * 5), writePlayerCaPa: r() > 0.5, fullCa: r() > 0.5 })],
  ['addYouthProspects', (w, d, r) => { try { w.addYouthProspects(d, { n: 1 + Math.floor(r() * 5), tier: 2 + Math.floor(r() * 3), age: 16 + Math.floor(r() * 4) }); } catch (e) { if (!/阵容已满/.test(e.message)) throw e; } }],
  ['clonePlayer', (w, d, r) => { const ps = w.squadPlayers(d); if (!ps.length) return; const p = ps[Math.floor(r() * ps.length)]; try { w.clonePlayer(d, p.num, {}); } catch (e) { if (!/阵容已满|没有/.test(e.message)) throw e; } }],
  ['mlRepairMaps', (w, d) => w.mlRepairMaps(d)],
['csvRoundtrip', (w, d) => {
    const csv = w.exportCsv(d);
    const before = JSON.stringify(d.tables.gameplayers.rows.map((r) => { const p = JSON.parse(r[2]); return [p.uniform_number, p._overall, p._iml_contract && p._iml_contract.wage]; }));
    w.applyCsv(d, csv);
    const after = JSON.stringify(d.tables.gameplayers.rows.map((r) => { const p = JSON.parse(r[2]); return [p.uniform_number, p._overall, p._iml_contract && p._iml_contract.wage]; }));
    if (before !== after) throw new Error('CSV 往返改变了数值：' + before + ' -> ' + after);
  }],
  ['validateSquad', (w, d) => { w.validateSquad(d); }],
  ['health', (w, d) => { w.health(d); }],
  ['render', (w, d, r, api) => { api.state.doc = d; w.renderAll(); }],
  ['diffDocs', (w, d) => { w.diffDocs(d, d, 50); }],
  ['exportCsv', (w, d) => { w.exportCsv(d); }],
  ['serialize', (w, d, r, api) => { api.serialize(d); }],
['removePlayers', (w, d, r) => {
    const ps = w.squadPlayers(d);
    if (!ps.length) return;
    const p = ps[Math.floor(r() * ps.length)];
    w.removePlayers(d, [p.id]);
  }],
  ['youthOddsApply', (w, d, r) => {
    try { w.youthOddsApply(d, [20, 20, 20, 20, 20], 'pool'); } catch (e) { if (!/候选人/.test(e.message)) throw e; }
  }],
  ['mlCaps', (w, d) => { w.mlCaps(d); }],
  ['noteName', (w, d) => { w.squadPlayers(d).forEach((p) => w.noteName(p.id)); }]
];

/* ---------- 4. 跑一个种子 ---------- */
async function runSeed(win, api, seed, steps, verbose) {
  const r = rng(seed * 7919 + 13);
  const doc = makeSave({ seed });
  api.state.doc = doc;
  const log = [];
  const fails = [];
  let lastOk = 0;
  for (let i = 0; i < steps; i++) {
    const [name, fn] = ACTIONS[Math.floor(r() * ACTIONS.length)];
    const before = JSON.stringify(doc);
    let err = null;
    try { fn(win, doc, r, api); } catch (e) { err = e; }
    if (err && !/阵容已满|没有可当模板|没有可签|库里没有|不能签入|预算不足|已在球员表/.test(err.message)) {
      fails.push({ seed, step: i, action: name, kind: 'throw', msg: err.message, stack: String(err.stack).split('\n').slice(0, 3).join(' | ') });
    }
    const bad = checkInvariants(win, doc);
    try {
      api.state.doc = doc;
      win.renderAll();
      win.validateSquad(doc);
    } catch (e) {
      bad.push('渲染/体检异常：' + (e.message || e));
    }
    if (i % 3 === 0) {
      try {
        const text = api.serialize(doc);
        const gz = await api.gzipBytes(text);
        const back = await api.gunzipBytes(gz);
        if (back !== text) bad.push('导出链路不一致（gzip 往返）');
        api.parseSave(back);
      } catch (e) {
        bad.push('导出链路异常：' + (e.message || e));
      }
    }
    if (bad.length) fails.push({ seed, step: i, action: name, kind: 'invariant', msg: bad.slice(0, 3).join('; ') });
    if (verbose) log.push(`${i}. ${name}${err ? ' [throw ' + err.message + ']' : ''}${bad.length ? ' [bad ' + bad.join(';') + ']' : ''} len=${before.length}`);
    if (verbose) console.log(log[log.length - 1]);
    if (fails.length >= 5) break;
  }
  return fails;
}

/* ---------- 5. 主流程 ---------- */
(async () => {
  const args = process.argv.slice(2);
  const jsonOut = args.includes('--json');
  const onlySeed = (() => { const i = args.indexOf('--seed'); return i >= 0 ? Number(args[i + 1]) : null; })();
  const count = Number(args.find((a) => /^\d+$/.test(a)) || 40);

  const { win, errors } = boot();
  await new Promise((res) => setTimeout(res, 350));
  const api = win.__73ML__;
  if (!api) { console.log('页面没有启动：__73ML__ 缺失'); console.log(errors.join('\n')); process.exit(1); }

  const all = [];
  const seeds = onlySeed != null ? [onlySeed] : Array.from({ length: count }, (_, i) => i + 1);
  for (const seed of seeds) {
    const f = await runSeed(win, api, seed, 14, onlySeed != null);
    all.push(...f);
    if (f.length && !onlySeed) console.log('种子 ' + seed + ' 失败 ' + f.length + ' 次');
  }

  // 脏样本：只跑只读/容错路径，不该抛异常
  const hostile = [];
  for (const seed of seeds.slice(0, Math.min(seeds.length, 60))) {
    const r = rng(seed * 104729 + 7);
    for (let k = 0; k < 3; k++) {
      const doc = makeSave({ seed: seed * 3 + k });
      const kinds = damage(doc, r);
      api.state.doc = doc;
      for (const fn of ['renderAll', 'validateSquad', 'health', 'exportCsv', 'mlCatalog', 'mlAuditMaps', 'mlRepairMaps', 'serialize']) {
        const f = win[fn] || (api[fn]);
        if (typeof f !== 'function') continue;
        try {
          if (fn === 'mlCatalog') f(doc); else if (fn === 'renderAll') { api.state.doc = doc; win.renderAll(); }
          else if (fn === 'serialize') api.serialize(doc);
          else f(doc);
        } catch (e) {
          const m = String(e.message || e);
          if (/archives|意外的标记|不是 73ML|缺少阵容表/.test(m)) continue;
          hostile.push({ kind: 'hostile', action: fn, msg: m + ' [' + kinds.join(',') + ']', seed });
        }
      }
    }
  }

  // 去重（按 action+msg）
  const allWithHostile = all.concat(hostile);
  const seen = new Set();
  const uniq = allWithHostile.filter((f) => {
    const k = f.action + '|' + f.kind + '|' + f.msg.replace(/#\d+/g, '#N');
    if (seen.has(k)) return false;
    seen.add(k); return true;
  });

  if (jsonOut) {
    console.log(JSON.stringify({ total: allWithHostile.length, hostile: hostile.length, unique: uniq }, null, 2));
  } else {
    console.log('\n=== 结果 ===');
    console.log('失败总数 ' + allWithHostile.length + '（脏样本 ' + hostile.length + '），去重后 ' + uniq.length + ' 类');
    uniq.slice(0, 30).forEach((f) => {
      console.log(`- [${f.kind}] ${f.action}（种子 ${f.seed} 第 ${f.step} 步）：${f.msg}`);
    });
    if (!uniq.length) console.log('✓ 没有发现异常');
    if (errors.length) console.log('\njsdom 报错：\n' + errors.slice(0, 10).join('\n'));
  }
  process.exit(uniq.length ? 2 : 0);
})();

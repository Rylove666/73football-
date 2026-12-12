/* 拿真实存档跑一遍：载入 → 渲染 → 体检 → CSV → 导出往返 → 签入 → 名册体检。
   用法：node tools/real-saves.js  [目录] */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require(require('path').join(__dirname,'..','node_modules','jsdom'));

const ROOT = path.resolve(__dirname, '..');
const DIR = process.argv[2] || path.join(ROOT, 'realsaves');

function boot() {
  let html = fs.readFileSync(path.join(ROOT, 'dist/assets/index.html'), 'utf8');
  const hook = fs.readFileSync(path.join(ROOT, 'dist/assets/hook.js'), 'utf8');
  html = html.replace('</body>', '<script>/*ML73_HOOK*/' + hook + '<\/script></body>');
  const vc = new VirtualConsole();
  const errs = [];
  vc.on('jsdomError', (e) => errs.push(String(e.message).slice(0, 160)));
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://app.ml73.local/index.html', virtualConsole: vc });
  return { win: dom.window, errs };
}

function metaKeys(d) { return Object.keys(d.meta || {}).sort(); }

(async () => {
  const { win, errs } = boot();
  await new Promise((r) => setTimeout(r, 400));
  const api = win.__73ML__;
  const files = fs.readdirSync(DIR).filter((f) => !f.startsWith('.'));
  const report = [];

  for (const name of files) {
    const buf = fs.readFileSync(path.join(DIR, name));
    const problems = [];
    const info = [];
    let doc = null;
    try {
      const text = await api.gunzipBytes(buf);
      info.push('解压后 ' + (text.length / 1024 / 1024).toFixed(2) + 'MB');
      doc = api.parseSave(text);
    } catch (e) {
      report.push(`\n### ${name}\n- 解析失败：${e.message}`);
      continue;
    }

    try {
      await api.loadFile({ name, size: buf.length, arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) });
      info.push('loadFile OK');
    } catch (e) { problems.push('loadFile: ' + e.message); }

    const st = api.state;
    if (!st.doc) { report.push(`\n### ${name}\n- 载入后 state.doc 为空`); continue; }

    // 结构信息
    const rows = st.doc.tables.gameplayers.rows.length;
    const sq = (() => { try { return JSON.parse(st.doc.tables.squads.rows[0][1]).squad_data.player_list.length; } catch (e) { return -1; } })();
    info.push(`球员行 ${rows} · 阵容 ${sq} · 版本 v${st.doc.v} · schema ${st.doc.schema}`);
    info.push('meta: ' + metaKeys(st.doc).join(','));

    // 只读路径
    const calls = [
      ['renderAll', () => win.renderAll()],
      ['validateSquad', () => win.validateSquad(st.doc)],
      ['health', () => win.health(st.doc)],
      ['exportCsv', () => win.exportCsv(st.doc)],
      ['mlCatalog', () => win.mlCatalog(st.doc)],
      ['mlAuditMaps', () => win.mlAuditMaps(st.doc)],
      ['diffDocs', () => win.diffDocs(st.doc, st.doc, 10)],
      ['renderYouth', () => win.renderYouth()],
      ['renderBackups', () => win.renderBackups()]
    ];
    for (const [n, fn] of calls) {
      try { fn(); } catch (e) { problems.push(n + ' → ' + e.message); }
    }

    // 体检结果
    try {
      const v = win.validateSquad(st.doc);
      info.push('体检: ' + v.map((x) => `${x.name}${x.ok ? '✓' : '✗'}(${x.text})`).join(' '));
    } catch (e) { problems.push('validateSquad 读取失败: ' + e.message); }

    // CSV 往返
    try {
      const csv = win.exportCsv(st.doc);
      const before = JSON.stringify(win.squadPlayers(st.doc).map((p) => [p.num, p.ovr, p.wage, p.until, p.ca, p.pa]));
      win.applyCsv(st.doc, csv);
      const after = JSON.stringify(win.squadPlayers(st.doc).map((p) => [p.num, p.ovr, p.wage, p.until, p.ca, p.pa]));
      if (before !== after) problems.push('CSV 往返改变了数据');
      else info.push('CSV 往返一致');
    } catch (e) { problems.push('CSV 往返异常: ' + e.message); }

    // 导出往返（序列化 → gzip → 解压 → 解析 → 比对）
    try {
      const text = api.serialize(st.doc);
      const gz = await api.gzipBytes(text);
      const back = await api.gunzipBytes(gz);
      const d2 = api.parseSave(back);
      const same = JSON.stringify(d2) === JSON.stringify(st.doc);
      info.push('导出往返 ' + (same ? '一致' : '不一致') + ' · ' + (gz.length / 1024).toFixed(0) + 'KB');
      if (!same) problems.push('导出往返内容不一致');
    } catch (e) { problems.push('导出往返异常: ' + e.message); }

    // 签入（在副本上）
    try {
      const copy = JSON.parse(api.serialize(st.doc));
      const cat = win.mlCatalog(copy);
      info.push('球员库 ' + cat.list.length + ' 条 / 可签 ' + cat.list.filter((x) => x.selectable).length);
      const pick = cat.list.filter((x) => x.selectable)[0];
      if (pick) {
        const r = win.mlSign(copy, { doc: pick.doc, pid: pick.pid, years: '3', wage: '5', fee: 1, skills: 'template', mode: 'real', number: '' });
        info.push('签入 OK → #' + r.num + ' ' + r.name + ' 卡号 ' + r.card);
        const audit = win.mlAuditMaps(copy);
        const hard = audit.issues.filter((i) => i.level === 'bad');
        if (hard.length) problems.push('签入后体检有硬伤：' + hard.map((i) => i.text).join('; '));
        else if (audit.issues.length) info.push('签入后体检提示（历史遗留，可一键补齐）：' + audit.issues.map((i) => i.text).join('；'));
        else info.push('签入后体检无问题');
      } else {
        info.push('没有可签球员');
      }
    } catch (e) { problems.push('签入异常: ' + e.message); }

    // 修复映射
    try {
      const copy = JSON.parse(api.serialize(st.doc));
      const r = win.mlRepairMaps(copy);
      info.push('补齐映射 ' + r.fixed + ' 人' + (r.skipped ? '（跳过 ' + r.skipped + '）' : ''));
    } catch (e) { problems.push('mlRepairMaps 异常: ' + e.message); }

    report.push(`\n### ${name}\n` + info.map((s) => '- ' + s).join('\n') +
      (problems.length ? '\n- ❌ 问题:\n' + problems.map((p) => '  - ' + p).join('\n') : '\n- ✅ 无异常'));
  }

  console.log(report.join('\n'));
  if (errs.length) console.log('\n--- jsdom 运行时错误 ---\n' + errs.slice(0, 8).join('\n'));
  process.exit(0);
})();

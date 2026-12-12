/* ===== 73ML 修复层 v14.1（容错 / 原子签入 / 名册同步 / 在线更新） =====
   设计：本文件既可被原生层注入到线上页面，也可原样内联进 assets/index.html。
   所有修改都以「包装既有函数」的方式实现，不重写页面原有实现，避免与后续线上版本冲突。 */
(function () {
  if (window.__ML73_V141__) return;
  window.__ML73_LITE = true;   // V22 精简版：去掉管理/社区/订阅/代理
  window.__ML73_V141__ = true;

  var VERSION = '14.3';
  try { window.__ML73_VER__ = VERSION; } catch (e) { }
  var CHANNEL = 'https://4mnjurrvd0ghe.doubao.link/app/app_17kaz7n2yxu/';
  var MANIFEST = 'manifest.json';
  var UPDATE_KEY = '73ml.update.checked';

  function $(id) { return document.getElementById(id); }
  function toast(msg) { try { window.toast(msg); } catch (e) { } }
  function logHtml(html) { try { window.log(html); } catch (e) { } }
  function bridge() { return window.AndroidBridge || null; }

  /* ---------------- 异步网络 ----------------
     原生网络方法都是同步的，直接在页面里调用会堵住 WebView 主线程（点一下卡十几秒）。
     这里统一走 netAsync：后台线程发请求，完成后回调 __ml73Net。 */
  var NET_SEQ = 0, NET_WAIT = {};
  window.__ml73Net = function (id, text) {
    var cb = NET_WAIT[id];
    if (cb) { delete NET_WAIT[id]; try { cb(text); } catch (e) { } }
  };
  function mlNet(method, url, token, body, hName, hValue) {
    return new Promise(function (resolve) {
      var b = bridge();
      if (!b || typeof b.netAsync !== 'function') { resolve(''); return; }
      var id = 'n' + (++NET_SEQ);
      var done = false;
      function finish(t) { if (done) return; done = true; delete NET_WAIT[id]; resolve(t == null ? '' : String(t)); }
      NET_WAIT[id] = finish;
      try {
        b.netAsync(JSON.stringify({
          id: id, method: method || 'GET', url: url || '', token: token || '',
          body: body || '', hName: hName || '', hValue: hValue || ''
        }));
      }
      catch (e) { finish(''); return; }
      setTimeout(function () { finish(''); }, 25000);
    });
  }
  window.mlNet = mlNet;
  function stateObj() {
    try { if (typeof state !== 'undefined' && state) return state; } catch (e) { }
    try { return (window.__73ML__ && window.__73ML__.state) || null; } catch (e) { return null; }
  }
  function hasBridgeFn(name) {
    var b = bridge();
    try { return !!(b && typeof b[name] === 'function'); } catch (e) { return false; }
  }

  /* ---------------- 1. 容错读取：老存档 / 残档不再白屏 ---------------- */
  var DEFAULTS = {
    fin: { budget: 0, ledger: [] },
    world: { clubs: {}, players: {} },
    coach: { wallet: { balance_eur: 0, ledger: [] }, attributes: {}, courses: [] },
    growth: { pot: {} },
    youth: { seasons: {}, persons: [], cpu: [] },
    market: { offers: [], bids: [], listings: [] },
    league: {}
  };

  function readMeta(d, key, dflt) {
    var raw = d && d.meta ? d.meta[key] : undefined;
    if (raw == null || raw === '') return JSON.parse(JSON.stringify(dflt));
    try {
      var v = JSON.parse(raw);
      return (v === null || typeof v !== 'object') ? JSON.parse(JSON.stringify(dflt)) : v;
    } catch (e) {
      // 存档里这一段坏了：返回默认值，但把原串留着（导出时原样写回，不丢用户数据）
      return JSON.parse(JSON.stringify(dflt));
    }
  }

  window.getFin = function (d) { return readMeta(d, 'iml_finance_v1', DEFAULTS.fin); };
  window.getWorld = function (d) { return readMeta(d, 'iml_world_v1', DEFAULTS.world); };
  window.getCoach = function (d) { return readMeta(d, 'iml_coach_v1', DEFAULTS.coach); };
  window.getGrowth = function (d) { return readMeta(d, 'iml_growth_v1', DEFAULTS.growth); };
  window.getYouth = function (d) { return readMeta(d, 'iml_youth_v1', DEFAULTS.youth); };
  window.getMarket = function (d) { return readMeta(d, 'iml_market_v1', DEFAULTS.market); };
  window.getLeague = function (d) { return readMeta(d, 'my_league_state_v1', DEFAULTS.league); };

  /* ---------------- 2. 渲染隔离：一个面板坏了，其它照常显示 ---------------- */
  function tipBox() {
    var box = $('ml73Tip');
    if (box) return box;
    var host = document.querySelector('main') || document.body;
    if (!host) return null;
    box = document.createElement('div');
    box.id = 'ml73Tip';
    box.style.cssText = 'display:none;margin:0 0 14px;padding:10px 12px;border-radius:12px;' +
      'background:rgba(255,182,72,.10);border:1px solid rgba(255,182,72,.35);' +
      'color:#ffc05c;font-size:12.5px;line-height:1.5';
    host.insertBefore(box, host.firstChild);
    return box;
  }
  function showTip(html) {
    var box = tipBox();
    if (!box) return;
    box.innerHTML = html;
    box.style.display = 'block';
  }
  function hideTip() {
    var box = $('ml73Tip');
    if (box) box.style.display = 'none';
  }

  var PANELS = [
    ['概览', 'renderOverview'], ['球员', 'renderPlayers'], ['青训', 'renderYouth'],
    ['健康', 'renderHealth'], ['合同', 'renderContracts'], ['号码', 'renderNumbers'],
    ['体检', 'renderValidate'], ['签入目录', 'mlRender']
  ];

  var renderAllPrev = window.renderAll;
  window.renderAll = function () {
    var failed = [];
    var self = this, args = arguments;
    try {
      var st = window.__73ML__ && window.__73ML__.state;
      if (st && st.doc) sanitizeDoc(st.doc);
    } catch (e) { }
    if (typeof renderAllPrev === 'function') {
      try {
        renderAllPrev.apply(self, args);
        hideTip();
        return;
      } catch (e) {
        failed.push('主渲染：' + (e && e.message ? e.message : e));
      }
    }
    // 主渲染整体失败时，逐个面板补渲染，尽量把能显示的都显示出来
    PANELS.forEach(function (p) {
      var fn = window[p[1]];
      if (typeof fn !== 'function') return;
      try { fn(); } catch (e) { failed.push(p[0] + '：' + (e && e.message ? e.message : e)); }
    });
    if (failed.length) {
      showTip('<b>部分面板渲染失败</b>（存档可能是旧版本或某段数据损坏，页面仍可继续使用）：<br>' +
        failed.slice(0, 6).map(function (s) { return '· ' + String(s); }).join('<br>'));
    }
    if (!failed.length) hideTip();
  };


  /* ---------------- 2.5 数据净化 ----------------
     坏档常见形态：球员表里有 null/短行、阵容 JSON 半截、阵容缺 player_list。
     这些会让页面自带的函数（不是我们包装过的那些）直接抛错，所以在入口处先修干净。 */
  function sanitizeDoc(d) {
    if (!d || !d.tables) return d;
    var fixed = [];

    // 球员表：只留「数组且至少 3 列」的行
    var gp = d.tables.gameplayers;
    if (gp && Array.isArray(gp.rows)) {
      var before = gp.rows.length;
      gp.rows = gp.rows.filter(function (r) { return Array.isArray(r) && r.length >= 3; });
      if (gp.rows.length !== before) fixed.push('清掉不可用的球员行 ' + (before - gp.rows.length) + ' 条');
    }

    // 阵容表：JSON 坏掉或没有 player_list 时，补一个空阵容
    var sq = d.tables.squads;
    if (sq && Array.isArray(sq.rows) && sq.rows.length) {
      var row = sq.rows[0];
      var obj = null;
      if (Array.isArray(row) && typeof row[1] === 'string') {
        try { obj = JSON.parse(row[1]); } catch (e) { obj = null; }
      } else if (Array.isArray(row) && row[1] && typeof row[1] === 'object') {
        obj = row[1];
      }
      if (!obj || typeof obj !== 'object') {
        obj = { squad_data: { player_list: [] } };
        fixed.push('阵容 JSON 已损坏，已重置为空阵容');
      } else if (!obj.squad_data || typeof obj.squad_data !== 'object') {
        obj.squad_data = { player_list: [] };
        fixed.push('阵容缺少 squad_data，已补空');
      } else if (!Array.isArray(obj.squad_data.player_list)) {
        obj.squad_data.player_list = [];
        fixed.push('阵容缺少 player_list，已补空');
      }
      if (Array.isArray(row)) row[1] = JSON.stringify(obj);
      else sq.rows[0] = [0, JSON.stringify(obj)];
    }

    // meta 里的字符串字段保持字符串（有些坏档存成了数字/对象）
    Object.keys(d.meta || {}).forEach(function (k) {
      var v = d.meta[k];
      if (v && typeof v === 'object') {
        try { d.meta[k] = JSON.stringify(v); fixed.push('meta.' + k + ' 由对象转成字符串'); } catch (e) { }
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        d.meta[k] = String(v);
        fixed.push('meta.' + k + ' 由 ' + typeof v + ' 转成字符串');
      }
    });

    return fixed;
  }
  window.__ml73SanitizeDoc = sanitizeDoc;

  /* ---------------- 3. 载入：区分「文件解析失败」与「渲染失败」 ---------------- */
  var loadPrev = window.loadFile;
  if (typeof loadPrev === 'function') {
    window.loadFile = async function (file) {
      try {
        var buf = await file.arrayBuffer();
        var text = await window.gunzipBytes(buf);
        var doc = window.parseSave(text);
        if (!doc.tables || !doc.tables.gameplayers) throw new Error('存档缺少球员数据表');
        if (!doc.tables.squads || !doc.tables.squads.rows || !doc.tables.squads.rows.length)
          throw new Error('存档缺少阵容表（squads），不是 73ML 存档或已损坏');
        // 文件名会被写进 log 的 innerHTML：去掉尖括号，避免自伤式 XSS
        var clean = textOnly(file.name || 'save.imlsave') || 'save.imlsave';
        var safeFile = {
          name: clean, size: file.size, lastModified: file.lastModified,
          arrayBuffer: function () { return file.arrayBuffer(); }
        };
        var out = await loadPrev.call(this, safeFile);
        // 换档后把上一份存档的「导入来源 / 导出结果」清掉，否则会把旧档当成来源
        try {
          var st = stateObj();
          if (st) { st.src = null; st.lastBlob = null; st.lastName = null; }
        } catch (e) { }
        var bs = $('btnShare'), dl = $('dlBox');
        if (bs) bs.classList.add('hidden');
        if (dl) { dl.classList.add('hidden'); dl.innerHTML = ''; }
        return out;
      } catch (e) {
        var msg = e && e.message ? e.message : String(e);
        if (typeof window.showErr === 'function') {
          window.showErr('<b>存档读取失败：</b>' + msg +
            '<br>请确认选的是游戏导出的 .imlsave 原文件（不要解压、不要改后缀、不要选成截图）。');
        }
        throw e;
      }
    };
  }

  /* ---------------- 4. CSV 导入：支持带引号/逗号的字段 ---------------- */
  function splitCsvLine(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var c = line.charAt(i);
      if (q) {
        if (c === '"') {
          if (line.charAt(i + 1) === '"') { cur += '"'; i++; }
          else q = false;
        } else cur += c;
      } else if (c === '"') q = true;
      else if (c === ',') { out.push(cur); cur = ''; }
      else cur += c;
    }
    out.push(cur);
    return out.map(function (s) { return s.trim(); });
  }

  window.applyCsv = function (d, text) {
    var rows = String(text || '').split(/\r?\n/).filter(function (x) { return x.trim(); });
    if (!rows.length) return { ok: 0, fail: 0 };
    var head = splitCsvLine(rows[0]).map(function (x) { return x.toLowerCase(); });
    var map = { num: 0, id: 1, name: 2, ovr: 3, wage: 4, until: 5, ca: 6, pa: 7, age: 8 };
    var start = 1;
    var isHeader = head.some(function (c) { return /number|号码|^no$/.test(c); });
    if (isHeader) {
      map = {};
      head.forEach(function (c, i) {
        if (/number|号码|^no$|球衣/.test(c)) map.num = i;
        else if (c === 'id' || /球员id|球员 id/.test(c)) map.id = i;
        else if (/name|名字|备注|姓名/.test(c)) map.name = i;
        else if (/ovr|评价|总评/.test(c)) map.ovr = i;
        else if (/wage|周薪|薪水/.test(c)) map.wage = i;
        else if (/until|合同|到期/.test(c)) map.until = i;
        else if (/^ca$/.test(c)) map.ca = i;
        else if (/^pa$/.test(c)) map.pa = i;
        else if (/age|年龄/.test(c)) map.age = i;
      });
      if (map.num == null) map.num = 0;
    } else if (splitCsvLine(rows[0]).length <= 5) {
      map = { num: 0, name: 1, ovr: 2, wage: 3, until: 4 };
      start = 0;
    }
    var ok = 0, fail = 0, names = null;
    for (var r = start; r < rows.length; r++) {
      var c = splitCsvLine(rows[r]);
      var num = Number(c[map.num]);
      var target = window.squadPlayers(d).filter(function (x) { return Number(x.num) === num; })[0];
      if (!target) { fail++; continue; }
      var row = d.tables.gameplayers.rows.filter(function (x) { return String(x[0]) === String(target.id); })[0];
      if (!row) { fail++; continue; }
      var p = JSON.parse(row[2]);
      var num2 = function (i) {
        if (i == null) return null;
        var v = c[i];
        return (v === '' || v == null || isNaN(Number(v))) ? null : Number(v);
      };
      var ovr = num2(map.ovr), wage = num2(map.wage), until = num2(map.until),
        ca = num2(map.ca), pa = num2(map.pa), age = num2(map.age);
      if (ovr != null) p._overall = ovr;
      if (wage != null && p._iml_contract) p._iml_contract.wage = wage;
      if (until != null && p._iml_contract) p._iml_contract.until = until;
      if (ca != null && p._iml_ca) p._iml_ca.ca = ca;
      if (pa != null && p._iml_ca) p._iml_ca.pa = pa;
      if (age != null && Array.isArray(p.parameters) && p.parameters.length > 46) p.parameters[46] = age;
      if (map.name != null && c[map.name]) {
        if (!names) names = {};
        names[target.id] = c[map.name];
      }
      row[2] = JSON.stringify(p);
      ok++;
    }
    if (names) {
      try {
        localStorage.setItem('73ml_names', JSON.stringify(Object.assign(
          JSON.parse(localStorage.getItem('73ml_names') || '{}'), names)));
        if (typeof window.__73ML__ === 'object') { /* 备注名走页面内存表，下一次渲染重新读 localStorage */ }
      } catch (e) { }
    }
    return { ok: ok, fail: fail };
  };

  /* ---------------- 5. 名册映射同步（签入 / 导入后保持一致） ---------------- */
  function parseMeta(d, key) {
    try { return JSON.parse(d.meta[key] || 'null'); } catch (e) { return null; }
  }

  function syncRosterMaps(d, pid, card) {
    pid = String(pid); card = Number(card);
    if (!pid || !(card > 0)) return false;
    var team = String(d.summary && d.summary.team);
    var init = parseMeta(d, 'iml_initial_rosters_v1');
    if (init && typeof init === 'object') {
      init.versions = init.versions || {};
      Object.keys(init.versions).forEach(function (t) {
        if (String(t) !== team && init.versions[t] && typeof init.versions[t] === 'object')
          delete init.versions[t][pid];
      });
      init.versions[team] = init.versions[team] || {};
      init.versions[team][pid] = card;
      d.meta.iml_initial_rosters_v1 = JSON.stringify(init);
    }
    var cpu = parseMeta(d, 'iml_cpu_versions_v1');
    if (cpu && typeof cpu === 'object') {
      Object.keys(cpu).forEach(function (t) {
        if (String(t) !== team && cpu[t] && typeof cpu[t] === 'object') delete cpu[t][pid];
      });
      cpu[team] = cpu[team] || {};
      cpu[team][pid] = card;
      d.meta.iml_cpu_versions_v1 = JSON.stringify(cpu);
    }
    return true;
  }

  /* 签入：快照 → 执行 → 同步两套名册 → 失败回滚（原实现中途报错会留下半改的存档） */
  var signPrev = window.mlSign;
  if (typeof signPrev === 'function') {
    window.mlSign = function (d, opt) {
      var snap = null;
      try {
        snap = {
          meta: JSON.parse(JSON.stringify(d.meta)),
          rows: JSON.parse(JSON.stringify(d.tables.gameplayers.rows)),
          squads: JSON.parse(JSON.stringify(d.tables.squads.rows))
        };
      } catch (e) { snap = null; }
      try {
        var r = signPrev.call(this, d, opt);
        if (r && r.ok) {
          try { syncRosterMaps(d, opt && opt.pid, r.card); } catch (e) { }
          try {
            var cat = window.mlCatalog(d);
            var it = (cat && cat.list || []).filter(function (x) {
              return x && String(x.pid) === String(opt && opt.pid);
            })[0];
            if (it && it.name && !/^球员 #/.test(it.name)) {
              var row = d.tables.gameplayers.rows.filter(function (x) { return String(x[0]) === String(r.card); })[0];
              if (row) {
                var p = JSON.parse(row[2]);
                p.name = it.name;
                p._iml_native_base = Object.assign({}, p._iml_native_base || {}, { name: it.name });
                row[2] = JSON.stringify(p);
              }
            }
          } catch (e) { }
          if (typeof window.touch === 'function') window.touch();
        }
        return r;
      } catch (e) {
        if (snap) {
          try {
            d.meta = snap.meta;
            d.tables.gameplayers.rows = snap.rows;
            d.tables.squads.rows = snap.squads;
          } catch (e2) { }
        }
        throw e;
      }
    };
  }

  /* 体检：首发人数原实现读 p.role（该字段根本不存在）→ 永远误报「首发标记 0 人」 */
  function starterCount(d) {
    var rows = {};
    d.tables.gameplayers.rows.forEach(function (r) { rows[String(r[0])] = r; });
    var ids = [];
    try {
      JSON.parse(d.tables.squads.rows[0][1]).squad_data.player_list.forEach(function (e) {
        ids.push(String((e.gameplayer_id || {}).id));
      });
    } catch (e) { return { n: 0, tracked: false }; }
    var n = 0, tracked = false;
    ids.forEach(function (id) {
      var row = rows[id];
      if (!row) return;
      try {
        var p = JSON.parse(row[2]);
        if (p && p._iml_role && typeof p._iml_role === 'object') {
          tracked = true;
          if (String(p._iml_role.role) === 'starter') n++;
        }
      } catch (e) { }
    });
    return { n: n, tracked: tracked };
  }

  var auditPrev = window.mlAuditMaps;
  if (typeof auditPrev === 'function') {
    window.mlAuditMaps = function (d) {
      var r;
      try {
        r = auditPrev.call(this, d);
      } catch (e) {
        // 阵容表/球员表坏掉时，原始体检会直接抛错——这里降级成「一条问题」
        var msg = (e && e.message) || String(e);
        return {
          issues: [{ level: 'bad', text: '存档结构损坏，无法完成名册体检：' + msg }],
          team: String(((d || {}).summary || {}).team || ''),
          list: []
        };
      }
      if (!r || !Array.isArray(r.issues)) return r;
      // 「首发标记」这项在真实存档里没有可靠数据源（_iml_role 只标了一部分人，
      // squad_gameplan.formation 也不是 11 人名单），继续检查只会天天误报，直接去掉。
      r.issues = r.issues.filter(function (i) { return String(i.text || '').indexOf('首发标记') !== 0; });

      // 真实存档里常常有几个人不在两套名册映射里（老版本签入留下的）。
      // 一人一条太吵，合并成一条并提示修复入口。
      var missCpu = [], missInit = [], stale = [], rest = [];
      r.issues.forEach(function (i) {
        var t = String(i.text || '');
        var m = t.match(/^球员 #(\d+) 不在\s*(cpu|初始)\s*名册映射里/);
        if (m) { (m[2] === 'cpu' ? missCpu : missInit).push(m[1]); return; }
        var s2 = t.match(/^cpu 映射里的 #\d+ 已不在阵容中/);
        if (s2) { stale.push(t); return; }
        rest.push(i);
      });
      if (stale.length) {
        rest.push({ level: 'warn', text: 'cpu 名册里有 ' + stale.length + ' 条已不在阵容（历史卖出留下的，不影响签入）' });
      }
      if (missCpu.length) {
        rest.push({ level: 'warn', text: missCpu.length + ' 人不在 cpu 名册映射里（点「一键补齐映射」可修）' });
      }
      if (missInit.length) {
        rest.push({ level: 'warn', text: missInit.length + ' 人不在初始名册映射里（点「一键补齐映射」可修）' });
      }
      r.issues = rest;
      return r;
    };
  }

  /* 目录：年龄按存档日期算，不再写死 2026 */
  var catPrev = window.mlCatalog;
  if (typeof catPrev === 'function') {
    window.mlCatalog = function (d) {
      var c = catPrev.call(this, d);
      try {
        var docYear = Number(String((d.summary || {}).date || '').slice(0, 4));
        if (!docYear) docYear = new Date().getFullYear();
        (c && c.list || []).forEach(function (x) {
          var born = Number(String((x.rec || {}).born || '').slice(0, 4));
          if (born) x.age = docYear - born;
        });
      } catch (e) { }
      return c;
    };
  }


  /* ---------------- 8. 空输入守卫 ----------------
     页面里大量 btnXxx 用 Number(input.value) 取数：空输入会被当成 0，
     于是「没填」变成「写 0」——全队周薪清零 / 教练四项清零 / 预算清零都来自这里。 */
  function onCaptureClick(id, handler) {
    document.addEventListener('click', function (ev) {
      var t = ev.target;
      while (t && t !== document) {
        if (t.id === id) {
          try {
            if (handler(ev) === false) { ev.stopPropagation(); ev.preventDefault(); }
          } catch (e) { try { window.showErr('操作失败：' + (e.message || e)); } catch (e2) { } }
          return;
        }
        t = t.parentNode;
      }
    }, true);
  }

  function emptyVal(id) {
    var el = $(id);
    return !el || String(el.value == null ? '' : el.value).trim() === '';
  }

  /* 全队周薪：空输入直接拦下（原来会把全队周薪写成 0，自检还会通过） */
  onCaptureClick('btnWageAll', function () {
    if (emptyVal('inWageAll')) {
      toast('先填统一周薪（单位：千欧/周），空值会把全队周薪清零');
      return false;
    }
    return true;
  });

  /* 预算：空输入拦下（工资帽 / 现金本来就有 value!=="" 保护，预算反而没有） */
  onCaptureClick('btnBudget', function () {
    if (emptyVal('inBudget')) {
      toast('先填转会预算（单位：百万欧），空值会把预算清零');
      return false;
    }
    return true;
  });

  /* 教练四项：空字段用「当前值」补位，避免没填的那几项被写成 0 */
  onCaptureClick('btnCoachAll', function () {
    var d = d0();
    if (!d) return true;
    var cur = {};
    try { cur = window.getCoach(d).attributes || {}; } catch (e) { cur = {}; }
    var map = { inCoachCoaching: 'coaching', inCoachNeg: 'negotiation', inCoachYouth2: 'youth', inCoachMgmt: 'management' };
    Object.keys(map).forEach(function (id) {
      if (!emptyVal(id)) return;
      var el = $(id);
      if (el && cur[map[id]] != null) el.value = cur[map[id]];
    });
    return true;
  });

  /* 青训：教练青训留空时同样用当前值补位（原来会写 0） */
  onCaptureClick('btnYouth', function () {
    var d = d0();
    if (!d) return true;
    var el = $('inCoachYouth');
    if (el && emptyVal('inCoachYouth')) {
      try { el.value = window.getCoach(d).attributes.youth; } catch (e) { }
    }
    return true;
  });

  /* 全队合同 +2 季：原实现是「统一改成 S(当前+2)」，会把长约改短，这里改成真正的 +2 */
  onCaptureClick('btnContractPlus', function () {
    var d = d0();
    if (!d) { toast('先载入存档'); return false; }
    var add = 2, n = 0;
    var base = Number((d.summary || {}).season) || 1;
    window.eachSquadPlayer(d, function (p) {
      if (!p._iml_contract) return;
      var until = Number(p._iml_contract.until);
      p._iml_contract.until = (Number.isFinite(until) && until > 0 ? until : base) + add;
      n++;
    });
    if (!n) { toast('没有可续约的球员'); return false; }
    try { window.touch(); } catch (e) { }
    try { window.renderAll(); } catch (e) { }
    logHtml('合同：<b>' + n + '</b> 人各延长 ' + add + ' 季（按各自当前到期赛季 +' + add + '）');
    toast('已为 ' + n + ' 人各延长 ' + add + ' 季');
    return false;
  });

  /* CSV 应用：原来 total 写死成 ok，跳过多少行用户完全看不到 */
  onCaptureClick('btnCsvApply', function () {
    var d = d0();
    if (!d) { toast('先载入存档'); return false; }
    var r = window.applyCsv(d, ($('csvArea') || {}).value || '');
    try { window.touch(); } catch (e) { }
    try { window.renderAll(); } catch (e) { }
    var total = (r.ok || 0) + (r.fail || 0);
    var fails = r.fail ? ['号码对不上 ' + r.fail + ' 行'] : [];
    if (r.fail) {
      try { window.showErr('CSV 应用完成：成功 <b>' + r.ok + '</b> 行，跳过 <b>' + r.fail + '</b> 行（球衣号在阵容里找不到）'); } catch (e) { }
    }
    try { window.report({ ok: r.ok, total: total, fail: fails }, 'CSV 已应用 ' + r.ok + ' 行' + (r.fail ? '，跳过 ' + r.fail + ' 行' : '')); } catch (e) { }
    toast(r.fail ? ('已应用 ' + r.ok + ' 行，跳过 ' + r.fail + ' 行') : ('已应用 ' + r.ok + ' 行'));
    return false;
  });

  /* ---------------- 9. 页面内文本不再当 HTML ---------------- */
  function textOnly(v) { return String(v == null ? '' : v).replace(/[<>]/g, ''); }

  var youthListPrev = window.youthList;
  if (typeof youthListPrev === 'function') {
    window.youthList = function (d) {
      var list = youthListPrev.call(this, d) || [];
      return list.map(function (x) {
        return Object.assign({}, x, { name: textOnly(x.name), pos: textOnly(x.pos) });
      });
    };
  }

  /* 青训 / 球员数据缺失时不要让按钮直接抛未捕获异常 */
  var youthApplyPrev = window.youthApply;
  if (typeof youthApplyPrev === 'function') {
    window.youthApply = function (d, opt) {
      if (d && d.meta && d.meta.iml_youth_v1 == null) d.meta.iml_youth_v1 = '{}';
      return youthApplyPrev.call(this, d, opt);
    };
  }

  function d0() {
    var s = stateObj();
    return (s && s.doc) || null;
  }


  /* ---------------- 10. 教练 / 技能 / 位置：不静默丢数据 ----------------
     页面写入教练属性时不做上限钳制，缺 wallet 还会抛错；
     技能与第二位置的「读→过滤→写回」会把白名单外的旧数据删掉。 */
  var coachSafePrev = window.setCoachAttrsSafe;
  if (typeof coachSafePrev === 'function') {
    window.setCoachAttrsSafe = function (d, obj) {
      var clean = {};
      Object.keys(obj || {}).forEach(function (k) {
        var v = Number(obj[k]);
        if (Number.isFinite(v)) clean[k] = Math.max(0, Math.min(99, Math.round(v)));
      });
      return coachSafePrev.call(this, d, clean);
    };
  }
  if (typeof window.setCoachAttr === 'function') {
    window.setCoachAttr = function (d, key, val) {
      var o = {}; o[key] = val;
      return window.setCoachAttrsSafe(d, o);
    };
  }
  if (typeof window.setCoachAttrs === 'function') {
    window.setCoachAttrs = window.setCoachAttrsSafe;
  }

  if (typeof window.setCoachCash === 'function') {
    window.setCoachCash = function (d, eur) {
      var c = window.getCoach(d);
      c.wallet = c.wallet || { balance_eur: 0, ledger: [] };
      if (!Array.isArray(c.wallet.ledger)) c.wallet.ledger = [];
      var cur = Number(c.wallet.balance_eur) || 0;
      var v = Math.round(Number(eur));
      if (!Number.isFinite(v)) throw new Error('教练现金金额无效');
      if (v === cur) return;   // 金额没变就不要写一条 0 流水
      c.wallet.balance_eur = v;
      var date = String((d.summary || {}).date || '');
      c.wallet.ledger.push({
        id: '73ml-adjust:' + (date || 'x') + ':' + Date.now(),
        date: date || '1970-01-01',
        kind: 'adjust',
        amount_eur: v - cur,
        balance_eur: v
      });
      window.writeCoach(d, c);
    };
  }

  /* 技能：只对「新增」做白名单校验，写回时保留存档里原有的未知技能 */
  if (typeof window.writeSkills === 'function') {
    window.writeSkills = function (d, id, arr) {
      var row = window.gpRowOf(d, id);
      if (!row) throw new Error('找不到球员 ' + id);
      var p = JSON.parse(row[2]);
      var known;
      try { known = (typeof SKILL_IDS !== 'undefined' && Array.isArray(SKILL_IDS)) ? SKILL_IDS : []; } catch (e) { known = []; }
      var picked = [];
      (arr || []).forEach(function (s) {
        if (known.indexOf(s) >= 0 && picked.indexOf(s) < 0) picked.push(s);
      });
      var legacy = Array.isArray(p._skills) ? p._skills.filter(function (s) { return known.indexOf(s) < 0; }) : [];
      p._skills = picked.concat(legacy);
      row[2] = JSON.stringify(p);
      return picked;
    };
  }

  /* 第二位置：同样的「读时过滤、写回丢数据」问题 */
  if (typeof window.writePositions === 'function') {
    window.writePositions = function (d, id, arr) {
      var row = window.gpRowOf(d, id);
      if (!row) throw new Error('找不到球员 ' + id);
      var p = JSON.parse(row[2]);
      var picked = [];
      (arr || []).forEach(function (v) {
        var c = window.posCodeOf(v);
        if (c != null && picked.indexOf(c) < 0) picked.push(c);
      });
      var raw = Array.isArray(p.additional_position) ? p.additional_position : [];
      var legacy = raw.filter(function (v) { return window.posCodeOf(v) == null; });
      var room = Math.max(0, 3 - legacy.length);
      if (picked.length > room) picked = picked.slice(picked.length - room);   // 保留刚加的那个
      p.additional_position = picked.concat(legacy);
      row[2] = JSON.stringify(p);
      return picked;
    };
  }

  /* 重号修复：原来只看得到「能在球员表里找到行」的球员，
     缺行的队员号码不进 used，重新分配时还会撞上它们。这里按阵容槽位算。 */
  if (typeof window.fixDupNumbers === 'function') {
    window.fixDupNumbers = function (d) {
      var slots;
      try { slots = window.squadSlots(d); } catch (e) { slots = []; }
      var used = new Set();
      var seen = new Set();
      var dups = [];
      slots.forEach(function (s) {
        var n = Number(s.uniform_number);
        if (!Number.isFinite(n)) return;
        if (seen.has(n)) dups.push({ id: String((s.gameplayer_id || {}).id), num: n });
        else { seen.add(n); used.add(n); }
      });
      if (!dups.length) return { changed: 0, dups: 0 };
      var map = new Map();
      var free = 1;
      dups.forEach(function (x) {
        while (used.has(free)) free++;
        used.add(free);
        map.set(x.id, free);
        free++;
      });
      try { window.writeNumbers(d, map); } catch (e) { }
      return { changed: map.size, dups: dups.length };
    };
  }



  /* ---------------- 10.5 名字兜底 ----------------
     存档里的球员行经常没有 name 字段（只有 id/能力值），
     但 meta.iml_world*（还有 iml_world_lg_*）里有 card → 名字 的映射。
     按卡号把名字补回来，阵容就不会显示成空白。 */
  var NAME_INDEX = new WeakMap();
  function worldNameIndex(d) {
    if (NAME_INDEX.has(d)) return NAME_INDEX.get(d);
    var map = Object.create(null);
    Object.keys(d.meta || {}).forEach(function (k) {
      if (k.indexOf('iml_world') !== 0) return;
      var o;
      try { o = JSON.parse(d.meta[k]); } catch (e) { return; }
      var players = (o && o.players) || {};
      Object.keys(players).forEach(function (pid) {
        var rec = players[pid];
        if (!rec || typeof rec !== 'object') return;
        var nm = rec.name;
        if (typeof nm !== 'string' || !nm.trim()) return;
        var cn = /[\u4e00-\u9fa5]/.test(nm);
        var put = function (key) {
          var old = map[key];
          // 中文名优先：已经有中文就不再被英文覆盖
          if (!old || (cn && !/[\u4e00-\u9fa5]/.test(old))) map[key] = nm.trim();
        };
        if (rec.card != null) put(String(rec.card));
        put('p:' + pid);
      });
    });
    NAME_INDEX.set(d, map);
    return map;
  }
  window.__ml73WorldNames = worldNameIndex;

  /* ---------------- 11. 坏行容错 ----------------
     存档里只要有一行球员 JSON 坏掉，squadPlayers() 就会整体抛错，
     于是球员列表、体检、CSV、导出、签入体检全挂。这里改成跳过坏行。 */
  window.squadPlayers = function (d) {
    var list;
    try {
      list = JSON.parse(d.tables.squads.rows[0][1]).squad_data.player_list || [];
    } catch (e) { return []; }
    var byId = new Map();
    ((d.tables && d.tables.gameplayers && d.tables.gameplayers.rows) || []).forEach(function (r) {
      try { byId.set(r[0], JSON.parse(r[2]) || {}); } catch (e) { }
    });
    var out = [];
    list.forEach(function (e) {
      var id = (e.gameplayer_id || {}).id;
      var p = byId.get(id);
      if (!p) return;                       // 缺数据：跳过（原来是整页报错）
      var params = p.parameters || [];
      var saved = '';
      try { saved = typeof nameOf === 'function' ? nameOf(p) : ''; } catch (e2) { saved = ''; }
      if (!saved) {
        // 存档没名字：按卡号去世界库找
        try {
          var idx = worldNameIndex(d);
          saved = idx[String(id)] || idx['p:' + String(id)] || '';
          if (!saved && p && p.gameplayer_id) {
            saved = idx[String(p.gameplayer_id.card || '')] || '';
          }
        } catch (e3) { saved = ''; }
      }
      var note = '';
      try { note = typeof noteName === 'function' ? noteName(id) : ''; } catch (e2) { note = ''; }
      out.push({
        id: id,
        num: e.uniform_number,
        // 备注名优先：存档只有英文名（或没名字）时，自己填的中文名就是主名字
        name: (note && String(note).trim()) || saved,
        note: note,
        hasName: !!saved,
        ovr: p._overall,
        wage: p._iml_contract ? p._iml_contract.wage : null,
        until: p._iml_contract ? p._iml_contract.until : null,
        ca: p._iml_ca ? p._iml_ca.ca : null,
        pa: p._iml_ca ? p._iml_ca.pa : null,
        gk: (function () { try { return isGk(p); } catch (e2) { return false; } })(),
        age: params[46],
        height: params[47],
        weight: params[48]
      });
    });
    return out;
  };

  function hasSquadTable(d) {
    return !!(d && d.tables && d.tables.squads && d.tables.squads.rows && d.tables.squads.rows[0]);
  }

  ['mlAuditMaps', 'mlRepairMaps', 'mlSign', 'mlCatalog'].forEach(function (name) {
    var prev = window[name];
    if (typeof prev !== 'function') return;
    window[name] = function (d) {
      if (!hasSquadTable(d) && name !== 'mlCatalog') {
        if (name === 'mlAuditMaps') return { issues: [{ level: 'bad', text: '存档缺少阵容表，无法体检' }], team: '', list: [] };
        throw new Error('存档缺少阵容表（squads），无法操作');
      }
      return prev.apply(this, arguments);
    };
  });


  /* ---------------- 12. 青训 meta 坏掉时不要拖垮整页 ----------------
     "iml_youth_v1" 是 "null" 或半截 JSON 时，youthEntries/youthMatchMap 会直接抛错，
     health()、renderYouth()、导出都会被带崩。这里换成容错版本。 */
  function safeYouth(d) {
    try {
      var v = JSON.parse((d.meta && d.meta.iml_youth_v1) || '{}');
      return (v && typeof v === 'object') ? v : {};
    } catch (e) { return {}; }
  }

  window.youthEntries = function (d) {
    var y = safeYouth(d), out = [];
    Object.keys(y.seasons || {}).forEach(function (k) {
      var s = y.seasons[k];
      (s && s.drawn || []).forEach(function (e) { if (e && typeof e === 'object') out.push(e); });
    });
    return out;
  };

  window.youthList = function (d) {
    var y = safeYouth(d), out = [];
    Object.keys(y.seasons || {}).forEach(function (s) {
      var ss = y.seasons[s];
      (ss && ss.drawn || []).forEach(function (e) {
        out.push({
          season: s, card: e.card, name: textOnly(e.name || ''), pos: textOnly(e.position || ''),
          tier: e.tier, tierKey: e.tier_key, pa: e.pa, state: e.state
        });
      });
    });
    return out;
  };

  window.youthMatchMap = function (d) {
    var gp = new Map(), ser = new Map();
    (((d.tables || {}).gameplayers || {}).rows || []).forEach(function (r) {
      gp.set(String(r[0]), r);
      ser.set(String(r[1]), r);
    });
    return window.youthEntries(d).map(function (e) {
      var row = gp.get(String(e.card)) || ser.get(String(e.serial)) || gp.get(String(e.person)) || null;
      var how = '';
      if (row) {
        if (String(e.card) === String(row[0])) how = 'card';
        else if (String(e.serial) === String(row[1])) how = 'serial';
        else how = 'person';
      }
      return { entry: e, row: row, how: how };
    });
  };


  /* ---------------- 13. 阵容上限按球队真实容量 ----------------
     真实存档里 club.n 是 30/35/36，队伍可以有 27 人；
     但页面把上限写死 23，导致 24 人以上的存档连签入 / 生成青训都被拒绝。 */
  function squadCap(d) {
    var cap = 0;
    try {
      var w = window.getWorld(d);
      var c = w && w.clubs && w.clubs[String(d.summary && d.summary.team)];
      if (c && Number(c.n) > 0) cap = Number(c.n);
    } catch (e) { }
    if (!cap) cap = 30;
    return Math.max(23, Math.min(60, Math.round(cap)));
  }
  window.__73ML_SQUAD_CAP__ = squadCap;

  function squadLenOf(d) {
    try { return JSON.parse(d.tables.squads.rows[0][1]).squad_data.player_list.length; } catch (e) { return 0; }
  }

  var addSquadPrev = window.addToSquad;
  if (typeof addSquadPrev === 'function') {
    window.addToSquad = function (d, id, num) {
      var cap = squadCap(d);
      if (squadLenOf(d) >= cap) throw new Error('阵容已满 ' + cap + ' 人（本队上限），请先卖掉或移除球员再入队');
      return addSquadPrev.apply(this, arguments);
    };
  }

  var youthGenPrev = window.addYouthProspects;
  if (typeof youthGenPrev === 'function') {
    window.addYouthProspects = function (d, opt) {
      opt = opt || {};
      var room = squadCap(d) - squadLenOf(d);
      if (room <= 0) throw new Error('阵容已满 ' + squadCap(d) + ' 人，没有空位：请先卖掉或移除球员，再生成青训');
      var n = Math.min(5, Math.max(1, Number(opt.n) || 3));
      return youthGenPrev.call(this, d, Object.assign({}, opt, { n: Math.min(n, room) }));
    };
  }

  /* 签名后的「超编」提示也按真实上限算，不再固定 23 */
  var signCapPrev = window.mlSign;
  if (typeof signCapPrev === 'function') {
    window.mlSign = function (d, opt) {
      // 真实存档里 clubs[team].n 是「阵容容量」（30/35/36），不是人数；
      // 原实现签入时 +1、卖人时 -1，等于每笔转会都把球队容量改掉，这里签完还原。
      var caps = null;
      try { caps = snapshotCaps(d); } catch (e) { caps = null; }
      var r = signCapPrev.call(this, d, opt);
      try { if (caps) restoreCaps(d, caps); } catch (e) { }
      try {
        if (r && r.ok) {
          var cap = squadCap(d);
          r.squadCap = cap;
          r.overCap = squadLenOf(d) > cap;
        }
      } catch (e) { }
      return r;
    };
  }

  /* hook 里的旧提示文案「上限 23」同步成真实上限 */
  var raCapPrev = window.renderAll;
  window.renderAll = function () {
    var out = raCapPrev.apply(this, arguments);
    try {
      var d = d0();
      var box = $('squadCapMsg');
      if (d && box) {
        var n = squadLenOf(d), cap = squadCap(d), bench = Math.max(0, n - 11), over = n - cap;
        box.innerHTML = '阵容 <b>' + n + '</b> 人（首发 11 + 替补 <b>' + bench + '</b>）· 上限 ' + cap +
          (over > 0 ? ' · <span style="color:#ff7676">超编 ' + over + ' 人</span>'
                    : ' · <span style="color:#31e2a0">正常</span>');
      }
    } catch (e) { }
    return out;
  };


  /* 球队容量 n 的快照/还原：签入会把 n ±1，真实语义是容量，不该动 */
  function snapshotCaps(d) {
    var out = [];
    try {
      var W = worldAll(d);
      W.owners.forEach(function (w, key) {
        if (!w || !w.clubs) return;
        Object.keys(w.clubs).forEach(function (cid) {
          var c = w.clubs[cid];
          if (c && typeof c.n === 'number') out.push([key, cid, c.n]);
        });
      });
    } catch (e) { }
    return out;
  }

  function restoreCaps(d, snap) {
    var touched = {};
    var W = worldAll(d);
    snap.forEach(function (x) {
      var w = W.owners.get(x[0]);
      var c = w && w.clubs && w.clubs[x[1]];
      if (c && typeof c.n === 'number' && c.n !== x[2]) {
        c.n = x[2];
        touched[x[0]] = true;
      }
    });
    Object.keys(touched).forEach(function (k) {
      try { d.meta[k] = JSON.stringify(W.owners.get(k)); } catch (e) { }
    });
    try { W.dirty.clear(); } catch (e) { }
  }


  /* ---------------- 14. 超编裁剪：先确认，再按真实上限裁 ----------------
     原按钮「阵容超编就裁到 23 人」会直接从阵容末尾删人，一按就少十几人且无法撤销。 */
  function simpleConfirm(host, text, onOk) {
    var mask = document.createElement('div');
    mask.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
    var box = document.createElement('div');
    box.style.cssText = 'max-width:340px;width:100%;background:#131d2b;border:1px solid rgba(255,255,255,.1);border-radius:14px;padding:16px;color:#e8eef7;font-size:13.5px;line-height:1.6';
    box.innerHTML = '<div style="font-weight:700;margin-bottom:8px">确认操作</div><div id="ml73CfText"></div>' +
      '<div style="display:flex;gap:8px;margin-top:14px;justify-content:flex-end">' +
      '<button class="btn ghost" id="ml73CfNo" type="button">取消</button>' +
      '<button class="btn primary" id="ml73CfYes" type="button">确定</button></div>';
    mask.appendChild(box);
    host.appendChild(mask);
    box.querySelector('#ml73CfText').textContent = text;
    function close() { try { host.removeChild(mask); } catch (e) { } }
    box.querySelector('#ml73CfNo').addEventListener('click', close);
    box.querySelector('#ml73CfYes').addEventListener('click', function () { close(); try { onOk(); } catch (e) { toast('操作失败：' + (e.message || e)); } });
  }

  onCaptureClick('btnSquadTrim', function () {
    var d = d0();
    if (!d) { toast('先载入存档'); return false; }
    var cap = squadCap(d), ps;
    try { ps = JSON.parse(d.tables.squads.rows[0][1]).squad_data.player_list || []; } catch (e) { return false; }
    var extra = ps.length - cap;
    if (extra <= 0) { toast('阵容没有超编（当前 ' + ps.length + '/' + cap + '）'); return false; }

    var tail = ps.slice(ps.length - extra).map(function (e) { return '#' + e.uniform_number; }).join('、');
    simpleConfirm(document.body,
      '当前阵容 ' + ps.length + ' 人，本队上限 ' + cap + ' 人，超编 ' + extra + ' 人。\n' +
      '将移出阵容里靠后的：' + tail + '\n\n' +
      '（球员数据仍留在存档里，只是退出阵容；如需保留请先取消、手动调整顺序）',
      function () {
        var sd = JSON.parse(d.tables.squads.rows[0][1]);
        var cut = sd.squad_data.player_list.splice(sd.squad_data.player_list.length - extra, extra);
        d.tables.squads.rows[0][1] = JSON.stringify(sd);
        try { touch(); } catch (e) { }
        try { renderAll(); } catch (e) { }
        var m = $('genMsg');
        if (m) m.innerHTML = '已把阵容裁到 ' + cap + ' 人，移出：' + cut.map(function (e) { return '#' + e.uniform_number; }).join('、');
        toast('已裁到 ' + cap + ' 人');
      });
    return false;
  });

  /* 按钮文案按真实上限显示 */
  var raBtnPrev = window.renderAll;
  window.renderAll = function () {
    var out = raBtnPrev.apply(this, arguments);
    try {
      var d = d0(), btn = $('btnSquadTrim');
      if (d && btn) btn.textContent = '阵容超编就裁到上限（' + squadCap(d) + ' 人）';
    } catch (e) { }
    return out;
  };

  /* ---------------- 6. 在线更新 ---------------- */
  function appVersion() {
    try { if (typeof APP_VERSION !== 'undefined' && APP_VERSION) return String(APP_VERSION).replace(/^v/, ''); } catch (e) { }
    try {
      var api = window.__73ML__;
      if (api && api.version) return String(api.version).replace(/^v/, '');
    } catch (e) { }
    return VERSION;
  }

  function updateBanner(text, showBtn) {
    var b = $('updBanner');
    if (!b) return;
    var t = $('updText');
    if (t) t.innerHTML = text;
    var btn = $('btnUpd');
    if (btn) btn.style.display = showBtn ? '' : 'none';
    b.classList.remove('hidden');
  }

  function checkUpdate(silent) {
    // 原生层优先：checkApkUpdate 会先查 APK 新版本（下载 + 调系统安装），
    // 没有 APK 更新时自动回落到页面热更新。
    if (hasBridgeFn('checkApkUpdate')) {
      try {
        bridge().checkApkUpdate();
        if (!silent) toast('已开始检查更新');
        return;
      } catch (e) { }
    }
    if (hasBridgeFn('checkUpdate')) {
      try {
        bridge().checkUpdate();
        if (!silent) toast('已开始检查更新');
        return;
      } catch (e) { }
    }
    if (typeof fetch !== 'function') { if (!silent) toast('当前环境不支持在线检查'); return; }
    if (!silent) toast('正在检查更新…');
    fetch(CHANNEL + MANIFEST + '?t=' + Date.now(), { cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var remote = String((j && j.version) || '').replace(/^v/, '');
        var mine = appVersion();
        if (remote && remote !== mine) {
          updateBanner('发现新版本 <b>v' + remote.replace(/[^\d.]/g, '') + '</b>' +
            (j.notes ? ' · ' + String(j.notes).slice(0, 120) : '') +
            '（本机 v' + mine + '）', true);
          if (!silent) toast('有新版本 v' + remote);
        } else {
          if (!silent) toast('已是最新版本 v' + mine);
        }
        try { localStorage.setItem(UPDATE_KEY, String(Date.now())); } catch (e) { }
      })
      .catch(function (e) {
        if (!silent) toast('检查失败：' + ((e && e.message) || '网络不可用'));
      });
  }
  window.checkUpdate = checkUpdate;

  function doUpdate() {
    if (hasBridgeFn('checkApkUpdate')) {
      try { bridge().checkApkUpdate(); return; } catch (e) { }
    }
    if (hasBridgeFn('applyUpdate')) {
      try { bridge().applyUpdate(); return; } catch (e) { }
    }
    if (hasBridgeFn('downloadUpdate')) {
      try { bridge().downloadUpdate(); return; } catch (e) { }
    }
    // 没有原生接口时，把发布页地址交给用户（WebView 里直接跳转会把应用界面弄丢）
    var url = CHANNEL;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url);
        toast('更新包地址已复制，可在浏览器打开');
      } else {
        toast('更新地址：' + url);
      }
    } catch (e) { toast('更新地址：' + url); }
    logHtml('更新地址：<b>' + url + '</b>（用系统浏览器打开即可下载最新版）');
  }
  window.doUpdate = doUpdate;


  function currentSource() {
    try {
      var v = localStorage.getItem('73ml.updSrc');
      if (v) return v;
    } catch (e) { }
    return 'https://github.com/Rylove666/73football-/releases/latest';
  }

  function copyText(text) {
    if (!text) return;
    if (hasBridgeFn('copyText')) {
      try { bridge().copyText(text); return; } catch (e) { }
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        toast('已复制更新源');
        return;
      }
    } catch (e) { }
    toast('复制失败，请手动选中：' + text);
  }

  function setSrcLine(text) {
    var el = $('updSrcLine');
    if (el) el.textContent = '更新源：' + text + '　（长按复制）';
  }

  function bindLongPress(el, getText) {
    if (!el || el.__ml73lp) return;
    el.__ml73lp = true;
    var timer = null;
    var start = function () {
      clearTimeout(timer);
      timer = setTimeout(function () { copyText(getText()); }, 550);
    };
    var cancel = function () { clearTimeout(timer); };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchend', cancel);
    el.addEventListener('touchmove', cancel);
    el.addEventListener('touchcancel', cancel);
    el.addEventListener('mousedown', start);
    el.addEventListener('mouseup', cancel);
    el.addEventListener('mouseleave', cancel);
  }


  /* ---------------- 15. 启动后自动检查更新 ----------------
     有新版会直接弹框；没有就完全不打扰。6 小时内只自动查一次。 */
  function autoCheck() {
    var fn = hasBridgeFn('checkApkUpdateSilent') ? 'checkApkUpdateSilent'
           : (hasBridgeFn('checkApkUpdate') ? 'checkApkUpdate' : null);
    if (!fn) return;
    var last = 0;
    try { last = Number(localStorage.getItem('73ml.autocheck') || 0); } catch (e) { }
    if (Date.now() - last < 6 * 3600 * 1000) return;
    try { localStorage.setItem('73ml.autocheck', String(Date.now())); } catch (e) { }
    try { bridge()[fn](); } catch (e) { }
  }
  setTimeout(autoCheck, 2500);

  /* ---------------- 7. 界面：顶栏版本 + 检查更新 ---------------- */
  function buildUI() {
    var bar = document.querySelector('.topbar-in');
    if (!bar) return;
    if (!$('btnCheckUpd')) {
      var btn = document.createElement('button');
      btn.className = 'btn small ghost';
      btn.id = 'btnCheckUpd';
      btn.type = 'button';
      btn.textContent = '检查更新';
      btn.addEventListener('click', function () { checkUpdate(false); });
      var anchor = $('btnReload');
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(btn, anchor);
      else bar.appendChild(btn);
    }
    if (!$('btnUpdJump')) {
      var jump = document.createElement('button');
      jump.className = 'btn small ghost';
      jump.id = 'btnUpdJump';
      jump.type = 'button';
      jump.textContent = '更新设置';
      jump.addEventListener('click', function () {
        var c = $('ml73UpdCard');
        if (c) { try { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { c.scrollIntoView(); } }
        else toast('先装 15.9 以上版本才有更新设置卡片');
      });
      var anchor2 = $('btnReload');
      if (anchor2 && anchor2.parentNode) anchor2.parentNode.insertBefore(jump, anchor2);
      else bar.appendChild(jump);
    }
    if (!$('verTag')) {
      var tag = document.createElement('span');
      tag.className = 'ver';
      tag.id = 'verTag';
      tag.textContent = 'v' + VERSION + ' · 未载入';
      bar.appendChild(tag);
    }
    if (!$('updBanner')) {
      var host = document.querySelector('main') || document.body;
      if (host) {
        var b = document.createElement('div');
        b.id = 'updBanner';
        b.className = 'card hidden';
        b.style.cssText = 'margin:0 0 14px;border-color:rgba(0,217,126,.45);background:rgba(0,217,126,.08)';
        b.innerHTML = '<div class="card-h"><h3 style="font-size:14px">🚀 在线更新</h3>' +
          '<span class="tip" id="updText"></span></div>' +
          '<div class="row-actions" style="margin-top:8px">' +
          '<button class="btn primary" id="btnUpd" type="button">立即更新</button>' +
          '<button class="btn" id="btnUpdTest" type="button">测线路</button>' +
          '<button class="btn ghost" id="btnUpdLater" type="button">稍后</button></div>';
        host.insertBefore(b, host.firstChild);
        $('btnUpd').addEventListener('click', function () { doUpdate(); });
        $('btnUpdTest').addEventListener('click', function () {
          if (hasBridgeFn('testUpdateLines')) { bridge().testUpdateLines(); }
          else toast('这个版本不支持测线路');
        });
        $('btnUpdLater').addEventListener('click', function () { b.classList.add('hidden'); });
      }
    }
  }


  /* ---------------- 16. 更新设置卡片（明示在界面上） ---------------- */
  function buildUpdateCard() {
    if ($('ml73UpdCard')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var card = document.createElement('section');
    card.className = 'card';
    card.id = 'ml73UpdCard';
    card.innerHTML =
      '<div class="card-h"><h3>🔄 更新设置</h3><span class="tip" id="updVerTip">—</span></div>' +
      '<div class="note">右上角「检查更新」= <b>APK 更新</b>（GitHub Releases）；右下角悬浮按钮 = <b>网页更新</b>（拉线上页面比对内容）。</div>' +
      '<div class="field"><label>更新源 <span class="unit">GitHub 用户名/仓库名，或 update.json 地址</span></label>' +
      '<input id="updSrc" placeholder="例如 Rylove666/73football-"></div>' +
      '<div class="row-actions">' +
      '<button class="btn primary" id="btnUpdSave" type="button">保存</button>' +
      '<button class="btn" id="btnUpdCheck" type="button">检查 APK 更新</button>' +
      '<button class="btn" id="btnUpdTest2" type="button">测线路</button>' +
      '<button class="btn ghost" id="btnUpdReset" type="button">恢复默认源</button>' +
      '</div>' +
      '<div class="note" id="updSrcLine">当前更新源：—</div>' +
      '<div class="note" id="updLast">上次检查：—</div>' +
      '<div class="note" style="margin-top:8px">空闲时自动下载</div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73QuietOn" type="button">开启</button>' +
      '<button class="btn" id="ml73QuietOff" type="button">关闭</button>' +
      '<button class="btn ghost" id="ml73QuietClear" type="button">清掉已下载</button></div>' +
      '<div class="note" id="ml73QuietState">—</div>';
    host.insertBefore(card, host.firstChild);   // 放在最上面，第一屏可见

    try { $('updSrc').value = localStorage.getItem('73ml.updSrc') || ''; } catch (e) { }
    try { if ($('updProxy')) $('updProxy').value = localStorage.getItem('73ml.proxy') || ''; } catch (e) { }
    setSrcLine(currentSource());
    bindLongPress($('updSrcLine'), currentSource);

    // 当前版本
    if (hasBridgeFn('getAppInfo')) {
      try { $('updVerTip').textContent = bridge().getAppInfo(); } catch (e) { }
    }
    if (!$('updVerTip').textContent || $('updVerTip').textContent === '—') {
      $('updVerTip').textContent = '页面 v' + VERSION;
    }

    $('btnUpdSave').addEventListener('click', function () {
      var url = String($('updSrc').value || '').trim();
      var pxy = $('updProxy') ? String($('updProxy').value || '').trim() : '';
      var isRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url);
      if (url && !isRepo && !/^https?:\/\//i.test(url)) { toast('填「用户名/仓库名」或 http(s) 完整地址'); return; }
      if (pxy && !/^(https?:\/\/|socks5?:\/\/)?[^:\/\s]+:\d{1,5}$/i.test(pxy)) { toast('代理格式：host:port 或 socks5://host:port'); return; }
      try { localStorage.setItem('73ml.updSrc', url); } catch (e) { }
      try { localStorage.setItem('73ml.proxy', pxy); } catch (e) { }
      if (hasBridgeFn('setApkManifest')) { try { bridge().setApkManifest(url); } catch (e) { } }
      if (hasBridgeFn('setProxy')) { try { bridge().setProxy(pxy, pxy.indexOf('socks') === 0 ? 'socks' : 'http'); } catch (e) { } }
      setSrcLine(url || currentSource());
      toast('已保存');
    });

    $('btnUpdReset').addEventListener('click', function () {
      try { localStorage.removeItem('73ml.updSrc'); } catch (e) { }
      $('updSrc').value = '';
      if (hasBridgeFn('setApkManifest')) { try { bridge().setApkManifest(''); } catch (e) { } }
      setSrcLine(currentSource());
      toast('已恢复默认更新源（GitHub）');
    });

    function quietOn() { try { return localStorage.getItem('73ml.quiet') !== '0'; } catch (e) { return true; } }
    function markQuiet(on) {
      $('ml73QuietOn').classList.toggle('primary', on);
      $('ml73QuietOff').classList.toggle('primary', !on);
    }
    function refreshQuiet() {
      var v = 0;
      try { v = hasBridgeFn('downloadedVersion') ? Number(bridge().downloadedVersion() || 0) : 0; } catch (e) { }
      $('ml73QuietState').textContent = v > 0
        ? '已在后台下好 v' + v + '，可直接安装'
        : (quietOn() ? '空闲 90 秒后自动检查并下载（6 小时最多一次）' : '已关闭空闲自动下载');
      markQuiet(quietOn());
    }
    refreshQuiet();
    $('ml73QuietOn').addEventListener('click', function () {
      try { localStorage.setItem('73ml.quiet', '1'); } catch (e) { }
      refreshQuiet(); toast('已开启空闲自动下载');
    });
    $('ml73QuietOff').addEventListener('click', function () {
      try { localStorage.setItem('73ml.quiet', '0'); } catch (e) { }
      refreshQuiet(); toast('已关闭空闲自动下载');
    });
    $('ml73QuietClear').addEventListener('click', function () {
      if (hasBridgeFn('clearDownloaded')) { try { bridge().clearDownloaded(); } catch (e) { } }
      refreshQuiet(); toast('已清掉下载的安装包');
    });
    $('btnUpdCheck').addEventListener('click', function () {
      if (hasBridgeFn('checkApkUpdate')) { toast('正在检查 APK 更新…'); }
      doUpdate();
      // 把原生端的结果回显出来，避免“点了没反应”
      var n = 0;
      var timer = setInterval(function () {
        n++;
        var txt = '';
        try { txt = hasBridgeFn('lastCheck') ? String(bridge().lastCheck() || '') : ''; } catch (e) { }
        if (txt) $('updLast').textContent = '上次检查：' + txt;
        if (n > 15) clearInterval(timer);
      }, 800);
    });
    $('btnUpdTest2').addEventListener('click', function () {
      if (hasBridgeFn('testUpdateLines')) bridge().testUpdateLines();
      else toast('这个版本不支持测线路');
    });
  }

  function boot() {
    try { buildUI(); } catch (e) { }
    try { buildUpdateCard(); } catch (e) { }
    // 上次设置过自定义更新源 → 交给原生层
    try {
      var src = localStorage.getItem('73ml.updSrc');
      if (src && hasBridgeFn('setApkManifest')) bridge().setApkManifest(src);
    } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  /* 对外 API 同步到修复后的实现（测试台 / 壳层调试时不会拿到旧函数） */
  try {
    var api = window.__73ML__;
    if (api) {
      api.mlSign = window.mlSign;
      api.mlCatalog = function () { return window.mlCatalog(window.__73ML__.state.doc); };
      api.mlAuditMaps = window.mlAuditMaps;
      api.renderAll = window.renderAll;
      api.build = api.version;
      api.version = VERSION;
    }
  } catch (e) { }

  window.__ML73_V141_INFO__ = { version: VERSION, channel: CHANNEL };
})();

/* ================= 17.x：液态玻璃 UI / 壁纸 / 第二页社区 / 订阅 / 空闲更新 ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function br() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function has(fn) { var b = br(); return !!(b && typeof b[fn] === 'function'); }
  var hasBridgeFn = has;   // 兼容旧写法
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2200);
  }


  /* ---------- 0. 崩溃自愈：上次没正常启动就关掉特效 ---------- */
  var SESSION = '73ml.session';
  function crashGuard() {
    var safe = false;
    try {
      if (localStorage.getItem(SESSION) === 'boot') {
        // 上次启动到一半就没了（闪退/被系统杀掉），这次降级
        safe = true;
        localStorage.setItem('73ml.safe', '1');
      }
      localStorage.setItem(SESSION, 'boot');
    } catch (e) { }
    setTimeout(function () {
      try { localStorage.setItem(SESSION, 'ok'); } catch (e) { }
    }, 5000);
    return safe;
  }
  function safeMode() {
    try { return localStorage.getItem('73ml.safe') === '1'; } catch (e) { return false; }
  }
  function setSafeMode(on) {
    try { localStorage.setItem('73ml.safe', on ? '1' : '0'); } catch (e) { }
    if (on) {
      document.body.classList.remove('ml73-liquid', 'ml73-anim');
      var au = document.getElementById('ml73Aurora');
      if (au) au.style.display = 'none';
    } else {
      document.body.classList.add('ml73-liquid');
      if (animOn()) document.body.classList.add('ml73-anim');
      var au2 = document.getElementById('ml73Aurora');
      if (au2) au2.style.display = '';
    }
  }

  /* ---------- 1. 液态玻璃样式（v2：折射边缘 + 高光 + 颗粒） ---------- */
  var NOISE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n">' +
    '<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" stitchTiles="stitch"/>' +
    '<feColorMatrix type="saturate" values="0"/></filter>' +
    '<rect width="160" height="160" filter="url(#n)" opacity="0.42"/></svg>');

  function injectGlass() {
    if ($('ml73Glass')) return;
    var st = document.createElement('style');
    st.id = 'ml73Glass';
    st.textContent = [
      ':root{--g-hi:rgba(255,255,255,.55);--g-line:rgba(255,255,255,.28);',
      '  --g-blur:26px;--g-bg:rgba(255,255,255,.14);--g-bg2:rgba(255,255,255,.04);',
      '  --g-sat:210%;--g-bri:1.06;--g-edge:1.2px;--g-noise:.05;',
      '  --g-shadow:0 24px 60px -18px rgba(0,0,0,.62),0 4px 12px rgba(0,0,0,.28)}',
      'body.ml73-liquid{background:var(--ml73-wall,radial-gradient(120% 90% at 20% 0%,#243a6b 0%,#0b1226 55%,#05070f 100%));',
      '  background-size:cover;background-attachment:fixed;background-position:center;color:#eaf1fa}',
      'body.ml73-liquid::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;',
      '  background-image:url("' + NOISE + '");opacity:var(--g-noise);mix-blend-mode:overlay}',
      /* 卡片：多层折射 */
      'body.ml73-liquid .card,body.ml73-liquid .panel,body.ml73-liquid .modal,body.ml73-liquid .sheet{',
      '  position:relative;isolation:isolate;overflow:hidden;border-radius:26px;border:0;contain:paint;',
      '  background:linear-gradient(148deg,var(--g-bg),var(--g-bg2) 46%,var(--g-bg));',
      '  -webkit-backdrop-filter:blur(var(--g-blur)) saturate(var(--g-sat)) brightness(var(--g-bri));',
      '  backdrop-filter:blur(var(--g-blur)) saturate(var(--g-sat)) brightness(var(--g-bri));',
      '  box-shadow:var(--g-shadow),inset 0 1px 1px rgba(255,255,255,.62),',
      '    inset 0 -1px 2px rgba(0,0,0,.30),inset 0 0 40px rgba(255,255,255,.05)}',
      /* 折射描边 */
      'body.ml73-liquid .card::before,body.ml73-liquid .panel::before,body.ml73-liquid .modal::before{',
      '  content:"";position:absolute;inset:0;border-radius:inherit;padding:var(--g-edge);pointer-events:none;z-index:2;',
      '  background:linear-gradient(152deg,rgba(255,255,255,.95),rgba(255,255,255,.16) 24%,rgba(120,205,255,.55) 48%,',
      '    rgba(190,130,255,.42) 66%,rgba(255,255,255,.22) 84%,rgba(255,255,255,.75));',
      '  -webkit-mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);',
      '  -webkit-mask-composite:xor;mask:linear-gradient(#000 0 0) content-box,linear-gradient(#000 0 0);mask-composite:exclude}',
      /* 跟随指针的流光 */
      'body.ml73-liquid .card::after,body.ml73-liquid .panel::after{',
      '  content:"";position:absolute;inset:-40%;border-radius:inherit;pointer-events:none;z-index:1;',
      '  background:radial-gradient(220px 160px at var(--mx,18%) var(--my,-10%),rgba(255,255,255,.34),rgba(255,255,255,.06) 42%,transparent 68%);',
      '  mix-blend-mode:screen;opacity:.9;transition:opacity .3s}',
      /* 按钮：玻璃胶囊 */
      'body.ml73-liquid .btn{position:relative;overflow:hidden;border-radius:16px;border:1px solid rgba(255,255,255,.24);',
      '  background:linear-gradient(160deg,rgba(255,255,255,.26),rgba(255,255,255,.07));',
      '  box-shadow:inset 0 1px 1px rgba(255,255,255,.6),0 6px 18px -8px rgba(0,0,0,.6);',
      '  transition:transform .16s cubic-bezier(.2,.9,.3,1.4),box-shadow .2s}',
      'body.ml73-liquid .btn:active{transform:scale(.965);box-shadow:inset 0 2px 8px rgba(0,0,0,.35)}',
      'body.ml73-liquid .btn.primary{background:linear-gradient(160deg,rgba(0,225,140,.65),rgba(0,160,120,.38));',
      '  border-color:rgba(0,255,170,.55);box-shadow:inset 0 1px 1px rgba(255,255,255,.7),0 8px 26px -6px rgba(0,220,140,.55)}',
      'body.ml73-liquid input,body.ml73-liquid select,body.ml73-liquid textarea{border-radius:14px;border:1px solid rgba(255,255,255,.22);',
      '  background:rgba(255,255,255,.10);box-shadow:inset 0 1px 2px rgba(0,0,0,.25),inset 0 -1px 0 rgba(255,255,255,.16);color:inherit}',
      /* 底部标签栏也玻璃化 */
      '.ml73-tabs{position:fixed;left:0;right:0;bottom:0;z-index:60;display:flex;gap:8px;padding:10px 14px calc(10px + env(safe-area-inset-bottom));',
      '  background:linear-gradient(0deg,rgba(8,12,24,.92),rgba(8,12,24,.62));border-top:1px solid rgba(255,255,255,.18)}',
      '.ml73-tabs button{flex:1;padding:10px 0;border-radius:16px;border:1px solid rgba(255,255,255,.2);background:rgba(255,255,255,.08);color:#cfd8e3;font-size:14px}',
      '.ml73-tabs button.on{background:linear-gradient(160deg,rgba(0,225,140,.6),rgba(0,150,110,.35));color:#fff;border-color:rgba(0,255,170,.55)}',
      'body.ml73-liquid main{padding-bottom:92px}',
      '.ml-page{position:fixed;inset:0;z-index:50;overflow:auto;padding:14px 14px 96px;',
      '  background:var(--ml73-wall,radial-gradient(120% 90% at 20% 0%,#243a6b,#05070f));background-size:cover}',
      '.ml73-toast{position:fixed;left:50%;bottom:100px;transform:translate(-50%,14px);opacity:0;transition:.24s;z-index:99;',
      '  background:rgba(18,24,40,.86);',
      '  border:1px solid rgba(255,255,255,.24);color:#eef4fb;padding:11px 18px;border-radius:16px;max-width:80vw;font-size:13px;',
      '  box-shadow:0 12px 30px -10px rgba(0,0,0,.7),inset 0 1px 0 rgba(255,255,255,.4)}',
      '.ml73-toast.on{opacity:1;transform:translate(-50%,0)}',
      '.ml73-item{padding:13px 15px;border-radius:18px;margin-bottom:10px;position:relative;overflow:hidden;',
      '  background:linear-gradient(150deg,rgba(255,255,255,.16),rgba(255,255,255,.04));border:1px solid rgba(255,255,255,.18);',
      '  box-shadow:inset 0 1px 0 rgba(255,255,255,.5)}',
      '.ml73-item h4{margin:0 0 6px;font-size:15px}', '.ml73-item p{margin:0;font-size:12px;color:#9fb0c6;line-height:1.5;white-space:pre-wrap}',
      '.ml73-node{display:block;width:100%;text-align:left;margin:6px 0;padding:11px 13px;border-radius:14px;',
      '  background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.2);color:#dfe8f3;font-size:13px;',
      '  box-shadow:inset 0 1px 0 rgba(255,255,255,.35)}',
      'body.ml73-blocked main,body.ml73-blocked .ml-page{pointer-events:none;opacity:.4;filter:grayscale(.5)}',
      'body.ml73-blocked main .card{pointer-events:none}',
      '.ml73-wallrow{display:flex;gap:10px;flex-wrap:wrap}',
      '.ml73-wallrow button{width:56px;height:56px;border-radius:16px;border:1px solid rgba(255,255,255,.3);',
      '  box-shadow:inset 0 1px 1px rgba(255,255,255,.5),0 6px 14px -6px rgba(0,0,0,.6)}',
      /* 强度档位 */
      /* 轻：几乎透明，薄边，浅投影 */
      'body.ml73-g1{--g-blur:6px;--g-bg:rgba(255,255,255,.06);--g-bg2:rgba(255,255,255,.015);',
      '  --g-sat:150%;--g-bri:1.0;--g-edge:.8px;--g-noise:.02;',
      '  --g-shadow:0 8px 22px -12px rgba(0,0,0,.45)}',
      /* 中：默认磨砂 */
      'body.ml73-g2{--g-blur:16px;--g-bg:rgba(255,255,255,.14);--g-bg2:rgba(255,255,255,.04);',
      '  --g-sat:210%;--g-bri:1.06;--g-edge:1.2px;--g-noise:.05;',
      '  --g-shadow:0 24px 60px -18px rgba(0,0,0,.62),0 4px 12px rgba(0,0,0,.28)}',
      /* 强：厚玻璃，重折射，深投影 */
      'body.ml73-g3{--g-blur:24px;--g-bg:rgba(255,255,255,.26);--g-bg2:rgba(255,255,255,.10);',
      '  --g-sat:280%;--g-bri:1.14;--g-edge:2.2px;--g-noise:.10;',
      '  --g-shadow:0 36px 90px -14px rgba(0,0,0,.82),0 8px 20px rgba(0,0,0,.4)}'
    ].join('\n');
    document.head.appendChild(st);
    var lvl = '2';
    try { lvl = localStorage.getItem('73ml.glass') || '2'; } catch (e) { }
    if (['1', '2', '3'].indexOf(lvl) < 0) lvl = '2';
    if (!safeMode()) document.body.classList.add('ml73-liquid');
    document.body.classList.add('ml73-g' + lvl);
    try {
      var w = localStorage.getItem('73ml.wall');
      if (w) document.body.style.setProperty('--ml73-wall', w.indexOf('url(') === 0 ? w : 'url(' + w + ')');
    } catch (e) { }
    // 指针流光
    document.addEventListener('pointermove', function (e) {
      var c = e.target && e.target.closest ? e.target.closest('.card,.panel') : null;
      if (!c) return;
      var r = c.getBoundingClientRect();
      c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
    }, { passive: true });
  }

  /* ---------- 2. 壁纸 ---------- */
  var PRESETS = [
    'radial-gradient(120% 90% at 18% 0%,#2b4a86 0%,#0d1730 48%,#05070f 100%)',
    'linear-gradient(155deg,#4a2a6b 0%,#1a1030 45%,#07050d 100%)',
    'linear-gradient(155deg,#0f4a4a 0%,#061c1c 50%,#020808 100%)',
    'linear-gradient(155deg,#6b2a2a 0%,#260b0b 48%,#050202 100%)'
  ];
  function applyWall(css) {
    document.body.style.setProperty('--ml73-wall', css);
    try { localStorage.setItem('73ml.wall', css); } catch (e) { }
  }
  function pickWall(file) {
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) { toast('图片太大（>12MB），换一张小点的'); return; }
    var img = new Image();
    var fr = new FileReader();
    fr.onerror = function () { toast('读不了这个文件，换 JPG/PNG 试试'); };
    fr.onload = function () {
      img.onerror = function () { toast('这张图解不了（可能是 HEIC），请先转成 JPG'); };
      img.onload = function () {
        try {
          var max = 1440, sc = Math.min(1, max / Math.max(img.width, img.height));
          var c = document.createElement('canvas');
          c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          applyWall('url(' + c.toDataURL('image/jpeg', 0.82) + ')');
          toast('壁纸已设置');
        } catch (e) { toast('处理失败：' + e.message); }
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  }

  /* ---------- 3. 外观卡片 ---------- */
  function buildLook() {
    if ($('ml73Look')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var c = document.createElement('section');
    c.className = 'card'; c.id = 'ml73Look';
    c.innerHTML = '<div class="card-h"><h3>🎨 外观</h3><span class="tip">液态玻璃</span></div>' +
      '<div class="note">选一张壁纸，卡片会自动做毛玻璃效果。</div>' +
      '<div class="note" style="margin-top:10px">液态强度</div>' +
      '<div class="row-actions"><button class="btn" data-g="1" type="button">轻</button>' +
      '<button class="btn primary" data-g="2" type="button">中</button>' +
      '<button class="btn" data-g="3" type="button">强</button></div>' +
      '<div class="note" style="margin-top:10px">安全模式（关闭全部特效，闪退时用）</div>' +
      '<div class="row-actions"><button class="btn" id="ml73SafeOn" type="button">开启</button>' +
      '<button class="btn primary" id="ml73SafeOff" type="button">关闭</button></div>' +
      '<div class="note" style="margin-top:10px">动效</div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73AnimOn" type="button">开启</button>' +
      '<button class="btn" id="ml73AnimOff" type="button">关闭</button></div>' +
      '<div class="ml73-wallrow" id="ml73WallRow"></div>' +
      '<div class="row-actions" style="margin-top:10px">' +
      '<button class="btn" id="ml73WallPick" type="button">选择图片</button>' +
      '<input id="ml73WallFile" type="file" accept="image/*" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;clip:rect(0 0 0 0)">' +
      '<button class="btn ghost" id="ml73WallReset" type="button">恢复默认</button></div>';
    host.appendChild(c);
    var row = $('ml73WallRow');
    PRESETS.forEach(function (g, i) {
      var b = document.createElement('button');
      b.style.background = g; b.title = '预设 ' + (i + 1);
      b.addEventListener('click', function () { applyWall(g); toast('已切换预设壁纸'); });
      row.appendChild(b);
    });
    $('ml73WallPick').addEventListener('click', function () {
      var inp = $('ml73WallFile');
      if (!inp) return;
      try { inp.click(); } catch (e) { }
      setTimeout(function () {
        if (!inp.files || !inp.files.length) { /* 用户可能还在选，不打扰 */ }
      }, 1500);
    });
    $('ml73WallFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) pickWall(f);
    });
    $('ml73WallReset').addEventListener('click', function () { applyWall(PRESETS[0]); toast('已恢复默认壁纸'); });
    function markAnim(on) {
      $('ml73AnimOn').classList.toggle('primary', on);
      $('ml73AnimOff').classList.toggle('primary', !on);
    }
    function markSafe(on) {
      $('ml73SafeOn').classList.toggle('primary', on);
      $('ml73SafeOff').classList.toggle('primary', !on);
    }
    markSafe(safeMode());
    $('ml73SafeOn').addEventListener('click', function () { setSafeMode(true); markSafe(true); toast('已进入安全模式'); });
    $('ml73SafeOff').addEventListener('click', function () { setSafeMode(false); markSafe(false); toast('特效已恢复'); });
    markAnim(animOn());
    $('ml73AnimOn').addEventListener('click', function () { setAnim(true); markAnim(true); toast('动效已开启'); });
    $('ml73AnimOff').addEventListener('click', function () { setAnim(false); markAnim(false); toast('动效已关闭（省电）'); });
    var gbtns = [].slice.call(c.querySelectorAll('[data-g]'));
    function markG(g) {
      gbtns.forEach(function (x) {
        var on = x.getAttribute('data-g') === g;
        x.classList.toggle('primary', on);
      });
    }
    var curG = '2';
    try { curG = localStorage.getItem('73ml.glass') || '2'; } catch (e) { }
    markG(curG);
    gbtns.forEach(function (b) {
      b.addEventListener('click', function () {
        var g = b.getAttribute('data-g');
        document.body.classList.remove('ml73-g1', 'ml73-g2', 'ml73-g3');
        document.body.classList.add('ml73-g' + g);
        try { localStorage.setItem('73ml.glass', g); } catch (e) { }
        markG(g);
        toast('液态强度：' + b.textContent);
      });
    });
  }

  /* ---------- 4. 订阅解析（挂在更新设置卡片里） ---------- */
  function buildSubUI() {
    if (window.__ML73_LITE) return;   // V22 已移除
    var card = $('ml73UpdCard');
    if (!card || $('ml73Sub')) return;
    var box = document.createElement('div');
    box.id = 'ml73Sub';
    box.innerHTML = '<div class="field"><label>代理订阅 <span class="unit">粘订阅链接，自动挑出 http/socks5 节点</span></label>' +
      '<input id="ml73SubUrl" placeholder="https://你的机场/api/v1/client/subscribe?token=..."></div>' +
      '<div class="row-actions"><button class="btn" id="ml73SubGo" type="button">解析订阅</button></div>' +
      '<div id="ml73SubList"></div>';
    card.appendChild(box);
    $('ml73SubGo').addEventListener('click', function () {
      var url = String($('ml73SubUrl').value || '').trim();
      if (!/^https?:\/\//i.test(url)) { toast('请填订阅链接（http/https）'); return; }
      if (!has('parseSubscription')) { toast('当前版本不支持订阅解析'); return; }
      toast('正在拉取订阅…');
      $('ml73SubList').innerHTML = '<div class="note">解析中…</div>';
      setTimeout(function () {
        var txt = '';
        try { txt = br().parseSubscription(url); } catch (e) { txt = ''; }
        var arr = [];
        try { arr = JSON.parse(txt || '[]'); } catch (e) { arr = []; }
        if (!arr.length) { $('ml73SubList').innerHTML = '<div class="note">没有解析到节点</div>'; return; }
        if (arr[0] && arr[0].error) { $('ml73SubList').innerHTML = '<div class="note">' + arr[0].error + '</div>'; return; }
        var html = '<div class="note">共 ' + arr.length + ' 个可用节点，点一个填进上面的代理框：</div>';
        $('ml73SubList').innerHTML = html;
        arr.forEach(function (n) {
          var b = document.createElement('button');
          b.className = 'ml73-node';
          b.textContent = (n.name || n.addr) + '  ·  ' + n.addr;
          b.addEventListener('click', function () {
            var px = $('updProxy');
            if (px) px.value = n.addr;
            if (has('setProxy')) { try { br().setProxy(n.addr, n.type === 'socks' ? 'socks' : 'http'); } catch (e) { } }
            try { localStorage.setItem('73ml.proxy', n.addr); } catch (e) { }
            toast('已选用：' + n.addr);
          });
          $('ml73SubList').appendChild(b);
        });
      }, 60);
    });
  }

  /* ---------- 5. 空闲时下载更新 ---------- */
  function idleDownload() {
    var last = Date.now();
    ['click', 'keydown', 'touchstart', 'scroll', 'input'].forEach(function (ev) {
      document.addEventListener(ev, function () { last = Date.now(); }, { passive: true });
    });
    setInterval(function () {
      if (document.hidden) return;
      try { if (localStorage.getItem('73ml.quiet') === '0') return; } catch (e) { }
      if (Date.now() - last < 90000) return;
      var at = 0;
      try { at = Number(localStorage.getItem('73ml.quietAt') || 0); } catch (e) { }
      if (Date.now() - at < 6 * 3600 * 1000) return;
      if (!has('downloadQuietly')) return;
      try { localStorage.setItem('73ml.quietAt', String(Date.now())); } catch (e) { }
      var b = br();
      try { b.downloadQuietly(); } catch (e) { }
    }, 30000);
  }

  /* ---------- 6. 第二页：社区（所有人可看，管理员可发） ---------- */
  var COMM_REPO = 'Rylove666/73football-';
  function commRepo() {
    try { return localStorage.getItem('73ml.commRepo') || COMM_REPO; } catch (e) { return COMM_REPO; }
  }
  function commPostUrl() {
    try {
      var u = localStorage.getItem('73ml.commPost');
      if (u && /^https?:\/\//i.test(u)) return u;
    } catch (e) { }
    return 'https://github.com/' + commRepo() + '/issues/new';
  }
  function adminToken() {
    try { return localStorage.getItem('73ml.adminToken') || ''; } catch (e) { return ''; }
  }
  function adminName() {
    try { return localStorage.getItem('73ml.adminName') || ''; } catch (e) { return ''; }
  }

  function buildCommunity() {
    if (window.__ML73_LITE) return;   // V22 已移除
    if ($('ml73Comm')) return;
    var page = document.createElement('div');
    page.id = 'ml73Comm';
    page.className = 'ml-page';
    page.style.display = 'none';
    page.innerHTML =
      '<div class="card"><div class="card-h"><h3>💬 社区</h3><span class="tip" id="ml73ComTip">—</span></div>' +
      '<div class="note">所有人都能看帖；<b>登录后人人可发帖</b>（普通用户 / 管理员 / 主管理员）。没令牌可以点「去发帖」跳网页。</div>' +
      '<div class="row-actions"><button class="btn" id="ml73ComReload" type="button">刷新</button>' +
      '<button class="btn primary" id="ml73ComNew" type="button">去发帖</button>' +
      '<button class="btn" id="ml73ComAdminBtn" type="button">管理员登录</button></div>' +
      '<div id="ml73ComList"></div></div>' +

      '<div class="card" id="ml73ComAdminBox" style="display:none">' +
      '<div class="card-h"><h3>🔑 管理员</h3><span class="tip" id="ml73AdminWho">未登录</span></div>' +
      '<div class="note">令牌只存在本机，用来代表你在社区发帖。发帖权限由平台校验：不是仓库管理员会被拒绝。</div>' +
      '<div class="field"><label>访问令牌</label><input id="ml73ComToken" placeholder="github_pat_... 或 ghp_..."></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73ComLogin" type="button">登录</button>' +
      '<button class="btn ghost" id="ml73ComLogout" type="button">退出</button></div>' +
      '<div class="note" id="ml73ComLoginMsg">—</div>' +
      '<div id="ml73InviteBox" style="display:none">' +
      '<div class="note" style="margin-top:10px"><b>邀请管理员</b>：填对方的 GitHub 用户名，保存后他用自己的令牌登录就能发帖。</div>' +
      '<div class="field"><label>邀请用户名</label><input id="ml73InviteName" placeholder="GitHub 用户名"></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73InviteAdd" type="button">邀请</button></div>' +
      '<div class="note" id="ml73AdminList">—</div></div></div>' +

      '<div class="card" id="ml73ComPostBox" style="display:none">' +
      '<div class="card-h"><h3>✍️ 发新帖</h3></div>' +
      '<div class="field"><label>标题</label><input id="ml73ComTitle" placeholder="标题"></div>' +
      '<div class="field"><label>正文</label><textarea id="ml73ComBody" rows="5" placeholder="内容"></textarea></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73ComSend" type="button">发布</button></div></div>' +

      '<div class="card"><div class="card-h"><h3>⚙️ 社区设置</h3></div>' +
      '<div class="field"><label>帖子来源 <span class="unit">用户名/仓库名</span></label>' +
      '<input id="ml73ComRepo" placeholder="Rylove666/73football-"></div>' +
      '<div class="field"><label>发帖地址 <span class="unit">留空=用上面的仓库</span></label>' +
      '<input id="ml73ComPost" placeholder="https://..."></div>' +
      '<div class="row-actions"><button class="btn" id="ml73ComSave" type="button">保存</button></div>' +
      '<div class="note" id="ml73ComState">—</div></div>';
    document.body.appendChild(page);

    $('ml73ComRepo').value = commRepo();
    try { $('ml73ComPost').value = localStorage.getItem('73ml.commPost') || ''; } catch (e) { }

    function adminRole() {
      try { return localStorage.getItem('73ml.adminRole') || ''; } catch (e) { return ''; }
    }
    function cachedList() {
      try { return JSON.parse(localStorage.getItem('73ml.adminListCache') || '{}') || {}; } catch (e) { return {}; }
    }
    function refreshAdminUI() {
      var who = adminName(), role = adminRole();
      var label = role === 'owner' ? '主管理员' : (role === 'admin' ? '管理员' : (role === 'user' ? '普通用户' : ''));
      $('ml73AdminWho').textContent = who ? ('已登录：' + who + (label ? ' · ' + label : '')) : '未登录';
      $('ml73ComAdminBtn').textContent = who ? (label + '：' + who) : '管理员登录';
      $('ml73ComAdminBtn').classList.toggle('primary', !!who);
      $('ml73ComPostBox').style.display = who ? '' : 'none';
      $('ml73InviteBox').style.display = role === 'owner' ? '' : 'none';
      try { window.dispatchEvent(new Event('ml73:role')); } catch (e) { }
      if (role === 'owner') {
        var l = cachedList();
        var arr = (l.admins || []).filter(function (x) { return x; });
        $('ml73AdminList').textContent = '主管理员：' + (l.owner || commRepo().split('/')[0])
          + ' · 已邀请 ' + arr.length + ' 人' + (arr.length ? '：' + arr.join('、') : '');
      }
    }
    refreshAdminUI();

    function render(items) {
      var box = $('ml73ComList');
      box.innerHTML = '';
      if (!items.length) { box.innerHTML = '<div class="note">还没有帖子</div>'; return; }
      items.forEach(function (it) {
        var d = document.createElement('div');
        d.className = 'ml73-item';
        d.innerHTML = '<h4></h4><p></p>';
        d.querySelector('h4').textContent = '#' + it.number + '  ' + it.title;
        var body = String(it.body || '');
        d.querySelector('p').textContent = body.slice(0, 160) + (body.length > 160 ? '…' : '');
        d.addEventListener('click', function () {
          var w = document.createElement('div');
          w.className = 'card';
          w.style.marginTop = '10px';
          w.innerHTML = '<div class="card-h"><h3></h3><span class="tip"></span></div><p></p>';
          w.querySelector('h3').textContent = it.title;
          w.querySelector('.tip').textContent = (it.user && it.user.login) || '匿名';
          w.querySelector('p').textContent = body || '（没有正文）';
          box.insertBefore(w, box.firstChild);
        });
        box.appendChild(d);
      });
    }

    function load() {
      var b = window.AndroidBridge;
      if (!b || typeof b.netAsync !== 'function') {
        $('ml73ComList').innerHTML = '<div class="note">当前环境不支持联网（用 APK 打开即可）</div>';
        return;
      }
      $('ml73ComList').innerHTML = '<div class="note">加载中…</div>';
      var repo = commRepo();
      var urls = [
        'https://api.github.com/repos/' + repo + '/issues?state=all&per_page=20',
        'https://gh-proxy.com/https://api.github.com/repos/' + repo + '/issues?state=all&per_page=20'
      ];
      var idx = 0;
      function attempt() {
        if (idx >= urls.length) {
          $('ml73ComList').innerHTML = '<div class="note">加载失败：网络不通或仓库没有 Issues。点「刷新」重试。</div>';
          $('ml73ComTip').textContent = '失败';
          return;
        }
        var url = urls[idx++];
        mlNet('GET', url).then(function (txt) {
          var arr = null;
          try { arr = JSON.parse(txt); } catch (e) { arr = null; }
          if (!Array.isArray(arr)) { attempt(); return; }
          arr = arr.filter(function (x) { return x && !x.pull_request; });
          $('ml73ComTip').textContent = arr.length + ' 帖';
          $('ml73ComState').textContent = '来源：' + repo + ' · 共 ' + arr.length + ' 条';
          render(arr);
        });
      }
      attempt();
    }

    $('ml73ComReload').addEventListener('click', load);

    $('ml73ComAdminBtn').addEventListener('click', function () {
      var box = $('ml73ComAdminBox');
      box.style.display = box.style.display === 'none' ? '' : 'none';
    });

    $('ml73ComLogin').addEventListener('click', function () {
      var tk = String($('ml73ComToken').value || '').trim();
      if (!tk) { toast('先填令牌'); return; }
      var b = window.AndroidBridge;
      if (!b || typeof b.netAsync !== 'function') { toast('当前环境不支持'); return; }
      $('ml73ComLoginMsg').textContent = '校验中…';
      mlNet('GET', 'https://api.github.com/user', tk).then(function (who) {
        var me = null;
        try { me = JSON.parse(who); } catch (e) { me = null; }
        if (!me || !me.login) {
          $('ml73ComLoginMsg').textContent = '令牌无效或网络不通' + (who ? '：' + String(who).slice(0, 60) : '');
          return;
        }
        var owner = String(commRepo().split('/')[0] || '').toLowerCase();
        var login = String(me.login).toLowerCase();
        var role = login === owner ? 'owner' : '';
        var list = { owner: owner, admins: [] };

        function finish() {
          if (!role && list.admins.map(function (x) { return String(x).toLowerCase(); }).indexOf(login) >= 0) role = 'admin';
          if (!role) role = 'user';
          try {
            localStorage.setItem('73ml.adminToken', tk);
            localStorage.setItem('73ml.adminName', me.login);
            localStorage.setItem('73ml.adminRole', role);
            localStorage.setItem('73ml.adminListCache', JSON.stringify(list));
          } catch (e) { }
          var roleText = role === 'owner' ? '主管理员' : (role === 'admin' ? '管理员' : '普通用户');
          $('ml73ComLoginMsg').textContent = '已登录为 ' + me.login + '（' + roleText + '）';
          refreshAdminUI();
          toast(roleText + '已登录：' + me.login);
        }

        if (role === 'owner') { finish(); return; }
        // 不是主管理员：读名单确认是否被邀请
        mlNet('GET', 'https://api.github.com/repos/' + commRepo() + '/contents/community/admins.json', tk)
          .then(function (raw) {
            try {
              var meta = JSON.parse(raw);
              if (meta && meta.content) {
                var dec = atob(String(meta.content).replace(/\s/g, ''));
                var obj = JSON.parse(decodeURIComponent(escape(dec)));
                if (obj) list = { owner: String(obj.owner || owner), admins: (obj.admins || []).map(function (x) { return String(x); }) };
              }
            } catch (e) { }
            finish();
          });
      });
    });

    $('ml73ComLogout').addEventListener('click', function () {
      try {
        localStorage.removeItem('73ml.adminToken');
        localStorage.removeItem('73ml.adminName');
      } catch (e) { }
      $('ml73ComToken').value = '';
      $('ml73ComLoginMsg').textContent = '已退出';
      refreshAdminUI();
      toast('已退出管理员');
    });

    function saveAdmins(list, done) {
      var tk = adminToken();
      var b = window.AndroidBridge;
      if (!tk || !b || typeof b.netAsync !== 'function') { toast('需要主管理员令牌'); return; }
      var url = 'https://api.github.com/repos/' + commRepo() + '/contents/community/admins.json';
      toast('保存中…');
      mlNet('GET', url, tk).then(function (txt) {
        var sha = null;
        try { var meta = JSON.parse(txt); sha = meta && meta.sha; } catch (e) { }
        var json = JSON.stringify({ owner: list.owner, admins: list.admins, note: 'owner 为主管理员；admins 为被邀请的管理员（GitHub 用户名）' }, null, 2);
        var b64 = btoa(unescape(encodeURIComponent(json)));
        var payload = JSON.stringify({ message: 'community: 更新管理员名单', content: b64, sha: sha });
        return mlNet('PUT', url, tk, payload);
      }).then(function (r) {
        var j = null;
        try { j = JSON.parse(r); } catch (e) { j = null; }
        if (j && j.content) {
          try { localStorage.setItem('73ml.adminListCache', JSON.stringify(list)); } catch (e) { }
          toast('名单已保存');
          refreshAdminUI();
          if (done) done(true);
        } else {
          toast('保存失败：' + ((j && j.message) || String(r).slice(0, 60) || '无响应'));
          if (done) done(false);
        }
      });
    }

    $('ml73InviteAdd').addEventListener('click', function () {
      var name = String($('ml73InviteName').value || '').trim();
      if (!/^[A-Za-z0-9-]{1,39}$/.test(name)) { toast('用户名格式不对'); return; }
      var l = cachedList();
      var owner = String(l.owner || commRepo().split('/')[0]);
      var arr = (l.admins || []).map(function (x) { return String(x); });
      if (String(name).toLowerCase() === String(owner).toLowerCase()) { toast('主管理员不用邀请'); return; }
      if (arr.map(function (x) { return x.toLowerCase(); }).indexOf(name.toLowerCase()) >= 0) { toast('已经邀请过了'); return; }
      arr.push(name);
      saveAdmins({ owner: owner, admins: arr }, function (ok) {
        if (ok) { $('ml73InviteName').value = ''; }
      });
    });

    $('ml73ComSend').addEventListener('click', function () {
      var tk = adminToken();
      if (!tk) { toast('请先登录管理员'); return; }
      var title = String($('ml73ComTitle').value || '').trim();
      var body = String($('ml73ComBody').value || '').trim();
      if (!title) { toast('先写个标题'); return; }
      var b = window.AndroidBridge;
      if (!b || typeof b.netAsync !== 'function') { toast('当前环境不支持'); return; }
      toast('发布中…');
      mlNet('POST', 'https://api.github.com/repos/' + commRepo() + '/issues', tk,
        JSON.stringify({ title: title, body: body })).then(function (r) {
        var j = null;
        try { j = JSON.parse(r); } catch (e) { j = null; }
        if (j && j.number) {
          toast('已发布 #' + j.number);
          $('ml73ComTitle').value = '';
          $('ml73ComBody').value = '';
          load();
        } else {
          var msg = (j && (j.message || j.error)) || String(r).slice(0, 80) || '无响应';
          toast('发布失败：' + msg);
        }
      });
    });

    $('ml73ComNew').addEventListener('click', function () {
      var u = commPostUrl();
      var b = window.AndroidBridge;
      if (b && typeof b.openExternal === 'function') {
        try { b.openExternal(u); toast('已用浏览器打开发帖页'); return; } catch (e) { }
      }
      try { window.open(u, '_blank'); } catch (e) { toast('发帖地址：' + u); }
    });

    $('ml73ComSave').addEventListener('click', function () {
      var repo = String($('ml73ComRepo').value || '').trim();
      var post = String($('ml73ComPost').value || '').trim();
      if (repo && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) { toast('仓库名格式：用户名/仓库名'); return; }
      if (post && !/^https?:\/\//i.test(post)) { toast('发帖地址要以 http(s):// 开头'); return; }
      try {
        localStorage.setItem('73ml.commRepo', repo || COMM_REPO);
        localStorage.setItem('73ml.commPost', post);
      } catch (e) { }
      toast('已保存');
      load();
    });
    page._load = load;
  }


  /* ---------- 9. 远程策略：管理员可限制使用 / 关功能 ---------- */
  var POLICY_CDN = ['https://gcore.jsdelivr.net/gh/', 'https://fastly.jsdelivr.net/gh/', 'https://cdn.jsdelivr.net/gh/'];
  function policyRepo() {
    try { return localStorage.getItem('73ml.commRepo') || 'Rylove666/73football-'; } catch (e) { return 'Rylove666/73football-'; }
  }
  function policyPath() { return '/community/policy.json'; }
  function b64decode(s) {
    try { return decodeURIComponent(escape(atob(String(s).replace(/\s/g, '')))); } catch (e) { return ''; }
  }
  function b64encode(s) {
    try { return btoa(unescape(encodeURIComponent(s))); } catch (e) { return ''; }
  }

  var POLICY = null;
  var FEAT_KW = { money: '资金', youth: '青训', transfer: '转会', contract: '合同' };

  /* 按标题文字隐藏卡片 / 导航项（页面卡片没有稳定 id） */
  function applyFeatureFlags(f) {
    Object.keys(FEAT_KW).forEach(function (k) {
      var kw = FEAT_KW[k];
      var off = f && f[k] === false;
      [].forEach.call(document.querySelectorAll('main .card, .card'), function (c) {
        var h = c.querySelector('.card-h h3') || c.querySelector('h3');
        if (!h) return;
        if (String(h.textContent).indexOf(kw) >= 0) c.style.display = off ? 'none' : '';
      });
      [].forEach.call(document.querySelectorAll('.sk-nav a, .sk-nav button, .sk-nav li'), function (n) {
        if (String(n.textContent).indexOf(kw) >= 0) n.style.display = off ? 'none' : '';
      });
    });
  }

  function applyPolicy(pol) {
    POLICY = pol || null;
    var body = document.body;
    body.classList.remove('ml73-blocked');
    applyFeatureFlags((pol && pol.features) || {});
    if (pol && pol.blocked) {
      body.classList.add('ml73-blocked');
      var why = pol.reason ? ('原因：' + pol.reason + '\n\n') : '';
      showBlocked(why + (pol.message || '本版本暂不可用，请联系管理员。') +
        (pol.code ? '\n\n设备码：' + pol.code : ''));
    }
  }

  function showBlocked(msg) {
    if ($('ml73Blocked')) { $('ml73BlockedMsg').textContent = msg; return; }
    var d = document.createElement('div');
    d.id = 'ml73Blocked';
    d.style.cssText = 'position:fixed;inset:0;z-index:200;display:flex;align-items:center;justify-content:center;' +
      'background:rgba(6,10,20,.86);backdrop-filter:blur(10px);padding:24px;text-align:center';
    d.innerHTML = '<div style="max-width:340px"><div id="ml73LockIcon" style="font-size:38px;cursor:pointer">🔒</div>' +
      '<h3 style="margin:10px 0 8px">已限制使用</h3>' +
      '<p id="ml73BlockedMsg" style="color:#9fb0c6;font-size:13px;line-height:1.6"></p>' +
      '<p style="color:#6b7c92;font-size:12px;margin-top:14px">查看仍可用，修改功能已停用。</p>' +
      '<div style="display:flex;gap:10px;justify-content:center;margin-top:16px">' +
      '<button class="btn" id="ml73BlockedOk" type="button">我知道了</button>' +
      '<button class="btn ghost" id="ml73BlockedFree" type="button">解除限制</button></div></div>';
    document.body.appendChild(d);
    $('ml73BlockedMsg').textContent = msg;
    $('ml73BlockedOk').addEventListener('click', function () { d.style.display = 'none'; });
    $('ml73BlockedFree').addEventListener('click', function () {
      try {
        localStorage.setItem('73ml.enforce', '0');
        localStorage.removeItem('73ml.api');
        localStorage.removeItem('73ml.license');
      } catch (e) { }
      document.body.classList.remove('ml73-blocked');
      d.remove();
      toast('已解除限制');
    });
    // 紧急解锁：连点锁图标 7 次，清掉授权/策略设置并恢复
    var taps = 0, t0 = 0;
    $('ml73LockIcon').addEventListener('click', function () {
      var now = Date.now();
      if (now - t0 > 1500) taps = 0;
      t0 = now;
      taps++;
      if (taps >= 7) {
        try {
          localStorage.removeItem('73ml.api');
          localStorage.removeItem('73ml.adminSecret');
          localStorage.removeItem('73ml.license');
          localStorage.removeItem('73ml.policyCache');
        } catch (e) { }
        toast('已紧急解锁，正在重新加载…');
        setTimeout(function () { location.reload(); }, 700);
      } else if (taps >= 4) {
        toast('再点 ' + (7 - taps) + ' 次可紧急解锁');
      }
    });
  }

  function fetchPolicy(cb) {
    var b = window.AndroidBridge;
    if (!b || typeof b.netAsync !== 'function') { if (cb) cb(null); return; }
    var repo = policyRepo();
    var urls = ['https://api.github.com/repos/' + repo + '/contents/community/policy.json'];
    POLICY_CDN.forEach(function (c) {
      urls.push(c + repo + '@main' + policyPath() + '?t=' + Date.now());
    });
    var i = 0;
    (function next() {
      if (i >= urls.length) { if (cb) cb(null); return; }
      var u = urls[i++];
      mlNet('GET', u).then(function (txt) {
        var obj = null;
        try {
          var j = JSON.parse(txt);
          if (j && j.content) obj = JSON.parse(b64decode(j.content));
          else obj = j;
        } catch (e) { obj = null; }
        if (!obj || typeof obj !== 'object') { next(); return; }
        if (cb) cb(obj);
      });
    })();
  }



  function myDeviceCode() {
    try { var b = window.AndroidBridge; if (b && typeof b.getDeviceCode === 'function') return String(b.getDeviceCode() || ''); } catch (e) { }
    return '';
  }
  function myVersionCode() {
    try { var b = window.AndroidBridge; if (b && typeof b.getVersionCode === 'function') return Number(b.getVersionCode() || 0); } catch (e) { }
    return 0;
  }

  function evaluatePolicy(pol, code) {
    if (!pol) return null;
    var mode = pol.mode || 'open';
    var dev = pol.devices || {};
    var blockedList = (dev.blocked || []).map(function (x) { return String(x).toUpperCase(); });
    var allowedList = (dev.allowed || []).map(function (x) { return String(x).toUpperCase(); });
    var up = String(code || '').toUpperCase();
    var out = { features: pol.features || {}, message: pol.message || '', blocked: false, code: up, reason: '' };

    if (up && blockedList.indexOf(up) >= 0) { out.blocked = true; out.reason = '设备已被禁用'; }
    if (!out.blocked && mode === 'whitelist' && allowedList.length && up && allowedList.indexOf(up) < 0) {
      out.blocked = true; out.reason = '设备不在授权名单';
    }
    if (!out.blocked && pol.expireAt) {
      var t = Date.parse(String(pol.expireAt).replace(' ', 'T'));
      if (!isNaN(t) && Date.now() > t) { out.blocked = true; out.reason = '授权已到期（' + pol.expireAt + '）'; }
    }
    if (!out.blocked && Number(pol.minVersionCode) > 0) {
      var v = myVersionCode();
      if (v > 0 && v < Number(pol.minVersionCode)) {
        out.blocked = true; out.reason = '版本过旧，请更新到最新版';
      }
    }
    return out;
  }

  function apiBase() {
    try { return String(localStorage.getItem('73ml.api') || '').replace(/\/+$/, ''); } catch (e) { return ''; }
  }
  function adminSecret() {
    try { return String(localStorage.getItem('73ml.adminSecret') || ''); } catch (e) { return ''; }
  }

  /** 在线授权：把设备码发给授权服务器，由服务器决定能不能用 */
  function verifyOnline(cb) {
    var base = apiBase();
    var b = window.AndroidBridge;
    if (!base || !b || typeof b.netAsync !== 'function') { cb(null); return; }
    var code = myDeviceCode();
    if (!code) { cb(null); return; }
    var _ver = '', _page = '';
    try { _ver = appVer(); } catch (e) { }
    try { _page = (has('pageVersion') && bridge().pageVersion()) || localStorage.getItem('73ml.pageVer') || ''; } catch (e) { }
    mlNet('POST', base + '/api/verify', '', JSON.stringify({ code: code, ver: _ver, page: _page })).then(function (txt) {
      var j = null;
      try { j = JSON.parse(txt); } catch (e) { j = null; }
      if (!j || typeof j.ok !== 'boolean') {
        // 网络不通：用上次成功的结果宽限 7 天，避免断网就打不开
        var last = null;
        try { last = JSON.parse(localStorage.getItem('73ml.license') || 'null'); } catch (e) { }
        if (last && last.ok && (Date.now() - (last.at || 0)) < 7 * 86400000) { cb(last); return; }
        // 连不上就放行：宁可漏放，不能把人锁在外面
        cb({ ok: true, offline: true, reason: '连不上授权服务器，已临时放行', features: {} });
        return;
      }
      try { localStorage.setItem('73ml.license', JSON.stringify({ ok: j.ok, at: Date.now(), expireAt: j.expireAt || 0, features: j.features || {} })); } catch (e) { }
      cb(j);
    });
  }

  function isAdminRole() {
    try {
      var r = localStorage.getItem('73ml.adminRole') || '';
      return r === 'owner' || r === 'admin';
    } catch (e) { return false; }
  }
  function testMode() {
    try { return localStorage.getItem('73ml.testMode') === '1'; } catch (e) { return false; }
  }
  /** 强制授权总开关：默认关闭。只有主管理员显式打开才会真的限制。 */
  function enforceOn() {
    try { return localStorage.getItem('73ml.enforce') === '1'; } catch (e) { return false; }
  }

  function initPolicy() {
    verifyOnline(function (lic) {
      if (lic) {
        var block = !lic.ok;
        if (lic.offline) {
          setTimeout(function () { toast('授权服务器连不上，已临时放行'); }, 1500);
          block = false;
        }
        // 总开关没开 → 永不封锁（默认就是关的）
        if (!enforceOn()) {
          if (block) setTimeout(function () { toast('【未启用强制授权】本应被限制：' + (lic.reason || '未授权')); }, 1200);
          block = false;
        }
        // 管理员 / 主管理员永不被封
        if (isAdminRole()) block = false;
        // 测试模式：只提示，不真的限制
        if (testMode() && block) {
          setTimeout(function () { toast('【测试模式】本应被限制：' + (lic.reason || '未授权')); }, 1200);
          block = false;
        }
        applyPolicy({
          blocked: block,
          reason: lic.reason || '',
          message: lic.reason || '本版本暂不可用，请联系管理员。',
          features: lic.features || {},
          code: myDeviceCode(),
          expireAt: lic.expireAt || 0
        });
        return;
      }
      fetchPolicy(function (pol) {
        if (!pol) { applyPolicy(null); return; }
        var res = evaluatePolicy(pol, myDeviceCode());
        if (res && res.blocked && (!enforceOn() || isAdminRole())) {
          if (res.reason) setTimeout(function () { toast('【未强制】' + res.reason); }, 1200);
          res.blocked = false;
        }
        applyPolicy(res);
      });
    });
  }

  /* 管理员后台：改策略 */
  function buildPolicyAdmin() {
    if (window.__ML73_LITE) return;   // V22 已移除
    if ($('ml73PolicyCard')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var c = document.createElement('section');
    c.className = 'card';
    c.id = 'ml73PolicyCard';
    c.style.display = 'none';
    c.innerHTML =
      '<div class="card-h"><h3>🛡️ 管理后台</h3><span class="tip" id="ml73PolicyTip">主管理员</span></div>' +
      '<div class="note">按<b>设备码</b>授权，比 IP 稳：同一网络不会互相牵连，换 WiFi 也不影响。设备码由本机生成，不上传。</div>' +
      '<div class="field"><label>我的设备码 <span class="unit">发给对方核对</span></label>' +
      '<div style="display:flex;gap:8px"><input id="ml73PolicyDev" readonly placeholder="—">' +
      '<button class="btn" id="ml73PolicyCopy" type="button">复制</button></div></div>' +
      '<div class="field"><label>授权模式</label><select id="ml73PolicyMode">' +
      '<option value="open">全部可用（黑名单生效）</option>' +
      '<option value="whitelist">仅授权设备可用</option></select></div>' +
      '<div class="field"><label>禁用设备码 <span class="unit">每行一个</span></label>' +
      '<textarea id="ml73PolicyBlocked" rows="3" placeholder="A1B2-C3D4-E5F6"></textarea></div>' +
      '<div class="field"><label>授权设备码 <span class="unit">仅「仅授权设备」模式用</span></label>' +
      '<textarea id="ml73PolicyAllowed" rows="3" placeholder="A1B2-C3D4-E5F6"></textarea></div>' +
      '<div class="field"><label>授权到期 <span class="unit">留空=永久，格式 2026-12-31</span></label>' +
      '<input id="ml73PolicyExpire" placeholder="2026-12-31"></div>' +
      '<div class="field"><label>最低可用版本号 <span class="unit">留空=不限制</span></label>' +
      '<input id="ml73PolicyMinVer" type="number" placeholder="例如 58"></div>' +
      '<div class="note">关闭这些功能（对所有人）：</div>' +
      '<div class="row-actions">' +
      '<button class="btn" data-f="money" type="button">资金</button>' +
      '<button class="btn" data-f="youth" type="button">青训</button>' +
      '<button class="btn" data-f="transfer" type="button">转会</button>' +
      '<button class="btn" data-f="contract" type="button">合同</button></div>' +
      '<div class="field" style="margin-top:10px"><label>限制提示语</label>' +
      '<input id="ml73PolicyMsg" placeholder="本版本暂不可用，请联系管理员。"></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73PolicySave" type="button">保存策略</button>' +
      '<button class="btn" id="ml73PolicyReload" type="button">重新读取</button></div>' +
      '<div class="note" id="ml73PolicyState">—</div>' +
      '<div class="card-h" style="margin-top:14px"><h3>🌐 授权服务器</h3><span class="tip">服务端管控</span></div>' +
      '<div class="note">填了服务器地址后，App 每次启动都向服务器验证设备码，禁用/到期立刻生效（不再依赖本机策略文件）。</div>' +
      '<div class="field"><label>服务器地址</label><input id="ml73ApiBase" placeholder="https://你的域名"></div>' +
      '<div class="field"><label>管理密码 <span class="unit">服务器 ADMIN_SECRET</span></label><input id="ml73ApiSecret" placeholder="只存本机"></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73ApiSave" type="button">保存地址</button>' +
      '<button class="btn" id="ml73ApiTest" type="button">测试连接</button></div>' +
      '<div class="field"><label>设备码 <span class="unit">要授权/禁用的那台</span></label><input id="ml73ApiCode" placeholder="A1B2-C3D4-E5F6"></div>' +
      '<div class="row-actions"><button class="btn" data-act="grant30" type="button">授权30天</button>' +
      '<button class="btn" data-act="grant0" type="button">永久授权</button>' +
      '<button class="btn" data-act="block" type="button">禁用</button>' +
      '<button class="btn" data-act="unblock" type="button">解禁</button></div>' +
      '<div class="row-actions" style="margin-top:6px"><button class="btn" id="ml73ApiList" type="button">拉取设备列表</button></div>' +
      '<div class="note" id="ml73ApiMsg">—</div>' +
      '<div class="note" id="ml73ApiDevices"></div>' +
      '<div class="card-h" style="margin-top:14px"><h3>⚠️ 强制授权</h3><span class="tip" id="ml73EnforceTip">未启用</span></div>' +
      '<div class="note">默认<b>关闭</b>：策略只提示不限制。确认规则没问题再打开，打开后未授权设备会被锁成只读。</div>' +
      '<div class="row-actions"><button class="btn" id="ml73EnforceOn" type="button">启用</button>' +
      '<button class="btn primary" id="ml73EnforceOff" type="button">关闭</button></div>' +
      '<div class="card-h" style="margin-top:14px"><h3>👥 在线设备</h3><span class="tip" id="ml73OnlineTip">需要授权服务器</span></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73OnlineRefresh" type="button">刷新</button></div>' +
      '<div class="note" id="ml73OnlineStats">—</div>' +
      '<div class="note" id="ml73OnlineList" style="white-space:pre-wrap"></div>' +
      '<div class="card-h" style="margin-top:14px"><h3>🧪 测试模式</h3><span class="tip" id="ml73TestTip">—</span></div>' +
      '<div class="note">打开后，限制只会弹提示、不会真的锁住界面。调试策略时先开着。</div>' +
      '<div class="row-actions"><button class="btn" id="ml73TestOn" type="button">开启</button>' +
      '<button class="btn" id="ml73TestOff" type="button">关闭</button></div>' +
      '<div class="row-actions" style="margin-top:6px"><button class="btn ghost" id="ml73Unblock" type="button">解除本机限制</button></div>';
    host.insertBefore(c, host.firstChild.nextSibling);

    var feats = { money: true, youth: true, transfer: true, contract: true };
    function paintFeat() {
      [].forEach.call(c.querySelectorAll('[data-f]'), function (b) {
        var k = b.getAttribute('data-f');
        b.classList.toggle('primary', feats[k] !== false);
        b.textContent = (feats[k] === false ? '✕ ' : '✓ ') + b.getAttribute('data-f').replace('money', '资金').replace('youth', '青训').replace('transfer', '转会').replace('contract', '合同');
      });
    }
    [].forEach.call(c.querySelectorAll('[data-f]'), function (b) {
      b.addEventListener('click', function () {
        var k = b.getAttribute('data-f');
        feats[k] = feats[k] === false;
        paintFeat();
      });
    });

    function fill(pol) {
      pol = pol || {};
      var dev = pol.devices || {};
      feats = Object.assign({ money: true, youth: true, transfer: true, contract: true }, pol.features || {});
      $('ml73PolicyMode').value = pol.mode || 'open';
      $('ml73PolicyBlocked').value = (dev.blocked || []).join('\n');
      $('ml73PolicyAllowed').value = (dev.allowed || []).join('\n');
      $('ml73PolicyExpire').value = pol.expireAt || '';
      $('ml73PolicyMinVer').value = pol.minVersionCode || '';
      $('ml73PolicyMsg').value = pol.message || '';
      $('ml73PolicyDev').value = myDeviceCode();
      paintFeat();
    }

    function loadPolicy() {
      fetchPolicy(function (pol) { fill(pol); });
    }
    $('ml73PolicyCopy').addEventListener('click', function () {
      var v = $('ml73PolicyDev').value || '';
      try { if (navigator.clipboard) navigator.clipboard.writeText(v); } catch (e) { }
      try { var b = window.AndroidBridge; if (b && typeof b.copyText === 'function') b.copyText(v); } catch (e) { }
      toast('设备码已复制：' + v);
    });
    $('ml73PolicyReload').addEventListener('click', loadPolicy);
    loadPolicy();

    $('ml73PolicySave').addEventListener('click', function () {
      var tk = '';
      try { tk = localStorage.getItem('73ml.adminToken') || ''; } catch (e) { }
      var b = window.AndroidBridge;
      if (!tk || !b || typeof b.netAsync !== 'function') { toast('请先在社区里用主管理员登录'); return; }
      var pol = {
        mode: $('ml73PolicyMode').value,
        devices: {
          blocked: String($('ml73PolicyBlocked').value || '').split(/[,\s]+/).filter(Boolean),
          allowed: String($('ml73PolicyAllowed').value || '').split(/[,\s]+/).filter(Boolean)
        },
        expireAt: String($('ml73PolicyExpire').value || '').trim(),
        minVersionCode: Number($('ml73PolicyMinVer').value || 0) || 0,
        features: feats,
        message: String($('ml73PolicyMsg').value || '').trim() || '本版本暂不可用，请联系管理员。'
      };
      var url = 'https://api.github.com/repos/' + policyRepo() + '/contents/community/policy.json';
      toast('保存中…');
      mlNet('GET', url, tk).then(function (meta) {
        var sha = null;
        try { sha = JSON.parse(meta).sha; } catch (e) { }
        var payload = JSON.stringify({ message: 'policy: 更新策略', content: b64encode(JSON.stringify(pol, null, 2)), sha: sha });
        return mlNet('PUT', url, tk, payload);
      }).then(function (r) {
        var j = null;
        try { j = JSON.parse(r); } catch (e) { j = null; }
        if (j && j.content) { toast('策略已保存'); $('ml73PolicyState').textContent = '已保存 · ' + new Date().toLocaleString(); }
        else toast('保存失败：' + ((j && j.message) || String(r).slice(0, 60) || '无响应'));
      });
    });

    // 只有管理员 / 主管理员能看到后台；保存按钮只对主管理员开放
    function syncRole() {
      var role = '';
      try { role = localStorage.getItem('73ml.adminRole') || ''; } catch (e) { }
      var canSee = role === 'owner' || role === 'admin';
      c.style.display = canSee ? '' : 'none';
      var saveBtn = $('ml73PolicySave');
      if (saveBtn) {
        saveBtn.disabled = role !== 'owner';
        saveBtn.textContent = role === 'owner' ? '保存策略' : '仅主管理员可改';
      }
      var tip = $('ml73PolicyTip');
      if (tip) tip.textContent = role === 'owner' ? '主管理员' : (role === 'admin' ? '管理员（只读）' : '');
    }
    $('ml73ApiBase').value = apiBase();
    $('ml73ApiSecret').value = adminSecret();
    $('ml73ApiSave').addEventListener('click', function () {
      var u = String($('ml73ApiBase').value || '').trim().replace(/\/+$/, '');
      if (u && !/^https?:\/\//i.test(u)) { toast('地址要以 http(s):// 开头'); return; }
      try {
        localStorage.setItem('73ml.api', u);
        localStorage.setItem('73ml.adminSecret', String($('ml73ApiSecret').value || '').trim());
      } catch (e) { }
      toast(u ? '授权服务器已设置' : '已关闭服务器授权');
      initPolicy();
    });
    $('ml73ApiTest').addEventListener('click', function () {
      var base = String($('ml73ApiBase').value || '').trim().replace(/\/+$/, '');
      var b = window.AndroidBridge;
      if (!base || !b || typeof b.netAsync !== 'function') { toast('先填地址'); return; }
      $('ml73ApiMsg').textContent = '连接中…';
      mlNet('GET', base + '/api/health').then(function (txt) {
        var j = null;
        try { j = JSON.parse(txt); } catch (e) { }
        $('ml73ApiMsg').textContent = j && j.ok ? ('服务器正常，已登记 ' + j.devices + ' 台设备') : ('连不上：' + String(txt).slice(0, 60));
      });
    });
    [].forEach.call(c.querySelectorAll('[data-act]'), function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-act');
        var base = apiBase(), sec = adminSecret();
        var code = String($('ml73ApiCode').value || '').trim().toUpperCase();
        var b = window.AndroidBridge;
        if (!base) { toast('先设置服务器地址'); return; }
        if (!sec) { toast('先填管理密码'); return; }
        if (!code) { toast('填设备码'); return; }
        if (!b || typeof b.netAsync !== 'function') { toast('当前环境不支持'); return; }
        var url, body;
        if (act === 'grant30') { url = base + '/api/admin/grant'; body = { code: code, days: 30 }; }
        else if (act === 'grant0') { url = base + '/api/admin/grant'; body = { code: code, days: 0 }; }
        else if (act === 'block') { url = base + '/api/admin/block'; body = { code: code, blocked: true }; }
        else { url = base + '/api/admin/block'; body = { code: code, blocked: false }; }
        $('ml73ApiMsg').textContent = '提交中…';
        mlNet('POST', url, '', JSON.stringify(body), 'X-Admin-Secret', sec).then(function (txt) {
          var j = null;
          try { j = JSON.parse(txt); } catch (e) { }
          $('ml73ApiMsg').textContent = j && j.ok ? ('成功：' + code) : ('失败：' + ((j && j.reason) || String(txt).slice(0, 60)));
          if (j && j.ok) initPolicy();
        });
      });
    });
    $('ml73ApiList').addEventListener('click', function () {
      var base = apiBase(), sec = adminSecret();
      var b = window.AndroidBridge;
      if (!base || !sec || !b || typeof b.netAsync !== 'function') { toast('先设置地址和密码'); return; }
      $('ml73ApiMsg').textContent = '读取中…';
      mlNet('GET', base + '/api/admin/devices', '', '', 'X-Admin-Secret', sec).then(function (txt) {
        var j = null;
        try { j = JSON.parse(txt); } catch (e) { }
        if (!j || !j.ok) { $('ml73ApiMsg').textContent = '读取失败：' + String(txt).slice(0, 60); return; }
        $('ml73ApiMsg').textContent = '共 ' + j.devices.length + ' 台';
        $('ml73ApiDevices').textContent = j.devices.map(function (d) {
          var st = d.blocked ? '已禁用' : (d.expireAt ? ('到期 ' + new Date(d.expireAt).toLocaleDateString()) : '永久');
          return d.code + ' · ' + st + (d.note ? ' · ' + d.note : '');
        }).join('\n');
      });
    });

    function fmtTime(ts) {
      if (!ts) return '—';
      try {
        var d = new Date(ts);
        var diff = Math.floor((Date.now() - ts) / 1000);
        if (diff < 60) return '刚刚';
        if (diff < 3600) return Math.floor(diff / 60) + ' 分钟前';
        if (diff < 86400) return Math.floor(diff / 3600) + ' 小时前';
        return d.getMonth() + 1 + '月' + d.getDate() + '日';
      } catch (e) { return '—'; }
    }

    function loadOnline() {
      var base = apiBase(), sec = adminSecret();
      var b = window.AndroidBridge;
      if (!base) { $('ml73OnlineStats').textContent = '先在下面「授权服务器」里填地址'; return; }
      if (!sec) { $('ml73OnlineStats').textContent = '需要管理密码才能看'; return; }
      if (!b || typeof b.netAsync !== 'function') { $('ml73OnlineStats').textContent = '当前环境不支持'; return; }
      $('ml73OnlineStats').textContent = '读取中…';
      mlNet('GET', base + '/api/admin/stats', '', '', 'X-Admin-Secret', sec).then(function (txt) {
        var j = null;
        try { j = JSON.parse(txt); } catch (e) { }
        if (!j || !j.ok) { $('ml73OnlineStats').textContent = '读取失败：' + String(txt).slice(0, 60); return; }
        $('ml73OnlineTip').textContent = '在线 ' + j.online + ' 台';
        $('ml73OnlineStats').textContent =
          '在线（5 分钟内）：' + j.online + ' 台\n' +
          '活跃（30 分钟内）：' + j.online30 + ' 台\n' +
          '今日使用：' + j.today + ' 台\n' +
          '登记总数：' + j.total + ' 台\n' +
          '已禁用：' + j.blocked + ' · 已到期：' + j.expired;
        return mlNet('GET', base + '/api/admin/devices', '', '', 'X-Admin-Secret', sec);
      }).then(function (txt2) {
        if (!txt2) return;
        var j2 = null;
        try { j2 = JSON.parse(txt2); } catch (e) { }
        if (!j2 || !j2.ok || !j2.devices) return;
        if (!j2.devices.length) { $('ml73OnlineList').textContent = '还没有设备登记'; return; }
        $('ml73OnlineList').textContent = '设备码 · 状态 · 最后在线 · 版本\n' +
          j2.devices.slice(0, 40).map(function (d) {
            var st = d.blocked ? '已禁用' : (d.expireAt && Date.now() > d.expireAt ? '已到期' : '正常');
            return d.code + ' · ' + st + ' · ' + fmtTime(d.lastSeen) + (d.lastVer ? ' · ' + d.lastVer : '');
          }).join('\n');
      });
    }
    $('ml73OnlineRefresh').addEventListener('click', loadOnline);

    function markTest(on) {
      $('ml73TestOn').classList.toggle('primary', on);
      $('ml73TestOff').classList.toggle('primary', !on);
      $('ml73TestTip').textContent = on ? '已开启' : '已关闭';
    }
    function markEnforce(on) {
      $('ml73EnforceOn').classList.toggle('primary', on);
      $('ml73EnforceOff').classList.toggle('primary', !on);
      $('ml73EnforceTip').textContent = on ? '已启用' : '未启用';
    }
    markEnforce(enforceOn());
    $('ml73EnforceOn').addEventListener('click', function () {
      if (!confirm('确认开启强制授权？未授权设备会被锁成只读。\n（管理员不受影响，被锁时也能点「解除限制」）')) return;
      try { localStorage.setItem('73ml.enforce', '1'); } catch (e) { }
      markEnforce(true); toast('强制授权已启用'); initPolicy();
    });
    $('ml73EnforceOff').addEventListener('click', function () {
      try { localStorage.setItem('73ml.enforce', '0'); } catch (e) { }
      markEnforce(false); toast('强制授权已关闭');
      document.body.classList.remove('ml73-blocked');
      var ov = $('ml73Blocked'); if (ov) ov.remove();
    });
    markTest(testMode());
    $('ml73TestOn').addEventListener('click', function () {
      try { localStorage.setItem('73ml.testMode', '1'); } catch (e) { }
      markTest(true); toast('测试模式已开启：限制只提示不生效');
    });
    $('ml73TestOff').addEventListener('click', function () {
      try { localStorage.setItem('73ml.testMode', '0'); } catch (e) { }
      markTest(false); toast('测试模式已关闭');
    });
    $('ml73Unblock').addEventListener('click', function () {
      try {
        localStorage.removeItem('73ml.api');
        localStorage.removeItem('73ml.adminSecret');
        localStorage.removeItem('73ml.license');
      } catch (e) { }
      document.body.classList.remove('ml73-blocked');
      var ov = $('ml73Blocked'); if (ov) ov.remove();
      $('ml73ApiBase').value = '';
      toast('已解除本机限制');
      initPolicy();
    });

    var onlineLoaded = false;
    setInterval(function () {
      var role = '';
      try { role = localStorage.getItem('73ml.adminRole') || ''; } catch (e) { }
      var visible = (role === 'owner' || role === 'admin') && c.style.display !== 'none';
      if (visible && !onlineLoaded) { onlineLoaded = true; try { loadOnline(); } catch (e) { } }
      if (!visible) onlineLoaded = false;
    }, 1500);

    syncRole();
    setInterval(syncRole, 1200);
    window.addEventListener('ml73:role', syncRole);
  }

  /* ---------- 8. 动效层：入场 / 切页 / 按压 / 极光 ---------- */
  var ANIM_KEY = '73ml.anim';
  function animOn() {
    try { if (localStorage.getItem(ANIM_KEY) === '0') return false; } catch (e) { }
    try { if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false; } catch (e) { }
    return true;
  }

  function injectAnim() {
    if ($('ml73Anim')) return;
    var st = document.createElement('style');
    st.id = 'ml73Anim';
    st.textContent = [
      /* 只动 transform / opacity，走合成层，不触发重排 */
      '*,*::before,*::after{-webkit-tap-highlight-color:transparent}',
      'body.ml73-anim main,body.ml73-anim .ml-page{scroll-behavior:smooth;overscroll-behavior:contain}',
      '@keyframes ml73Rise{from{opacity:0;transform:translate3d(0,18px,0) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes ml73FadeIn{from{opacity:0}to{opacity:1}}',
      '@keyframes ml73Pop{0%{opacity:0;transform:scale(.94)}60%{opacity:1;transform:scale(1.012)}100%{opacity:1;transform:scale(1)}}',
      '@keyframes ml73SlideL{from{opacity:0;transform:translate3d(26px,0,0)}to{opacity:1;transform:none}}',
      '@keyframes ml73SlideR{from{opacity:0;transform:translate3d(-26px,0,0)}to{opacity:1;transform:none}}',
      /* 极光：两个大光斑缓慢漂移，纯 transform，几乎不耗电 */
      '@keyframes ml73Aurora1{0%{transform:translate3d(-12%,-8%,0) scale(1)}50%{transform:translate3d(10%,6%,0) scale(1.15)}100%{transform:translate3d(-12%,-8%,0) scale(1)}}',
      '@keyframes ml73Aurora2{0%{transform:translate3d(14%,10%,0) scale(1.1)}50%{transform:translate3d(-8%,-6%,0) scale(.95)}100%{transform:translate3d(14%,10%,0) scale(1.1)}}',
      '#ml73Aurora{position:fixed;inset:-25%;z-index:0;pointer-events:none;opacity:0;transition:opacity .8s ease;will-change:opacity}',
      'body.ml73-anim #ml73Aurora{opacity:.55}',
      '#ml73Aurora i{position:absolute;display:block;border-radius:50%;will-change:transform;',
      '  contain:paint;backface-visibility:hidden}',
      '#ml73Aurora i:nth-child(1){width:70%;height:60%;left:-2%;top:2%;background:radial-gradient(circle,rgba(64,150,255,.30),rgba(64,150,255,.10) 42%,rgba(64,150,255,0) 72%);animation:ml73Aurora1 22s ease-in-out infinite}',
      '#ml73Aurora i:nth-child(2){width:66%;height:56%;right:-4%;bottom:4%;background:radial-gradient(circle,rgba(160,90,255,.24),rgba(160,90,255,.08) 44%,rgba(160,90,255,0) 74%);animation:ml73Aurora2 27s ease-in-out infinite}',
      '#ml73Aurora i:nth-child(3){width:54%;height:46%;left:26%;bottom:20%;background:radial-gradient(circle,rgba(0,220,150,.16),rgba(0,220,150,.05) 46%,rgba(0,220,150,0) 76%);animation:ml73Aurora1 33s ease-in-out infinite reverse}',
      /* 卡片入场：错峰上浮 */
      'body.ml73-anim .card.ml73-in{animation:ml73Rise .52s cubic-bezier(.22,.9,.28,1) both}',
      'body.ml73-anim .ml73-item.ml73-in{animation:ml73Rise .42s cubic-bezier(.22,.9,.28,1) both}',
      /* 切页：编辑页右滑进，社区页左滑进 */
      'body.ml73-anim main.ml73-page-in{animation:ml73SlideR .34s cubic-bezier(.22,.9,.28,1) both}',
      'body.ml73-anim .ml-page.ml73-page-in{animation:ml73SlideL .34s cubic-bezier(.22,.9,.28,1) both}',
      /* 弹层/提示 */
      'body.ml73-anim .ml73-toast.on{animation:ml73Pop .26s cubic-bezier(.2,.9,.3,1.25) both}',
      'body.ml73-anim .card.ml73-tap{transform:scale(.994);transition:transform .12s ease}',
      /* 标签按钮：激活态滑块感 */
      '.ml73-tabs button{transition:background .24s ease,color .24s ease,transform .16s cubic-bezier(.2,.9,.3,1.4),box-shadow .24s ease}',
      '.ml73-tabs button.on{box-shadow:0 6px 20px -8px rgba(0,220,150,.8),inset 0 1px 0 rgba(255,255,255,.5)}',
      '.ml73-tabs button:active{transform:scale(.94)}',
      /* 主题色描边呼吸（很轻） */
      '@keyframes ml73Breathe{0%,100%{opacity:.55}50%{opacity:.9}}',
      'body.ml73-anim .card::before{animation:ml73Breathe 6s ease-in-out infinite}'
    ].join('\n');
    document.head.appendChild(st);

    var au = document.createElement('div');
    au.id = 'ml73Aurora';
    au.innerHTML = '<i></i><i></i><i></i>';
    document.body.appendChild(au);
  }

  function setAnim(on) {
    document.body.classList.toggle('ml73-anim', !!on);
    try { localStorage.setItem(ANIM_KEY, on ? '1' : '0'); } catch (e) { }
  }

  /* 新出现的卡片/条目自动错峰入场 */
  function watchEntrance() {
    var seen = new WeakSet();
    var i = 0;
    function mark(el) {
      if (!el || seen.has(el)) return;
      seen.add(el);
      if (!document.body.classList.contains('ml73-anim')) return;
      el.classList.add('ml73-in');
      el.style.animationDelay = Math.min(i++ % 8, 7) * 55 + 'ms';
      setTimeout(function () { el.classList.remove('ml73-in'); el.style.animationDelay = ''; }, 1400);
    }
    function scan(root) {
      if (!root || !root.querySelectorAll) return;
      if (root.matches && root.matches('.card,.ml73-item')) mark(root);
      [].forEach.call(root.querySelectorAll('.card,.ml73-item'), mark);
    }
    scan(document.body);
    try {
      new MutationObserver(function (ms) {
        ms.forEach(function (m) {
          [].forEach.call(m.addedNodes || [], function (n) { if (n.nodeType === 1) scan(n); });
        });
      }).observe(document.body, { childList: true, subtree: true });
    } catch (e) { }
  }

  /* 按压反馈：卡片轻微内缩 */
  function bindPress() {
    document.addEventListener('pointerdown', function (e) {
      var c = e.target && e.target.closest ? e.target.closest('.card') : null;
      if (c) c.classList.add('ml73-tap');
    }, { passive: true });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      document.addEventListener(ev, function () {
        [].forEach.call(document.querySelectorAll('.card.ml73-tap'), function (c) { c.classList.remove('ml73-tap'); });
      }, { passive: true });
    });
  }

  /* ---------- 7. 标签页 ---------- */
  function buildTabs() {
    if ($('ml73Tabs')) return;
    var nav = document.createElement('div');
    nav.id = 'ml73Tabs'; nav.className = 'ml73-tabs';
    nav.innerHTML = '<button data-t="edit" class="on">存档编辑</button><button data-t="comm">社区</button>';
    document.body.appendChild(nav);
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      var t = b.getAttribute('data-t');
      [].forEach.call(nav.children, function (x) { x.classList.toggle('on', x === b); });
      var comm = $('ml73Comm'), main = document.querySelector('main');
      var target;
      if (t === 'comm') {
        if (main) { main.style.display = 'none'; main.classList.remove('ml73-page-in'); }
        comm.style.display = '';
        target = comm;
        if (comm._load) comm._load();
      } else {
        comm.style.display = 'none';
        comm.classList.remove('ml73-page-in');
        if (main) main.style.display = '';
        target = main;
      }
      if (target && document.body.classList.contains('ml73-anim')) {
        target.classList.remove('ml73-page-in');
        void target.offsetWidth;          // 强制重排一次，让动画重放
        target.classList.add('ml73-page-in');
        setTimeout(function () { target.classList.remove('ml73-page-in'); }, 420);
      }
    });
  }

  function init() {
    var justRecovered = crashGuard();
    injectGlass();
    injectAnim();
    if (!safeMode() && animOn()) document.body.classList.add('ml73-anim');
    if (safeMode()) {
      var au = $('ml73Aurora');
      if (au) au.style.display = 'none';
    }
    if (justRecovered) {
      setTimeout(function () { toast('上次启动异常，已自动关闭特效（外观里可重新开启）'); }, 1200);
    }
    watchEntrance();
    bindPress();
    buildTabs();
    buildLook();
    buildCommunity();
    buildSubUI();
    buildPolicyAdmin();
    initPolicy();
    idleDownload();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V20：全新界面 / 错误收集 / Bug 反馈 ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function has(fn) { var b = bridge(); return !!(b && typeof b[fn] === 'function'); }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function apiBase() { try { return String(localStorage.getItem('73ml.api') || '').replace(/\/+$/, ''); } catch (e) { return ''; } }
  function deviceCode() { try { return has('getDeviceCode') ? String(bridge().getDeviceCode() || '') : ''; } catch (e) { return ''; } }
  function appVer() {
    try { var v = has('getAppInfo') ? String(bridge().getAppInfo() || '') : ''; if (v) return v; } catch (e) { }
    try { if (W.__ML73_VER__) return 'v' + W.__ML73_VER__; } catch (e) { }
    return '';
  }

  /* ---------- 1. 错误收集 ---------- */
  var ERRS = [];
  function loadErrs() {
    try { ERRS = JSON.parse(localStorage.getItem('73ml.errs') || '[]'); } catch (e) { ERRS = []; }
  }
  var saveTimer = null;
  function saveErrs() {
    if (saveTimer) return;                       // 2 秒内只写一次，避免刷屏时同步写盘卡死
    saveTimer = setTimeout(function () {
      saveTimer = null;
      try { localStorage.setItem('73ml.errs', JSON.stringify(ERRS.slice(-20))); } catch (e) { }
    }, 2000);
  }
  function pushErr(kind, msg, stack) {
    var text = String(msg).slice(0, 400);
    var last = ERRS[ERRS.length - 1];
    if (last && last.kind === kind && last.msg === text) return;   // 重复错误不重复记
    ERRS.push({ t: Date.now(), kind: kind, msg: text, stack: String(stack || '').slice(0, 600) });
    if (ERRS.length > 20) ERRS = ERRS.slice(-20);
    saveErrs();
  }
  function installErrorHooks() {
    loadErrs();
    W.addEventListener('error', function (e) {
      pushErr('error', (e && e.message) || 'unknown', (e && e.error && e.error.stack) || '');
    });
    W.addEventListener('unhandledrejection', function (e) {
      var r = e && e.reason;
      pushErr('promise', (r && r.message) || String(r || ''), (r && r.stack) || '');
    });
    var ce = console.error;
    console.error = function () {
      try { pushErr('console', Array.prototype.join.call(arguments, ' '), ''); } catch (e) { }
      return ce.apply(console, arguments);
    };
  }

  /* ---------- 2. V20 视觉 ---------- */
  function injectV20() {
    if ($('ml73V20')) return;
    var st = document.createElement('style');
    st.id = 'ml73V20';
    st.textContent = [
      ':root{--v20-accent:#37e0c8;--v20-accent2:#6d8bff;--v20-text:#eef4fb;--v20-sub:#8ba0ba;',
      '  --v20-line:rgba(255,255,255,.09);--v20-surface:rgba(255,255,255,.05);--v20-r:22px}',
      /* 顶栏 */
      'body.v20 .ml73-hero{position:relative;overflow:hidden;border-radius:26px;padding:20px 20px 18px;margin:0 0 14px;',
      '  background:linear-gradient(135deg,rgba(55,224,200,.16),rgba(109,139,255,.14) 52%,rgba(255,255,255,.04));',
      '  border:1px solid rgba(255,255,255,.12);box-shadow:0 18px 40px -22px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.25)}',
      'body.v20 .ml73-hero h1{margin:0;font-size:21px;letter-spacing:.4px;font-weight:800;',
      '  background:linear-gradient(92deg,#fff,#b9f6ec 40%,#c8d4ff);-webkit-background-clip:text;background-clip:text;color:transparent}',
      'body.v20 .ml73-hero .sub{margin-top:6px;font-size:12.5px;color:var(--v20-sub)}',
      'body.v20 .ml73-hero .dots{position:absolute;right:-30px;top:-30px;width:150px;height:150px;border-radius:50%;',
      '  background:radial-gradient(circle,rgba(55,224,200,.35),transparent 68%);filter:blur(2px);pointer-events:none}',
      'body.v20 .ml73-hero .row{display:flex;gap:10px;margin-top:14px;flex-wrap:wrap}',
      'body.v20 .ml73-chip{padding:6px 12px;border-radius:999px;font-size:12px;border:1px solid rgba(255,255,255,.16);',
      '  background:rgba(255,255,255,.07);color:#d7e4f2}',
      /* 卡片 */
      'body.v20 .card{border-radius:var(--v20-r);background:linear-gradient(160deg,rgba(255,255,255,.075),rgba(255,255,255,.028));',
      '  border:1px solid var(--v20-line);box-shadow:0 12px 30px -20px rgba(0,0,0,.9),inset 0 1px 0 rgba(255,255,255,.10);',
      '  padding:16px 16px 14px;margin-bottom:12px;contain:paint}',
      'body.v20 .card-h{align-items:center;padding-bottom:10px;margin-bottom:10px;border-bottom:1px solid rgba(255,255,255,.07)}',
      'body.v20 .card-h h3{font-size:15px;font-weight:700;letter-spacing:.2px;display:flex;align-items:center;gap:7px}',
      'body.v20 .card-h h3::before{content:"";width:3px;height:14px;border-radius:2px;',
      '  background:linear-gradient(180deg,var(--v20-accent),var(--v20-accent2))}',
      'body.v20 .note{font-size:12.5px;line-height:1.65;color:var(--v20-sub)}',
      'body.v20 .tip{font-size:11.5px;color:var(--v20-sub);opacity:.9}',
      /* 按钮 */
      'body.v20 .btn{border-radius:999px;padding:9px 17px;font-size:13px;font-weight:600;letter-spacing:.2px;',
      '  border:1px solid rgba(255,255,255,.15);background:rgba(255,255,255,.07);color:var(--v20-text);',
      '  transition:transform .14s cubic-bezier(.2,.9,.3,1.4),background .2s,box-shadow .2s}',
      'body.v20 .btn:active{transform:scale(.955)}',
      'body.v20 .btn.primary{background:linear-gradient(135deg,var(--v20-accent),#54b6ff);color:#03151a;border:0;',
      '  box-shadow:0 8px 22px -10px rgba(55,224,200,.75)}',
      'body.v20 .btn.ghost{background:transparent;border-color:rgba(255,255,255,.16);color:var(--v20-sub)}',
      'body.v20 .btn.small{padding:6px 12px;font-size:12px}',
      /* 输入 */
      'body.v20 input,body.v20 select,body.v20 textarea{border-radius:14px;border:1px solid rgba(255,255,255,.13);',
      '  background:rgba(255,255,255,.06);padding:10px 12px;color:var(--v20-text);font-size:13px}',
      'body.v20 input:focus,body.v20 textarea:focus{outline:none;border-color:rgba(55,224,200,.55);',
      '  box-shadow:0 0 0 3px rgba(55,224,200,.13)}',
      /* 导航：横向胶囊 */
      'body.v20 .sk-nav{display:flex!important;gap:8px;overflow-x:auto;padding:2px 0 10px;margin:0 0 6px;',
      '  -webkit-overflow-scrolling:touch;scrollbar-width:none}',
      'body.v20 .sk-nav::-webkit-scrollbar{display:none}',
      'body.v20 .sk-nav a,body.v20 .sk-nav button,body.v20 .sk-nav li{flex:0 0 auto;border-radius:999px!important;',
      '  padding:7px 14px!important;font-size:12.5px!important;border:1px solid rgba(255,255,255,.12)!important;',
      '  background:rgba(255,255,255,.05)!important;white-space:nowrap;transition:background .2s,color .2s}',
      'body.v20 .sk-nav a.on,body.v20 .sk-nav button.on,body.v20 .sk-nav .on{',
      '  background:linear-gradient(135deg,rgba(55,224,200,.9),rgba(109,139,255,.85))!important;color:#04161c!important;font-weight:700}',
      /* 底部标签 */
      'body.v20 .ml73-tabs button{border-radius:999px;font-weight:600}',
      /* 反馈 */
      '.v20-fb-types{display:flex;gap:8px;flex-wrap:wrap;margin:6px 0 12px}',
      '.v20-fb-types button{border-radius:999px;padding:7px 14px;font-size:12.5px;border:1px solid rgba(255,255,255,.14);',
      '  background:rgba(255,255,255,.05);color:#cfdceb}',
      '.v20-fb-types button.on{background:linear-gradient(135deg,rgba(55,224,200,.85),rgba(109,139,255,.8));',
      '  color:#04161c;font-weight:700;border-color:transparent}',
      '.v20-fb-diag{font-size:11.5px;color:#7d90a8;line-height:1.7;background:rgba(0,0,0,.22);',
      '  border-radius:14px;padding:10px 12px;margin-top:10px;white-space:pre-wrap;max-height:140px;overflow:auto}'
    ].join('\n');
    document.head.appendChild(st);
    document.body.classList.add('v20');
  }

  function buildHero() {
    if ($('ml73Hero')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var h = document.createElement('div');
    h.className = 'ml73-hero';
    h.id = 'ml73Hero';
    h.innerHTML = '<div class="dots"></div><h1>73ML 存档修改器</h1>' +
      '<div class="sub" id="v20Sub">本机解析 · 不上传</div>' +
      '<div class="row"><span class="ml73-chip" id="v20Ver">—</span>' +
      '<span class="ml73-chip" id="v20Dev">设备 —</span>' +
      '<span class="ml73-chip" id="v20State">就绪</span></div>';
    host.insertBefore(h, host.firstChild);
    setTimeout(function () {
      var v = appVer(); if (v) $('v20Ver').textContent = v;
      var d = deviceCode(); if (d) $('v20Dev').textContent = '设备 ' + d;
      try {
        var sub = $('v20Sub');
        var m = /v?(\d+\.\d+)/.exec(v || '');
        if (sub) sub.textContent = '本机解析 · 不上传' + (m ? ' · V' + m[1] : '');
      } catch (e) { }
    }, 400);
  }

  /* ---------- 3. Bug 反馈 ---------- */
  var FB_TYPES = [['crash', '闪退'], ['data', '数据错误'], ['ui', '界面问题'], ['idea', '功能建议']];
  var fbType = 'crash';

  function diagText() {
    var d = {};
    try { d['版本'] = appVer(); } catch (e) { d['版本'] = '?'; }
    try { d['设备码'] = deviceCode(); } catch (e) { d['设备码'] = '?'; }
    try { d['页面'] = String(location.href).slice(0, 80); } catch (e) { }
    try { d['时间'] = new Date().toLocaleString(); } catch (e) { }
    try { d['已加载存档'] = (W.__73ML__ && W.__73ML__.state && W.__73ML__.state.doc) ? '是' : '否'; } catch (e) { d['已加载存档'] = '?'; }
    try { d['最近错误'] = ERRS.slice(-5).map(function (e) { return e.kind + ': ' + e.msg; }); } catch (e) { d['最近错误'] = []; }
    try { return JSON.stringify(d, null, 2); } catch (e) { return '{}'; }
  }

  function buildFeedback() {
    if (window.__ML73_LITE) return;   // V22 已移除
    if ($('ml73Fb')) return;
    var page = document.createElement('div');
    page.id = 'ml73Fb';
    page.className = 'ml-page';
    page.style.display = 'none';
    page.innerHTML =
      '<div class="card"><div class="card-h"><h3>🐞 反馈</h3><span class="tip" id="v20FbTip">—</span></div>' +
      '<div class="note">描述你遇到的问题。设备信息和最近错误会自动附上，方便定位。</div>' +
      '<div class="v20-fb-types" id="v20FbTypes"></div>' +
      '<div class="field"><label>标题</label><input id="v20FbTitle" placeholder="一句话说明问题"></div>' +
      '<div class="field"><label>详细描述</label><textarea id="v20FbBody" rows="5" placeholder="什么时候、做了什么、看到什么"></textarea></div>' +
      '<div class="field"><label>联系方式 <span class="unit">可选</span></label><input id="v20FbContact" placeholder="邮箱 / QQ / 其他"></div>' +
      '<div class="note">自动附带的信息（可编辑）：</div>' +
      '<div class="v20-fb-diag" id="v20FbDiag"></div>' +
      '<div class="row-actions" style="margin-top:12px"><button class="btn primary" id="v20FbSend" type="button">提交反馈</button>' +
      '<button class="btn" id="v20FbCopy" type="button">复制内容</button></div>' +
      '<div class="note" id="v20FbMsg">—</div></div>';
    document.body.appendChild(page);

    var box = $('v20FbTypes');
    FB_TYPES.forEach(function (t) {
      var b = document.createElement('button');
      b.type = 'button'; b.textContent = t[1]; b.dataset.k = t[0];
      if (t[0] === fbType) b.classList.add('on');
      b.addEventListener('click', function () {
        fbType = t[0];
        [].forEach.call(box.children, function (x) { x.classList.toggle('on', x === b); });
      });
      box.appendChild(b);
    });

    $('v20FbDiag').textContent = diagText();

    function payload() {
      var title = String($('v20FbTitle').value || '').trim();
      var body = String($('v20FbBody').value || '').trim();
      var contact = String($('v20FbContact').value || '').trim();
      var typeName = (FB_TYPES.filter(function (t) { return t[0] === fbType; })[0] || ['', '其它'])[1];
      return {
        type: fbType, typeName: typeName, title: title, body: body, contact: contact,
        diag: $('v20FbDiag').textContent
      };
    }

    $('v20FbCopy').addEventListener('click', function () {
      var p = payload();
      var txt = '[反馈][' + p.typeName + '] ' + p.title + '\n\n' + p.body + '\n\n联系方式：' + p.contact + '\n\n' + p.diag;
      try { if (navigator.clipboard) navigator.clipboard.writeText(txt); } catch (e) { }
      if (has('copyText')) { try { bridge().copyText(txt); } catch (e) { } }
      toast('已复制，可直接发给我');
    });

    $('v20FbSend').addEventListener('click', function () {
      var p = payload();
      if (!p.title) { toast('先写个标题'); return; }
      if (!p.body) { toast('写点详细描述'); return; }
      var base = apiBase();
      var b = bridge();
      var md = '**类型**：' + p.typeName + '\n\n**描述**：\n' + p.body +
        (p.contact ? '\n\n**联系方式**：' + p.contact : '') +
        '\n\n---\n```json\n' + p.diag + '\n```';

      function done(ok, msg) {
        $('v20FbMsg').textContent = msg;
        if (ok) { $('v20FbTitle').value = ''; $('v20FbBody').value = ''; toast('已提交，谢谢！'); }
      }

      // 1) 有授权服务器 → 交给服务器
      if (base && b && typeof b.netAsync === 'function') {
        $('v20FbMsg').textContent = '提交中…';
        mlNet('POST', base + '/api/feedback', '', JSON.stringify({ title: p.title, body: md, type: p.type }))
          .then(function (r) {
            var j = null; try { j = JSON.parse(r); } catch (e) { }
            if (j && j.ok) { done(true, '已提交到服务器' + (j.issue ? '（#' + j.issue + '）' : '')); return; }
            done(false, '提交失败：' + ((j && j.reason) || String(r).slice(0, 60)));
          });
        return;
      }

      // 2) 管理员令牌 → 直接建 Issue
      var tk = '';
      try { tk = localStorage.getItem('73ml.adminToken') || ''; } catch (e) { }
      if (tk && b && typeof b.netAsync === 'function') {
        $('v20FbMsg').textContent = '提交中…';
        var repo = 'Rylove666/73football-';
        try { repo = localStorage.getItem('73ml.commRepo') || repo; } catch (e) { }
        mlNet('POST', 'https://api.github.com/repos/' + repo + '/issues', tk,
          JSON.stringify({ title: '[反馈][' + p.typeName + '] ' + p.title, body: md }))
          .then(function (r) {
            var j = null; try { j = JSON.parse(r); } catch (e) { }
            if (j && j.number) { done(true, '已提交 #' + j.number); return; }
            done(false, '提交失败：' + ((j && j.message) || String(r).slice(0, 60)));
          });
        return;
      }

      done(false, '没有可用的提交通道：请先复制内容发给我，或在「更新设置」里配置授权服务器');
    });
  }

  /* ---------- 4. 标签页：统一控制，只有一个页面可见 ---------- */
  function showPage(key) {
    var main = document.querySelector('main') || document.body;
    var comm = $('ml73Comm');
    var fb = $('ml73Fb');
    if (main) main.style.display = (key === 'edit') ? '' : 'none';
    if (comm) comm.style.display = (key === 'comm') ? '' : 'none';
    if (fb) fb.style.display = (key === 'fb') ? '' : 'none';
    var nav = $('ml73Tabs');
    if (nav) {
      [].forEach.call(nav.children, function (b) {
        b.classList.toggle('on', b.getAttribute('data-t') === key);
      });
    }
    if (key === 'fb' && fb) {
      $('v20FbDiag').textContent = '收集诊断信息…';
      setTimeout(function () {
        try { $('v20FbDiag').textContent = diagText(); } catch (e) { $('v20FbDiag').textContent = '收集失败'; }
      }, 30);
    }
    if (key === 'comm' && comm && comm._load) { try { comm._load(); } catch (e) { } }
  }

  function extendTabs() {
    var nav = $('ml73Tabs');
    if (!nav) return;
    if (!$('v20TabFb')) {
      var b = document.createElement('button');
      b.id = 'v20TabFb';
      b.type = 'button';
      b.setAttribute('data-t', 'fb');
      b.textContent = '反馈';
      nav.appendChild(b);
    }
    if (nav.dataset.v20bound === '1') return;
    nav.dataset.v20bound = '1';
    // 捕获阶段接管：阻止旧的切换逻辑，避免两个监听器打架
    nav.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('button') : null;
      if (!t) return;
      var key = t.getAttribute('data-t');
      if (!key) return;
      e.stopPropagation();
      e.preventDefault();
      showPage(key);
    }, true);
  }

  function init() {
    injectV20();
    installErrorHooks();
    buildHero();
    buildFeedback();
    extendTabs();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V21：存档修复（按之前手工修复的规则内建） ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }
  function stateDoc() {
    try { return (W.__73ML__ && W.__73ML__.state && W.__73ML__.state.doc) || null; } catch (e) { return null; }
  }
  function num(v) { return (typeof v === 'number' && isFinite(v)) ? v : null; }

  var MAX_CA = 200;   // 世界库里 CA/PA 的最高合法值
  var MAX_BUDGET = 1e13;

  /* ---------- 体检：只报告，不修改 ---------- */
  function inspect(d) {
    var out = [];
    if (!d || !d.tables) return out;
    var team = String((d.summary || {}).team || '');
    var season = Number((d.summary || {}).season || 1);
    var round = Number((d.summary || {}).round || 1);

    // 1) CA/PA 越界
    var rows = (d.tables.gameplayers || {}).rows || [];
    var over = [];
    for (var i = 0; i < rows.length; i++) {
      var p;
      try { p = JSON.parse(rows[i][2]); } catch (e) { out.push({ lv: 'bad', kind: 'parse', text: '球员行 ' + rows[i][0] + ' 的 JSON 解析失败' }); continue; }
      var c = p._iml_ca || {};
      if (num(c.ca) > MAX_CA || num(c.pa) > MAX_CA) {
        over.push((p.name || ('#' + rows[i][0])) + ' ' + (c.ca || '?') + '/' + (c.pa || '?'));
      }
    }
    if (over.length) out.push({ lv: 'fix', kind: 'ca', text: 'CA/PA 越界 ' + over.length + ' 人（上限 ' + MAX_CA + '）：' + over.slice(0, 4).join('、') + (over.length > 4 ? '…' : '') });

    // 2) 跨赛季统计
    ['iml_rating_rounds', 'iml_player_ratings', 'iml_match_telemetry'].forEach(function (t) {
      var tab = (d.tables || {})[t];
      if (!tab || !tab.rows) return;
      var cols = tab.cols || [];
      var si = cols.indexOf('season'), fi = cols.indexOf('fixture');
      if (si < 0 || fi < 0) return;
      var bad = 0, seasons = {};
      tab.rows.forEach(function (r) {
        if (!Array.isArray(r)) return;
        if (Number(r[si]) !== season || Number(r[fi]) >= round) { bad++; seasons[r[si]] = 1; }
      });
      if (bad) out.push({ lv: 'fix', kind: 'stats', table: t, text: t + '：' + bad + ' 行不属于当前进度（S' + season + ' 第 ' + round + ' 轮前），涉及赛季 ' + Object.keys(seasons).join('/') });
    });

    // 3) 名册映射
    try {
      var audit = W.mlAuditMaps && W.mlAuditMaps(d);
      if (audit && audit.issues && audit.issues.length) {
        var miss = audit.issues.filter(function (x) { return x.level === 'bad' || x.level === 'warn'; });
        if (miss.length) out.push({ lv: 'fix', kind: 'maps', text: '名册映射有 ' + miss.length + ' 处不一致（' + miss[0].text + '）' });
      }
    } catch (e) { }

    // 4) 预算浮点残留
    try {
      var fin = JSON.parse((d.meta || {}).iml_finance_v1 || '{}');
      var b = num(fin.budget);
      if (b !== null && (Math.abs(b - Math.round(b)) > 1e-6 || b > MAX_BUDGET)) {
        out.push({ lv: 'fix', kind: 'budget', text: '转会预算 ' + b + ' 不是正常整数（浮点残留/超上限）' });
      }
    } catch (e) { }

    // 5) 重复号码
    var nums = {};
    var dup = [];
    rows.forEach(function (r) {
      var p;
      try { p = JSON.parse(r[2]); } catch (e) { return; }
      var n = num(p.number);
      if (n === null) return;
      if (nums[n]) dup.push(n); else nums[n] = 1;
    });
    if (dup.length) out.push({ lv: 'fix', kind: 'number', text: '号码重复：' + dup.join('、') });

    // 6) 阵容超编（只报告，需要用户决定裁谁）
    try {
      var sq = JSON.parse(((d.tables.squads || {}).rows || [])[0][1]).squad_data.player_list || [];
      var world = JSON.parse((d.meta || {}).iml_world_v1 || '{}');
      var cap = Number(((world.clubs || {})[team] || {}).n) || 30;
      if (sq.length > cap) out.push({ lv: 'warn', kind: 'cap', text: '阵容 ' + sq.length + ' 人超过上限 ' + cap + '，游戏可能判「替补超额」（需要你自己决定卖掉谁）' });
    } catch (e) { }

    // 7) 成长条目缺失（只报告）
    try {
      var pot = JSON.parse((d.meta || {}).iml_growth_v1 || '{}').pot || {};
      var lack = rows.filter(function (r) { return !pot[String(r[0])]; }).length;
      if (lack > 0) out.push({ lv: 'warn', kind: 'growth', text: '成长条目缺 ' + lack + ' 条（原档自带，补要按 CA/PA 造数据，这里不动）' });
    } catch (e) { }

    return out;
  }

  /* ---------- 修复：按规则改，返回修改日志 ---------- */
  function repair(d) {
    var log = [];
    if (!d || !d.tables) return log;
    var team = String((d.summary || {}).team || '');
    var season = Number((d.summary || {}).season || 1);
    var round = Number((d.summary || {}).round || 1);

    // 1) CA/PA 压回上限
    var rows = (d.tables.gameplayers || {}).rows || [];
    var fixed = 0;
    rows.forEach(function (r) {
      var p;
      try { p = JSON.parse(r[2]); } catch (e) { return; }
      var c = p._iml_ca;
      if (!c) return;
      var ch = false;
      if (num(c.ca) > MAX_CA) { c.ca = MAX_CA; ch = true; }
      if (num(c.pa) > MAX_CA) { c.pa = MAX_CA; ch = true; }
      if (ch) { r[2] = JSON.stringify(p); fixed++; }
    });
    if (fixed) log.push('CA/PA 越界：' + fixed + ' 人压回 ' + MAX_CA);

    // 2) 清理跨赛季统计
    ['iml_rating_rounds', 'iml_player_ratings', 'iml_match_telemetry'].forEach(function (t) {
      var tab = (d.tables || {})[t];
      if (!tab || !tab.rows) return;
      var cols = tab.cols || [];
      var si = cols.indexOf('season'), fi = cols.indexOf('fixture');
      if (si < 0 || fi < 0) return;
      var before = tab.rows.length;
      tab.rows = tab.rows.filter(function (r) {
        return Array.isArray(r) && Number(r[si]) === season && Number(r[fi]) < round;
      });
      if (tab.rows.length !== before) log.push(t + '：' + before + ' → ' + tab.rows.length + ' 行（只留当前赛季已踢轮次）');
    });

    // 3) 名册映射重建
    try {
      if (W.mlRepairMaps) {
        var rep = W.mlRepairMaps(d);
        if (rep && rep.fixed) log.push('名册映射：补齐 ' + rep.fixed + ' 人' + (rep.skipped ? '（跳过 ' + rep.skipped + '）' : ''));
      }
    } catch (e) { log.push('名册映射修复失败：' + (e.message || e)); }

    // 4) 预算归整
    try {
      var fin = JSON.parse((d.meta || {}).iml_finance_v1 || '{}');
      var b = num(fin.budget);
      if (b !== null && (Math.abs(b - Math.round(b)) > 1e-6 || b > MAX_BUDGET)) {
        var nb = Math.min(Math.round(b), MAX_BUDGET);
        fin.budget = nb;
        d.meta.iml_finance_v1 = JSON.stringify(fin);
        log.push('转会预算 ' + b + ' → ' + nb);
      }
    } catch (e) { }

    // 5) 重复号码重排
    try {
      var seen = {}, changed = 0;
      var next = 1;
      rows.forEach(function (r) {
        var p;
        try { p = JSON.parse(r[2]); } catch (e) { return; }
        var n = num(p.number);
        if (n === null) return;
        if (seen[n]) {
          while (seen[next] || next === n) next++;
          p.number = next;
          seen[next] = 1;
          r[2] = JSON.stringify(p);
          changed++;
        } else seen[n] = 1;
      });
      if (changed) log.push('重复号码：重新分配 ' + changed + ' 个');
    } catch (e) { }

    return log;
  }

  /* ---------- 界面 ---------- */
  function buildPanel() {
    if ($('ml73RepairCard')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var c = document.createElement('section');
    c.className = 'card';
    c.id = 'ml73RepairCard';
    c.innerHTML =
      '<div class="card-h"><h3>🩺 存档修复</h3><span class="tip" id="ml73RepairTip">先载入存档</span></div>' +
      '<div class="note">按经验规则自动检查并修复：CA/PA 越界、跨赛季残留统计、名册映射缺失、预算浮点残留、重复号码。' +
      '修复只改内存，<b>记得回「导出」保存</b>。</div>' +
      '<div class="row-actions" style="margin-top:10px">' +
      '<button class="btn" id="ml73RepairScan" type="button">体检</button>' +
      '<button class="btn primary" id="ml73RepairGo" type="button">一键修复</button></div>' +
      '<div class="note" id="ml73RepairList" style="margin-top:10px">—</div>';
    var hero = $('ml73Hero');
    if (hero && hero.nextSibling) host.insertBefore(c, hero.nextSibling);
    else host.appendChild(c);

    function render(list) {
      if (!list.length) { $('ml73RepairList').textContent = '✅ 没发现问题'; return; }
      var html = list.map(function (x) {
        var icon = x.lv === 'fix' ? '🔧' : (x.lv === 'bad' ? '⛔' : '⚠️');
        return icon + ' ' + escape(x.text);
      }).join('\n');
      $('ml73RepairList').textContent = html;
    }
    function escape(s) { return String(s).replace(/[<>&]/g, function (m) { return { '<': '&lt;', '>': '&gt;', '&': '&amp;' }[m]; }); }

    $('ml73RepairScan').addEventListener('click', function () {
      var d = stateDoc();
      if (!d) { toast('先载入存档'); return; }
      var list = inspect(d);
      $('ml73RepairTip').textContent = list.length + ' 个问题';
      render(list);
      toast(list.length ? ('发现 ' + list.length + ' 个问题') : '没发现问题');
    });

    $('ml73RepairGo').addEventListener('click', function () {
      var d = stateDoc();
      if (!d) { toast('先载入存档'); return; }
      var before = inspect(d);
      if (!before.length) { toast('没发现问题，不用修'); return; }
      var logs = repair(d);
      try { if (W.touch) W.touch(); } catch (e) { }
      try { if (W.renderAll) W.renderAll(); } catch (e) { }
      var after = inspect(d);
      $('ml73RepairTip').textContent = logs.length ? ('已修复 ' + logs.length + ' 项') : '没有可修的项';
      $('ml73RepairList').textContent = (logs.length ? logs.map(function (s) { return '✅ ' + s; }).join('\n') : '（没有改动）') +
        '\n\n剩余提示：\n' + (after.length ? after.map(function (x) { return (x.lv === 'warn' ? '⚠️ ' : '🔧 ') + x.text; }).join('\n') : '无') +
        '\n\n记得去「导出」保存存档。';
      toast(logs.length ? ('修复了 ' + logs.length + ' 项') : '没有改动');
    });
  }

  function init() {
    try { buildPanel(); } catch (e) { }
    W.mlInspectSave = inspect;
    W.mlRepairSave = repair;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V21.2：轻量更新（页面补丁，不重装 APK） ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function has(fn) { var b = bridge(); return !!(b && typeof b[fn] === 'function'); }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2600);
  }

  var REPO = 'Rylove666/73football-';
  function repo() { try { return localStorage.getItem('73ml.commRepo') || REPO; } catch (e) { return REPO; } }
  function cdnHosts() { return ['gcore.jsdelivr.net', 'fastly.jsdelivr.net', 'cdn.jsdelivr.net']; }

  /* 远端页面版本清单：page/version.json */
  function versionUrls() {
    var base = 'https://api.github.com/repos/' + repo() + '/contents/page/version.json';
    var out = [base];
    cdnHosts().forEach(function (h) {
      out.push('https://' + h + '/gh/' + repo() + '@main/page/version.json?t=' + Date.now());
    });
    return out;
  }

  function fetchFirst(urls, idx, cb) {
    if (idx >= urls.length) { cb(null); return; }
    var b = bridge();
    if (!b || typeof b.netAsync !== 'function') { cb(null); return; }
    W.mlNet('GET', urls[idx]).then(function (txt) {
      var obj = null;
      try {
        var j = JSON.parse(txt);
        if (j && j.content) {
          // GitHub contents API：base64 包装
          var dec = atob(String(j.content).replace(/\s/g, ''));
          obj = JSON.parse(decodeURIComponent(escape(dec)));
        } else {
          obj = j;
        }
      } catch (e) { obj = null; }
      if (!obj || !obj.version) { fetchFirst(urls, idx + 1, cb); return; }
      cb(obj);
    });
  }

  function pageUrl(ver, commit) {
    // 用提交号做 ref：URL 唯一，CDN 不会把旧页面缓存回来
    var ref = commit || 'main';
    var p = 'page/index.html';
    return 'https://gcore.jsdelivr.net/gh/' + repo() + '@' + ref + '/' + p;
  }

  function localVer() {
    try { return (has('pageVersion') && bridge().pageVersion()) || localStorage.getItem('73ml.pageVer') || ''; } catch (e) { return ''; }
  }

  function applyBundle(ver, commit) {
    toast('正在下载页面补丁…');
    W.mlNet('GET', pageUrl(ver, commit), '', '', '', '').then(function (html) {
      if (!html || html.length < 5000) { toast('补丁下载失败'); return; }
      if (!has('installPage')) { toast('当前版本不支持轻量更新（需要 21.2 以上）'); return; }
      var ok = false;
      try { ok = !!bridge().installPage(html); } catch (e) { ok = false; }
      if (!ok) { toast('补丁写入失败'); return; }
      try {
        localStorage.setItem('73ml.pageVer', ver);
        if (has('setPageVersion')) bridge().setPageVersion(ver);
      } catch (e) { }
      toast('页面补丁已装好，正在重载…');
      setTimeout(function () { location.reload(); }, 900);
    });
  }

  function check(manual) {
    var urls = versionUrls();
    if (manual) toast('正在检查页面补丁…');
    fetchFirst(urls, 0, function (obj) {
      if (!obj) { if (manual) toast('拿不到页面版本信息'); return; }
      var remote = String(obj.version || '');
      var mine = localVer();
      if (!remote) { if (manual) toast('版本信息格式不对'); return; }
      if (!mine || remote !== mine) {
        if (manual) {
          if (confirm('发现页面补丁 ' + remote + '（' + (obj.note || '小更新') + '）\n\n' +
            '大小约 ' + (obj.size ? Math.round(obj.size / 1024) + ' KB' : '很小') + '，不需要重装 APK。\n\n立即更新？')) {
            applyBundle(remote, obj.commit);
          }
        } else {
          applyBundle(remote, obj.commit);
        }
      } else if (manual) {
        toast('页面已是最新（' + mine + '）');
      }
    });
  }

  function buildPanel() {
    var card = $('ml73UpdCard');
    if (!card || $('ml73PageUpd')) return;
    var box = document.createElement('div');
    box.id = 'ml73PageUpd';
    box.innerHTML =
      '<div class="note" style="margin-top:12px"><b>轻量更新</b>：只换界面逻辑，不用重装 APK（通常几十 KB）。' +
      '需要改原生功能时才走上面的完整更新。</div>' +
      '<div class="row-actions"><button class="btn" id="ml73PageCheck" type="button">检查页面补丁</button>' +
      '<button class="btn ghost" id="ml73PageAuto" type="button">自动检查：开</button></div>' +
      '<div class="note" id="ml73PageState">当前页面：' + (localVer() || '内置版') + '</div>';
    card.appendChild(box);

    function paintAuto() {
      var on = true;
      try { on = localStorage.getItem('73ml.pageAuto') !== '0'; } catch (e) { }
      $('ml73PageAuto').textContent = '自动检查：' + (on ? '开' : '关');
      $('ml73PageAuto').classList.toggle('primary', on);
    }
    paintAuto();

    $('ml73PageCheck').addEventListener('click', function () { check(true); });
    $('ml73PageAuto').addEventListener('click', function () {
      var on = true;
      try { on = localStorage.getItem('73ml.pageAuto') !== '0'; } catch (e) { }
      try { localStorage.setItem('73ml.pageAuto', on ? '0' : '1'); } catch (e) { }
      paintAuto();
      toast(on ? '已关闭自动检查' : '已开启自动检查');
    });

    // 启动后静默检查一次（6 小时冷却），有新补丁直接装
    var last = 0;
    try { last = Number(localStorage.getItem('73ml.pageCheckedAt') || 0); } catch (e) { }
    var auto = true;
    try { auto = localStorage.getItem('73ml.pageAuto') !== '0'; } catch (e) { }
    if (auto && Date.now() - last > 6 * 3600 * 1000) {
      setTimeout(function () {
        try { localStorage.setItem('73ml.pageCheckedAt', String(Date.now())); } catch (e) { }
        check(false);
      }, 3000);
    }
  }

  function init() {
    try { buildPanel(); } catch (e) { }
    W.mlCheckPage = check;
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();


/* ================= V22：在线版入口 ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  var LINKS = [
    {
      id: 'web-new',
      title: '73ML 在线版',
      desc: '网页版存档修改器（新版），支持 .imlsave / .save / .json / .gz',
      url: 'https://4mnk4errq1335.doubao.link/app/app_17kb1c41x0x'
    },
    {
      id: 'web-old',
      title: '73ML 在线版（旧）',
      desc: '之前那套线上页面，接口不变',
      url: 'https://4mnjurrvd0ghe.doubao.link/app/app_17kaz7n2yxu'
    }
  ];

  function openUrl(u) {
    var b = bridge();
    try { if (W.mlDiag) W.mlDiag('openUrl', u + ' | openInApp=' + !!(b && typeof b.openInApp === 'function')); } catch (e0) { }
    // 优先在 App 内直接打开（返回键可退回存档页）
    if (b && typeof b.openInApp === 'function') {
      try { b.openInApp(u); toast('正在打开，按返回键可回来'); return; }
      catch (e) {
        W.__ml73OpenErr = (e && e.message ? e.message : String(e));
        try { if (W.mlDiag) W.mlDiag('openInApp失败', W.__ml73OpenErr); } catch (e3) { }
        toast('内嵌打开失败：' + W.__ml73OpenErr);
        try { diag(); } catch (e2) { }
        return;
      }
    }
    if (b && typeof b.openExternal === 'function') {
      try { b.openExternal(u); toast('已用浏览器打开'); return; } catch (e) { }
    }
    if (b && typeof b.openUrl === 'function') {
      try { b.openUrl(u); toast('已打开'); return; } catch (e) { }
    }
    try { W.open(u, '_blank'); toast('已在新窗口打开'); } catch (e) { toast('打开失败：' + u); }
  }

  function copyUrl(u) {
    var b = bridge();
    if (b && typeof b.copyText === 'function') {
      try { b.copyText(u); toast('链接已复制'); return; } catch (e) { }
    }
    try { if (navigator.clipboard) navigator.clipboard.writeText(u); toast('链接已复制'); } catch (e) { toast('复制失败：' + u); }
  }

  function build() {
    if ($('ml73WebCard')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;

    var c = document.createElement('section');
    c.className = 'card';
    c.id = 'ml73WebCard';
    c.innerHTML = '<div class="card-h"><h3>🌐 在线版入口</h3><span class="tip">同一套存档格式</span></div>' +
      LINKS.map(function (l) {
        return '<div class="note" style="margin-top:10px"><b>' + l.title + '</b>　' + l.desc + '</div>' +
          '<div class="note" id="' + l.id + 'Url" style="font-size:11px;word-break:break-all;opacity:.75">' + l.url + '</div>' +
          '<div class="row-actions" style="margin-top:6px">' +
          '<button class="btn primary" data-open="' + l.id + '" type="button">直接打开</button>' +
          '<button class="btn ghost" data-copy="' + l.id + '" type="button">复制链接</button></div>';
      }).join('') +
      '<div class="note" style="margin-top:12px">点「直接打开」会在 App 内加载，按返回键回到本页。在线版和本 App 读写同一种 .imlsave，改完在任意一边导出都能用。</div>' +
      '<div class="note" id="ml73WebDiag" style="font-size:11px;opacity:.75">—</div>';

    try {
      var hero = $('ml73Hero');
      if (hero && hero.parentNode) hero.insertAdjacentElement('afterend', c);
      else if (host.firstChild) host.insertBefore(c, host.firstChild);
      else host.appendChild(c);
    } catch (e) { host.appendChild(c); }

    [].forEach.call(c.querySelectorAll('[data-open]'), function (btn) {
      btn.addEventListener('click', function () {
        var l = LINKS.filter(function (x) { return x.id === btn.getAttribute('data-open'); })[0];
        if (l) openUrl(l.url);
      });
    });
    [].forEach.call(c.querySelectorAll('[data-copy]'), function (btn) {
      btn.addEventListener('click', function () {
        var l = LINKS.filter(function (x) { return x.id === btn.getAttribute('data-copy'); })[0];
        if (l) copyUrl(l.url);
      });
    });
    // 长按链接也能复制
    LINKS.forEach(function (l) {
      var el = $(l.id + 'Url');
      if (!el) return;
      var timer = null;
      el.addEventListener('touchstart', function () { timer = setTimeout(function () { copyUrl(l.url); }, 600); }, { passive: true });
      ['touchend', 'touchmove', 'touchcancel'].forEach(function (ev) {
        el.addEventListener(ev, function () { if (timer) { clearTimeout(timer); timer = null; } }, { passive: true });
      });
    });
  }

  function topbarEntry() {
    if (window.__ML73_LITE) return;   // V22 已移除顶栏按钮
    if ($('ml73WebBtn')) return;
    var bar = document.querySelector('.sk-topbar, .topbar, header .bar, header');
    if (!bar) return;
    var b = document.createElement('button');
    b.id = 'ml73WebBtn';
    b.type = 'button';
    b.className = 'btn small';
    b.textContent = '在线版';
    b.style.marginLeft = '6px';
    b.addEventListener('click', function () { openUrl(LINKS[0].url); });
    var anchor = $('btnReload') || $('btnCheckUpd') || null;
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(b, anchor);
    else bar.appendChild(b);
  }

  function diag() {
    var b = bridge();
    var ok = !!(b && typeof b.openInApp === 'function');
    var ver = '';
    try { ver = (b && typeof b.getAppInfo === 'function') ? String(b.getAppInfo() || '') : ''; } catch (e) { }
    var el = $('ml73WebDiag');
    if (el) el.textContent = '内嵌接口：' + (ok ? '可用' : '不可用（请装 21.15 及以上）') + (ver ? ' · ' + ver : '') +
      (W.__ml73OpenErr ? ' · 上次错误：' + W.__ml73OpenErr : '');
  }

  function init() { try { build(); } catch (e) { } try { topbarEntry(); } catch (e) { } setTimeout(diag, 500); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= 清理第三方角标（豆包 AI 生成） ================= */
(function () {
  'use strict';
  var W = window;
  var PAT = /豆包|AI\s*生成|AI生成|Doubao/i;
  var done = false;

  function isBadge(el) {
    if (!el || el.nodeType !== 1) return false;
    if (el.id === 'ml73Tabs' || el.closest && el.closest('#ml73Tabs,#ml73Comm,#ml73Fb,#ml73UpdCard,#ml73WebCard,#ml73RepairCard,#ml73PolicyCard')) return false;
    var txt = (el.textContent || '').trim();
    if (!txt || txt.length > 24) return false;
    if (!PAT.test(txt)) return false;
    try {
      var cs = W.getComputedStyle(el);
      if (cs.position === 'fixed' || cs.position === 'absolute' || cs.position === 'sticky') return true;
      // 也有可能是右下角固定在容器内的链接
      var r = el.getBoundingClientRect();
      if (r.width > 0 && r.width < 220 && r.height < 90) {
        var vw = W.innerWidth || 400, vh = W.innerHeight || 800;
        if (r.left > vw * 0.45 && r.top > vh * 0.55) return true;
      }
    } catch (e) { }
    return false;
  }

  function strip() {
    var hits = [];
    var all = document.querySelectorAll('body *');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children && el.children.length > 3) continue;   // 别误删大容器
      if (isBadge(el)) hits.push(el);
    }
    hits.forEach(function (el) {
      try {
        var p = el.parentNode;
        el.remove();
        // 顺带清掉空的包裹层
        while (p && p !== document.body && p.children && p.children.length === 0 && !(p.textContent || '').trim()) {
          var up = p.parentNode; p.remove(); p = up;
        }
      } catch (e) { }
    });
    // 兜底：给这些角标常见的固定容器加一条 CSS
    if (!document.getElementById('ml73NoBadge')) {
      var st = document.createElement('style');
      st.id = 'ml73NoBadge';
      st.textContent = 'a[href*="doubao"],a[href*="volcengine"],.doubao-badge,.ai-generate-badge{display:none!important}';
      document.head.appendChild(st);
    }
    return hits.length;
  }

  function run() {
    try { strip(); } catch (e) { }
  }

  function init() {
    setTimeout(run, 300);
    setTimeout(run, 1500);
    try {
      var mo = new MutationObserver(function () { if (!done) { done = true; setTimeout(function () { done = false; run(); }, 400); } });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) { }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V23：自动错误日志 ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function has(fn) { var b = bridge(); return !!(b && typeof b[fn] === 'function'); }
  function log(tag, msg) {
    try {
      if (has('logDiag')) { bridge().logDiag(String(tag), String(msg)); return; }
    } catch (e) { }
    try { (W.__ml73JsLog = W.__ml73JsLog || []).push(tag + ': ' + msg); } catch (e2) { }
  }
  W.mlDiag = log;

  function oneLine(x, max) {
    var s = String(x == null ? '' : x).replace(/\s+/g, ' ');
    return s.length > (max || 300) ? s.slice(0, max || 300) + '…' : s;
  }

  /* ---- 自动捕获 ---- */
  W.addEventListener('error', function (e) {
    try {
      var t = e && e.target;
      if (t && t !== W && t.tagName) log('js', '资源加载失败 <' + t.tagName + '> ' + (t.src || t.href || ''));
      else log('js', (e && e.message) + ' @' + (e && e.filename) + ':' + (e && e.lineno));
    } catch (x) { }
  }, true);
  W.addEventListener('unhandledrejection', function (e) {
    try { log('promise', oneLine((e && e.reason && (e.reason.stack || e.reason.message)) || e.reason)); } catch (x) { }
  });
  (function () {
    var ce = console.error;
    console.error = function () {
      try { log('console', oneLine(Array.prototype.join.call(arguments, ' '))); } catch (x) { }
      return ce.apply(console, arguments);
    };
  })();

  /* ---- 界面 ---- */
  function build() {
    if ($('ml73LogCard')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var c = document.createElement('section');
    c.className = 'card';
    c.id = 'ml73LogCard';
    c.innerHTML =
      '<div class="card-h"><h3>🧾 错误日志</h3><span class="tip" id="ml73LogTip">自动记录</span></div>' +
      '<div class="note" id="ml73LogPath">—</div>' +
      '<div class="row-actions" style="margin-top:8px">' +
      '<button class="btn" id="ml73LogShow" type="button">查看</button>' +
      '<button class="btn ghost" id="ml73LogCopy" type="button">复制</button>' +
      '<button class="btn ghost" id="ml73LogClear" type="button">清空</button>' +
      '<button class="btn primary" id="ml73LogMail" type="button">发送到邮箱</button></div>' +
      '<pre id="ml73LogBody" style="margin-top:8px;max-height:220px;overflow:auto;font-size:11px;white-space:pre-wrap;word-break:break-all;opacity:.85">点「查看」读取</pre>';
    try {
      var anchor = $('ml73RepairCard');
      if (anchor && anchor.parentNode) anchor.insertAdjacentElement('afterend', c);
      else host.appendChild(c);
    } catch (e) { host.appendChild(c); }

    function refresh() {
      if (!has('readDiag')) {
        $('ml73LogBody').textContent = '当前版本不支持日志（需要 21.18 以上）';
        return;
      }
      try {
        var txt = bridge().readDiag() || '';
        $('ml73LogBody').textContent = txt || '（日志为空）';
        $('ml73LogTip').textContent = txt ? (txt.split('\n').length + ' 行') : '空';
        try { $('ml73LogBody').scrollTop = $('ml73LogBody').scrollHeight; } catch (e) { }
      } catch (e) {
        $('ml73LogBody').textContent = '读取失败：' + (e.message || e);
      }
    }

    setTimeout(function () {
      try {
        if (has('diagPath')) $('ml73LogPath').textContent = bridge().diagPath();
        else $('ml73LogPath').textContent = '日志文件：/sdcard/Download/DSH-Go/73ml-log.txt';
      } catch (e) { }
    }, 300);

    $('ml73LogShow').addEventListener('click', refresh);
    $('ml73LogCopy').addEventListener('click', function () {
      var t = $('ml73LogBody').textContent || '';
      var b = bridge();
      if (b && typeof b.copyText === 'function') { try { b.copyText(t); } catch (e) { } }
      $('ml73LogTip').textContent = '已复制';
    });
    $('ml73LogMail').addEventListener('click', function () {
      var txt = '';
      try { txt = (bridge().readDiag && bridge().readDiag()) || ''; } catch (e) { }
      if (!txt) txt = $('ml73LogBody').textContent || '';
      txt = txt.slice(-8000);
      var info = '';
      try { info = W.mlDiagInfo ? W.mlDiagInfo() : ''; } catch (e) { }
      var body = '【问题描述】\n（在这里补充：哪一步出的问题）\n\n【环境】\n' + info + '\n\n【错误日志】\n' + txt;
      var b = bridge();
      var url = 'mailto:551567790@qq.com?subject=' + encodeURIComponent('73ML 错误日志') + '&body=' + encodeURIComponent(body);
      if (b && typeof b.openExternal === 'function') { try { b.openExternal(url); toast('已打开邮件 App'); return; } catch (e) { } }
      if (b && typeof b.shareMail === 'function') { try { b.shareMail('551567790@qq.com', '73ML 错误日志', body); return; } catch (e) { } }
      if (b && typeof b.copyText === 'function') { try { b.copyText(body); } catch (e) { } }
      toast('日志已复制，发到 551567790@qq.com');
    });

    $('ml73LogClear').addEventListener('click', function () {
      if (!has('clearDiag')) return;
      try { bridge().clearDiag(); } catch (e) { }
      $('ml73LogBody').textContent = '（已清空）';
      $('ml73LogTip').textContent = '空';
    });
    W.mlDiagRefresh = refresh;
  }

  function init() { try { build(); } catch (e) { } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V22：精简版界面（QQ 群 / 邮箱反馈 / 声明 / 动画） ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  function copy(t) {
    var b = bridge();
    if (b && typeof b.copyText === 'function') { try { b.copyText(t); return true; } catch (e) { } }
    try { if (navigator.clipboard) { navigator.clipboard.writeText(t); return true; } } catch (e) { }
    return false;
  }
  function openUrl(u) {
    var b = bridge();
    if (b && typeof b.openInApp === 'function') { try { b.openInApp(u); return; } catch (e) { } }
    if (b && typeof b.openExternal === 'function') { try { b.openExternal(u); return; } catch (e) { } }
    try { W.open(u, '_blank'); } catch (e) { }
  }

  var QQ1 = '1136614140';
  var QQ2 = '1139610167';
  var QQ1_LINK = 'https://qun.qq.com/universal-share/share?ac=1&authKey=fB67aHxDI6B2%2F4jeMs6YjjzQro7iCKtOmVcMlmLuIRxj4txWCCF2y15OcQUzTtGK&busi_data=eyJncm91cENvZGUiOiIxMTM2NjE0MTQwIiwidG9rZW4iOiJuOGFad2NpQXQ5dGNYZTFYcGFobytUbzhnSHd3Ynd0aWlNVGFBUk8vMlpOQk9oNkV1bDFEWUEwTThaYm5tK0I1IiwidWluIjoiNTUxNTY3NzkwIn0%3D&data=ujSydH1Y4ffM3RIdmTHV7hi3qt3BYFnyOt52vdIZ894adjVGYfmUswwIZFSzu5QcWEW01tZenrgJNVBz_0ZHlg&svctype=4&tempid=h5_group_info';
  var QQ2_LINK = 'https://qun.qq.com/universal-share/share?ac=1&authKey=UOQa1UY8CESMvcCevG%2FJZBC491ynLwG0QouwEGJVF%2BNAJkdVTg83s0PwC%2FTUNUiP&busi_data=eyJncm91cENvZGUiOiIxMTM5NjEwMTY3IiwidG9rZW4iOiJ1QTl6Sk4rZnpQaEJ2WlhpTFl6bXBYc3hNQzc2WWxKMnJUSnpienhKNjByeXF5RUF4ek4rSWVKcC9jQ012N0toIiwidWluIjoiNTUxNTY3NzkwIn0%3D&data=kMmzujqhGc97k4Y8SKaY1bu5b627DFDT4vWZaUMjALyi_tkeNueieCp5GgLjLOC_D0lPVZGIc4B1siEzk3EYww&svctype=4&tempid=h5_group_info';
  var MAIL = '551567790@qq.com';
  var NOTICE = '本软件仅供学习交流使用，请勿用于商业用途，倒狗 sm！发现倒狗请谴责他';

  /* ---------- 样式 ---------- */
  function injectCss() {
    if ($('ml73V22Css')) return;
    var st = document.createElement('style');
    st.id = 'ml73V22Css';
    st.textContent =
      '@keyframes ml73In{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}' +
      '@keyframes ml73Glow{0%{box-shadow:0 0 0 0 rgba(120,170,255,.45)}70%{box-shadow:0 0 0 14px rgba(120,170,255,0)}100%{box-shadow:0 0 0 0 rgba(120,170,255,0)}}' +
      '@keyframes ml73Marquee{from{transform:translateX(0)}to{transform:translateX(-50%)}}' +
      '@keyframes ml73Splash{0%{opacity:0;transform:scale(.88)}22%{opacity:1;transform:scale(1)}75%{opacity:1;transform:scale(1.01)}100%{opacity:0;transform:scale(1.08)}}' +
      '.ml73-splash{position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;flex-direction:column;' +
      'background:radial-gradient(circle at 50% 40%,#1a2340,#07090f 70%);animation:ml73Splash 2.8s cubic-bezier(.22,.9,.24,1) forwards;pointer-events:none}' +
      '.ml73-splash b{font-size:42px;letter-spacing:6px;color:#eaf1ff;text-shadow:0 0 22px rgba(110,160,255,.65)}' +
      '.ml73-splash span{margin-top:10px;font-size:12.5px;color:#8fa6c8;letter-spacing:2px}' +
      '.ml73-marquee{position:fixed;left:0;right:0;bottom:calc(58px + env(safe-area-inset-bottom,0px));z-index:9997;overflow:hidden;background:linear-gradient(90deg,rgba(24,30,46,.95),rgba(12,16,26,.95));' +
      'border-top:1px solid rgba(120,150,200,.25);padding:5px 0;pointer-events:none}' +
      '.ml73-marquee div{display:inline-block;white-space:nowrap;font-size:12px;color:#ffd479;animation:ml73Marquee 22s linear infinite}' +
      '.ml73-marquee span{padding:0 42px}' +
      '.ml73-v22card{animation:ml73In .5s ease both}' +
      '.ml73-qq{display:flex;align-items:center;gap:10px;margin-top:10px}' +
      '.ml73-qq b{font-size:19px;letter-spacing:1px;color:#7fd1ff}' +
      '.ml73-marquee{pointer-events:none}'+
      'body{padding-bottom:calc(96px + env(safe-area-inset-bottom,0px))!important}'+
      '.ml73-notice{margin-top:12px;padding:10px 12px;border-radius:12px;background:rgba(255,90,90,.10);border:1px solid rgba(255,120,120,.35);' +
      'color:#ffb3b3;font-size:12.5px;line-height:1.6}';
    document.head.appendChild(st);
  }

  /* ---------- 启动动画 ---------- */
  function splash() {
    if ($('ml73Splash')) return;
    var d = document.createElement('div');
    d.id = 'ml73Splash';
    d.className = 'ml73-splash';
    d.innerHTML = '<b>73ML</b><span>存档修改器 · 精简版</span>';
    document.body.appendChild(d);
    setTimeout(function () { try { d.remove(); } catch (e) { } }, 3200);
  }

  /* ---------- 滚动弹幕 ---------- */
  function marquee() {
    if ($('ml73Marquee')) return;
    var d = document.createElement('div');
    d.id = 'ml73Marquee';
    d.className = 'ml73-marquee';
    var one = '<span>' + NOTICE + '</span><span>QQ群 1：' + QQ1 + '</span><span>QQ群 2：' + QQ2 + '</span><span>反馈邮箱：' + MAIL + '</span>';
    d.innerHTML = '<div>' + one + one + '</div>';
    document.body.appendChild(d);
  }

  /* ---------- QQ 群 / 反馈 / 声明 ---------- */
  function card() {
    if ($('ml73V22Card')) return;
    var host = document.querySelector('main') || document.body;
    if (!host) return;
    var c = document.createElement('section');
    c.className = 'card ml73-v22card';
    c.id = 'ml73V22Card';
    c.innerHTML =
      '<div class="card-h"><h3>👥 加入交流群</h3><span class="tip">复制群号或直接点链接</span></div>' +
      '<div class="ml73-qq"><span>一群</span><b>' + QQ1 + '</b>' +
      '<button class="btn primary" data-join="1" type="button">加入群聊</button>' +
      '<button class="btn ghost" data-copy="' + QQ1 + '" type="button">复制</button></div>' +
      '<div class="ml73-qq"><span>二群</span><b>' + QQ2 + '</b>' +
      '<button class="btn" data-join="2" type="button">加入群聊</button>' +
      '<button class="btn ghost" data-copy="' + QQ2 + '" type="button">复制</button></div>' +
      '<div class="ml73-notice">' + NOTICE + '</div>';
    try {
      var hero = $('ml73Hero');
      if (hero && hero.parentNode) hero.insertAdjacentElement('afterend', c);
      else if (host.firstChild) host.insertBefore(c, host.firstChild);
      else host.appendChild(c);
    } catch (e) { host.appendChild(c); }

    [].forEach.call(c.querySelectorAll('[data-copy]'), function (b) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-copy');
        toast(copy(v) ? ('已复制 ' + v) : ('复制失败，请手动复制：' + v));
      });
    });
    [].forEach.call(c.querySelectorAll('[data-join]'), function (b) {
      b.addEventListener('click', function () {
        var which = b.getAttribute('data-join');
        if (which === '1') { openUrl(QQ1_LINK); return; }
        openUrl(QQ2_LINK);
      });
    });
  }

  /* ---------- 清掉旧卡片（万一旧版本残留） ---------- */
  function cleanup() {
    ['ml73PolicyCard', 'ml73Comm', 'ml73WebBtn'].forEach(function (id) {
      var el = $(id);
      if (el && el.parentNode) { try { el.parentNode.removeChild(el); } catch (e) { } }
    });
    [].forEach.call(document.querySelectorAll('main .card, body > .card'), function (el) {
      var h = el.querySelector('h3');
      if (!h) return;
      var t = String(h.textContent || '');
      if (/管理后台|授权服务器|强制授权|在线设备|测试模式|社区|Bug 反馈/.test(t)) {
        try { el.parentNode.removeChild(el); } catch (e) { }
      }
    });
  }

  function init() {
    injectCss();
    splash();
    cleanup();
    card();
    marquee();
    setTimeout(cleanup, 800);
    setTimeout(cleanup, 2000);
    setTimeout(marquee, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V22：反馈页（邮件版）+ 移除社区副页 ================= */
(function () {
  'use strict';
  var W = window;
  W.__V22FB = 1;
  function $(id) { return document.getElementById(id); }
  function bridge() { try { return W.AndroidBridge || null; } catch (e) { return null; } }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }
  var MAIL = '551567790@qq.com';

  function diag() {
    var lines = [];
    try {
      var b = bridge();
      if (b) {
        if (typeof b.getAppInfo === 'function') lines.push('版本：' + b.getAppInfo());
        if (typeof b.pageVersion === 'function') lines.push('页面补丁：' + (b.pageVersion() || '内置'));
        if (typeof b.getDeviceCode === 'function') lines.push('设备码：' + b.getDeviceCode());
      }
    } catch (e) { }
    try {
      var st = W.__73ML__ && W.__73ML__.state;
      if (st && st.doc) {
        var s = st.doc.summary || {};
        lines.push('存档：球队 ' + (s.team || '?') + ' / 赛季 ' + (s.season || '?') + ' / 轮次 ' + (s.round || '?'));
        lines.push('球员数：' + (((st.doc.tables || {}).gameplayers || {}).rows || []).length);
      } else {
        lines.push('存档：未载入');
      }
    } catch (e) { }
    try { lines.push('页面：' + location.href); } catch (e) { }
    try { lines.push('UA：' + navigator.userAgent); } catch (e) { }
    try { lines.push('时间：' + new Date().toLocaleString()); } catch (e) { }
    return lines.join('\n');
  }
  W.mlDiagInfo = diag;

  function sendMail(type, text) {
    var body = '【问题类型】' + type + '\n\n【问题描述】\n' + (text || '') + '\n\n【环境信息】\n' + diag();
    var url = 'mailto:' + MAIL + '?subject=' + encodeURIComponent('73ML 反馈 - ' + type) + '&body=' + encodeURIComponent(body);
    var b = bridge();
    // 主路径：mailto（收件人填在「收件人」栏，不会跑到正文）
    if (b && typeof b.openExternal === 'function') { try { b.openExternal(url); return; } catch (e) { } }
    // 兜底：分享到其它 App（收件人同样填进 EXTRA_EMAIL）
    if (b && typeof b.shareMail === 'function') {
      try { b.shareMail(MAIL, '73ML 反馈 - ' + type, body); return; } catch (e) { }
    }
    if (b && typeof b.copyText === 'function') { try { b.copyText(body); } catch (e) { } }
    toast('内容已复制，去邮箱粘贴发给 ' + MAIL);
  }

  function buildFbPage() {
    if ($('ml73Fb') || $('ml73Comm')) {
      // 社区页已被精简掉时补一个占位，避免旧代码空指针
    }
    if (!$('ml73Comm')) {
      var stub = document.createElement('div');
      stub.id = 'ml73Comm';
      stub.style.display = 'none';
      document.body.appendChild(stub);
    }
    if ($('ml73Fb')) { W.__ml73FbReady = true; return; }

    var page = document.createElement('div');
    page.id = 'ml73Fb';
    page.className = 'ml73-subpage';
    page.style.display = 'none';
    page.innerHTML =
      '<div class="card"><div class="card-h"><h3>✉️ 问题反馈</h3><span class="tip">直接发到作者的邮箱</span></div>' +
      '<div class="note">选类型、写清楚问题，点「发送邮件」会打开邮件 App，收件人和内容都已填好。' +
      '收件人：<b>' + MAIL + '</b></div>' +
      '<div class="field" style="margin-top:12px"><label>问题类型</label>' +
      '<select id="ml73FbType">' +
      '<option value="功能异常">功能异常</option>' +
      '<option value="存档问题">存档问题（打不开 / 数据不对）</option>' +
      '<option value="闪退卡死">闪退 / 卡死</option>' +
      '<option value="功能建议">功能建议</option>' +
      '<option value="其他">其他</option></select></div>' +
      '<div class="field"><label>问题描述 <span class="unit">越具体越好</span></label>' +
      '<textarea id="ml73FbText" rows="5" placeholder="哪一步出的问题？点了什么按钮？用的哪个存档？看到什么现象？"></textarea></div>' +
      '<div class="row-actions"><button class="btn primary" id="ml73FbSend" type="button">发送邮件</button>' +
      '<button class="btn" id="ml73FbShare" type="button">用其它 App 发</button>' +
      '<button class="btn" id="ml73FbCopy" type="button">复制内容</button>' +
      '<button class="btn ghost" id="ml73FbDiagBtn" type="button">刷新诊断信息</button></div>' +
      '<div class="note" style="margin-top:10px">自动附带的诊断信息（不含任何个人隐私）：</div>' +
      '<pre id="v20FbDiag" style="display:none"></pre>' +
      '<pre id="ml73FbDiag" style="max-height:180px;overflow:auto;font-size:11px;white-space:pre-wrap;word-break:break-all;opacity:.85">—</pre>' +
      '</div>';
    document.body.appendChild(page);

    function refreshDiag() {
      try { $('ml73FbDiag').textContent = diag(); } catch (e) { $('ml73FbDiag').textContent = '收集失败'; }
    }
    refreshDiag();

    $('ml73FbSend').addEventListener('click', function () {
      var text = String($('ml73FbText').value || '').trim();
      if (!text) { toast('先写一下问题描述'); return; }
      sendMail($('ml73FbType').value, text);
      toast('已打开邮件 App');
    });
    $('ml73FbShare').addEventListener('click', function () {
      var text = String($('ml73FbText').value || '').trim();
      if (!text) { toast('先写一下问题描述'); return; }
      var body2 = '【问题类型】' + $('ml73FbType').value + '\n\n【问题描述】\n' + text + '\n\n【环境信息】\n' + diag();
      var b = bridge();
      if (b && typeof b.shareMail === 'function') { try { b.shareMail(MAIL, '73ML 反馈 - ' + $('ml73FbType').value, body2); return; } catch (e) { } }
      if (b && typeof b.copyText === 'function') { try { b.copyText(body2); } catch (e) { } }
      toast('已复制，去邮箱粘贴发给 ' + MAIL);
    });

    $('ml73FbCopy').addEventListener('click', function () {
      var text = String($('ml73FbText').value || '').trim();
      var all = '【问题类型】' + $('ml73FbType').value + '\n\n【问题描述】\n' + text + '\n\n【环境信息】\n' + diag();
      var b = bridge();
      if (b && typeof b.copyText === 'function') { try { b.copyText(all); toast('已复制，粘贴到邮件里发给 ' + MAIL); return; } catch (e) { } }
      toast('复制失败');
    });
    $('ml73FbDiagBtn').addEventListener('click', refreshDiag);
    W.__ml73FbReady = true;
  }

  function fixTabs() {
    var nav = $('ml73Tabs');
    if (!nav) return;
    // 去重：多余的「反馈」按钮只留一个
    var fbs = [].filter.call(nav.querySelectorAll('button'), function (x) { return x.getAttribute('data-t') === 'fb'; });
    fbs.slice(1).forEach(function (x) { try { x.remove(); } catch (e) { } });
    // 删掉「社区」副页入口
    [].forEach.call(nav.querySelectorAll('button'), function (b) {
      if (b.getAttribute('data-t') === 'comm') { try { b.remove(); } catch (e) { } }
    });
    if (!$('v22TabFb')) {
      var b2 = nav.querySelector('button[data-t="fb"]');
      if (!b2) {
        b2 = document.createElement('button');
        b2.type = 'button';
        b2.setAttribute('data-t', 'fb');
        b2.textContent = '反馈';
        nav.appendChild(b2);
      }
      b2.id = 'v22TabFb';
    }
    if (nav.dataset.v22bound === '1') return;
    nav.dataset.v22bound = '1';
    nav.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('button') : null;
      if (!b) return;
      var t = b.getAttribute('data-t');
      var main = document.querySelector('main') || document.body;
      var fb = $('ml73Fb');
      if (t === 'fb' && fb) {
        if (main) main.style.display = 'none';
        fb.style.display = '';
        try { $('ml73FbDiag').textContent = diag(); } catch (err) { }
      } else if (fb) {
        fb.style.display = 'none';
        if (main) main.style.display = '';
      }
    });
  }

  function init() {
    try { buildFbPage(); } catch (e) { W.__ml73FbErr = String((e && e.stack) || e); }
    try { fixTabs(); } catch (e) { W.__ml73FbErr2 = String((e && e.stack) || e); }
    setTimeout(function () { try { fixTabs(); } catch (e) { } }, 800);
    setTimeout(function () { try { fixTabs(); } catch (e) { } }, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

/* ================= V22.6：主题切换 + 动态壁纸 ================= */
(function () {
  'use strict';
  var W = window;
  function $(id) { return document.getElementById(id); }
  function toast(t) {
    var el = $('ml73Toast');
    if (!el) { el = document.createElement('div'); el.id = 'ml73Toast'; el.className = 'ml73-toast'; document.body.appendChild(el); }
    el.textContent = t; el.classList.add('on');
    clearTimeout(el._t); el._t = setTimeout(function () { el.classList.remove('on'); }, 2400);
  }

  /* ---------- CSS ---------- */
  function css() {
    if ($('ml73V226Css')) return;
    var st = document.createElement('style');
    st.id = 'ml73V226Css';
    st.textContent =
      '#ml73DynWall{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none}' +
      '#ml73DynWall img,#ml73DynWall video{width:100%;height:100%;object-fit:cover;display:block}' +
      '#ml73ThemeBtn{position:fixed;top:calc(10px + env(safe-area-inset-top,0px));right:10px;z-index:9998;' +
      'width:38px;height:38px;border-radius:50%;border:1px solid rgba(150,180,230,.35);' +
      'background:rgba(20,26,40,.72);color:#dbe7ff;font-size:17px;line-height:36px;text-align:center;' +
      'backdrop-filter:blur(10px);cursor:pointer}' +
      'body.ml73-light{background:#f2f5fb!important}' +
      'body.ml73-light .card{background:rgba(255,255,255,.86)!important;color:#16233a!important;border-color:rgba(20,40,80,.12)!important}' +
      'body.ml73-light .card h3,body.ml73-light .card .note,body.ml73-light .card label,body.ml73-light .card .tip{color:#16233a!important}' +
      'body.ml73-light .note,body.ml73-light .f-sub,body.ml73-light p,body.ml73-light span{color:#1b2942}' +
      'body.ml73-light input,body.ml73-light select,body.ml73-light textarea{background:#fff!important;color:#16233a!important;border-color:rgba(20,40,80,.18)!important}' +
      'body.ml73-light .btn{background:rgba(20,40,80,.06);color:#16233a;border-color:rgba(20,40,80,.16)}' +
      'body.ml73-light .btn.primary{background:#2f6bff;color:#fff}' +
      'body.ml73-light #ml73ThemeBtn{background:rgba(255,255,255,.9);color:#16233a}';
    document.head.appendChild(st);
  }

  /* ---------- 主题 ---------- */
  function applyTheme(mode) {
    var light = mode === 'light';
    document.body.classList.toggle('ml73-light', light);
    try { localStorage.setItem('73ml.theme', light ? 'light' : 'dark'); } catch (e) { }
    var b = $('ml73ThemeBtn');
    if (b) { b.textContent = light ? '🌙' : '☀️'; b.title = light ? '切换到深色' : '切换到浅色'; }
  }
  function themeBtn() {
    if ($('ml73ThemeBtn')) return;
    var b = document.createElement('button');
    b.id = 'ml73ThemeBtn';
    b.type = 'button';
    var cur = 'dark';
    try { cur = localStorage.getItem('73ml.theme') || 'dark'; } catch (e) { }
    b.textContent = cur === 'light' ? '🌙' : '☀️';
    b.addEventListener('click', function () {
      var now = document.body.classList.contains('ml73-light') ? 'dark' : 'light';
      applyTheme(now);
      toast(now === 'light' ? '已切换浅色模式' : '已切换深色模式');
    });
    document.body.appendChild(b);
    applyTheme(cur);
  }

  /* ---------- 动态壁纸（IndexedDB 存 Blob，避免 localStorage 限额） ---------- */
  function idb() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open('73ml-wall', 1);
      r.onupgradeneeded = function () { r.result.createObjectStore('files'); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function idbPut(blob) {
    return idb().then(function (db) {
      return new Promise(function (res, rej) {
        var tx = db.transaction('files', 'readwrite');
        tx.objectStore('files').put(blob, 'dyn');
        tx.oncomplete = function () { res(true); };
        tx.onerror = function () { rej(tx.error); };
      });
    });
  }
  function idbGet() {
    return idb().then(function (db) {
      return new Promise(function (res) {
        var tx = db.transaction('files', 'readonly');
        var rq = tx.objectStore('files').get('dyn');
        rq.onsuccess = function () { res(rq.result || null); };
        rq.onerror = function () { res(null); };
      });
    }).catch(function () { return null; });
  }
  function idbDel() {
    return idb().then(function (db) {
      var tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').delete('dyn');
      return new Promise(function (res) { tx.oncomplete = function () { res(true); }; });
    }).catch(function () { });
  }

  function showBlob(blob) {
    var host = $('ml73DynWall');
    if (!host) {
      host = document.createElement('div');
      host.id = 'ml73DynWall';
      document.body.insertBefore(host, document.body.firstChild);
    }
    host.innerHTML = '';
    if (!blob) return;
    var url = URL.createObjectURL(blob);
    var type = blob.type || '';
    if (type.indexOf('video') === 0) {
      var v = document.createElement('video');
      v.src = url; v.autoplay = true; v.loop = true; v.muted = true; v.playsInline = true;
      host.appendChild(v);
    } else {
      var img = document.createElement('img');
      img.src = url;
      host.appendChild(img);
    }
    // 壁纸盖住时，页面自身背景透明，让动图透出来
    try {
      document.body.style.setProperty('--ml73-wall', 'transparent');
      document.documentElement.style.background = 'transparent';
      document.body.style.background = 'transparent';
    } catch (e) { }
  }

  function pickDyn(file) {
    if (!file) return;
    if (file.size > 40 * 1024 * 1024) { toast('文件太大（>40MB），换小一点'); return; }
    var t = file.type || '';
    if (!/^image\/|^video\//.test(t)) { toast('请选图片 / 动图 / 视频'); return; }
    toast('正在写入动图壁纸…');
    idbPut(file).then(function () {
      showBlob(file);
      toast('动图壁纸已设置');
    }).catch(function (e) { toast('保存失败：' + (e && e.message)); });
  }

  function card() {
    var look = $('ml73Look');
    if (!look || $('ml73DynBox')) return;
    var box = document.createElement('div');
    box.id = 'ml73DynBox';
    box.innerHTML =
      '<div class="note" style="margin-top:14px">动态壁纸 <span class="unit">支持 GIF / WebP 动图 / 视频</span></div>' +
      '<div class="row-actions">' +
      '<button class="btn primary" id="ml73DynPick" type="button">选择动图/视频</button>' +
      '<button class="btn ghost" id="ml73DynClear" type="button">清除动图</button>' +
      '<input id="ml73DynFile" type="file" accept="image/*,video/*" style="position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;clip:rect(0 0 0 0)"></div>' +
      '<div class="note" id="ml73DynState">当前：未设置</div>';
    look.appendChild(box);

    $('ml73DynPick').addEventListener('click', function () {
      var inp = $('ml73DynFile');
      if (inp) { try { inp.click(); } catch (e) { } }
    });
    $('ml73DynFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (f) pickDyn(f);
    });
    $('ml73DynClear').addEventListener('click', function () {
      idbDel().then(function () {
        showBlob(null);
        $('ml73DynState').textContent = '当前：未设置';
        toast('已清除动图壁纸');
      });
    });
  }

  function restore() {
    idbGet().then(function (blob) {
      if (!blob) return;
      showBlob(blob);
      var s = $('ml73DynState');
      if (s) s.textContent = '当前：已设置（' + (blob.type || '文件') + '，' + Math.round(blob.size / 1024) + 'KB）';
    });
  }

  function init() {
    try { css(); themeBtn(); } catch (e) { }
    try { card(); } catch (e) { }
    try { restore(); } catch (e) { }
    setTimeout(function () { try { card(); restore(); } catch (e) { } }, 1200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();

#!/usr/bin/env node
/**
 * 73ML 授权服务器（零依赖，单文件）
 *
 * 作用：App 启动时把「设备码」报给这里，服务器决定这台设备能不能用、能用多久、能用哪些功能。
 *      管理员通过 /api/admin/* 管理设备，改完立刻生效（App 每次启动都会问一次）。
 *
 * 启动：
 *   ADMIN_SECRET=改成你的密码 TOKEN_SECRET=随便一串随机字符 node server.js
 *   （默认端口 8787，可用 PORT=xxxx 改）
 *
 * 接口：
 *   POST /api/verify         {code}                → {ok, reason, expireAt, features, token}
 *   POST /api/admin/grant    {code, days}          → 授权 N 天（days=0 表示永久）
 *   POST /api/admin/block    {code, blocked}       → 禁用 / 解禁
 *   POST /api/admin/features {features}            → 全局功能开关
 *   GET  /api/admin/devices                        → 设备列表
 *   GET  /api/health                               → 探活
 *   管理接口都要带请求头 X-Admin-Secret
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT || 8787);
const ADMIN_SECRET = process.env.ADMIN_SECRET || '';
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'change-me-please';
const TRIAL_DAYS = Number(process.env.TRIAL_DAYS || 0);   // 0 = 未授权即不可用
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'data.json');

let db = { devices: {}, features: { money: true, youth: true, transfer: true, contract: true } };
try {
  if (fs.existsSync(DATA_FILE)) db = Object.assign(db, JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
} catch (e) { console.error('读取数据失败，从空开始：', e.message); }

function save() {
  try {
    const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2));
    fs.renameSync(tmp, DATA_FILE);
  } catch (e) { console.error('保存失败：', e.message); }
}

function sign(code) {
  return crypto.createHmac('sha256', TOKEN_SECRET).update(code).digest('hex').slice(0, 24);
}

function now() { return Date.now(); }

function deviceOf(code) {
  return db.devices[code] || null;
}

function evaluate(code) {
  const d = deviceOf(code);
  if (!d) {
    if (TRIAL_DAYS > 0) {
      db.devices[code] = { code, blocked: false, expireAt: now() + TRIAL_DAYS * 86400000, firstSeen: now(), note: '试用' };
      save();
      return evaluate(code);
    }
    return { ok: false, reason: '这台设备还没有授权，请联系管理员' };
  }
  if (d.blocked) return { ok: false, reason: d.note || '设备已被禁用' };
  if (d.expireAt && now() > d.expireAt) return { ok: false, reason: '授权已到期' };
  return { ok: true, expireAt: d.expireAt || 0, features: db.features, token: sign(code) };
}

function json(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Secret',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'
  });
  res.end(body);
}

function readBody(req) {
  return new Promise(function (resolve) {
    let buf = '';
    req.on('data', function (c) {
      buf += c;
      if (buf.length > 1e6) req.destroy();
    });
    req.on('end', function () {
      try { resolve(JSON.parse(buf || '{}')); } catch (e) { resolve({}); }
    });
  });
}

function isAdmin(req) {
  return ADMIN_SECRET && req.headers['x-admin-secret'] === ADMIN_SECRET;
}

const server = http.createServer(async function (req, res) {
  const url = (req.url || '/').split('?')[0];

  if (req.method === 'OPTIONS') return json(res, 204, {});

  if (url === '/api/health') return json(res, 200, { ok: true, devices: Object.keys(db.devices).length });

  if (url === '/api/verify' && req.method === 'POST') {
    const b = await readBody(req);
    const code = String(b.code || '').trim().toUpperCase();
    if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(code)) return json(res, 400, { ok: false, reason: '设备码格式不对' });
    const d = deviceOf(code);
    const ver = String(b.ver || '').slice(0, 24);
    const page = String(b.page || '').slice(0, 24);
    if (d) {
      d.lastSeen = now();
      if (ver) d.lastVer = ver;
      if (page) d.lastPage = page;
      d.hits = (d.hits || 0) + 1;
      save();
    }
    const r = evaluate(code);
    return json(res, 200, r);
  }

  /* Bug 反馈：存本地，配了 GITHUB_TOKEN 就同时开 Issue */
  if (url === '/api/feedback' && req.method === 'POST') {
    const b = await readBody(req);
    const title = String(b.title || '').slice(0, 120);
    const body = String(b.body || '').slice(0, 8000);
    if (!title) return json(res, 400, { ok: false, reason: '缺标题' });
    const item = { at: now(), type: String(b.type || ''), title: title, body: body };
    db.feedback = db.feedback || [];
    db.feedback.push(item);
    if (db.feedback.length > 500) db.feedback = db.feedback.slice(-500);
    save();
    let issue = 0;
    const gt = process.env.GITHUB_TOKEN, grepo = process.env.GITHUB_REPO;
    if (gt && grepo) {
      try {
        const r = await fetch('https://api.github.com/repos/' + grepo + '/issues', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + gt, 'Accept': 'application/vnd.github+json',
                     'User-Agent': '73ML-License', 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: '[反馈] ' + title, body: body })
        });
        const j = await r.json();
        if (j && j.number) issue = j.number;
      } catch (e) { }
    }
    return json(res, 200, { ok: true, issue: issue });
  }

  if (url.indexOf('/api/admin/') === 0) {
    if (!isAdmin(req)) return json(res, 401, { ok: false, reason: '管理员密码不对' });

    if (url === '/api/admin/feedback' && req.method === 'GET') {
      return json(res, 200, { ok: true, feedback: (db.feedback || []).slice(-50).reverse() });
    }

    if (url === '/api/admin/stats' && req.method === 'GET') {
      const all = Object.keys(db.devices).map(function (k) { return db.devices[k]; });
      const t = now();
      const online5 = all.filter(function (d) { return d.lastSeen && t - d.lastSeen < 5 * 60000; }).length;
      const online30 = all.filter(function (d) { return d.lastSeen && t - d.lastSeen < 30 * 60000; }).length;
      const today = all.filter(function (d) { return d.lastSeen && t - d.lastSeen < 24 * 3600000; }).length;
      const blocked = all.filter(function (d) { return d.blocked; }).length;
      const expired = all.filter(function (d) { return !d.blocked && d.expireAt && t > d.expireAt; }).length;
      return json(res, 200, {
        ok: true, online: online5, online30: online30, today: today,
        total: all.length, blocked: blocked, expired: expired,
        serverTime: t, features: db.features
      });
    }

    if (url === '/api/admin/devices' && req.method === 'GET') {
      const list = Object.keys(db.devices).map(function (k) { return db.devices[k]; })
        .sort(function (a, b) { return (b.lastSeen || 0) - (a.lastSeen || 0); });
      return json(res, 200, { ok: true, devices: list, features: db.features });
    }

    const b = await readBody(req);

    if (url === '/api/admin/grant') {
      const code = String(b.code || '').trim().toUpperCase();
      if (!code) return json(res, 400, { ok: false, reason: '缺设备码' });
      const days = Number(b.days || 0);
      const d = db.devices[code] || { code: code, blocked: false, firstSeen: now() };
      d.expireAt = days > 0 ? now() + days * 86400000 : 0;
      d.blocked = false;
      d.note = days > 0 ? ('授权 ' + days + ' 天') : '永久授权';
      d.lastSeen = now();
      db.devices[code] = d;
      save();
      return json(res, 200, { ok: true, device: d });
    }

    if (url === '/api/admin/block') {
      const code = String(b.code || '').trim().toUpperCase();
      if (!code) return json(res, 400, { ok: false, reason: '缺设备码' });
      const d = db.devices[code] || { code: code, firstSeen: now(), expireAt: 0 };
      d.blocked = !!b.blocked;
      d.note = b.note || (d.blocked ? '被管理员禁用' : '');
      db.devices[code] = d;
      save();
      return json(res, 200, { ok: true, device: d });
    }

    if (url === '/api/admin/features') {
      if (b.features && typeof b.features === 'object') {
        db.features = Object.assign({}, db.features, b.features);
        save();
      }
      return json(res, 200, { ok: true, features: db.features });
    }

    if (url === '/api/admin/remove') {
      const code = String(b.code || '').trim().toUpperCase();
      delete db.devices[code];
      save();
      return json(res, 200, { ok: true });
    }

    return json(res, 404, { ok: false, reason: '没有这个接口' });
  }

  return json(res, 404, { ok: false, reason: 'not found' });
});

server.listen(PORT, function () {
  console.log('73ML 授权服务器已启动 http://0.0.0.0:' + PORT);
  console.log('  数据文件：' + DATA_FILE);
  console.log('  管理密码：' + (ADMIN_SECRET ? '已设置' : '⚠ 未设置 ADMIN_SECRET，管理接口不可用'));
});

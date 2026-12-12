/**
 * 73ML 授权服务器 —— Cloudflare Workers 版（免费、自带 HTTPS、不用自己的机器）
 *
 * 部署（全程免费，不需要信用卡）：
 *   1. 注册 https://dash.cloudflare.com
 *   2. 左侧 Workers & Pages → Create → Worker → 起个名字 → Deploy
 *   3. 点 Edit code，把本文件全部内容粘进去 → Deploy
 *   4. 回到 Worker 页面 → Settings → Variables：
 *        ADMIN_SECRET  = 你的管理密码（必填）
 *        TOKEN_SECRET  = 随便一串随机字符
 *   5. Settings → Bindings → Add → KV Namespace，变量名填 ML73
 *      （没有 KV 就先 Create namespace，名字随意）
 *   6. 复制 Worker 的地址（形如 https://xxx.workers.dev）填进 App 的「授权服务器」
 *
 * 数据存在 KV 里（单条 JSON），免费额度每天 10 万次读写，小圈子足够。
 */
'use strict';

const KEY = 'db';

function now() { return Date.now(); }

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Secret',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    },
  });
}

async function loadDb(env) {
  try {
    const raw = await env.ML73.get(KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) { }
  return { devices: {}, features: { money: true, youth: true, transfer: true, contract: true }, feedback: [] };
}

async function saveDb(env, db) {
  try { await env.ML73.put(KEY, JSON.stringify(db)); } catch (e) { }
}

function evaluate(db, code) {
  const d = db.devices[code];
  const t = now();
  if (!d) return { ok: false, reason: '这台设备还没有授权，请联系管理员' };
  if (d.blocked) return { ok: false, reason: d.note || '设备已被禁用' };
  if (d.expireAt && t > d.expireAt) return { ok: false, reason: '授权已到期' };
  return { ok: true, expireAt: d.expireAt || 0, features: db.features };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method;

    if (method === 'OPTIONS') return json({}, 204);

    const admin = env.ADMIN_SECRET && request.headers.get('X-Admin-Secret') === env.ADMIN_SECRET;
    const body = method === 'POST' ? await request.json().catch(() => ({})) : {};

    if (path === '/api/health') {
      const db = await loadDb(env);
      return json({ ok: true, devices: Object.keys(db.devices).length });
    }

    if (path === '/api/verify' && method === 'POST') {
      const code = String(body.code || '').trim().toUpperCase();
      if (!/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(code)) return json({ ok: false, reason: '设备码格式不对' }, 400);
      const db = await loadDb(env);
      const d = db.devices[code];
      if (d) {
        d.lastSeen = now();
        if (body.ver) d.lastVer = String(body.ver).slice(0, 24);
        if (body.page) d.lastPage = String(body.page).slice(0, 24);
        d.hits = (d.hits || 0) + 1;
        await saveDb(env, db);
      }
      return json(evaluate(db, code));
    }

    if (path === '/api/feedback' && method === 'POST') {
      const db = await loadDb(env);
      const title = String(body.title || '').slice(0, 120);
      if (!title) return json({ ok: false, reason: '缺标题' }, 400);
      db.feedback = db.feedback || [];
      db.feedback.push({ at: now(), type: String(body.type || ''), title: title, body: String(body.body || '').slice(0, 8000) });
      if (db.feedback.length > 300) db.feedback = db.feedback.slice(-300);
      await saveDb(env, db);
      return json({ ok: true, issue: 0 });
    }

    if (path.indexOf('/api/admin/') === 0) {
      if (!admin) return json({ ok: false, reason: '管理员密码不对' }, 401);
      const db = await loadDb(env);
      const t = now();

      if (path === '/api/admin/stats') {
        const all = Object.keys(db.devices).map(k => db.devices[k]);
        return json({
          ok: true,
          online: all.filter(d => d.lastSeen && t - d.lastSeen < 5 * 60000).length,
          online30: all.filter(d => d.lastSeen && t - d.lastSeen < 30 * 60000).length,
          today: all.filter(d => d.lastSeen && t - d.lastSeen < 86400000).length,
          total: all.length,
          blocked: all.filter(d => d.blocked).length,
          expired: all.filter(d => !d.blocked && d.expireAt && t > d.expireAt).length,
          serverTime: t,
          features: db.features,
        });
      }

      if (path === '/api/admin/devices') {
        const list = Object.keys(db.devices).map(k => db.devices[k])
          .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0));
        return json({ ok: true, devices: list, features: db.features });
      }

      if (path === '/api/admin/feedback') {
        return json({ ok: true, feedback: (db.feedback || []).slice(-50).reverse() });
      }

      if (path === '/api/admin/grant') {
        const code = String(body.code || '').trim().toUpperCase();
        if (!code) return json({ ok: false, reason: '缺设备码' }, 400);
        const days = Number(body.days || 0);
        const d = db.devices[code] || { code: code, blocked: false, firstSeen: t };
        d.expireAt = days > 0 ? t + days * 86400000 : 0;
        d.blocked = false;
        d.note = days > 0 ? ('授权 ' + days + ' 天') : '永久授权';
        d.lastSeen = t;
        db.devices[code] = d;
        await saveDb(env, db);
        return json({ ok: true, device: d });
      }

      if (path === '/api/admin/block') {
        const code = String(body.code || '').trim().toUpperCase();
        if (!code) return json({ ok: false, reason: '缺设备码' }, 400);
        const d = db.devices[code] || { code: code, firstSeen: t, expireAt: 0 };
        d.blocked = !!body.blocked;
        d.note = body.note || (d.blocked ? '被管理员禁用' : '');
        db.devices[code] = d;
        await saveDb(env, db);
        return json({ ok: true, device: d });
      }

      if (path === '/api/admin/features') {
        if (body.features) db.features = Object.assign({}, db.features, body.features);
        await saveDb(env, db);
        return json({ ok: true, features: db.features });
      }

      if (path === '/api/admin/remove') {
        const code = String(body.code || '').trim().toUpperCase();
        delete db.devices[code];
        await saveDb(env, db);
        return json({ ok: true });
      }

      return json({ ok: false, reason: '没有这个接口' }, 404);
    }

    return json({ ok: false, reason: 'not found' }, 404);
  },
};

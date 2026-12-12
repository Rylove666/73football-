#!/usr/bin/env python3
# 组装 assets：把「签入模块」和「修复层 v14.1」按需拼进 hook.js / index.html。
# - hook.js：原生层把线上页面热更新下来后会注入它，所以这里必须自带完整功能，
#   否则热更新一次，页面里只有线上版本的功能（签入面板会消失）。
# - index.html：内置页面已经自带签入模块，只需要补上修复层。
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'extracted/assets')
OUT = os.path.join(ROOT, 'dist/assets')

V141 = open(os.path.join(ROOT, 'assets/ml73-v141.js'), encoding='utf-8').read()
_ver = os.environ.get('ML73_VN')
if _ver:
    V141 = re.sub(r"var VERSION = '[^']*';", "var VERSION = '%s';" % _ver, V141, count=1)

ML_BEGIN = 'const ML_EPS={'
ML_END = 'window.__73ML__={'

CARDWORLD = open('/tmp/cardworld.html', encoding='utf-8').read().strip()

ML_WRAPPER_HEAD = r"""
/* ===== 73ML 签入模块（随 hook 分发：热更新到线上页面后功能不丢） ===== */
(function () {
  if (typeof window.mlSign === 'function' && typeof window.mlCatalog === 'function') return;
  if (window.__ML73_MLPORT__) return;
  window.__ML73_MLPORT__ = true;

  /* 线上页面没有这块 DOM 时自己补一个，位置放在 #infoPanel 里（没有就放 main 末尾） */
  function injectPanel() {
    if (document.getElementById('cardWorld')) return;
    var host = document.getElementById('infoPanel') || document.querySelector('main') || document.body;
    if (!host) return;
    var wrap = document.createElement('div');
    wrap.innerHTML = CARDWORLD_LITERAL;
    var node = wrap.firstElementChild;
    if (!node) return;
    if (!document.getElementById('infoPanel')) node.classList.add('hidden');
    host.appendChild(node);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectPanel);
  else injectPanel();

  /* 线上版本可能没有 SQUAD_MAX 这个常量（内置版本是 23） */
  var SQUAD_MAX = 23;
"""

ML_WRAPPER_TAIL = r"""
  window.mlCatalog = mlCatalog;
  window.mlSign = mlSign;
  window.mlAuditMaps = mlAuditMaps;
  window.mlRepairMaps = mlRepairMaps;
  window.mlRender = mlRender;
  window.mlAuditUI = mlAuditUI;
  window.mlBindPanel = mlBindPanel;
  window.mlEl = mlEl;
  window.mlMeta = mlMeta;
  window.mlSquadOf = mlSquadOf;
  window.mlIdMaps = mlIdMaps;
  window.mlPidIndex = mlPidIndex;
  window.mlResolveCard = mlResolveCard;
  window.mlPosOf = mlPosOf;
  window.mlCaps = mlCaps;
  window.mlTemplate = mlTemplate;
  window.mlGroupOf = mlGroupOf;
  window.mlFillSelects = mlFillSelects;
  window.mlFiltered = mlFiltered;
  window.mlSignFromUI = mlSignFromUI;
  window.mlSaveBlob = mlSaveBlob;
  window.__ML73_MLPORT_INFO__ = { ok: true };
})();
"""


def js_string_literal(text):
    text = text.replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
    return '`' + text + '`'


def build_ml_module(page_js):
    start = page_js.find(ML_BEGIN)
    end = page_js.find(ML_END)
    if start < 0 or end < 0 or end <= start:
        raise SystemExit('找不到签入模块的范围')
    block = page_js[start:end]
    head = ML_WRAPPER_HEAD.replace('CARDWORLD_LITERAL', js_string_literal(CARDWORLD))
    return head + '\n' + block + '\n' + ML_WRAPPER_TAIL


HOOK_CAP_PATCHES = [
    # 队伍容量不是固定 23：真实存档里 club.n 是 30/35/36
    ("var MAX = 23;",
     "var MAXC = function(d){ try{ var w=window.getWorld(d), c=w.clubs[String(d.summary.team)], n=Number(c&&c.n); if(n>0) return Math.max(23, Math.min(60, n)); }catch(e){} return 30; };\n  var MAX = 23;"),
    ("function room(d){ return Math.max(0, MAX - len(d)); }",
     "function room(d){ return Math.max(0, MAXC(d) - len(d)); }"),
    ("if(len(d) >= MAX) throw new Error('阵容已满 ' + MAX + ' 人（11 首发 + 12 替补），请先卖掉或移除球员再入队');",
     "if(len(d) >= MAXC(d)) throw new Error('阵容已满 ' + MAXC(d) + ' 人（本队上限），请先卖掉或移除球员再入队');"),
    ("if(r0 <= 0) throw new Error('阵容已满 ' + MAX + ' 人，没有空位：请先卖掉或移除球员，再生成青训');",
     "if(r0 <= 0) throw new Error('阵容已满 ' + MAXC(d) + ' 人，没有空位：请先卖掉或移除球员，再生成青训');"),
    ("var n = len(state.doc), bench = Math.max(0, n - 11), over = n - MAX;",
     "var capN = MAXC(state.doc), n = len(state.doc), bench = Math.max(0, n - 11), over = n - capN;"),
    ("'</b> 人（首发 11 + 替补 <b>' + bench + '</b>）· 上限 ' + MAX +",
     "'</b> 人（首发 11 + 替补 <b>' + bench + '</b>）· 上限 ' + capN +"),
]


INDEX_CAP_PATCHES = [
    ("var MAX=23;",
     "var MAXC=function(d){try{var w=window.getWorld(d),c=w.clubs[String(d.summary.team)],n=Number(c&&c.n);if(n>0)return Math.max(23,Math.min(60,n))}catch(e){}return 30};var MAX=23;"),
    ("function room(d){return Math.max(0,MAX-len(d))}",
     "function room(d){return Math.max(0,MAXC(d)-len(d))}"),
    ('if(len(d)>=MAX)throw new Error("阵容已满 "+MAX+" 人（11 首发 + 12 替补），请先卖掉或移除球员再入队")',
     'if(len(d)>=MAXC(d))throw new Error("阵容已满 "+MAXC(d)+" 人（本队上限），请先卖掉或移除球员再入队")'),
    ('if(r0<=0)throw new Error("阵容已满 "+MAX+" 人，没有空位：请先卖掉或移除球员，再生成青训")',
     'if(r0<=0)throw new Error("阵容已满 "+MAXC(d)+" 人，没有空位：请先卖掉或移除球员，再生成青训")'),
    ("var n=len(state.doc),bench=Math.max(0,n-11),over=n-MAX;",
     "var capN=MAXC(state.doc),n=len(state.doc),bench=Math.max(0,n-11),over=n-capN;"),
    ('）· 上限 "+MAX+', '）· 上限 "+capN+'),
]


def patch_index_cap(html):
    for old, new in INDEX_CAP_PATCHES:
        if old not in html:
            raise SystemExit('index.html 上限补丁锚点没找到：' + old[:40])
        html = html.replace(old, new, 1)
    return html


def patch_hook(hook):
    """把 hook 里写死的 23 人上限改成按存档里的球队容量。"""
    for old, new in HOOK_CAP_PATCHES:
        if old not in hook:
            raise SystemExit('hook 补丁锚点没找到：' + old[:40])
        hook = hook.replace(old, new, 1)
    return hook


def main():
    os.makedirs(OUT, exist_ok=True)
    html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
    hook = open(os.path.join(SRC, 'hook.js'), encoding='utf-8').read()

    marker_idx = html.find('<script>')
    script_end = html.rfind('</script>')
    if marker_idx < 0 or script_end < 0:
        raise SystemExit('index.html 结构不认识')
    page_js = html[marker_idx + len('<script>'):script_end]

    # 18.0 起移除「世界球员库 / 签入」与「移植入队」，hook 不再注入该模块
    ml_block = ''

    hook = patch_hook(hook)

    # ---- hook.js：签入模块 + 修复层 ----
    if 'ML73_V141' not in hook:
        hook = hook.rstrip() + '\n\n/*ML73_V141*/\n' + V141 + '\n'

    # 页面里的 SQUAD_MAX 写死 23（11+12），但真实存档球队容量是 30/35/36，
    # 27 人的队伍连生成青训都会被拒。上限改由修复层按 club.n 控制。
    html = patch_index_cap(html)

    if 'const SQUAD_MAX=23' in html:
        html = html.replace('const SQUAD_MAX=23', 'const SQUAD_MAX=60', 1)
    else:
        raise SystemExit('index.html 里找不到 SQUAD_MAX 定义')

    # ---- index.html：只补修复层（页面已自带签入模块） ----
    if 'ML73_V141' not in html:
        html = html.replace('</body>', '<script>/*ML73_V141*/\n' + V141 + '\n</script></body>')

    open(os.path.join(OUT, 'hook.js'), 'w', encoding='utf-8').write(hook)
    open(os.path.join(OUT, 'index.html'), 'w', encoding='utf-8').write(html)
    print('hook.js', len(hook), 'bytes; index.html', len(html), 'bytes')


if __name__ == '__main__':
    main()

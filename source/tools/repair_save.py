#!/usr/bin/env python3
"""
73ML 存档修复（命令行版，规则与 App 内「存档修复」一致）

用法：
    python3 repair_save.py 存档.imlsave              # 体检并修复，生成 xxx-修复版.imlsave
    python3 repair_save.py 存档.imlsave -o out.imlsave
    python3 repair_save.py 存档.imlsave --check      # 只体检，不写文件
    python3 repair_save.py 存档.imlsave --inplace    # 原地覆盖（会先备份 .bak）

规则：
    1. CA/PA 超过 200 → 压回 200
    2. 评分/轮次/技术统计里不属于「当前赛季、当前轮次之前」的行 → 删除
    3. 名册映射（初始名册 / cpu 名册）与阵容不一致 → 按阵容重建
    4. 转会预算非整数或超出 1e13 → 归整
    5. 球员号码重复 → 重新分配
输出保持原格式（gzip 进 gzip 出，未压缩进未压缩出）。
"""
import argparse
import gzip
import json
import os
import sys

MAX_CA = 200
MAX_BUDGET = 1e13
STAT_TABLES = ('iml_rating_rounds', 'iml_player_ratings', 'iml_match_telemetry')


def load(path):
    raw = open(path, 'rb').read()
    gz = raw[:2] == b'\x1f\x8b'
    text = gzip.decompress(raw) if gz else raw
    return json.loads(text), gz


def dump(doc, path, gz):
    text = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    if gz:
        with gzip.GzipFile(path, 'wb', compresslevel=9, mtime=0) as f:
            f.write(text)
    else:
        open(path, 'wb').write(text)
    return len(text), os.path.getsize(path)


def context(doc):
    s = doc.get('summary') or {}
    return str(s.get('team') or ''), int(s.get('season') or 1), int(s.get('round') or 1)


def player_rows(doc):
    return ((doc.get('tables') or {}).get('gameplayers') or {}).get('rows') or []


def squad_list(doc):
    try:
        row = doc['tables']['squads']['rows'][0]
        return json.loads(row[1])['squad_data']['player_list']
    except Exception:
        return []


# ---------------- 体检 ----------------
def inspect(doc):
    issues = []
    team, season, rnd = context(doc)
    rows = player_rows(doc)

    over = []
    for r in rows:
        try:
            p = json.loads(r[2])
        except Exception:
            issues.append(('bad', '球员行 %s 的 JSON 解析失败' % r[0]))
            continue
        c = p.get('_iml_ca') or {}
        ca, pa = c.get('ca'), c.get('pa')
        if isinstance(ca, (int, float)) and ca > MAX_CA:
            over.append(p.get('name') or ('#' + str(r[0])))
        elif isinstance(pa, (int, float)) and pa > MAX_CA:
            over.append(p.get('name') or ('#' + str(r[0])))
    if over:
        issues.append(('fix', 'CA/PA 越界 %d 人（上限 %d）：%s%s' % (
            len(over), MAX_CA, '、'.join(map(str, over[:4])), '…' if len(over) > 4 else '')))

    for t in STAT_TABLES:
        tab = (doc.get('tables') or {}).get(t)
        if not tab or not tab.get('rows'):
            continue
        cols = tab.get('cols') or []
        if 'season' not in cols or 'fixture' not in cols:
            continue
        si, fi = cols.index('season'), cols.index('fixture')
        bad = [r for r in tab['rows']
               if not isinstance(r, list) or int(r[si]) != season or int(r[fi]) >= rnd]
        if bad:
            seasons = sorted({r[si] for r in bad if isinstance(r, list) and len(r) > si})
            issues.append(('fix', '%s：%d 行不属于当前进度（S%d 第 %d 轮前），涉及赛季 %s' % (
                t, len(bad), season, rnd, '/'.join(map(str, seasons[:10])))))

    maps = roster_maps(doc)
    missing = map_gaps(doc, maps)
    if missing:
        issues.append(('fix', '名册映射有 %d 处不一致' % len(missing)))

    try:
        fin = json.loads(doc['meta']['iml_finance_v1'])
        b = fin.get('budget')
        if isinstance(b, (int, float)) and (abs(b - round(b)) > 1e-6 or b > MAX_BUDGET):
            issues.append(('fix', '转会预算 %r 不是正常整数（浮点残留/超上限）' % b))
    except Exception:
        pass

    nums, dup = {}, []
    for r in rows:
        try:
            p = json.loads(r[2])
        except Exception:
            continue
        n = p.get('number')
        if not isinstance(n, (int, float)):
            continue
        if n in nums:
            dup.append(n)
        else:
            nums[n] = 1
    if dup:
        issues.append(('fix', '号码重复：%s' % '、'.join(map(str, dup))))

    cap = club_cap(doc, team)
    sq = squad_list(doc)
    if cap and len(sq) > cap:
        issues.append(('warn', '阵容 %d 人超过上限 %d，游戏可能判「替补超额」' % (len(sq), cap)))

    try:
        pot = json.loads(doc['meta'].get('iml_growth_v1') or '{}').get('pot') or {}
        lack = sum(1 for r in rows if str(r[0]) not in pot)
        if lack:
            issues.append(('warn', '成长条目缺 %d 条（补要按 CA/PA 造数据，这里不动）' % lack))
    except Exception:
        pass

    return issues


# ---------------- 名册映射 ----------------
def club_cap(doc, team):
    try:
        world = json.loads(doc['meta']['iml_world_v1'])
        return int(((world.get('clubs') or {}).get(team) or {}).get('n') or 0)
    except Exception:
        return 0


def roster_maps(doc):
    try:
        init = json.loads(doc['meta'].get('iml_initial_rosters_v1') or '{}')
    except Exception:
        init = {}
    try:
        cpu = json.loads(doc['meta'].get('iml_cpu_versions_v1') or '{}')
    except Exception:
        cpu = {}
    return init, cpu


def card2person(doc):
    m = {}
    for k, v in (doc.get('meta') or {}).items():
        if not k.startswith('iml_world'):
            continue
        try:
            o = json.loads(v)
        except Exception:
            continue
        for pid, rec in (o.get('players') or {}).items():
            if isinstance(rec, dict) and rec.get('card'):
                m.setdefault(str(rec['card']), str(pid))
    return m


def map_gaps(doc, maps):
    init, cpu = maps
    team, _, _ = context(doc)
    sq = squad_list(doc)
    i = (init.get('versions') or {}).get(team) or {}
    c = cpu.get(team) or {}
    ids = {str(e['gameplayer_id']['id']) for e in sq}
    missing = set()
    for gid in ids:
        if str(gid) not in {str(x) for x in i.values()}:
            missing.add(gid)
        if str(gid) not in {str(x) for x in c.values()}:
            missing.add(gid)
    return missing


def rebuild_maps(doc):
    team, _, _ = context(doc)
    sq = squad_list(doc)
    init, cpu = roster_maps(doc)
    c2p = card2person(doc)
    id2person = {}
    for m in ((init.get('versions') or {}).get(team) or {}, cpu.get(team) or {}):
        for pid, card in m.items():
            id2person.setdefault(str(card), str(pid))
    new_map = {}
    for e in sq:
        gid = str(e['gameplayer_id']['id'])
        new_map[id2person.get(gid) or c2p.get(gid) or gid] = int(gid)
    init.setdefault('versions', {})[team] = new_map
    cpu[team] = dict(new_map)
    doc['meta']['iml_initial_rosters_v1'] = json.dumps(init, ensure_ascii=False, separators=(',', ':'))
    doc['meta']['iml_cpu_versions_v1'] = json.dumps(cpu, ensure_ascii=False, separators=(',', ':'))
    return len(new_map)


# ---------------- 修复 ----------------
def repair(doc):
    log = []
    team, season, rnd = context(doc)
    rows = player_rows(doc)

    fixed = 0
    for r in rows:
        try:
            p = json.loads(r[2])
        except Exception:
            continue
        c = p.get('_iml_ca')
        if not isinstance(c, dict):
            continue
        changed = False
        for k in ('ca', 'pa'):
            v = c.get(k)
            if isinstance(v, (int, float)) and v > MAX_CA:
                c[k] = MAX_CA
                changed = True
        if changed:
            r[2] = json.dumps(p, ensure_ascii=False, separators=(',', ':'))
            fixed += 1
    if fixed:
        log.append('CA/PA 越界：%d 人压回 %d' % (fixed, MAX_CA))

    for t in STAT_TABLES:
        tab = (doc.get('tables') or {}).get(t)
        if not tab or not tab.get('rows'):
            continue
        cols = tab.get('cols') or []
        if 'season' not in cols or 'fixture' not in cols:
            continue
        si, fi = cols.index('season'), cols.index('fixture')
        before = len(tab['rows'])
        tab['rows'] = [r for r in tab['rows']
                       if isinstance(r, list) and len(r) > max(si, fi)
                       and int(r[si]) == season and int(r[fi]) < rnd]
        if len(tab['rows']) != before:
            log.append('%s：%d → %d 行（只留当前赛季已踢轮次）' % (t, before, len(tab['rows'])))

    gaps = map_gaps(doc, roster_maps(doc))
    if gaps:
        n = rebuild_maps(doc)
        log.append('名册映射：补齐 %d 人' % n)

    try:
        fin = json.loads(doc['meta']['iml_finance_v1'])
        b = fin.get('budget')
        if isinstance(b, (int, float)) and (abs(b - round(b)) > 1e-6 or b > MAX_BUDGET):
            nb = int(min(round(b), MAX_BUDGET))
            fin['budget'] = nb
            doc['meta']['iml_finance_v1'] = json.dumps(fin, ensure_ascii=False, separators=(',', ':'))
            log.append('转会预算 %r → %d' % (b, nb))
    except Exception:
        pass

    seen, nxt, changed = {}, 1, 0
    for r in rows:
        try:
            p = json.loads(r[2])
        except Exception:
            continue
        n = p.get('number')
        if not isinstance(n, (int, float)):
            continue
        if n in seen:
            while nxt in seen or nxt == n:
                nxt += 1
            p['number'] = nxt
            seen[nxt] = 1
            r[2] = json.dumps(p, ensure_ascii=False, separators=(',', ':'))
            changed += 1
        else:
            seen[n] = 1
    if changed:
        log.append('重复号码：重新分配 %d 个' % changed)

    return log


def main():
    ap = argparse.ArgumentParser(description='73ML 存档修复')
    ap.add_argument('input')
    ap.add_argument('-o', '--output')
    ap.add_argument('--check', action='store_true', help='只体检，不写文件')
    ap.add_argument('--inplace', action='store_true', help='原地覆盖（先备份 .bak）')
    ap.add_argument('-q', '--quiet', action='store_true')
    args = ap.parse_args()

    if not os.path.isfile(args.input):
        sys.exit('文件不存在：' + args.input)

    doc, gz = load(args.input)
    before = inspect(doc)
    print('== 体检：%d 项 ==' % len(before))
    for lv, text in before:
        print(('  🔧 ' if lv == 'fix' else '  ⚠️ ') + text)

    if args.check:
        return

    logs = repair(doc)
    after = inspect(doc)
    print('\n== 修复：%d 项 ==' % len(logs))
    for s in logs:
        print('  ✅ ' + s)
    print('\n== 修后剩余：%d 项 ==' % len(after))
    for lv, text in after:
        print(('  🔧 ' if lv == 'fix' else '  ⚠️ ') + text)

    if not logs:
        print('\n没有需要修的内容，未写文件。')
        return

    if args.inplace:
        bak = args.input + '.bak'
        if not os.path.exists(bak):
            open(bak, 'wb').write(open(args.input, 'rb').read())
        out = args.input
    else:
        root, ext = os.path.splitext(args.input)
        out = args.output or (root + '-修复版' + (ext or '.imlsave'))

    jlen, flen = dump(doc, out, gz)
    print('\n已写入 %s' % out)
    print('  JSON %.2f MB · 文件 %.0f KB · %s' % (jlen / 1048576, flen / 1024, 'gzip' if gz else '未压缩'))


if __name__ == '__main__':
    main()

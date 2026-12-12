#!/usr/bin/env python3
"""检查 smali 里对 Java 类的调用，是否都能在编译产物里找到对应方法。
   防止「smali 调了不存在的 Java 方法」→ 运行时 NoSuchMethodError 闪退。"""
import os, re, subprocess, sys

JAVAP = os.path.join(os.environ.get('JAVA_HOME', '/usr/lib/jvm/java-17-openjdk-arm64'), 'bin', 'javap')
SMALI_DIR = 'smali_out/smali'
CLASSES = os.environ.get('ML73_CLASSES', '/tmp/cc')
PKG = 'com/ml73/saveeditor'

ref_re = re.compile(r'L' + PKG + r'/([A-Za-z0-9_$]+);->([A-Za-z0-9_$<>]+)(\([^)]*\)\S+)')

refs = set()
for base, _d, files in os.walk(SMALI_DIR):
    for f in files:
        if not f.endswith('.smali'):
            continue
        with open(os.path.join(base, f), encoding='utf-8') as fh:
            for m in ref_re.finditer(fh.read()):
                refs.add((m.group(1), m.group(2), m.group(3)))

cache = {}
def methods_of(cls):
    if cls in cache:
        return cache[cls]
    name = cls.replace('$', '$')
    p = subprocess.run([JAVAP, '-p', '-s', '-classpath', CLASSES, 'com.ml73.saveeditor.' + name],
                       capture_output=True, text=True)
    out = set()
    if p.returncode == 0:
        cur = None
        for line in p.stdout.splitlines():
            line = line.strip()
            if line.startswith('descriptor:'):
                if cur:
                    out.add((cur, line.split('descriptor:', 1)[1].strip()))
                cur = None
            elif line.endswith(';') and '(' in line:
                cur = line.rsplit('(', 1)[0].split()[-1]
            elif '(' in line and ')' in line and not line.startswith('descriptor'):
                # 形如: public static void foo(java.lang.String)
                sig = line[line.index('('):]
                nm = line[:line.index('(')].split()[-1]
                if nm and nm not in ('public', 'private', 'protected', 'static', 'final'):
                    out.add((nm, sig))
    cache[cls] = out
    return out

# ---- 静态检查：invoke-*/range 是否跨过 locals/params 边界 ----
# 典型错误：.locals 2 + 7 个参数，写 invoke-static/range {v0 .. v8}
# 实际会从 p0(this) 开始取参数，导致类型不匹配 → 运行时闪退。
range_bad = []
meth_re = re.compile(r'\.method[^\n]*\n((?:(?!\.end method).)*?)\.end method', re.S)
loc_re = re.compile(r'\.locals\s+(\d+)')
par_re = re.compile(r'^\.method\s+(?:public\s+|private\s+|protected\s+|static\s+|final\s+|synthetic\s+)*[^\s(]+\(([^)]*)\)', re.M)
rng_re = re.compile(r'invoke-[a-z/-]+/range\s*\{(v\d+)\s*\.\.\s*(v\d+)\}')
for base, _d, files in os.walk(SMALI_DIR):
    for f in files:
        if not f.endswith('.smali'):
            continue
        path = os.path.join(base, f)
        text = open(path, encoding='utf-8').read()
        for m in meth_re.finditer(text):
            body = m.group(1)
            head = text[m.start():m.start() + 400]
            lm = loc_re.search(body)
            pm = par_re.search(head)
            if not lm or not pm:
                continue
            locals_n = int(lm.group(1))
            # 参数寄存器数 = 每个参数 1 个（long/double 占 2，这里按宽松处理）
            params = [x for x in pm.group(1).split(',') if x.strip()]
            pcount = len(params) + (0 if 'static' in head.split('(')[0] else 1)  # 实例方法含 this
            for rm in rng_re.finditer(body):
                a = int(rm.group(1)[1:]); b = int(rm.group(2)[1:])
                if a < locals_n <= b:
                    range_bad.append((os.path.basename(path), a, b, locals_n, pcount))

# ---- 静态检查：方法里用到的 vN 是否超过 .locals ----
# 典型错误：.locals 2 却写了 v2 → dex 校验失败，运行时 VerifyError / 调用直接抛异常
reg_bad = []
for base, _d, files in os.walk(SMALI_DIR):
    for f in files:
        if not f.endswith('.smali'):
            continue
        path = os.path.join(base, f)
        text = open(path, encoding='utf-8').read()
        for m in meth_re.finditer(text):
            body = m.group(1)
            lm = loc_re.search(body)
            if not lm:
                continue
            n = int(lm.group(1))
            regs = [int(x) for x in re.findall(r'\bv(\d+)\b', body)]
            if regs and max(regs) >= n:
                reg_bad.append((os.path.basename(path), max(regs), n))

missing = []
for cls, meth, desc in sorted(refs):
    ms = methods_of(cls)
    if not ms:
        continue   # 纯 smali 类（MainActivity 等）不在 Java 产物里，跳过
    names = {m for m, _d in ms}
    if meth not in names:
        missing.append((cls, meth, desc, '方法不存在'))
        continue
    descs = {d for m, d in ms if m == meth}
    if descs and desc not in descs:
        missing.append((cls, meth, desc, '签名不匹配（Java 里是 ' + ' / '.join(sorted(descs)) + '）'))

if reg_bad:
    print('❌ 有 %d 个方法用了超出 .locals 的寄存器（会 VerifyError / 运行时抛错）：' % len(reg_bad))
    for f, mx, n in reg_bad:
        print('   %s: 用到 v%d，但 .locals %d' % (f, mx, n))
    sys.exit(1)

if range_bad:
    print('❌ 有 %d 处 invoke/range 跨过了 locals/params 边界（会把 p0/this 当成参数，运行时闪退）：' % len(range_bad))
    for f, a, b, l, pc in range_bad:
        print('   %s: range {v%d .. v%d}，.locals %d，参数寄存器 %d' % (f, a, b, l, pc))
    sys.exit(1)

if missing:
    print('❌ 发现 %d 个 smali 调用了不存在的 Java 方法：' % len(missing))
    for cls, meth, desc, why in missing:
        print('   %s->%s%s   (%s)' % (cls, meth, desc, why))
    sys.exit(1)

print('✅ smali 引用的 %d 个 Java 方法全部存在' % len(refs))

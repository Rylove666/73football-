#!/usr/bin/env python3
# 一键构建：资源 → apktool 打包 → 编译 Java 更新器为 classes2.dex → 合并 → 签名
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
JAVA_HOME = '/usr/lib/jvm/java-17-openjdk-arm64'
BT = os.path.join(ROOT, 'bt/android-14')
KEYSTORE = os.path.join(ROOT, 'ml73.keystore')
KS_PASS = 'ml73fix2026'
VERSION_CODE = os.environ.get('ML73_VC', '25')
VERSION_NAME = os.environ.get('ML73_VN', '14.4')
OUT_APK = os.path.join(ROOT, os.environ.get('ML73_OUT', '73ML-saveeditor-%s.apk' % VERSION_NAME))


def run(cmd, **kw):
    print('+', ' '.join(cmd) if isinstance(cmd, list) else cmd)
    r = subprocess.run(cmd, shell=isinstance(cmd, str), **kw)
    if r.returncode != 0:
        raise SystemExit('命令失败：%s' % (cmd,))
    return r


def main():
    env = dict(os.environ)
    env['JAVA_HOME'] = JAVA_HOME
    env['PATH'] = BT + ':' + JAVA_HOME + '/bin:' + env.get('PATH', '')

    # 1. 资源
    run([sys.executable, os.path.join(ROOT, 'tools/build_assets.py')])
    shutil.copy(os.path.join(ROOT, 'dist/assets/index.html'), os.path.join(ROOT, 'smali_out/assets/index.html'))
    shutil.copy(os.path.join(ROOT, 'dist/assets/hook.js'), os.path.join(ROOT, 'smali_out/assets/hook.js'))

    # 2. 版本号
    yml = os.path.join(ROOT, 'smali_out/apktool.yml')
    s = open(yml, encoding='utf-8').read()
    import re
    s = re.sub(r"versionCode: '[^']*'", "versionCode: '%s'" % VERSION_CODE, s)
    s = re.sub(r"versionName: '[^']*'", "versionName: '%s'" % VERSION_NAME, s)
    open(yml, 'w', encoding='utf-8').write(s)

    # 3. apktool
    build_dir = os.path.join(ROOT, 'build')
    os.makedirs(build_dir, exist_ok=True)
    unsigned = os.path.join(build_dir, 'unsigned.apk')
    run(['apktool', 'b', '--use-aapt2', 'smali_out', '-o', unsigned], env=env, cwd=ROOT)

    # 4. Java 更新器 → classes2.dex
    classes2 = os.path.join(build_dir, 'classes2.dex')
    src_root = os.path.join(ROOT, 'java')
    srcs = []
    for base, _dirs, files in os.walk(src_root):
        for f in files:
            if f.endswith('.java'):
                srcs.append(os.path.join(base, f))
    if not srcs:
        raise SystemExit('没有 Java 源码')
    cls_dir = os.path.join(build_dir, 'classes')
    shutil.rmtree(cls_dir, ignore_errors=True)
    os.makedirs(cls_dir, exist_ok=True)
    lib = os.path.join(ROOT, 'android-all.jar')
    run([JAVA_HOME + '/bin/javac', '-source', '8', '-target', '8', '-nowarn',
         '-classpath', lib, '-d', cls_dir] + srcs, env=env)

    # 构建前校验：smali 调用的 Java 方法必须都存在（防 NoSuchMethodError 闪退）
    run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'check_smali_refs.py')],
        env=dict(os.environ, ML73_CLASSES=cls_dir, JAVA_HOME=JAVA_HOME))

    dex_dir = os.path.join(build_dir, 'dex')
    shutil.rmtree(dex_dir, ignore_errors=True)
    os.makedirs(dex_dir, exist_ok=True)
    run([BT + '/d8', '--release', '--min-api', '24', '--lib', lib, '--output', dex_dir] +
        [os.path.join(base, f) for base, _d, fs in os.walk(cls_dir) for f in fs if f.endswith('.class')],
        env=env)
    produced = os.path.join(dex_dir, 'classes.dex')
    if not os.path.exists(produced):
        raise SystemExit('d8 没有产出 dex')
    shutil.copy(produced, classes2)

    # 5. 合并 classes2.dex（追加写，不动已有条目的偏移，resources.arsc 的对齐不会被破坏）
    merged = os.path.join(build_dir, 'merged.apk')
    shutil.copyfile(unsigned, merged)
    with zipfile.ZipFile(merged, 'a', zipfile.ZIP_DEFLATED) as zout:
        names = set(zout.namelist())
        if 'classes2.dex' in names:
            raise SystemExit('已存在 classes2.dex')
        zout.write(classes2, 'classes2.dex')

    # 6. 对齐（resources.arsc 必须未压缩且 4 字节对齐）+ 签名
    import importlib.util
    spec = importlib.util.spec_from_file_location('zipalign', os.path.join(ROOT, 'tools/zipalign.py'))
    za = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(za)
    aligned = os.path.join(build_dir, 'aligned.apk')
    za.align(merged, aligned)
    bad = za.check(aligned)
    if bad:
        raise SystemExit('对齐失败：%s' % (bad,))
    print('对齐检查通过（stored 条目全部 4 字节对齐）')

    run([BT + '/apksigner', 'sign', '--ks', KEYSTORE,
         '--ks-pass', 'pass:' + KS_PASS, '--key-pass', 'pass:' + KS_PASS,
         '--ks-key-alias', 'ml73',
         '--v1-signing-enabled', 'true', '--v2-signing-enabled', 'true', '--v3-signing-enabled', 'true',
         '--out', OUT_APK, aligned], env=env)

    run([BT + '/apksigner', 'verify', '--verbose', OUT_APK], env=env)
    print('\n完成：', OUT_APK, os.path.getsize(OUT_APK), 'bytes')


if __name__ == '__main__':
    main()

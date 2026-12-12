#!/usr/bin/env python3
# 把 APK + update.json 发布到 GitHub Releases（需要你自己的 PAT / 令牌）
#
# 用法：
#   python3 tools/publish_github.py --repo 你的用户名/仓库名 --token <PAT> \
#           --apk 73ML-saveeditor-14.9.apk --tag v14.9 --notes "更新说明"
#
# 令牌怎么建：GitHub → Settings → Developer settings → Personal access tokens →
#   Fine-grained tokens → 只勾 Contents: Read and write（+ Administration: Read and
#   write 才能在仓库不存在时自动创建），有效期设最短，用完随时 Revoke。
#
# 脚本做的事：
#   1. 用 /user 校验令牌
#   2. 仓库不存在就建（公开）
#   3. 建 Release（tag 例如 v14.9）
#   4. 上传 APK，以及一个 update.json 附件（带精确 versionCode / sha256）
#   5. 打印 App 里「更新源设置」该填的内容
import argparse
import hashlib
import json
import os
import struct
import sys
import urllib.error
import urllib.request

API = 'https://api.github.com'
UPLOADS = 'https://uploads.github.com'


def req(method, url, token, data=None, raw=None, ctype='application/json'):
    headers = {
        'User-Agent': '73ML-Publisher',
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + token,
    }
    body = None
    if raw is not None:
        body = raw
        headers['Content-Type'] = ctype
    elif data is not None:
        body = json.dumps(data).encode('utf-8')
    r = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8') or '{}')
    except urllib.error.HTTPError as e:
        txt = e.read().decode('utf-8', 'replace')[:400]
        return e.code, {'message': txt}


# ---------- 从 APK 里读 versionCode / versionName（二进制 AXML） ----------
def apk_version(path):
    import zipfile

    def u2(b, o): return struct.unpack_from('<H', b, o)[0]
    def u4(b, o): return struct.unpack_from('<I', b, o)[0]

    def uleb(b, o):
        r = s = 0
        while True:
            x = b[o]; o += 1
            r |= (x & 0x7f) << s
            if x < 0x80: return r, o
            s += 7

    with zipfile.ZipFile(path) as z:
        data = z.read('AndroidManifest.xml')
    strings = []
    pos = 8
    while pos < len(data):
        t, hs, sz = struct.unpack_from('<HHI', data, pos)
        if t == 1:
            cnt, sty, flags, sstart, _ = struct.unpack_from('<IIIII', data, pos + 8)
            utf8 = flags & (1 << 8)
            offs = struct.unpack_from('<%dI' % cnt, data, pos + hs)
            for o in offs:
                p = pos + sstart + o
                if utf8:
                    n = data[p]; p += 1
                    if n & 0x80: p += 1
                    ln = data[p]; p += 1
                    if ln & 0x80:
                        ln = ((ln & 0x7f) << 8) | data[p]; p += 1
                    strings.append(data[p:p + ln].decode('utf-8', 'replace'))
                else:
                    ln = u2(data, p); p += 2
                    strings.append(data[p:p + ln * 2].decode('utf-16le', 'replace'))
        elif t == 0x0102:
            name_i = u4(data, pos + 20)
            if name_i < len(strings) and strings[name_i] == 'manifest':
                astart, asize, acount = u2(data, pos + 24), u2(data, pos + 26), u2(data, pos + 28)
                ap = pos + 16 + astart
                code = name = None
                for _ in range(acount):
                    an = u4(data, ap + 4)
                    raw = u4(data, ap + 8)
                    dtype = data[ap + 15]
                    dval = u4(data, ap + 16)
                    attr = strings[an] if an < len(strings) else ''
                    if attr == 'versionCode':
                        code = dval
                    elif attr == 'versionName':
                        name = strings[dval] if dtype == 3 else str(dval)
                    ap += 20
                return code, name
        pos += sz
    return None, None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--repo', required=True, help='用户名/仓库名')
    ap.add_argument('--token', default=os.environ.get('GITHUB_TOKEN'), help='PAT，也可用环境变量 GITHUB_TOKEN')
    ap.add_argument('--apk', required=True)
    ap.add_argument('--tag', required=True, help='例如 v14.9')
    ap.add_argument('--notes', default='')
    ap.add_argument('--draft', action='store_true')
    args = ap.parse_args()

    if not args.token:
        raise SystemExit('缺少令牌：--token <PAT> 或环境变量 GITHUB_TOKEN')

    # 1. 校验令牌
    st, me = req('GET', API + '/user', args.token)
    if st != 200:
        raise SystemExit('令牌无效或权限不足（HTTP %s）：%s' % (st, me.get('message')))

    repo = args.repo.strip('/')
    owner, name = repo.split('/')
    code, vname = apk_version(args.apk)
    sha = hashlib.sha256(open(args.apk, 'rb').read()).hexdigest()
    size = os.path.getsize(args.apk)
    print('本机包：%s  versionCode=%s versionName=%s  %.0f KB' % (args.apk, code, vname, size / 1024))

    # 2. 仓库不存在就建（仅当是自己的账号）
    st, info = req('GET', API + '/repos/' + repo, args.token)
    if st == 404:
        if owner.lower() != me['login'].lower():
            raise SystemExit('仓库 %s 不存在，且不属于当前令牌账号 %s' % (repo, me['login']))
        st, info = req('POST', API + '/user/repos', args.token,
                       {'name': name, 'private': False,
                        'description': '73ML 存档修改器（自动发布）'})
        if st not in (200, 201):
            raise SystemExit('建仓库失败：%s' % info.get('message'))
        print('已创建仓库', info['full_name'])
    elif st != 200:
        raise SystemExit('读仓库失败：%s' % info.get('message'))

    # 2.5 空仓库建不了 Release：先放一个 README 把 main 初始化出来
    st_readme, _ = req('GET', API + '/repos/%s/contents/README.md' % repo, args.token)
    if st_readme == 404:
        import base64
        readme = '# 73ML 存档修改器\n\n发布页：请到 [Releases](../../releases) 下载最新 APK。\n'
        st, cm = req('PUT', API + '/repos/%s/contents/README.md' % repo, args.token,
                     {'message': 'init: README', 'content': base64.b64encode(readme.encode('utf-8')).decode()})
        if st not in (200, 201):
            raise SystemExit('仓库是空的，初始化 README 失败：%s' % cm.get('message'))
        print('已初始化仓库（提交 README）')
        import time
        time.sleep(2)

    # 2.8 先把 APK 提交进仓库（这样 Release 的 tag 里也带着它，jsDelivr 才读得到）
    with open(args.apk, 'rb') as f:
        raw = f.read()
    # 4.5 把 APK 提交进仓库：jsDelivr/镜像能直接读仓库文件，比 Release 附件稳
    import base64
    repo_path = 'apk/' + os.path.basename(args.apk)
    js_urls = []
    body = {'message': 'release: ' + args.tag, 'content': base64.b64encode(raw).decode()}
    st, ex = req('GET', API + '/repos/%s/contents/%s' % (repo, repo_path), args.token)
    if st == 200 and isinstance(ex, dict) and 'sha' in ex:
        body['sha'] = ex['sha']
    st2, r2 = req('PUT', API + '/repos/%s/contents/%s' % (repo, repo_path), args.token, body)
    if st2 in (200, 201):
        print('仓库文件已提交：', repo_path)
    else:
        print('（提交仓库文件失败，jsDelivr 线路不可用）', r2.get('message'))
    import time as _t; _t.sleep(2)

    # 顺序按国内实测排：gcore 最快、fastly 次之、cdn 偶尔被重置
    for host in ('gcore.jsdelivr.net', 'fastly.jsdelivr.net', 'cdn.jsdelivr.net'):
        js_urls.append('https://%s/gh/%s@%s/%s' % (host, repo, args.tag, repo_path))

    # 3. 建 Release
    st, rel = req('POST', API + '/repos/%s/releases' % repo, args.token,
                  {'tag_name': args.tag, 'name': args.tag,
                   'body': args.notes or ('73ML 存档修改器 ' + (vname or args.tag)),
                   'draft': args.draft, 'prerelease': False})
    if st not in (200, 201):
        raise SystemExit('建 Release 失败：%s' % rel.get('message'))
    upload_url = rel['upload_url'].split('{')[0]
    print('Release:', rel['html_url'])

    # 4. 上传 APK 附件
    st, asset = req('POST', upload_url + '?name=' + os.path.basename(args.apk), args.token,
                    raw=raw, ctype='application/vnd.android.package-archive')
    if st not in (200, 201):
        raise SystemExit('上传 APK 失败：%s' % asset.get('message'))
    apk_url = asset['browser_download_url']
    print('APK 已上传：', apk_url)

    # 5. 上传 update.json（App 会优先用它拿精确版本号）
    manifest = {
        'versionCode': code,
        'versionName': vname or args.tag.lstrip('vV'),
        'url': js_urls[0] if js_urls else apk_url,
        'urls': js_urls + [apk_url],
        'sha256': sha,
        'size': size,
        'notes': args.notes,
    }
    st, m = req('POST', upload_url + '?name=update.json', args.token,
                raw=json.dumps(manifest, ensure_ascii=False).encode('utf-8'),
                ctype='application/json')
    if st not in (200, 201):
        print('（update.json 上传失败，不影响更新：App 会用 tag 当版本号）', m.get('message'))
    else:
        print('清单已上传：', m['browser_download_url'])

    print('\n完成。App 里「更新源设置」填： %s' % repo)


if __name__ == '__main__':
    main()

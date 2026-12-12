#!/usr/bin/env python3
"""
发布页面补丁（轻量更新）：把 dist/assets/index.html 推到仓库的 page/ 下，
并更新 page/version.json。用户下次启动会自动装，不用重装 APK。

用法：
    python3 tools/publish_page.py                  # 版本号取当前时间戳
    python3 tools/publish_page.py --ver 21.3      # 指定版本
    python3 tools/publish_page.py --note "修了xxx"  # 备注

需要环境变量 GITHUB_TOKEN（有该仓库 Contents 写权限的令牌）。
"""
import argparse
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request

API = 'https://api.github.com'
REPO = os.environ.get('ML73_REPO', 'Rylove666/73football-')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, 'dist/assets/index.html')


def req(method, path, token, payload=None):
    url = path if path.startswith('http') else API + path
    data = json.dumps(payload).encode() if payload is not None else None
    r = urllib.request.Request(url, method=method, data=data, headers={
        'User-Agent': '73ML-PagePublisher',
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json',
    })
    try:
        return 200, json.loads(urllib.request.urlopen(r, timeout=30).read() or b'{}')
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b'{}')
        except Exception:
            return e.code, {}
    except Exception as e:
        return 0, {'error': str(e)}


def put_file(token, path, content_bytes, message, sha=None):
    payload = {
        'message': message,
        'content': base64.b64encode(content_bytes).decode(),
    }
    if sha:
        payload['sha'] = sha
    st, body = req('PUT', '/repos/%s/contents/%s' % (REPO, path), token, payload)
    return st, body


def get_sha(token, path, tries=3):
    for i in range(tries):
        st, body = req('GET', '/repos/%s/contents/%s' % (REPO, path), token)
        if st == 200:
            return body.get('sha')
        if st == 404:
            return None            # 文件还不存在，正常
        time.sleep(1.5)
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ver', default=None)
    ap.add_argument('--note', default='')
    ap.add_argument('--page', default=PAGE)
    ap.add_argument('--dry-run', action='store_true')
    args = ap.parse_args()

    if not os.path.isfile(args.page):
        sys.exit('找不到页面文件：' + args.page)

    html = open(args.page, 'rb').read()
    if len(html) < 5000:
        sys.exit('页面文件太小，可能没构建成功')

    ver = args.ver or time.strftime('%Y%m%d-%H%M')
    sha = hashlib.sha256(html).hexdigest()
    manifest = {
        'version': ver,
        'size': len(html),
        'sha256': sha,
        'note': args.note or '页面补丁',
        'at': time.strftime('%Y-%m-%d %H:%M:%S'),
    }

    print('页面 %s' % args.page)
    print('  大小 %.0f KB · sha256 %s' % (len(html) / 1024, sha[:16]))
    print('  版本 %s' % ver)

    if args.dry_run:
        print('\n[dry-run] 不写入仓库')
        print(json.dumps(manifest, ensure_ascii=False, indent=2))
        return

    token = os.environ.get('GITHUB_TOKEN', '')
    if not token:
        sys.exit('缺少 GITHUB_TOKEN 环境变量')

    print('\n上传 page/index.html …')
    st, body = put_file(token, 'page/index.html', html, 'page: %s' % ver,
                        get_sha(token, 'page/index.html'))
    if st not in (200, 201):
        sys.exit('上传页面失败：%s' % (body.get('message') or st))

    commit_sha = ((body or {}).get('commit') or {}).get('sha', '')
    manifest['commit'] = commit_sha
    print('  提交 %s' % (commit_sha[:10] or '?'))

    print('上传 page/version.json …')
    st2, body2 = put_file(token, 'page/version.json',
                          json.dumps(manifest, ensure_ascii=False, indent=2).encode(),
                          'page version: %s' % ver,
                          get_sha(token, 'page/version.json'))
    if st2 not in (200, 201):
        sys.exit('上传清单失败：%s' % (body2.get('message') or st2))

    print('\n完成。用户下次打开 App（或点「检查页面补丁」）会自动更新，不需要重装。')
    ref = commit_sha or 'main'
    print('  清单：https://gcore.jsdelivr.net/gh/%s@main/page/version.json' % REPO)
    print('  页面：https://gcore.jsdelivr.net/gh/%s@%s/page/index.html （按提交固定，不会被 CDN 缓存成旧版）' % (REPO, ref))


if __name__ == '__main__':
    main()

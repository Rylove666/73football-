#!/usr/bin/env python3
# 纯 Python 的 zipalign：把未压缩条目（尤其是 resources.arsc）对齐到 4 字节。
# build-tools 里的 zipalign 是 Android ELF，在 proot 里跑不起来，所以自己写一个。
import struct
import sys
import zipfile


def align(src, dst, alignment=4):
    with zipfile.ZipFile(src) as zin, zipfile.ZipFile(dst, 'w') as zout:
        if zin.testzip() is not None:
            raise SystemExit('源 zip 损坏')
        for item in zin.infolist():
            data = zin.read(item.filename)
            zi = zipfile.ZipInfo(item.filename, date_time=item.date_time)
            zi.compress_type = item.compress_type
            zi.external_attr = item.external_attr
            zi.internal_attr = item.internal_attr
            zi.create_system = item.create_system

            if item.compress_type == zipfile.ZIP_STORED:
                # 本地头 30 字节 + 文件名 + extra 字段，数据紧跟其后
                base = zout.fp.tell() + 30 + len(item.filename.encode('utf-8'))
                pad = (alignment - ((base + 4) % alignment)) % alignment
                zi.extra = struct.pack('<HH', 0xD935, pad) + b'\x00' * pad
            else:
                zi.extra = b''

            zout.writestr(zi, data)


def check(path, alignment=4):
    bad = []
    with zipfile.ZipFile(path) as z, open(path, 'rb') as f:
        for i in z.infolist():
            if i.compress_type != zipfile.ZIP_STORED:
                continue
            f.seek(i.header_offset)
            hdr = f.read(30)
            nlen, elen = struct.unpack_from('<HH', hdr, 26)
            off = i.header_offset + 30 + nlen + elen
            if off % alignment:
                bad.append((i.filename, off % alignment))
    return bad


if __name__ == '__main__':
    src, dst = sys.argv[1], sys.argv[2]
    align(src, dst)
    bad = check(dst)
    print('aligned' if not bad else 'STILL BAD: %s' % (bad,))
    raise SystemExit(1 if bad else 0)

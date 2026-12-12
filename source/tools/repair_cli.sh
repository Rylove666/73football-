#!/usr/bin/env bash
# 73ML 存档修复（命令行）
#
# 用法：
#   bash 73ML-修复存档.sh 存档.imlsave          # 修好，输出到下载目录
#   bash 73ML-修复存档.sh 存档.imlsave --check  # 只体检
#   bash 73ML-修复存档.sh                       # 不给参数就扫下载目录里的存档
#
# 规则：CA/PA 越界、跨赛季残留统计、名册映射缺失、预算浮点残留、重复号码

set -u
WORK="${ML73_WORK:-/root/workspace/apkwork}"
OUT_DIR="/sdcard/Download/DSH-Go"

if [ ! -d "$WORK" ]; then
  echo "找不到工作目录 $WORK"
  exit 1
fi

if [ $# -eq 0 ]; then
  echo "下载目录里的存档："
  found=0
  for f in "$OUT_DIR"/*.imlsave; do
    [ -e "$f" ] || continue
    found=$((found+1))
    echo "  $((found)). $(basename "$f")"
  done
  if [ "$found" -eq 0 ]; then
    echo "  （没有 .imlsave 文件）"
    exit 0
  fi
  printf "\n选一个序号（或直接回车退出）："
  read -r idx
  [ -z "${idx:-}" ] && exit 0
  case "$idx" in
    ''|*[!0-9]*) echo "请输入数字"; exit 1 ;;
  esac
  i=0
  for f in "$OUT_DIR"/*.imlsave; do
    i=$((i+1))
    if [ "$i" -eq "$idx" ]; then INPUT="$f"; fi
  done
  [ -z "${INPUT:-}" ] && { echo "序号超出范围"; exit 1; }
else
  INPUT="$1"
  shift
fi

BASE="$(basename "$INPUT")"
STEM="${BASE%.imlsave}"

if printf '%s\n' "$@" | grep -q -- "--check"; then
  python3 "$WORK/tools/repair_save.py" "$INPUT" --check
else
  python3 "$WORK/tools/repair_save.py" "$INPUT" -o "$OUT_DIR/${STEM}-修复版.imlsave" "$@"
fi

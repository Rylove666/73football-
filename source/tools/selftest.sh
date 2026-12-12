#!/usr/bin/env bash
# 73ML 无人值守自测脚本
# 用法：
#   bash 73ML-自测.sh              # 跑 200 个种子 + 真实存档回归
#   bash 73ML-自测.sh 500          # 跑 500 个种子
#   bash 73ML-自测.sh 200 --loop 30   # 每 30 分钟跑一轮，永不退出
#   bash 73ML-自测.sh --quick      # 快速（50 种子）
#
# 结果写在 logs/ 下；有失败时额外生成 失败汇总.txt

set -u

WORK="${ML73_WORK:-/root/workspace/apkwork}"
cd "$WORK" 2>/dev/null || { echo "找不到工作目录 $WORK"; exit 1; }

SEEDS="${1:-200}"
LOOP_MIN=0
case "${1:-}" in
  --quick) SEEDS=50 ;;
  --loop) SEEDS="${2:-200}"; LOOP_MIN="${3:-30}" ;;
esac
if [ "${2:-}" = "--loop" ]; then LOOP_MIN="${3:-30}"; fi

HTML="dist/assets/index.html"
HOOK="dist/assets/hook.js"
LOG_DIR="$WORK/logs"
mkdir -p "$LOG_DIR"

if [ ! -f "$HTML" ] || [ ! -f "$HOOK" ]; then
  echo "找不到构建产物，先跑：python3 tools/build_assets.py"
  exit 1
fi

run_once() {
  local stamp log fail_file
  stamp="$(date +%Y%m%d-%H%M%S)"
  log="$LOG_DIR/自测-$stamp.log"
  fail_file="$WORK/失败汇总.txt"

  {
    echo "==== 73ML 自测 $(date '+%Y-%m-%d %H:%M:%S') ===="
    echo "种子数：$SEEDS"
    echo
    echo "---- 1/2 模糊测试 ----"
    ML73_HTML="$HTML" ML73_HOOK="$HOOK" node tools/fuzz.js "$SEEDS" 2>&1
    echo "fuzz_exit=$?"
    echo
    echo "---- 2/2 真实存档回归 ----"
    ML73_HTML="$HTML" ML73_HOOK="$HOOK" node tools/real-saves.js realsaves2 2>&1
    echo "real_exit=$?"
  } > "$log" 2>&1

  # 提取结论
  local fuzz_line real_line
  fuzz_line=$(grep -E "失败总数|没有发现异常" "$log" | head -1)
  real_line=$(grep -E "✅ 无异常|❌" "$log" | tail -1)

  if grep -q "没有发现异常" "$log" && grep -q "✅ 无异常" "$log"; then
    echo "[$(date +%H:%M:%S)] ✅ 全部通过（$SEEDS 种子）"
    rm -f "$fail_file"
  else
    echo "[$(date +%H:%M:%S)] ❌ 发现问题，详情见 $log"
    {
      echo "==== 73ML 自测失败 $(date '+%Y-%m-%d %H:%M:%S') ===="
      echo "种子数：$SEEDS"
      echo
      echo "$fuzz_line"
      echo "$real_line"
      echo
      echo "---- 失败明细 ----"
      grep -E "^- \[|失败 [0-9]+ 次|❌|Error|throw" "$log" | head -40
      echo
      echo "完整日志：$log"
    } > "$fail_file"
    # 同时放到下载目录，手机文件管理器里一眼能找到
    cp -f "$fail_file" "/sdcard/Download/DSH-Go/73ML-失败汇总.txt" 2>/dev/null || true
    echo "   已写入 失败汇总.txt（工作区 + 下载目录各一份）"
  fi
}

if [ "$LOOP_MIN" -gt 0 ]; then
  echo "循环模式：每 $LOOP_MIN 分钟跑一轮，Ctrl+C 结束"
  while true; do
    run_once
    sleep $((LOOP_MIN * 60))
  done
else
  run_once
fi

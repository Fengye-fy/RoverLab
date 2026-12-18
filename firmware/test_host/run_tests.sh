#!/bin/sh
# 电脑上的检查：1) 算法单元测试  2) 主程序逻辑测试  3) 闭环仿真  4) 全部固件源码用 HAL 桩做语法/类型检查
# 需要 gcc（MinGW 或 Linux gcc）。在 firmware/test_host 目录下运行： sh run_tests.sh
set -e
cd "$(dirname "$0")"
CF="-std=c99 -O2 -Wall -Wextra -Wno-unused-parameter -I../include"

echo "== 1. unit tests =="
gcc $CF -o test_algo.exe test_algo.c ../src/linesensor.c ../src/pid.c ../src/control.c -lm
./test_algo.exe

echo "== 2. main program tests (keys / serial commands / calibration / save) =="
gcc $CF -Istub -o test_main.exe test_main.c ../src/ui.c ../src/motor.c ../src/storage.c \
    ../src/linesensor.c ../src/pid.c ../src/control.c -lm
./test_main.exe
gcc $CF -Istub -DLINECAR_PRO -DHOST_FEEDBACK -o test_pro.exe test_main.c ../src/feedback.c ../src/pro_io.c \
    ../src/ui.c ../src/motor.c ../src/storage.c ../src/linesensor.c ../src/pid.c ../src/control.c -lm
./test_pro.exe

echo "== 3. closed-loop simulation =="
gcc $CF -o sim.exe sim.c ../src/linesensor.c ../src/pid.c ../src/control.c -lm
./sim.exe
./sim.exe mixed
gcc $CF -DLINECAR_PRO -o sim_pro.exe sim.c ../src/feedback.c ../src/linesensor.c ../src/pid.c ../src/control.c -lm
./sim_pro.exe mixed
for radius in 0.18 0.20 0.25 0.30 0.35 0.40; do
  echo "== tangent rings, radius $radius m =="
  ./sim.exe rings "$radius"
  ./sim_pro.exe rings "$radius"
done

echo "== 4. syntax check of all firmware sources (HAL stub) =="
for f in ../src/*.c; do
  gcc -std=c99 -fsyntax-only -Wall -Wextra -Wno-unused-parameter -Istub -I../include "$f"
done
echo "syntax check OK"

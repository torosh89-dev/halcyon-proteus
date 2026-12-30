#!/bin/sh
# Checks Hoopoe's code on this computer: no board needed. Needs a C++17 compiler. Pictures of every screen go to build/test.
set -e
cd "$(dirname "$0")/.."; out="${1:-build/test}"; mkdir -p "$out"; pids=""; objs=""
for f in core/*.cpp test/desk.cpp ../aetos/core/signal.cpp ../aetos/core/course.cpp ../aetos/core/hal.cpp ../aetos/core/session.cpp ../aetos/core/canvas.cpp; do
  o="$out/$(basename "$f" .cpp).o"; objs="$objs $o"
  ${CXX:-g++} -std=c++17 -O1 -Wall -Wno-misleading-indentation -Icore -I../aetos/core '-DHALCYON_W=128' '-DHALCYON_H=64' '-DHALCYON_FONTS="../../hoopoe/core/fonts.inc"' -fsanitize=address,undefined -fno-sanitize-recover=undefined -c "$f" -o "$o" & pids="$pids $!"
done
for p in $pids; do wait "$p"; done
${CXX:-g++} -fsanitize=address,undefined $objs -o "$out/desk"; "$out/desk" "$out"

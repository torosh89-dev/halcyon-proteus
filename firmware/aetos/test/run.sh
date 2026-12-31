#!/bin/sh
# Checks the unit's code on this computer: no board needed. Needs node and a C++17 compiler.
set -e
cd "$(dirname "$0")/.."; out="${1:-build/test}"; mkdir -p "$out"
node test/record.mjs "$out/golden.txt" &
pids=$!
for f in core/*.cpp test/parity.cpp test/desk.cpp; do ${CXX:-g++} -std=c++17 -O1 -Wall -Wno-misleading-indentation -fsanitize=address,undefined -fno-sanitize-recover=undefined -c "$f" -o "$out/$(basename "$f" .cpp).o" & pids="$pids $!"; done
for p in $pids; do wait "$p"; done
core=""; for f in core/*.cpp; do core="$core $out/$(basename "$f" .cpp).o"; done
${CXX:-g++} -fsanitize=address,undefined $core "$out/parity.o" -o "$out/parity"; ${CXX:-g++} -fsanitize=address,undefined $core "$out/desk.o" -o "$out/desk"
"$out/parity" "$out/golden.txt"
"$out/desk" ../.. "$out" "$out/golden.txt"

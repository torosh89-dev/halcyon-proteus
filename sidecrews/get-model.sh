#!/bin/sh
# Fetches what train_detector.py needs: the YOLOX code and its ready-made starting point (both Apache 2.0).
set -e
cd "$(dirname "$0")"
mkdir -p yolox
curl -fsSL https://codeload.github.com/Megvii-BaseDetection/YOLOX/tar.gz/refs/heads/main | tar xz -C yolox --strip 1
curl -fsSL -o yolox_tiny.pth https://github.com/Megvii-BaseDetection/YOLOX/releases/download/0.1.1rc0/yolox_tiny.pth
echo "Ready. Next: python3 train_detector.py data.json --yolox yolox --start yolox_tiny.pth"

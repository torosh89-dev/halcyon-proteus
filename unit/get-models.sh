#!/bin/sh
# Downloads the free listening models (about 210 MB to fetch, kept in unit/models). Needs signal once.
set -e
cd "$(dirname "$0")"; rm -rf models.part; mkdir -p models.part/speech; cd models.part
B=https://github.com/k2-fsa/sherpa-onnx/releases/download
curl -fL "$B/asr-models/sherpa-onnx-whisper-base.en.tar.bz2" | tar xj
curl -fL -o vad.onnx "$B/asr-models/silero_vad.onnx"
S=sherpa-onnx-whisper-base.en; for p in encoder decoder; do mv $S/base.en-$p.int8.onnx speech/$p.onnx; done; mv $S/base.en-tokens.txt speech/tokens.txt
rm -rf $S; cd ..; rm -rf models; mv models.part models; echo "Done."

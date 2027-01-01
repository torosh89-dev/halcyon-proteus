"""Turn a trained model into packerOut.zip for the Raspberry Pi AI Camera. Linux, Python 3.11, Java 17 or newer, 8 GB of free memory.

    pip install ultralytics "imx500-converter[pt]" model-compression-toolkit edge-mdt-cl edge-mdt-tpc "pulp<4"
    python3.11 convert.py ../boweye.pt CALIBRATION OUT

CALIBRATION is a folder of 300 or more river photos, of the sort the camera will see and none from the exams. They set the 8-bit ranges.
"""
import os
import shutil
import subprocess
import sys
from pathlib import Path

import model_compression_toolkit.core.common.collectors.statistics_collector as sc
import model_compression_toolkit.core.runner as runner
from ultralytics import YOLO

model, photos, out = Path(sys.argv[1]).resolve(), Path(sys.argv[2]).resolve(), Path(sys.argv[3]).resolve()
out.mkdir(parents=True, exist_ok=True)

# Sony's search for bit widths copies everything it measured several times over: more than 14 GB with 400 photos. It only reads the
# measurements from there on, so let the copies share them. The steps before it do need copies of their own.
collectors = [v for v in vars(sc).values() if isinstance(v, type) and "Collector" in v.__name__]
search = runner.search_bit_width


def shared(*a, **k):
    for c in collectors:
        c.__deepcopy__ = lambda self, memo: self
    return search(*a, **k)


runner.search_bit_width = shared

# The packager wants several GB too, so let it wait until this has finished.
run = subprocess.run
subprocess.run = lambda a, *r, **k: None if "imxconv" in str(a) else run(a, *r, **k)

# Ultralytics looks for labels beside the photos, and calibrates without them.
(out / "calibration").mkdir(exist_ok=True)
if not (out / "calibration" / "images").exists():
    os.symlink(photos, out / "calibration" / "images")
net = YOLO(shutil.copy(model, out))               # a copy, because the converted model is written beside it
names = "".join(f"  {i}: {n}\n" for i, n in net.names.items())
(out / "calibration.yaml").write_text(f"path: {out / 'calibration'}\ntrain: images\nval: images\nnames:\n{names}")
made = Path(net.export(format="imx", imgsz=640, data=str(out / "calibration.yaml"), conf=.05, iou=.6, max_det=100))

packager = Path(sys.executable).parent / "imxconv-pt"
os.execv(packager, [str(packager), "-i", str(made / "model_imx.onnx"), "-o", str(out), "--no-input-persistency", "--overwrite-output"])

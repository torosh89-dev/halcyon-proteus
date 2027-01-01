"""Train YOLO11n (the network the camera can hold) on a folder in Ultralytics' format, starting from ours.

    pip install ultralytics
    python3 train.py data.yaml ../boweye.pt [epochs]        then mark.py, then convert.py
"""
import sys
from ultralytics import YOLO

data, start, epochs = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 15
# No flips upside down and little tilt: a camera on a boat never sees the river that way up.
YOLO(start).train(data=data, epochs=epochs, imgsz=640, batch=16, cos_lr=True, close_mosaic=5, warmup_epochs=1, degrees=4.0, patience=0)

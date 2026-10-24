import json
import time
from pathlib import Path

import torch
from PIL import Image
from torchvision import transforms
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
)

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "data/raw/PlantVillage/PlantVillage"
MODEL_PATH = ROOT / "models/model_scripted.pt"
LABELS_PATH = ROOT / "models/class_names.json"

IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png"}

with LABELS_PATH.open("r", encoding="utf-8") as f:
    classes = json.load(f)

device = torch.device(
    "mps" if torch.backends.mps.is_available() else "cpu"
)

model = torch.jit.load(
    str(MODEL_PATH),
    map_location=device,
).eval()

preprocess = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(256),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225],
    ),
])

expected_labels = []
predicted_labels = []
correct_confidences = []
class_counts = {}

print(f"Device: {device}")
print(f"Dataset: {DATASET}")

if not DATASET.is_dir():
    raise FileNotFoundError(f"Dataset directory not found: {DATASET}")

start = time.perf_counter()

for expected in classes:
    folder = DATASET / expected

    if not folder.is_dir():
        raise FileNotFoundError(f"Missing class folder: {folder}")

    images = sorted(
        p for p in folder.iterdir()
        if p.suffix.lower() in IMAGE_EXTENSIONS
    )

    class_counts[expected] = len(images)

    if not images:
        print(f"WARNING: No images found for {expected}")
        continue

    print(f"Evaluating {expected}: {len(images)} images")

    for image_path in images:
        try:
            with Image.open(image_path) as image:
                tensor = (
                    preprocess(image.convert("RGB"))
                    .unsqueeze(0)
                    .to(device)
                )

            with torch.inference_mode():
                output = model(tensor)

            if isinstance(output, (tuple, list)):
                output = output[0]

            probabilities = torch.softmax(output, dim=1)[0]
            predicted_index = probabilities.argmax().item()

            expected_labels.append(expected)
            predicted_labels.append(classes[predicted_index])
            correct_confidences.append(
                probabilities[predicted_index].item()
            )

        except Exception as exc:
            print(f"ERROR: {image_path.name}: {exc}")

elapsed = time.perf_counter() - start

if not expected_labels:
    raise RuntimeError("No images were evaluated.")

accuracy = accuracy_score(expected_labels, predicted_labels)

print("\n" + "=" * 70)
print("MODEL EVALUATION RESULTS")
print("=" * 70)

print(f"Device: {device}")
print(f"Images evaluated: {len(expected_labels)}")
print(f"Elapsed time: {elapsed:.2f} seconds")
print(f"Average time per image: {elapsed / len(expected_labels):.4f} seconds")
print(f"Overall accuracy: {accuracy * 100:.2f}%")

print("\nCLASSIFICATION REPORT")
print(classification_report(
    expected_labels,
    predicted_labels,
    labels=classes,
    target_names=classes,
    zero_division=0,
    digits=4,
))

matrix = confusion_matrix(
    expected_labels,
    predicted_labels,
    labels=classes,
)

report_dir = ROOT / "evaluation_results"
report_dir.mkdir(exist_ok=True)

report_path = report_dir / "confusion_matrix.csv"

with report_path.open("w", encoding="utf-8") as f:
    f.write("Actual/Predicted," + ",".join(classes) + "\n")

    for label, row in zip(classes, matrix):
        f.write(label + "," + ",".join(map(str, row)) + "\n")

print(f"Confusion matrix saved to: {report_path}")
print("\nClass image counts:")

for label, count in class_counts.items():
    print(f"{label}: {count}")

print(
    "\nIMPORTANT: This evaluates the existing dataset, not an independent "
    "test set. Its accuracy is not a reliable estimate of real-world "
    "performance."
)
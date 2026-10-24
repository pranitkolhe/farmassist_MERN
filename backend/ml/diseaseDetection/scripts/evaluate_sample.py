import json
from pathlib import Path

import torch
from PIL import Image
from torchvision import transforms

ROOT = Path(__file__).resolve().parents[1]
DATASET = ROOT / "data/raw/PlantVillage/PlantVillage"
MODEL = ROOT / "models/model_scripted.pt"
LABELS = ROOT / "models/class_names.json"

with LABELS.open() as f:
    classes = json.load(f)

device = torch.device("mps" if torch.backends.mps.is_available() else "cpu")
model = torch.jit.load(str(MODEL), map_location=device).eval()

preprocess = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(256),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225],
    ),
])

correct = 0
tested = 0

for expected in classes:
    folder = DATASET / expected
    images = sorted(
        p for p in folder.iterdir()
        if p.suffix.lower() in {".jpg", ".jpeg", ".png"}
    )

    if not images:
        print(f"SKIP: No images in {expected}")
        continue

    image_path = images[0]

    with Image.open(image_path) as image:
        tensor = preprocess(image.convert("RGB")).unsqueeze(0).to(device)

    with torch.inference_mode():
        output = model(tensor)

    if isinstance(output, (tuple, list)):
        output = output[0]

    probs = torch.softmax(output, dim=1)[0]
    confidence, index = probs.max(dim=0)
    predicted = classes[index.item()]

    passed = predicted == expected
    correct += int(passed)
    tested += 1

    print(
        f"{'PASS' if passed else 'FAIL'} | "
        f"Expected: {expected} | Predicted: {predicted} | "
        f"Confidence: {confidence.item() * 100:.2f}%"
    )

print(f"\nSample result: {correct}/{tested} correct")
print("This is a small sanity check, not a reliable accuracy benchmark.")

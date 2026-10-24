import json
from pathlib import Path

import torch
from PIL import Image
from torchvision import transforms

ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "models" / "model_scripted.pt"
CLASSES_PATH = ROOT / "models" / "class_names.json"
DATASET_PATH = ROOT / "data" / "raw" / "PlantVillage" / "PlantVillage"

with CLASSES_PATH.open() as f:
    class_names = json.load(f)

print("Classes:", len(class_names))
print("PyTorch:", torch.__version__)
print("MPS available:", torch.backends.mps.is_available())

device = torch.device(
    "mps" if torch.backends.mps.is_available() else "cpu"
)

model = torch.jit.load(str(MODEL_PATH), map_location=device)
model.eval()

transform = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(256),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225],
    ),
])

image_path = next(DATASET_PATH.glob("*/*.JPG"), None)
if image_path is None:
    image_path = next(DATASET_PATH.glob("*/*.jpg"), None)

if image_path is None:
    raise FileNotFoundError(f"No JPG images found under {DATASET_PATH}")

image = Image.open(image_path).convert("RGB")
input_tensor = transform(image).unsqueeze(0).to(device)

with torch.inference_mode():
    output = model(input_tensor)

if isinstance(output, (tuple, list)):
    output = output[0]

probabilities = torch.softmax(output, dim=1)[0]
confidence, index = probabilities.max(dim=0)

print("Device:", device)
print("Test image:", image_path)
print("Output shape:", tuple(output.shape))
print("Predicted class:", class_names[index.item()])
print("Confidence:", f"{confidence.item() * 100:.2f}%")

# import sys
# from pathlib import Path

# import torch
# from PIL import Image
# from transformers import AutoImageProcessor, AutoModelForImageClassification

# MODEL_ID = "neghani/plantvillage-mobilenetv2"

# device = torch.device(
#     "mps" if torch.backends.mps.is_available() else "cpu"
# )

# print(f"Loading {MODEL_ID}...")
# print(f"Device: {device}")

# processor = AutoImageProcessor.from_pretrained(MODEL_ID)
# model = AutoModelForImageClassification.from_pretrained(MODEL_ID)
# model = model.to(device)
# model.eval()

# print(f"Number of classes: {model.config.num_labels}")

# print("\nSupported classes:")
# for index, label in sorted(
#     model.config.id2label.items(),
#     key=lambda item: int(item[0])
# ):
#     print(f"{index}: {label}")

# if len(sys.argv) < 2:
#     print(
#         "\nModel loaded successfully. To test an image, run:\n"
#         "python scripts/test_multicrop_model.py /path/to/leaf.jpg"
#     )
#     sys.exit(0)

# image_path = Path(sys.argv[1])

# if not image_path.is_file():
#     raise FileNotFoundError(f"Image not found: {image_path}")

# image = Image.open(image_path).convert("RGB")
# inputs = processor(images=image, return_tensors="pt")
# inputs = {key: value.to(device) for key, value in inputs.items()}

# with torch.inference_mode():
#     outputs = model(**inputs)
#     probabilities = torch.softmax(outputs.logits, dim=-1)[0]
#     top_probabilities, top_indices = torch.topk(
#         probabilities,
#         k=min(5, len(probabilities))
#     )

# print("\nTop predictions:")

# for probability, index in zip(
#     top_probabilities.cpu().tolist(),
#     top_indices.cpu().tolist()
# ):
#     label = model.config.id2label[index]
#     print(f"{label}: {probability * 100:.2f}%")



from pathlib import Path
import sys

import torch
from PIL import Image
from transformers import AutoImageProcessor, AutoModelForImageClassification

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = BASE_DIR / "models" / "multicrop_38"

if len(sys.argv) != 2:
    print(
        'Usage: python scripts/test_local_multicrop_model.py "path/to/leaf.jpg"'
    )
    sys.exit(1)

image_path = Path(sys.argv[1])

device = torch.device(
    "mps" if torch.backends.mps.is_available() else "cpu"
)

processor = AutoImageProcessor.from_pretrained(
    MODEL_DIR,
    local_files_only=True,
)

model = AutoModelForImageClassification.from_pretrained(
    MODEL_DIR,
    local_files_only=True,
).to(device)

model.eval()

image = Image.open(image_path).convert("RGB")
inputs = processor(images=image, return_tensors="pt")
inputs = {key: value.to(device) for key, value in inputs.items()}

with torch.inference_mode():
    outputs = model(**inputs)
    probabilities = torch.softmax(outputs.logits, dim=-1)[0]

top_probabilities, top_indices = torch.topk(
    probabilities,
    k=5,
)

print(f"Device: {device}")
print("\nTop predictions:")

for probability, index in zip(
    top_probabilities.tolist(),
    top_indices.tolist(),
):
    label = model.config.id2label[index]
    print(f"{label}: {probability * 100:.2f}%")
from pathlib import Path
from transformers import AutoImageProcessor, AutoModelForImageClassification

MODEL_ID = "neghani/plantvillage-mobilenetv2"

BASE_DIR = Path(__file__).resolve().parent.parent
OUTPUT_DIR = BASE_DIR / "models" / "multicrop_38"

OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

print("Loading pretrained model from the local Hugging Face cache...")

processor = AutoImageProcessor.from_pretrained(
    MODEL_ID,
    local_files_only=True,
)

model = AutoModelForImageClassification.from_pretrained(
    MODEL_ID,
    local_files_only=True,
)

print("Saving model and processor locally...")

model.save_pretrained(
    OUTPUT_DIR,
    safe_serialization=True,
)

processor.save_pretrained(OUTPUT_DIR)

print(f"\nModel saved successfully to: {OUTPUT_DIR}")
print(f"Number of classes: {model.config.num_labels}")
print(f"Model architecture: {model.config.architectures}")
print("\nFiles:")
for file in sorted(OUTPUT_DIR.iterdir()):
    print(f"  {file.name}: {file.stat().st_size / (1024 * 1024):.2f} MB")

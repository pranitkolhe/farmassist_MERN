from pathlib import Path
from datasets import load_dataset
from collections import Counter
import json

# Keep the existing dataset and model untouched.
OUTPUT_DIR = Path("data/expanded/PlantVillage")

print("Downloading the full PlantVillage dataset...")
print("This may take several minutes depending on your internet speed.")

dataset = load_dataset(
    "geraldmc/plantvillage-full",
    revision="v0.1.0",
    split="train",
)

print(f"\nDataset loaded: {len(dataset)} images")
print("Exporting images into training and test folders...")

counts = Counter()
class_counts = Counter()

for index, example in enumerate(dataset):
    split = example["split"]
    class_name = example["class_label"]

    if split not in ("train", "test"):
        raise ValueError(f"Unexpected split: {split}")

    # Example:
    # data/expanded/PlantVillage/train/Apple___Apple_scab/
    class_dir = OUTPUT_DIR / split / class_name
    class_dir.mkdir(parents=True, exist_ok=True)

    image_path = class_dir / f"{index:06d}.jpg"

    if not image_path.exists():
        image = example["image"].convert("RGB")
        image.save(image_path, format="JPEG", quality=95)

    counts[split] += 1
    class_counts[(split, class_name)] += 1

    if (index + 1) % 2000 == 0:
        print(f"Exported {index + 1}/{len(dataset)} images")

summary = {
    "dataset": "geraldmc/plantvillage-full",
    "revision": "v0.1.0",
    "total_images": len(dataset),
    "split_counts": dict(counts),
    "classes": sorted({name for _, name in class_counts}),
    "class_counts": {
        f"{split}/{name}": count
        for (split, name), count in sorted(class_counts.items())
    },
}

summary_path = OUTPUT_DIR / "dataset_summary.json"
summary_path.parent.mkdir(parents=True, exist_ok=True)
summary_path.write_text(json.dumps(summary, indent=2))

print("\nDownload and export complete!")
print(f"Dataset location: {OUTPUT_DIR.resolve()}")
print(f"Total images: {len(dataset)}")
print(f"Train images: {counts['train']}")
print(f"Test images: {counts['test']}")
print(f"Classes: {len(summary['classes'])}")
print(f"Summary: {summary_path.resolve()}")

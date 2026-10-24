from datasets import load_dataset

print("Loading PlantVillage dataset metadata...")

dataset = load_dataset(
    "geraldmc/plantvillage-full",
    revision="v0.1.0",
    split="train",
    streaming=True,
)

print("\nDataset fields:")
print(dataset.features)

print("\nFirst 5 examples:")
for index, example in enumerate(dataset.take(5)):
    print({
        "class_label": example.get("class_label"),
        "host": example.get("host"),
        "disease": example.get("disease"),
        "split": example.get("split"),
        "leaf_id": example.get("leaf_id"),
    })

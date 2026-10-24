
from pathlib import Path
import copy
import json
import random
import time

import numpy as np
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, Subset
from torchvision import datasets, transforms
from torchvision.models import (
    mobilenet_v3_small,
    MobileNet_V3_Small_Weights,
)
from sklearn.model_selection import train_test_split
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
)
from torch.optim import AdamW


# ---------------- Configuration ----------------
ROOT = Path(__file__).resolve().parents[1]
DATA_DIR = ROOT / "data/raw/PlantVillage/PlantVillage"
MODEL_DIR = ROOT / "models"
REPORT_DIR = ROOT / "reports"

SEED = 42
IMAGE_SIZE = 224
BATCH_SIZE = 32
EPOCHS = 12
LEARNING_RATE = 1e-3
NUM_WORKERS = 0  # Reliable on macOS

# Train/validation/test = 70%/15%/15%
VAL_SIZE = 0.15
TEST_SIZE = 0.15

MODEL_DIR.mkdir(parents=True, exist_ok=True)
REPORT_DIR.mkdir(parents=True, exist_ok=True)


def seed_everything(seed):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)


def main():
    seed_everything(SEED)

    if not DATA_DIR.is_dir():
        raise FileNotFoundError(f"Dataset directory not found: {DATA_DIR}")

    device = torch.device(
        "mps" if torch.backends.mps.is_available() else "cpu"
    )
    print(f"Device: {device}")
    print(f"Dataset: {DATA_DIR}")

    weights = MobileNet_V3_Small_Weights.DEFAULT
    mean = weights.transforms().mean
    std = weights.transforms().std

    train_transform = transforms.Compose([
        transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
        transforms.RandomHorizontalFlip(),
        transforms.RandomRotation(12),
        transforms.ColorJitter(
            brightness=0.12, contrast=0.12, saturation=0.12
        ),
        transforms.ToTensor(),
        transforms.Normalize(mean, std),
    ])

    eval_transform = transforms.Compose([
        transforms.Resize((IMAGE_SIZE, IMAGE_SIZE)),
        transforms.ToTensor(),
        transforms.Normalize(mean, std),
    ])

    # Discover class labels and image paths.
    base_dataset = datasets.ImageFolder(DATA_DIR)
    classes = base_dataset.classes
    targets = np.array(base_dataset.targets)
    indices = np.arange(len(base_dataset))

    print(f"Images: {len(base_dataset)}")
    print(f"Classes: {len(classes)}")
    for class_name, count in zip(
        classes, np.bincount(targets, minlength=len(classes))
    ):
        print(f"  {class_name}: {count}")

    # Split once, stratifying each subset by class.
    train_idx, temp_idx = train_test_split(
        indices,
        test_size=VAL_SIZE + TEST_SIZE,
        random_state=SEED,
        stratify=targets,
    )

    relative_test_size = TEST_SIZE / (VAL_SIZE + TEST_SIZE)
    val_idx, test_idx = train_test_split(
        temp_idx,
        test_size=relative_test_size,
        random_state=SEED,
        stratify=targets[temp_idx],
    )

    # Separate dataset objects ensure augmentation is training-only.
    train_dataset = datasets.ImageFolder(DATA_DIR, transform=train_transform)
    eval_dataset = datasets.ImageFolder(DATA_DIR, transform=eval_transform)

    train_set = Subset(train_dataset, train_idx.tolist())
    val_set = Subset(eval_dataset, val_idx.tolist())
    test_set = Subset(eval_dataset, test_idx.tolist())

    train_loader = DataLoader(
        train_set, batch_size=BATCH_SIZE, shuffle=True,
        num_workers=NUM_WORKERS
    )
    val_loader = DataLoader(
        val_set, batch_size=BATCH_SIZE, shuffle=False,
        num_workers=NUM_WORKERS
    )
    test_loader = DataLoader(
        test_set, batch_size=BATCH_SIZE, shuffle=False,
        num_workers=NUM_WORKERS
    )

    # Load pretrained backbone and replace its classification head.
    model = mobilenet_v3_small(weights=weights)
    input_features = model.classifier[-1].in_features
    model.classifier[-1] = nn.Linear(input_features, len(classes))
    model = model.to(device)

    criterion = nn.CrossEntropyLoss()
    optimizer = AdamW(
        model.parameters(), lr=LEARNING_RATE, weight_decay=1e-4
    )
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode="max", factor=0.5, patience=2
    )

    best_f1 = -1.0
    best_state = None
    best_epoch = 0
    patience = 4
    epochs_without_improvement = 0
    history = []

    def evaluate(loader):
        model.eval()
        all_targets, all_preds = [], []
        total_loss = 0.0

        with torch.no_grad():
            for images, labels in loader:
                images = images.to(device)
                labels = labels.to(device)

                logits = model(images)
                loss = criterion(logits, labels)
                total_loss += loss.item() * labels.size(0)

                preds = logits.argmax(dim=1)
                all_targets.extend(labels.cpu().numpy())
                all_preds.extend(preds.cpu().numpy())

        accuracy = accuracy_score(all_targets, all_preds)
        macro_f1 = f1_score(
            all_targets, all_preds, average="macro", zero_division=0
        )
        return (
            total_loss / len(loader.dataset),
            accuracy,
            macro_f1,
            all_targets,
            all_preds,
        )

    print("\nStarting training...")
    start = time.time()

    for epoch in range(1, EPOCHS + 1):
        model.train()
        total_loss = 0.0

        for images, labels in train_loader:
            images = images.to(device)
            labels = labels.to(device)

            optimizer.zero_grad(set_to_none=True)
            logits = model(images)
            loss = criterion(logits, labels)
            loss.backward()
            optimizer.step()

            total_loss += loss.item() * labels.size(0)

        train_loss = total_loss / len(train_loader.dataset)
        val_loss, val_accuracy, val_f1, _, _ = evaluate(val_loader)
        scheduler.step(val_f1)

        row = {
            "epoch": epoch,
            "train_loss": train_loss,
            "val_loss": val_loss,
            "val_accuracy": val_accuracy,
            "val_macro_f1": val_f1,
        }
        history.append(row)

        print(
            f"Epoch {epoch:02d}/{EPOCHS} | "
            f"train_loss={train_loss:.4f} | "
            f"val_loss={val_loss:.4f} | "
            f"val_acc={val_accuracy:.4f} | "
            f"val_macro_f1={val_f1:.4f}"
        )

        if val_f1 > best_f1:
            best_f1 = val_f1
            best_epoch = epoch
            best_state = copy.deepcopy({
                key: value.detach().cpu()
                for key, value in model.state_dict().items()
            })
            epochs_without_improvement = 0
        else:
            epochs_without_improvement += 1

        if epochs_without_improvement >= patience:
            print("Early stopping: validation macro F1 did not improve.")
            break

    if best_state is None:
        raise RuntimeError("Training did not produce a valid checkpoint.")

    # Restore the best validation checkpoint.
    model.load_state_dict(best_state)
    model.to(device)

    test_loss, test_accuracy, test_f1, y_true, y_pred = evaluate(test_loader)

    report = classification_report(
        y_true,
        y_pred,
        labels=list(range(len(classes))),
        target_names=classes,
        output_dict=True,
        zero_division=0,
    )
    matrix = confusion_matrix(
        y_true, y_pred, labels=list(range(len(classes)))
    )

    # Store weights and preprocessing/class metadata.
    checkpoint_path = MODEL_DIR / "plant_disease_mobilenetv3.pth"
    torch.save({
        "state_dict": best_state,
        "classes": classes,
        "image_size": IMAGE_SIZE,
        "architecture": "mobilenet_v3_small",
        "mean": mean,
        "std": std,
        "best_epoch": best_epoch,
        "seed": SEED,
    }, checkpoint_path)

    metrics = {
        "device": str(device),
        "images": len(base_dataset),
        "class_count": len(classes),
        "split_sizes": {
            "train": len(train_set),
            "validation": len(val_set),
            "test": len(test_set),
        },
        "best_epoch": best_epoch,
        "best_validation_macro_f1": best_f1,
        "test_loss": test_loss,
        "test_accuracy": test_accuracy,
        "test_macro_f1": test_f1,
        "classification_report": report,
        "confusion_matrix": matrix.tolist(),
        "history": history,
        "training_seconds": round(time.time() - start, 2),
    }

    metrics_path = REPORT_DIR / "evaluation.json"
    metrics_path.write_text(json.dumps(metrics, indent=2))

    (MODEL_DIR / "classes.json").write_text(
        json.dumps(classes, indent=2)
    )

    print("\nTraining complete.")
    print(f"Best epoch: {best_epoch}")
    print(f"Test accuracy: {test_accuracy:.4f}")
    print(f"Test macro F1: {test_f1:.4f}")
    print(f"Model: {checkpoint_path}")
    print(f"Metrics: {metrics_path}")
    print("\nPer-class report:")
    print(classification_report(
        y_true, y_pred, target_names=classes, zero_division=0
    ))


if __name__ == "__main__":
    main()

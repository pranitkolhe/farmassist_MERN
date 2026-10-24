import os
import json
import re
import cv2
import numpy as np
import torch
from pathlib import Path
from PIL import Image
from torchvision import transforms
from flask import Flask, request, jsonify
from flask_cors import CORS

try:
    from transformers import AutoImageProcessor, AutoModelForImageClassification
except ImportError:
    AutoImageProcessor = None
    AutoModelForImageClassification = None

app = Flask(__name__)
CORS(app)

BASE_DIR = Path(__file__).resolve().parent
MODEL_PATH = BASE_DIR / "models" / "model_scripted.pt"
CLASS_NAMES_PATH = BASE_DIR / "models" / "class_names.json"
MULTICROP_MODEL_DIR = BASE_DIR / "models" / "multicrop_38"

DEVICE = torch.device("mps" if torch.backends.mps.is_available() else "cpu")

# Prefer the locally saved 38-class model. local_files_only=True prevents
# network downloads during application startup. If it cannot be loaded,
# fall back to the original 15-class TorchScript model.
USE_MULTICROP_MODEL = False
MULTICROP_PROCESSOR = None
MULTICROP_MODEL = None
MODEL = None
CLASS_NAMES = []

if (
    AutoImageProcessor is not None
    and AutoModelForImageClassification is not None
    and MULTICROP_MODEL_DIR.is_dir()
    and (MULTICROP_MODEL_DIR / "config.json").is_file()
    and (MULTICROP_MODEL_DIR / "model.safetensors").is_file()
):
    try:
        MULTICROP_PROCESSOR = AutoImageProcessor.from_pretrained(
            str(MULTICROP_MODEL_DIR),
            local_files_only=True,
        )
        MULTICROP_MODEL = AutoModelForImageClassification.from_pretrained(
            str(MULTICROP_MODEL_DIR),
            local_files_only=True,
        ).to(DEVICE)
        MULTICROP_MODEL.eval()
        id2label = MULTICROP_MODEL.config.id2label
        CLASS_NAMES = [
            id2label.get(i, id2label.get(str(i), str(i)))
            for i in range(MULTICROP_MODEL.config.num_labels)
        ]
        USE_MULTICROP_MODEL = True
        print(f"Local 38-class disease model loaded on {DEVICE}")
    except Exception as exc:
        print(f"Could not load local 38-class model: {exc}")
        print("Falling back to the original TorchScript model.")

if not USE_MULTICROP_MODEL:
    if not CLASS_NAMES_PATH.is_file() or not MODEL_PATH.is_file():
        raise FileNotFoundError(
            "Neither the local 38-class model nor the original fallback model "
            "could be loaded. Check models/multicrop_38/ and models/."
        )
    with CLASS_NAMES_PATH.open("r", encoding="utf-8") as f:
        CLASS_NAMES = json.load(f)
    MODEL = torch.jit.load(str(MODEL_PATH), map_location=DEVICE)
    MODEL.eval()
    print(f"Original TorchScript disease model loaded on {DEVICE}")

PREPROCESS = transforms.Compose([
    transforms.Resize(256),
    transforms.CenterCrop(256),
    transforms.ToTensor(),
    transforms.Normalize(
        mean=[0.485, 0.456, 0.406],
        std=[0.229, 0.224, 0.225],
    ),
])

print(f"Loaded {len(CLASS_NAMES)} model classes")

# ─── Disease Knowledge Base ────────────────────────────────────────────────────

DISEASE_DB = {

    "Tomato___Late_blight": {

        "display": "Tomato Late Blight",

        "crop": "Tomato",

        "severity": "Severe",

        "confidence_base": 88,

        "treatment": "Apply Copper Oxychloride 50% WP @ 3g/litre immediately. Remove and destroy all infected plant parts. Avoid overhead irrigation. Re-apply every 7 days during humid conditions.",

        "prevention": [

            "Use certified disease-free seeds and transplants",

            "Apply preventive fungicide every 7-10 days during humid weather",

            "Maintain proper plant spacing (60cm) for air circulation",

            "Use drip irrigation — avoid wetting foliage",

            "Rotate crops — do not plant tomato/potato in same field for 3 years"

        ],

        "scores": {"dark": 3.0, "brown": 2.5, "low_green": 2.0, "high_edge": 1.5}

    },

    "Tomato___Early_blight": {

        "display": "Tomato Early Blight",

        "crop": "Tomato",

        "severity": "Moderate",

        "confidence_base": 82,

        "treatment": "Apply Mancozeb 75% WP @ 2.5g/litre or Chlorothalonil 75% WP @ 2g/litre. Remove and destroy infected lower leaves. Re-apply every 10-14 days.",

        "prevention": [

            "Mulch around plant base to prevent soil splash",

            "Water at base only — never overhead",

            "Remove infected plant debris from field promptly",

            "Apply copper spray preventively before the rainy season",

            "Use resistant varieties like Arka Rakshak"

        ],

        "scores": {"brown": 2.5, "dark": 1.5, "mid_green": 1.5, "high_edge": 1.0}

    },

    "Tomato___Bacterial_spot": {

        "display": "Tomato Bacterial Spot",

        "crop": "Tomato",

        "severity": "Moderate",

        "confidence_base": 78,

        "treatment": "Apply Copper Hydroxide or Streptomycin sulfate spray. Remove infected leaves. Avoid working with wet plants to prevent spread.",

        "prevention": [

            "Use disease-free transplants only",

            "Avoid overhead irrigation",

            "Disinfect tools between plants with 10% bleach solution",

            "Apply copper spray weekly during wet weather"

        ],

        "scores": {"brown": 2.0, "dark": 1.5, "mid_green": 1.0}

    },

    "Tomato___Leaf_Mold": {

        "display": "Tomato Leaf Mold",

        "crop": "Tomato",

        "severity": "Moderate",

        "confidence_base": 80,

        "treatment": "Apply Chlorothalonil 75% WP fungicide. Improve ventilation in greenhouse. Reduce humidity below 85%.",

        "prevention": [

            "Maintain greenhouse humidity below 85%",

            "Ensure good air circulation — prune lower leaves",

            "Avoid wetting leaves when watering",

            "Use resistant varieties"

        ],

        "scores": {"yellow": 1.5, "mid_green": 1.5, "low_dark": 1.0}

    },

    "Tomato___Yellow_Leaf_Curl_Virus": {

        "display": "Tomato Yellow Leaf Curl Virus",

        "crop": "Tomato",

        "severity": "Severe",

        "confidence_base": 85,

        "treatment": "No direct cure available. Remove infected plants immediately. Control whitefly vector with Imidacloprid 17.8% SL @ 0.5ml/litre or neem oil spray @ 5ml/litre.",

        "prevention": [

            "Plant virus-resistant varieties (TY-1, TY-2 gene varieties)",

            "Install yellow sticky traps (45 per acre) to monitor whitefly",

            "Apply neem oil spray @ 5ml/litre weekly to deter whiteflies",

            "Install insect-proof net houses for nursery production",

            "Eliminate weeds that serve as alternate whitefly hosts"

        ],

        "scores": {"yellow": 3.0, "low_dark": 2.0, "low_green": 1.5}

    },

    "Tomato___healthy": {

        "display": "Healthy Tomato",

        "crop": "Tomato",

        "severity": "None",

        "confidence_base": 92,

        "treatment": "No treatment needed. Your plant is healthy.",

        "prevention": [

            "Continue regular watering at base of plants (avoid wetting foliage)",

            "Monitor weekly for early signs of any disease",

            "Maintain balanced NPK fertilization",

            "Ensure 60cm spacing between plants for good air circulation"

        ],

        "scores": {"high_green": 4.0, "low_dark": 2.0, "low_brown": 1.5}

    },

    "Potato___Late_blight": {

        "display": "Potato Late Blight",

        "crop": "Potato",

        "severity": "Severe",

        "confidence_base": 87,

        "treatment": "Apply Metalaxyl + Mancozeb (Ridomil Gold MZ 68 WG @ 2.5g/litre) immediately. Destroy infected tubers — do not store. Apply every 7 days.",

        "prevention": [

            "Plant only certified, disease-free seed potatoes",

            "Apply protective fungicide before and during monsoon season",

            "Earth up (hill) soil around plants to protect tubers",

            "Avoid excessive nitrogen fertilizer",

            "Harvest promptly after vine death — do not delay"

        ],

        "scores": {"dark": 3.5, "brown": 2.0, "low_green": 2.5}

    },

    "Potato___Early_blight": {

        "display": "Potato Early Blight",

        "crop": "Potato",

        "severity": "Moderate",

        "confidence_base": 80,

        "treatment": "Apply Mancozeb 75% WP @ 2g/litre or Azoxystrobin 23% SC @ 1ml/litre. Remove infected lower leaves.",

        "prevention": [

            "Use resistant varieties (Kufri Jyoti, Kufri Bahar)",

            "Maintain balanced potassium fertilization (SOP @ 120 kg/ha)",

            "Practice 3-year crop rotation",

            "Remove and destroy plant debris after harvest"

        ],

        "scores": {"brown": 2.5, "dark": 1.5, "mid_green": 1.0}

    },

    "Potato___healthy": {

        "display": "Healthy Potato",

        "crop": "Potato",

        "severity": "None",

        "confidence_base": 90,

        "treatment": "No treatment needed.",

        "prevention": [

            "Continue regular earthing-up (hilling) to protect tubers",

            "Monitor weekly for Colorado potato beetle",

            "Maintain consistent soil moisture — avoid drought stress"

        ],

        "scores": {"high_green": 3.5, "low_dark": 2.0, "low_brown": 1.5}

    },

    "Corn_(maize)___Common_rust": {

        "display": "Maize Common Rust",

        "crop": "Maize",

        "severity": "Moderate",

        "confidence_base": 83,

        "treatment": "Apply Propiconazole 25% EC @ 1ml/litre or Trifloxystrobin 50% WG @ 0.5g/litre at first sign. Cover all leaf surfaces.",

        "prevention": [

            "Plant rust-resistant hybrid varieties (DKC 9144, P3396)",

            "Early planting to avoid peak rust infection season",

            "Scout fields weekly after tasseling stage",

            "Apply preventive fungicide at silking stage in high-risk areas"

        ],

        "scores": {"rust": 4.0, "mid_green": 1.5, "high_edge": 1.0}

    },

    "Corn_(maize)___Northern_Leaf_Blight": {

        "display": "Maize Northern Leaf Blight",

        "crop": "Maize",

        "severity": "Moderate",

        "confidence_base": 81,

        "treatment": "Apply Tebuconazole 25.9% EC or Propiconazole 25% EC @ 1ml/litre. Remove and destroy infected crop debris after harvest.",

        "prevention": [

            "Plant resistant hybrids with Ht gene resistance",

            "Practice crop rotation with non-host crops (soybean, wheat)",

            "Deep tillage to bury infected debris",

            "Avoid dense planting — maintain 60-75cm row spacing"

        ],

        "scores": {"brown": 2.0, "dark": 1.5, "high_edge": 1.5, "mid_green": 1.0}

    },

    "Corn_(maize)___healthy": {

        "display": "Healthy Maize",

        "crop": "Maize",

        "severity": "None",

        "confidence_base": 91,

        "treatment": "No treatment needed.",

        "prevention": [

            "Continue regular scouting — walk through fields weekly",

            "Maintain optimal nitrogen levels (120-150 kg N/ha)",

            "Monitor for fall armyworm during vegetative stages"

        ],

        "scores": {"high_green": 4.0, "low_rust": 2.0, "low_dark": 2.0}

    },

    "Rice___Leaf_Blast": {

        "display": "Rice Leaf Blast",

        "crop": "Rice",

        "severity": "Severe",

        "confidence_base": 86,

        "treatment": "Apply Tricyclazole 75% WP @ 0.6g/litre or Isoprothiolane 40% EC @ 1.5ml/litre immediately. Drain field for 3-5 days. Reduce nitrogen application.",

        "prevention": [

            "Plant blast-resistant varieties (IR64, Samba Mahsuri, MTU1010)",

            "Avoid excess nitrogen fertilizer — split into 3 applications",

            "Maintain 5cm standing water in field",

            "Apply silicon fertilizer (SSP) to strengthen leaf cuticle",

            "Begin monitoring at 21 days after sowing (DAS)"

        ],

        "scores": {"dark": 2.0, "brown": 2.0, "mid_green": 1.5, "high_edge": 1.0}

    },

    "Rice___Brown_Spot": {

        "display": "Rice Brown Spot",

        "crop": "Rice",

        "severity": "Moderate",

        "confidence_base": 79,

        "treatment": "Apply Mancozeb 75% WP @ 2g/litre or Iprodione 50% WP @ 2g/litre. Improve potassium nutrition immediately.",

        "prevention": [

            "Treat seeds with Carbendazim 50% WP @ 2g/kg before sowing",

            "Apply balanced fertilization — especially potassium (MOP @ 60 kg/ha)",

            "Maintain proper water management (alternate wetting and drying)",

            "Remove and burn infected plant debris after harvest"

        ],

        "scores": {"brown": 3.0, "dark": 1.5, "mid_green": 1.0}

    },

    "Rice___healthy": {

        "display": "Healthy Rice",

        "crop": "Rice",

        "severity": "None",

        "confidence_base": 91,

        "treatment": "No treatment needed.",

        "prevention": [

            "Maintain 5cm standing water during vegetative stage",

            "Monitor weekly for stem borer egg masses",

            "Continue balanced fertilization schedule"

        ],

        "scores": {"high_green": 4.0, "low_dark": 2.0, "low_brown": 1.5}

    },

    "Wheat___Yellow_Rust": {

        "display": "Wheat Yellow Rust (Stripe Rust)",

        "crop": "Wheat",

        "severity": "Severe",

        "confidence_base": 85,

        "treatment": "Apply Propiconazole 25% EC @ 1ml/litre or Tebuconazole 25.9% EC @ 1ml/litre. Act WITHIN 48 HOURS of detection. Cover all leaves thoroughly.",

        "prevention": [

            "Plant resistant varieties (HD3086, PBW550, DBW17)",

            "Early planting (October 15 - November 5) to escape peak infection",

            "Scout fields from tillering stage onward",

            "Apply preventive fungicide if rust forecast indicates risk in your region"

        ],

        "scores": {"yellow": 4.0, "low_green": 1.5, "high_edge": 1.0}

    },

    "Wheat___healthy": {

        "display": "Healthy Wheat",

        "crop": "Wheat",

        "severity": "None",

        "confidence_base": 90,

        "treatment": "No treatment needed.",

        "prevention": [

            "Continue monitoring weekly — especially after rain",

            "Ensure adequate zinc nutrition (ZnSO4 @ 25 kg/ha)",

            "Scout for aphids during grain filling stage"

        ],

        "scores": {"high_green": 3.5, "low_yellow": 2.0, "low_dark": 1.5}

    },

    "Apple___Apple_scab": {

        "display": "Apple Scab",

        "crop": "Apple",

        "severity": "Moderate",

        "confidence_base": 82,

        "treatment": "Apply Captan 50% WP @ 3g/litre or Myclobutanil 10% WP @ 1g/litre. Prune and remove infected branches. Apply after every rain event.",

        "prevention": [

            "Apply dormant copper spray before bud break in spring",

            "Rake and destroy fallen leaves in autumn",

            "Prune trees for good air and light penetration",

            "Plant scab-resistant varieties (Gala, Fuji, Honeycrisp)"

        ],

        "scores": {"dark": 2.5, "brown": 2.0, "low_green": 1.5}

    },

    "Grape___Black_rot": {

        "display": "Grape Black Rot",

        "crop": "Grape",

        "severity": "Severe",

        "confidence_base": 84,

        "treatment": "Apply Mancozeb 75% WP @ 2.5g/litre or Myclobutanil 10% WP @ 1g/litre. Remove and destroy all mummified berries and infected canes immediately.",

        "prevention": [

            "Remove ALL mummified fruit from vines and ground before new season",

            "Prune vines to improve air circulation and light penetration",

            "Apply fungicide at bud break and every 10-14 days during season",

            "Avoid overhead irrigation — use drip or furrow"

        ],

        "scores": {"dark": 4.0, "low_green": 2.0, "high_edge": 1.5}

    },

    "Cotton___Leaf_Curl": {

        "display": "Cotton Leaf Curl Virus",

        "crop": "Cotton",

        "severity": "Severe",

        "confidence_base": 84,

        "treatment": "No direct curative treatment. Control whitefly vector: apply Imidacloprid 17.8% SL @ 0.5ml/litre or Thiamethoxam 25% WG @ 0.3g/litre. Remove and destroy infected plants.",

        "prevention": [

            "Plant virus-resistant cotton varieties (Bollgard II, NHH 44)",

            "Install yellow sticky traps @ 45 per acre for whitefly monitoring",

            "Apply neem oil spray @ 5ml/litre to repel whiteflies",

            "Remove and destroy volunteer cotton plants and alternate host weeds",

            "Early sowing (April-May) before peak whitefly season"

        ],

        "scores": {"mid_green": 2.0, "low_dark": 1.5, "yellow": 1.5}

    },

    "Groundnut___Early_Leaf_Spot": {

        "display": "Groundnut Early Leaf Spot",

        "crop": "Groundnut",

        "severity": "Moderate",

        "confidence_base": 79,

        "treatment": "Apply Chlorothalonil 75% WP @ 2g/litre or Mancozeb 75% WP @ 2.5g/litre. Begin spraying at 30 DAS. Repeat at 10-14 day intervals.",

        "prevention": [

            "Use certified disease-free seeds",

            "Rotate with non-legume crops (maize, sorghum) for 2 years",

            "Avoid dense planting — maintain 30cm plant spacing",

            "Remove and destroy infected plant debris after harvest",

            "Apply foliar spray of Carbendazim @ 1g/litre preventively"

        ],

        "scores": {"brown": 2.5, "dark": 1.5, "mid_green": 1.5, "high_edge": 1.0}

    },

}

# Model labels -> existing disease knowledge-base keys.
# These aliases bridge the pretrained model's labels and existing DB keys.
MODEL_TO_DB = {
    # Existing model labels / compatibility aliases
    "Pepper__bell___Bacterial_spot": None,
    "Pepper__bell___healthy": None,
    "Potato___Early_blight": "Potato___Early_blight",
    "Potato___Late_blight": "Potato___Late_blight",
    "Potato___healthy": "Potato___healthy",
    "Tomato_Bacterial_spot": "Tomato___Bacterial_spot",
    "Tomato_Early_blight": "Tomato___Early_blight",
    "Tomato_Late_blight": "Tomato___Late_blight",
    "Tomato_Leaf_Mold": "Tomato___Leaf_Mold",
    "Tomato_Septoria_leaf_spot": None,
    "Tomato_Spider_mites_Two_spotted_spider_mite": None,
    "Tomato__Target_Spot": None,
    "Tomato__Tomato_YellowLeaf__Curl_Virus": "Tomato___Yellow_Leaf_Curl_Virus",
    "Tomato__Tomato_mosaic_virus": None,
    "Tomato_healthy": "Tomato___healthy",

    # Labels emitted by neghani/plantvillage-mobilenetv2
    "Apple___Apple_scab": "Apple___Apple_scab",
    "Apple___Black_rot": None,
    "Apple___Cedar_apple_rust": None,
    "Apple___healthy": None,
    "Blueberry___healthy": None,
    "Cherry_(including_sour)___Powdery_mildew": None,
    "Cherry_(including_sour)___healthy": None,
    "Corn_(maize)___Cercospora_leaf_spot Gray_leaf_spot": None,
    "Corn_(maize)___Common_rust_": "Corn_(maize)___Common_rust",
    "Corn_(maize)___Northern_Leaf_Blight": "Corn_(maize)___Northern_Leaf_Blight",
    "Corn_(maize)___healthy": "Corn_(maize)___healthy",
    "Grape___Black_rot": "Grape___Black_rot",
    "Grape___Esca_(Black_Measles)": None,
    "Grape___Leaf_blight_(Isariopsis_Leaf_Spot)": None,
    "Grape___healthy": None,
    "Orange___Haunglongbing_(Citrus_greening)": None,
    "Peach___Bacterial_spot": None,
    "Peach___healthy": None,
    "Pepper,_bell___Bacterial_spot": None,
    "Pepper,_bell___healthy": None,
    "Raspberry___healthy": None,
    "Soybean___healthy": None,
    "Squash___Powdery_mildew": None,
    "Strawberry___Leaf_scorch": None,
    "Strawberry___healthy": None,
    "Tomato___Bacterial_spot": "Tomato___Bacterial_spot",
    "Tomato___Early_blight": "Tomato___Early_blight",
    "Tomato___Late_blight": "Tomato___Late_blight",
    "Tomato___Leaf_Mold": "Tomato___Leaf_Mold",
    "Tomato___Septoria_leaf_spot": None,
    "Tomato___Spider_mites Two-spotted_spider_mite": None,
    "Tomato___Target_Spot": None,
    "Tomato___Tomato_Yellow_Leaf_Curl_Virus": "Tomato___Yellow_Leaf_Curl_Virus",
    "Tomato___Tomato_mosaic_virus": None,
    "Tomato___healthy": "Tomato___healthy",
}

# Metadata for classes without a disease-specific knowledge-base entry.
# Avoid recommending chemical treatments without verified guidance.
FALLBACK_DISEASE_INFO = {
    "Pepper__bell___Bacterial_spot": {
        "display": "Bell Pepper Bacterial Spot", "crop": "Bell Pepper", "severity": "Moderate",
    },
    "Pepper__bell___healthy": {
        "display": "Healthy Bell Pepper", "crop": "Bell Pepper", "severity": "None",
    },
    "Tomato_Septoria_leaf_spot": {
        "display": "Tomato Septoria Leaf Spot", "crop": "Tomato", "severity": "Moderate",
    },
    "Tomato_Spider_mites_Two_spotted_spider_mite": {
        "display": "Tomato Spider Mites", "crop": "Tomato", "severity": "Moderate",
    },
    "Tomato__Target_Spot": {
        "display": "Tomato Target Spot", "crop": "Tomato", "severity": "Moderate",
    },
    "Tomato__Tomato_mosaic_virus": {
        "display": "Tomato Mosaic Virus", "crop": "Tomato", "severity": "Severe",
    },
}

GENERIC_TREATMENT = (
    "Confirm the diagnosis before applying pesticides. Remove heavily "
    "affected plant material where appropriate, avoid handling wet plants, "
    "and consult a local agricultural expert for crop-specific treatment."
)

GENERIC_PREVENTION = [
    "Inspect plants regularly for changes in leaves and growth.",
    "Keep tools clean and avoid moving potentially infected plant material.",
    "Maintain appropriate plant spacing and watering practices.",
    "Confirm the diagnosis with a local agricultural expert before treatment.",
]

def get_class_info(label):
    """Return existing disease metadata or safe generic metadata for any model label."""
    db_key = MODEL_TO_DB.get(label)
    info = DISEASE_DB.get(db_key) if db_key else None
    if info is not None:
        return info

    info = FALLBACK_DISEASE_INFO.get(label)
    if info is not None:
        return info

    if "___" in label:
        crop_token, disease_token = label.split("___", 1)
    else:
        crop_token, disease_token = label.split("_", 1) if "_" in label else (label, label)

    crop_names = {
        "Pepper,_bell": "Bell Pepper",
        "Pepper__bell": "Bell Pepper",
        "Corn_(maize)": "Maize",
        "Cherry_(including_sour)": "Cherry",
        "Orange": "Orange",
        "Squash": "Squash",
        "Soybean": "Soybean",
        "Blueberry": "Blueberry",
        "Raspberry": "Raspberry",
        "Strawberry": "Strawberry",
    }
    crop = crop_names.get(crop_token, crop_token.replace("_", " ").replace(",", "").strip())
    is_healthy = disease_token.lower().strip("_") == "healthy"

    disease_name = disease_token.replace("_", " ").strip()
    disease_name = re.sub(r"\s+", " ", disease_name)
    replacements = {
        "Haunglongbing": "Huanglongbing",
        "Gray leaf spot": "Gray Leaf Spot",
        "Two spotted spider mite": "Two-Spotted Spider Mite",
        "Esca (Black Measles)": "Esca (Black Measles)",
    }
    for old, new in replacements.items():
        disease_name = disease_name.replace(old, new)

    display = f"Healthy {crop}" if is_healthy else f"{crop} {disease_name}".strip()
    return {
        "display": display,
        "crop": crop,
        "severity": "None" if is_healthy else "Unknown",
    }

# ─── Feature Extraction ────────────────────────────────────────────────────────

def extract_color_features(img_bgr):

    """Extract color-based features from plant leaf image."""

    img = cv2.resize(img_bgr, (224, 224))

    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    total = 224 * 224

    green  = cv2.inRange(hsv, np.array([35,40,40]),  np.array([90,255,255]))

    yellow = cv2.inRange(hsv, np.array([20,60,120]), np.array([38,255,255]))

    brown  = cv2.inRange(hsv, np.array([5,50,40]),   np.array([25,255,180]))

    rust   = cv2.inRange(hsv, np.array([5,100,80]),  np.array([22,255,220]))

    dark   = cv2.inRange(hsv, np.array([0,0,0]),     np.array([180,255,55]))

    edges = cv2.Canny(gray, 50, 150)

    return {

        "green_ratio":  np.sum(green>0)  / total,

        "yellow_ratio": np.sum(yellow>0) / total,

        "brown_ratio":  np.sum(brown>0)  / total,

        "rust_ratio":   np.sum(rust>0)   / total,

        "dark_ratio":   np.sum(dark>0)   / total,

        "edge_ratio":   np.sum(edges>0)  / total,

    }

# ─── Scoring Rules ─────────────────────────────────────────────────────────────

def score_disease(disease_key, features):

    """Score how well a disease matches the image features."""

    info = DISEASE_DB[disease_key]

    score_rules = info["scores"]

    score = 0.0

    g = features["green_ratio"]

    y = features["yellow_ratio"]

    b = features["brown_ratio"]

    r = features["rust_ratio"]

    d = features["dark_ratio"]

    e = features["edge_ratio"]

    # Positive signals

    if "high_green"  in score_rules and g > 0.55:

        score += score_rules["high_green"] * min(g / 0.55, 1.5)

    if "mid_green"   in score_rules and 0.25 < g < 0.65:

        score += score_rules["mid_green"]

    if "yellow"      in score_rules and y > 0.03:

        score += score_rules["yellow"] * min(y / 0.03, 2.0)

    if "brown"       in score_rules and b > 0.02:

        score += score_rules["brown"] * min(b / 0.02, 2.0)

    if "rust"        in score_rules and r > 0.03:

        score += score_rules["rust"] * min(r / 0.03, 2.0)

    if "dark"        in score_rules and d > 0.08:

        score += score_rules["dark"] * min(d / 0.08, 2.0)

    if "high_edge"   in score_rules and e > 0.08:

        score += score_rules["high_edge"]

    # Negative signals (penalties for contradicting features)

    if "low_green"   in score_rules and g > 0.55:

        score -= score_rules["low_green"] * (g - 0.55) * 5

    if "low_dark"    in score_rules and d > 0.15:

        score -= score_rules["low_dark"] * (d - 0.15) * 4

    if "low_brown"   in score_rules and b > 0.10:

        score -= score_rules["low_brown"] * (b - 0.10) * 4

    if "low_rust"    in score_rules and r > 0.05:

        score -= score_rules["low_rust"] * (r - 0.05) * 4

    if "low_yellow"  in score_rules and y > 0.08:

        score -= score_rules["low_yellow"] * (y - 0.08) * 4

    return max(score, 0.0)

# ─── Main Detection Function ───────────────────────────────────────────────────

def detect_disease(img_bgr):
    """Classify an image using the local 38-class model, or the 15-class fallback."""
    features = extract_color_features(img_bgr)
    rgb_image = cv2.cvtColor(img_bgr, cv2.COLOR_BGR2RGB)
    pil_image = Image.fromarray(rgb_image)

    if USE_MULTICROP_MODEL:
        model_inputs = MULTICROP_PROCESSOR(images=pil_image, return_tensors="pt")
        model_inputs = {key: value.to(DEVICE) for key, value in model_inputs.items()}
        with torch.inference_mode():
            output = MULTICROP_MODEL(**model_inputs).logits
    else:
        tensor = PREPROCESS(pil_image).unsqueeze(0).to(DEVICE)
        with torch.inference_mode():
            output = MODEL(tensor)
        if isinstance(output, (tuple, list)):
            output = output[0]

    if output.ndim != 2 or output.shape[1] != len(CLASS_NAMES):
        raise RuntimeError(f"Unexpected model output shape: {tuple(output.shape)}")

    probabilities = torch.softmax(output, dim=1)[0]
    top_count = min(4, len(CLASS_NAMES))
    scores, indices = torch.topk(probabilities, k=top_count)

    predicted_label = CLASS_NAMES[indices[0].item()]
    confidence = round(scores[0].item() * 100, 2)
    info = get_class_info(predicted_label)

    is_healthy = predicted_label.lower().endswith("healthy")
    treatment = info.get("treatment")
    if treatment is None:
        treatment = (
            "No treatment needed. The model classified this leaf as healthy."
            if is_healthy
            else GENERIC_TREATMENT
        )
    prevention = info.get("prevention", GENERIC_PREVENTION)

    alternatives = []
    for score, index in zip(scores[1:], indices[1:]):
        label = CLASS_NAMES[index.item()]
        alt_info = get_class_info(label)
        alternatives.append({
            "disease": alt_info["display"],
            "crop": alt_info["crop"],
            "confidence": round(score.item() * 100, 2),
        })

    return {
        "disease": info["display"],
        "crop": info["crop"],
        "severity": info["severity"],
        "confidence": confidence,
        "treatment": treatment,
        "prevention": prevention,
        "alternatives": alternatives,
        "features_detected": {
            "green_coverage": f"{features['green_ratio'] * 100:.1f}%",
            "disease_lesions": f"{(features['brown_ratio'] + features['dark_ratio']) * 100:.1f}%",
            "yellow_patches": f"{features['yellow_ratio'] * 100:.1f}%",
            "rust_spots": f"{features['rust_ratio'] * 100:.1f}%",
        },
    }

# ─── Routes ────────────────────────────────────────────────────────────────────

@app.route("/health", methods=["GET"])

def health():

    return jsonify({
        "status": "ok",
        "service": "FarmAssist Disease Detection",
        "model": "multicrop_38" if USE_MULTICROP_MODEL else "original_15_class_fallback",
        "classes_loaded": len(CLASS_NAMES),
        "diseases": len(DISEASE_DB),
    })

@app.route("/api/disease/detect", methods=["POST"])

def detect():

    try:

        # Accept both the current React field ("image") and the legacy field ("file").
        file = request.files.get("image") or request.files.get("file")
        if file is None:
            return jsonify({
                "error": "No image file provided. Send multipart/form-data using field 'image' or 'file'."
            }), 400

        if file.filename == "":

            return jsonify({"error": "Empty filename"}), 400

        # Read image from upload

        file_bytes = np.frombuffer(file.read(), np.uint8)

        img = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)

        if img is None:

            return jsonify({"error": "Invalid or corrupted image file"}), 400

        # Validate minimum size

        h, w = img.shape[:2]

        if h < 50 or w < 50:

            return jsonify({"error": "Image too small — minimum 50x50 pixels required"}), 400

        result = detect_disease(img)

        return jsonify(result)

    except Exception as e:

        print(f"Detection error: {e}")

        return jsonify({"error": f"Detection failed: {str(e)}"}), 500

@app.route("/api/disease/diseases", methods=["GET"])
def list_diseases():
    """List the model's supported classes with available metadata."""
    diseases = []
    seen = set()

    # If the 38-class model is active, report all of its classes.
    labels = CLASS_NAMES if USE_MULTICROP_MODEL else list(DISEASE_DB.keys())
    for label in labels:
        if not USE_MULTICROP_MODEL and label in DISEASE_DB:
            info = DISEASE_DB[label]
        else:
            info = get_class_info(label)
        item = {
            "key": label,
            "display": info["display"],
            "crop": info["crop"],
            "severity": info["severity"],
        }
        unique_key = (item["key"], item["display"])
        if unique_key not in seen:
            seen.add(unique_key)
            diseases.append(item)

    crops = sorted(set(item["crop"] for item in diseases))
    return jsonify({
        "total": len(diseases),
        "crops_supported": crops,
        "diseases": diseases,
    })

if __name__ == "__main__":

    print("FarmAssist Disease Detection Service starting on port 8000")

    print(f"Active model: {'38-class local model' if USE_MULTICROP_MODEL else '15-class fallback'}")
    print(f"Loaded {len(CLASS_NAMES)} model classes")

    app.run(host="0.0.0.0", port=8000, debug=False)

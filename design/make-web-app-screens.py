"""App screens for the website's "Take Hayame with you" section.

Takes real captures of the current apps (iPhone, Android, the opened iPhone Duo), blurs every
price and every number plate, and writes small WebP files to public/download-app/.

    uv run --with pillow python design/make-web-app-screens.py

Prices are blurred because they change and a marketing picture should not quote one; plates are
blurred because they belong to hosts' real cars.
Boxes are in the capture's own pixels: (left, top, right, bottom).
"""
import os
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
CAPS = os.path.join(HERE, "store-screenshots")
OUT = os.path.join(REPO, "public", "download-app")

SCREENS = [
    {   # iPhone 17 Pro, Home
        "src": os.path.join(CAPS, "captures", "home.png"),
        "out": "home-iphone.webp", "width": 720,
        "prices": [(40, 1576, 270, 1648), (790, 1576, 1020, 1648), (466, 2082, 696, 2152), (466, 2412, 696, 2482)],
        "plates": [(318, 1270, 456, 1320), (1056, 1264, 1166, 1322), (186, 2086, 276, 2118), (178, 2414, 296, 2448)],
    },
    {   # iPhone Duo, opened: the car page beside the booking panel
        "src": os.path.join(CAPS, "captures-duo", "open-car-detail.png"),
        "out": "home-duo-open.webp", "width": 1200,
        "prices": [(1540, 1632, 1756, 1702), (2300, 1632, 2548, 1702), (1520, 1732, 1872, 1826), (1520, 1828, 1708, 1884)],
        "plates": [(548, 664, 856, 748)],
    },
]
ANDROID = os.path.join(HERE, "web-app-screens", "android-home.png")
if os.path.exists(ANDROID):
    import json
    boxes = json.load(open(os.path.join(HERE, "web-app-screens", "android-home.json")))
    SCREENS.append({"src": ANDROID, "out": "home-android.webp", "width": 720, **boxes})


def blur(img, box, strength):
    """Blurs one box with a feathered edge, so it reads as a soft smudge and not a pasted patch."""
    l, t, r, b = box
    pad = int((b - t) * 0.8)
    region = (max(0, l - pad), max(0, t - pad), min(img.width, r + pad), min(img.height, b + pad))
    patch = img.crop(region).filter(ImageFilter.GaussianBlur((b - t) * strength))
    mask = Image.new("L", patch.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((l - region[0], t - region[1], r - region[0], b - region[1]), radius=(b - t) // 3, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur((b - t) * 0.12))
    img.paste(patch, region[:2], mask)


for s in SCREENS:
    img = Image.open(s["src"]).convert("RGB")
    for box in s["prices"]: blur(img, box, 0.22)
    for box in s["plates"]: blur(img, box, 0.30)
    h = round(img.height * s["width"] / img.width)
    img.resize((s["width"], h), Image.LANCZOS).save(os.path.join(OUT, s["out"]), "WEBP", quality=84, method=6)
    print(s["out"], s["width"], "x", h)

from __future__ import annotations

import argparse
import csv
import math
import random
from dataclasses import dataclass
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from time import perf_counter

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageOps
from rembg import new_session, remove

from app.services.background_removal import normalize_image

SIZE = 512
SUPERSAMPLE = 2
DEFAULT_MODELS = ("u2net", "u2netp", "isnet-general-use")
KINDS = ("ellipse", "rounded-card", "overlap", "triangle", "star", "capsule")
BACKGROUNDS = (
    ("#b9d7f0", "#eaf4ff"),
    ("#d8c7a8", "#f4ead6"),
    ("#9fbf9a", "#e0efdc"),
    ("#c8b8d8", "#f0e9f7"),
)
SUBJECTS = (
    ("#b4472f", "#ffb27a"),
    ("#2f5b8a", "#86c5f0"),
    ("#5d7a2f", "#c2e08a"),
    ("#8a3f6b", "#ef9dc4"),
)
IMAGE_SUFFIXES = (".png", ".jpg", ".jpeg", ".webp")


@dataclass
class Sample:
    name: str
    data: bytes
    source: Image.Image
    mask: Image.Image


@dataclass
class Result:
    model: str
    image: str
    iou: float | None = None
    precision: float | None = None
    recall: float | None = None
    f1: float | None = None
    ms: float | None = None
    error: str = ""


def scaled(rect: tuple[int, int, int, int]) -> tuple[int, int, int, int]:
    return tuple(value * SUPERSAMPLE for value in rect)


def make_background(size: tuple[int, int], palette: tuple[str, str]) -> Image.Image:
    noise = Image.effect_noise(size, 34)
    return ImageOps.colorize(noise, black=palette[0], white=palette[1]).convert("RGB")


def draw_subject(mask: Image.Image, kind: str, rng: random.Random) -> None:
    draw = ImageDraw.Draw(mask)
    cx, cy = 256 * SUPERSAMPLE, 256 * SUPERSAMPLE
    jitter = rng.randint(-18, 18) * SUPERSAMPLE
    if kind == "ellipse":
        draw.ellipse(scaled((120, 92, 392, 366)), fill=255)
    elif kind == "rounded-card":
        draw.rounded_rectangle(scaled((122, 112, 390, 400)), radius=38 * SUPERSAMPLE, fill=255)
    elif kind == "overlap":
        draw.ellipse(scaled((116 + jitter // 4, 150, 342 + jitter // 4, 376)), fill=255)
        draw.ellipse(scaled((268, 128 - jitter // 4, 428, 288 - jitter // 4)), fill=255)
    elif kind == "triangle":
        draw.polygon(
            [(256 * SUPERSAMPLE, 88 * SUPERSAMPLE + jitter), (430 * SUPERSAMPLE, 404 * SUPERSAMPLE), (82 * SUPERSAMPLE, 404 * SUPERSAMPLE)],
            fill=255,
        )
    elif kind == "star":
        points = []
        for index in range(10):
            angle = -math.pi / 2 + index * math.pi / 5
            radius = (190 if index % 2 == 0 else 82) * SUPERSAMPLE
            points.append((cx + math.cos(angle) * radius, cy + math.sin(angle) * radius))
        draw.polygon(points, fill=255)
    else:
        draw.rounded_rectangle(scaled((82, 186, 430, 326)), radius=70 * SUPERSAMPLE, fill=255)


def make_sample(index: int, seed: int) -> Sample:
    size = (SIZE * SUPERSAMPLE, SIZE * SUPERSAMPLE)
    rng = random.Random(seed + index)
    kind = KINDS[index % len(KINDS)]
    image = make_background(size, BACKGROUNDS[index % len(BACKGROUNDS)])
    mask = Image.new("L", size, 0)
    draw_subject(mask, kind, rng)
    subject_noise = Image.effect_noise(size, 26)
    subject = ImageOps.colorize(
        subject_noise, black=SUBJECTS[index % len(SUBJECTS)][0], white=SUBJECTS[index % len(SUBJECTS)][1]
    ).convert("RGB")
    image.paste(subject, (0, 0), mask)
    final_size = (SIZE, SIZE)
    image = image.resize(final_size, Image.Resampling.LANCZOS)
    mask = mask.resize(final_size, Image.Resampling.LANCZOS)
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return Sample(name=f"{index + 1:02d}-{kind}", data=buffer.getvalue(), source=image, mask=mask)


def generate_samples(count: int, out: Path, seed: int) -> list[Sample]:
    samples = [make_sample(index, seed) for index in range(count)]
    image_dir, mask_dir = out / "images", out / "masks"
    image_dir.mkdir(parents=True, exist_ok=True)
    mask_dir.mkdir(parents=True, exist_ok=True)
    for sample in samples:
        sample.source.save(image_dir / f"{sample.name}.png")
        sample.mask.save(mask_dir / f"{sample.name}.png")
    return samples


def load_samples(image_dir: Path, mask_dir: Path) -> list[Sample]:
    samples = []
    for path in sorted(image_dir.iterdir()):
        if path.suffix.lower() not in IMAGE_SUFFIXES:
            continue
        mask_path = next(
            (mask_dir / f"{path.stem}{suffix}" for suffix in IMAGE_SUFFIXES if (mask_dir / f"{path.stem}{suffix}").exists()),
            None,
        )
        if mask_path is None:
            raise FileNotFoundError(f"No ground-truth mask for {path.name}")
        with Image.open(path) as image:
            source = image.convert("RGB")
        with Image.open(mask_path) as mask:
            ground_truth = mask.convert("L")
        samples.append(Sample(name=path.stem, data=path.read_bytes(), source=source, mask=ground_truth))
    return samples


def binary_mask(image: Image.Image, threshold: int) -> Image.Image:
    return image.point(lambda value: 255 if value >= threshold else 0)


def compute_metrics(ground_truth: Image.Image, prediction: Image.Image, threshold: int = 127) -> dict[str, float]:
    truth = binary_mask(ground_truth.convert("L"), threshold)
    alpha = prediction.getchannel("A") if "A" in prediction.getbands() else prediction.convert("L")
    predicted = binary_mask(alpha, threshold)
    intersection = ImageChops.multiply(truth, predicted).histogram()[255]
    union = ImageChops.lighter(truth, predicted).histogram()[255]
    truth_count = truth.histogram()[255]
    predicted_count = predicted.histogram()[255]
    iou = intersection / union if union else 1.0
    precision = intersection / predicted_count if predicted_count else 0.0
    recall = intersection / truth_count if truth_count else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {"iou": iou, "precision": precision, "recall": recall, "f1": f1}


def checkerboard(size: tuple[int, int], cell: int = 12) -> Image.Image:
    board = Image.new("RGBA", size, (255, 255, 255, 255))
    draw = ImageDraw.Draw(board)
    for y in range(0, size[1], cell):
        for x in range(0, size[0], cell):
            if (x // cell + y // cell) % 2:
                draw.rectangle((x, y, x + cell, y + cell), fill=(230, 227, 218, 255))
    return board


def contact_sheet(
    samples: list[Sample],
    predictions: dict[str, dict[str, Image.Image]],
    models: list[str],
    out: Path,
) -> None:
    thumb = 170
    label_height = 20
    columns = 2 + len(models)
    sheet = Image.new("RGB", (columns * thumb, label_height + len(samples) * (thumb + label_height)), "white")
    draw = ImageDraw.Draw(sheet)
    font = ImageFont.load_default()
    headers = ["Source", "Ground truth", *models]
    for column, text in enumerate(headers):
        draw.text((column * thumb + 4, 3), text, fill=(34, 37, 34), font=font)
    for row, sample in enumerate(samples):
        y = label_height + row * (thumb + label_height)
        truth = Image.merge("RGB", (sample.mask, sample.mask, sample.mask))
        items: list[Image.Image] = [sample.source, truth]
        for model in models:
            prediction = predictions.get(model, {}).get(sample.name)
            if prediction is None:
                items.append(checkerboard((thumb, thumb)).convert("RGB"))
                continue
            scaled_prediction = prediction.resize((thumb, thumb), Image.Resampling.LANCZOS)
            items.append(Image.alpha_composite(checkerboard((thumb, thumb)), scaled_prediction).convert("RGB"))
        for column, item in enumerate(items):
            sheet.paste(item.resize((thumb, thumb), Image.Resampling.LANCZOS), (column * thumb, y + label_height))
    sheet.save(out / "contact-sheet.png")


def write_csv(rows: list[Result], path: Path) -> None:
    fields = ["model", "image", "iou", "precision", "recall", "f1", "ms", "error"]
    with path.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for row in rows:
            writer.writerow({field: getattr(row, field) for field in fields})


def mean(values: list[float]) -> float | None:
    return sum(values) / len(values) if values else None


def format_value(value: float | None, suffix: str = "") -> str:
    return "n/a" if value is None else f"{value:.3f}{suffix}"


def write_report(
    rows: list[Result],
    warmups: dict[str, float],
    errors: dict[str, str],
    models: list[str],
    generated: bool,
    threshold: int,
    out: Path,
) -> None:
    lines = [
        "# Background removal benchmark",
        "",
        f"Generated: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M UTC')}",
        "",
        f"Images: {len({row.image for row in rows})} synthetic samples with exact alpha masks" if generated else "Images: supplied samples with ground-truth masks",
        f"Alpha threshold: {threshold}",
        "",
        "Latency is per-image processing time and excludes one-time model loading/download.",
        "",
        "| Model | Images | Mean IoU | Mean F1 | Mean ms/image | Load ms |",
        "| --- | ---: | ---: | ---: | ---: | ---: |",
    ]
    for model in models:
        model_rows = [row for row in rows if row.model == model and row.iou is not None]
        lines.append(
            f"| {model} | {len(model_rows)} | {format_value(mean([row.iou for row in model_rows if row.iou is not None]))} "
            f"| {format_value(mean([row.f1 for row in model_rows if row.f1 is not None]))} "
            f"| {format_value(mean([row.ms for row in model_rows if row.ms is not None]), '')} "
            f"| {format_value(warmups.get(model), '')} |"
        )
    lines.extend(["", "Per-image metrics: `metrics.csv`", "Visual comparison: `contact-sheet.png`", ""])
    if errors:
        lines.extend(["## Errors", ""])
        for model, error in errors.items():
            lines.append(f"- `{model}`: {error}")
        lines.append("")
    lines.extend(
        [
            "## Notes",
            "",
            "- Synthetic subjects have exact masks, so IoU measures shape recovery rather than real-world subject complexity.",
            "- First run downloads each selected rembg model; subsequent runs reuse the local cache.",
            "- `u2net` is the model used by the current studio endpoint.",
        ]
    )
    (out / "report.md").write_text("\n".join(lines) + "\n")


def run_model(model: str, samples: list[Sample], out: Path, threshold: int) -> tuple[list[Result], float, dict[str, Image.Image]]:
    started = perf_counter()
    session = new_session(model)
    warmup_ms = (perf_counter() - started) * 1000
    rows: list[Result] = []
    predictions: dict[str, Image.Image] = {}
    result_dir = out / "results" / model
    result_dir.mkdir(parents=True, exist_ok=True)
    for sample in samples:
        started = perf_counter()
        try:
            result_bytes = remove(normalize_image(sample.data), session=session, force_return_bytes=True)
            elapsed_ms = (perf_counter() - started) * 1000
            with Image.open(BytesIO(result_bytes)) as opened:
                prediction = opened.convert("RGBA")
            prediction.save(result_dir / f"{sample.name}.png")
            scores = compute_metrics(sample.mask, prediction, threshold)
            rows.append(Result(model=model, image=sample.name, ms=elapsed_ms, **scores))
            predictions[sample.name] = prediction
        except Exception as exc:
            rows.append(Result(model=model, image=sample.name, error=str(exc)))
    return rows, warmup_ms, predictions


def main() -> None:
    default_out = Path(__file__).resolve().parents[2] / "benchmark-output"
    parser = argparse.ArgumentParser(description="Benchmark local rembg models against synthetic ground-truth masks.")
    parser.add_argument("--out", type=Path, default=default_out)
    parser.add_argument("--models", nargs="+", default=list(DEFAULT_MODELS))
    parser.add_argument("--count", type=int, default=6)
    parser.add_argument("--threshold", type=int, default=127)
    parser.add_argument("--seed", type=int, default=20261129)
    parser.add_argument("--images", type=Path, help="Optional directory of source images.")
    parser.add_argument("--masks", type=Path, help="Ground-truth alpha masks for --images.")
    args = parser.parse_args()

    if bool(args.images) != bool(args.masks):
        parser.error("--images and --masks must be supplied together")

    out = args.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    generated = args.images is None
    if generated:
        samples = generate_samples(args.count, out, args.seed)
    else:
        samples = load_samples(args.images.resolve(), args.masks.resolve())

    rows: list[Result] = []
    warmups: dict[str, float] = {}
    errors: dict[str, str] = {}
    predictions: dict[str, dict[str, Image.Image]] = {}
    for model in args.models:
        try:
            model_rows, warmup_ms, model_predictions = run_model(model, samples, out, args.threshold)
        except Exception as exc:
            errors[model] = str(exc)
            continue
        rows.extend(model_rows)
        warmups[model] = warmup_ms
        predictions[model] = model_predictions

    write_csv(rows, out / "metrics.csv")
    write_report(rows, warmups, errors, args.models, generated, args.threshold, out)
    contact_sheet(samples, predictions, args.models, out)
    print(f"Wrote benchmark results to {out}")


if __name__ == "__main__":
    main()

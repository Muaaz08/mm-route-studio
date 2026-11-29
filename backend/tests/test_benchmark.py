from PIL import Image, ImageDraw

from benchmarks.run import KINDS, SIZE, binary_mask, compute_metrics, make_sample


def square_mask() -> Image.Image:
    mask = Image.new("L", (10, 10), 0)
    ImageDraw.Draw(mask).rectangle((2, 2, 7, 7), fill=255)
    return mask


def test_compute_metrics_perfect_prediction() -> None:
    mask = square_mask()
    metrics = compute_metrics(mask, mask)
    assert metrics == {"iou": 1.0, "precision": 1.0, "recall": 1.0, "f1": 1.0}


def test_compute_metrics_partial_prediction() -> None:
    truth = square_mask()
    prediction = Image.new("RGBA", (10, 10), (0, 0, 0, 0))
    ImageDraw.Draw(prediction).rectangle((2, 2, 5, 5), fill=(0, 0, 0, 255))
    metrics = compute_metrics(truth, prediction)
    assert metrics["precision"] == 1.0
    assert abs(metrics["recall"] - 16 / 36) < 1e-9
    assert abs(metrics["iou"] - 16 / 36) < 1e-9


def test_binary_mask_threshold() -> None:
    image = Image.new("L", (3, 1))
    image.putdata([0, 126, 127])
    assert list(binary_mask(image, 127).getdata()) == [0, 0, 255]


def test_generated_sample_has_exact_mask_bounds() -> None:
    sample = make_sample(0, 1234)
    assert sample.name.endswith(KINDS[0])
    assert sample.source.size == (SIZE, SIZE)
    assert sample.mask.size == (SIZE, SIZE)
    assert sample.mask.getextrema()[1] == 255

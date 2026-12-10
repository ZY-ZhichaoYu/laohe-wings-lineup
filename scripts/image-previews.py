"""Encode display copies of the release images selected by build-site."""

import base64
from io import BytesIO
import json
import sys

from PIL import Image, ImageOps


def preview(path, bounds):
    with Image.open(path) as original:
        if getattr(original, "is_animated", False):
            return None
        image = ImageOps.exif_transpose(original)
        image.thumbnail(bounds, Image.Resampling.LANCZOS)
        output = BytesIO()
        image.save(output, format="WEBP", quality=86, method=6)
        return base64.b64encode(output.getvalue()).decode("ascii")


sizes = json.loads(sys.stdin.buffer.read())
print(json.dumps({path: preview(path, bounds) for path, bounds in sizes.items()}))

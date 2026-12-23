"""Transcode the approved public previews for the WeChat package only."""

import base64
from io import BytesIO
import json
import sys

from PIL import Image


def encode(data):
    with Image.open(BytesIO(base64.b64decode(data, validate=True)), formats=["WEBP"]) as image:
        if image.is_animated or image.mode != "RGB" or max(image.size) > 512:
            raise ValueError("Expected a static RGB card preview")
        output = BytesIO()
        # Keep both preview resolutions and leave room for code in the 2 MiB main package.
        image.save(output, format="JPEG", quality=72, optimize=True)
        return base64.b64encode(output.getvalue()).decode("ascii")


print(json.dumps([encode(item) for item in json.loads(sys.stdin.buffer.read())]))

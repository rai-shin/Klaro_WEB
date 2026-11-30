
"""
Klaro Visitation Log OCR Processor

Uses OpenCV to detect the table grid dynamically and maps
PaddleOCR text results into the detected cells.

The Signature column is intentionally excluded.
"""

from typing import Any
from pathlib import Path

import cv2
import numpy as np


# ============================================================
# CONFIDENCE CONFIGURATION
# ============================================================

HIGH_CONFIDENCE = 90.0
MODERATE_CONFIDENCE = 70.0


# ============================================================
# FIELD DEFINITIONS
# ============================================================

# Physical columns:
#
# 0  DATE
# 1  TIME
# 2  FULL NAME
# 3  COURSE / YEAR / BLOCK / STAFF / FACULTY
# 4  COMPLAINT
# 5  SIGNATURE                  <- EXCLUDED
# 6  MEDICINE GIVEN
# 7  QTY
# 8  ADVISER INFORMED
# 9  GUARDIAN INFORMED
# 10 FINAL EVALUATION
# 11 TIME OUT
# 12 N.O.D.

FIELDS = {
    0: "date",
    1: "time",
    2: "full_name",
    3: "course_year_block_staff_faculty",
    4: "complaint",
    6: "medicine_given",
    7: "quantity",
    8: "adviser_informed",
    9: "guardian_informed",
    10: "final_evaluation",
    11: "time_out",
    12: "nod",
}

EXPECTED_PHYSICAL_COLUMNS = 13


# ============================================================
# TEXT AND CONFIDENCE HELPERS
# ============================================================

def normalize_text(value: Any) -> str:
    if value is None:
        return ""

    return " ".join(
        str(value).replace("\n", " ").replace("\r", " ").split()
    )


def get_confidence_status(confidence: float | None) -> str:
    if confidence is None:
        return "MISSING"

    if confidence >= HIGH_CONFIDENCE:
        return "HIGH"

    if confidence >= MODERATE_CONFIDENCE:
        return "MODERATE"

    return "NEEDS_REVIEW"


def get_bounding_box(
    item: dict
) -> tuple[float, float, float, float] | None:

    box = item.get("bounding_box")

    if box is None or len(box) < 4:
        return None

    try:
        x0 = float(box[0])
        y0 = float(box[1])
        x1 = float(box[2])
        y1 = float(box[3])

        return x0, y0, x1, y1

    except (TypeError, ValueError):
        return None


# ============================================================
# OPENCV LINE DETECTION
# ============================================================

def group_nearby_positions(
    positions: list[int],
    tolerance: int = 4
) -> list[int]:
    """
    Groups nearby line pixels into one coordinate.
    """

    if not positions:
        return []

    groups = [[positions[0]]]

    for position in positions[1:]:

        if position - groups[-1][-1] <= tolerance:
            groups[-1].append(position)
        else:
            groups.append([position])

    return [
        int(round(sum(group) / len(group)))
        for group in groups
    ]


def detect_horizontal_lines(
    binary_image: np.ndarray
) -> list[int]:
    """
    Detects horizontal table lines using morphological operations.
    """

    height, width = binary_image.shape

    horizontal_size = max(20, width // 30)

    kernel = cv2.getStructuringElement(
        cv2.MORPH_RECT,
        (horizontal_size, 1)
    )

    horizontal = cv2.erode(
        binary_image,
        kernel,
        iterations=1
    )

    horizontal = cv2.dilate(
        horizontal,
        kernel,
        iterations=1
    )

    # Measure the percentage of detected line pixels per row.
    row_coverage = np.count_nonzero(
        horizontal,
        axis=1
    ) / width

    positions = np.where(row_coverage >= 0.55)[0].tolist()

    return group_nearby_positions(
        positions,
        tolerance=4
    )


def detect_vertical_lines(
    binary_image: np.ndarray,
    table_top: int,
    table_bottom: int
) -> list[int]:
    """
    Detects vertical table lines inside the table's column area.

    The grouped header has fewer vertical lines, so detection
    starts at the column-heading section.
    """

    height, width = binary_image.shape

    table_top = max(0, table_top)
    table_bottom = min(height, table_bottom)

    table_region = binary_image[
        table_top:table_bottom,
        :
    ]

    if table_region.size == 0:
        return []

    vertical_size = max(
        15,
        table_region.shape[0] // 5
    )

    kernel = cv2.getStructuringElement(
        cv2.MORPH_RECT,
        (1, vertical_size)
    )

    vertical = cv2.erode(
        table_region,
        kernel,
        iterations=1
    )

    vertical = cv2.dilate(
        vertical,
        kernel,
        iterations=1
    )

    column_coverage = np.count_nonzero(
        vertical,
        axis=0
    ) / table_region.shape[0]

    positions = np.where(
        column_coverage >= 0.65
    )[0].tolist()

    return group_nearby_positions(
        positions,
        tolerance=4
    )


def detect_visitation_table(
    image_path: str
) -> dict:
    """
    Detects the table boundaries from the uploaded image.

    Returns:
        column_boundaries:
            Physical column boundaries.

        row_boundaries:
            Data-entry row boundaries.

    The template has two header rows followed by data rows.
    """

    image = cv2.imread(str(image_path))

    if image is None:
        raise ValueError(
            f"OpenCV could not read the image: {image_path}"
        )

    gray = cv2.cvtColor(
        image,
        cv2.COLOR_BGR2GRAY
    )

    # Invert the image so dark table lines become white.
    binary = cv2.adaptiveThreshold(
        cv2.bitwise_not(gray),
        255,
        cv2.ADAPTIVE_THRESH_MEAN_C,
        cv2.THRESH_BINARY,
        15,
        -2
    )

    horizontal_lines = detect_horizontal_lines(binary)

    if len(horizontal_lines) < 5:
        raise ValueError(
            "Could not detect enough horizontal table lines. "
            f"Detected: {horizontal_lines}"
        )

    # The supplied template has:
    # 1. Top border
    # 2. Bottom of grouped heading
    # 3. Bottom of column headings
    # 4. Bottom of first entry
    # 5. Bottom of second entry
    #
    # Use the final three horizontal lines as the data rows.
    data_row_boundaries = horizontal_lines[-3:]

    column_lines = detect_vertical_lines(
        binary,
        horizontal_lines[1],
        horizontal_lines[-1]
    )

    if len(column_lines) != EXPECTED_PHYSICAL_COLUMNS + 1:
        raise ValueError(
            "Unexpected number of Visitation Log column boundaries. "
            f"Expected {EXPECTED_PHYSICAL_COLUMNS + 1}, "
            f"detected {len(column_lines)}: {column_lines}"
        )

    if len(data_row_boundaries) != 3:
        raise ValueError(
            "Could not identify the two Visitation Log entry rows."
        )

    return {
        "column_boundaries": column_lines,
        "row_boundaries": data_row_boundaries,
        "image_width": image.shape[1],
        "image_height": image.shape[0],
    }


# ============================================================
# DOCUMENT DETECTION
# ============================================================

def is_visitation_log(ocr_results: list[dict]) -> bool:
    """
    Checks whether OCR output contains enough Visitation Log
    column headings to identify the document.
    """

    recognized_text = " ".join(
        normalize_text(item.get("text", ""))
        for item in ocr_results
    ).lower()

    required_groups = [
        ("date",),
        ("time",),
        ("fullname", "full name"),
        ("complaint",),
        ("medicine",),
        ("qty", "quantity"),
        ("adviser",),
        ("guardian",),
        ("evaluation",),
        ("time out",),
    ]

    matched_groups = 0

    for alternatives in required_groups:
        if any(
            term in recognized_text
            for term in alternatives
        ):
            matched_groups += 1

    return matched_groups >= 7


# ============================================================
# EMPTY RECORD
# ============================================================

def create_empty_entry() -> dict:
    return {
        field_name: ""
        for field_name in FIELDS.values()
    }


# ============================================================
# CELL MAPPING HELPERS
# ============================================================

def find_cell_index(
    center: float,
    boundaries: list[int]
) -> int | None:
    """
    Finds the cell containing a bounding-box center.
    """

    for index in range(len(boundaries) - 1):

        if boundaries[index] <= center < boundaries[index + 1]:
            return index

    return None


# ============================================================
# MAIN EXTRACTION FUNCTION
# ============================================================

def build_visitation_record(
    ocr_results: list[dict],
    image_width: int,
    image_height: int,
    image_path: str
) -> dict:
    """
    Maps PaddleOCR results into dynamically detected Visitation
    Log table cells.

    Parameters:
        ocr_results:
            Formatted OCR results from main.py.

        image_width:
            Width of the image passed to PaddleOCR.

        image_height:
            Height of the image passed to PaddleOCR.

        image_path:
            Path to the image used for OCR.

    Returns:
        document_type
        entries
        field_confidence
        unmapped_ocr_text
        table_detection
    """

    if image_width <= 0 or image_height <= 0:
        raise ValueError("Invalid OCR image dimensions.")

    if not Path(image_path).is_file():
        raise ValueError(
            f"Visitation Log image does not exist: {image_path}"
        )

    # --------------------------------------------------------
    # DETECT TABLE USING OPENCV
    # --------------------------------------------------------

    table = detect_visitation_table(image_path)

    column_boundaries = table["column_boundaries"]
    row_boundaries = table["row_boundaries"]

    detected_width = table["image_width"]
    detected_height = table["image_height"]

    # OCR boxes must use the same coordinate space as the image
    # used for table detection. Convert if dimensions differ.
    scale_x = detected_width / image_width
    scale_y = detected_height / image_height

    number_of_rows = len(row_boundaries) - 1

    entries = [
        create_empty_entry()
        for _ in range(number_of_rows)
    ]

    field_values = [
        {
            field_name: []
            for field_name in FIELDS.values()
        }
        for _ in entries
    ]

    unmapped_ocr_text = []

    # --------------------------------------------------------
    # MAP OCR RESULTS TO DETECTED CELLS
    # --------------------------------------------------------

    for item in ocr_results:

        text = normalize_text(
            item.get("text", "")
        )

        if not text:
            continue

        bounding_box = get_bounding_box(item)

        if bounding_box is None:
            unmapped_ocr_text.append(text)
            continue

        x0, y0, x1, y1 = bounding_box

        center_x = ((x0 + x1) / 2) * scale_x
        center_y = ((y0 + y1) / 2) * scale_y

        column_index = find_cell_index(
            center_x,
            column_boundaries
        )

        row_index = find_cell_index(
            center_y,
            row_boundaries
        )

        # Ignore headings and text outside the data table.
        if column_index is None or row_index is None:
            continue

        # Signature is deliberately excluded.
        if column_index == 5:
            continue

        field_name = FIELDS.get(column_index)

        if field_name is None:
            continue

        try:
            confidence = float(
                item.get("confidence", 0)
            )
        except (TypeError, ValueError):
            confidence = 0.0

        field_values[row_index][field_name].append({
            "text": text,
            "confidence": confidence,
            "center_x": center_x,
            "center_y": center_y,
        })

    # --------------------------------------------------------
    # COMBINE MULTILINE CELL VALUES
    # --------------------------------------------------------

    field_confidence = []

    for row_index, entry in enumerate(entries):

        row_confidence = {}

        for field_name in FIELDS.values():

            detected_values = field_values[row_index][field_name]

            if not detected_values:

                entry[field_name] = ""

                row_confidence[field_name] = {
                    "confidence": None,
                    "status": "MISSING",
                    "flagged": True,
                }

                continue

            # Preserve reading order within each cell.
            detected_values.sort(
                key=lambda value: (
                    value["center_y"],
                    value["center_x"]
                )
            )

            combined_text = " ".join(
                value["text"]
                for value in detected_values
            ).strip()

            average_confidence = sum(
                value["confidence"]
                for value in detected_values
            ) / len(detected_values)

            status = get_confidence_status(
                average_confidence
            )

            entry[field_name] = combined_text

            row_confidence[field_name] = {
                "confidence": round(
                    average_confidence,
                    2
                ),
                "status": status,
                "flagged": status in (
                    "MODERATE",
                    "NEEDS_REVIEW",
                    "MISSING",
                ),
            }

        field_confidence.append(row_confidence)

    # --------------------------------------------------------
    # REMOVE COMPLETELY EMPTY ROWS
    # --------------------------------------------------------

    nonempty_entries = []
    nonempty_confidence = []

    for entry, confidence in zip(
        entries,
        field_confidence
    ):

        has_content = any(
            value.strip()
            for value in entry.values()
            if isinstance(value, str)
        )

        if has_content:
            nonempty_entries.append(entry)
            nonempty_confidence.append(confidence)

    # --------------------------------------------------------
    # RESPONSE
    # --------------------------------------------------------

    return {
        "document_type": "visitation_log",
        "entries": nonempty_entries,
        "field_confidence": nonempty_confidence,
        "unmapped_ocr_text": unmapped_ocr_text,
        "table_detection": {
            "column_boundaries": column_boundaries,
            "row_boundaries": row_boundaries,
            "physical_columns_detected": len(column_boundaries) - 1,
            "data_rows_detected": len(row_boundaries) - 1,
            "image_width": detected_width,
            "image_height": detected_height,
        },
    }

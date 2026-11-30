
import cv2
import numpy as np
import re
from difflib import SequenceMatcher


# ============================================================
# 1. TEMPLATE CONFIGURATION
# ============================================================

TEMPLATE_WIDTH = 1339
TEMPLATE_HEIGHT = 2048


# ============================================================
# 2. HEALTH RECORD IDENTIFICATION
# ============================================================

def is_cmdi_health_record(ocr_results):
    """
    Identifies a CMDI Health Record while tolerating common OCR errors
    in printed section headings.
    """

    text = " ".join(
        str(item.get("text", ""))
        for item in ocr_results
        if item.get("text")
    )

    normalized_text = re.sub(
        r"[^a-z0-9\s]",
        " ",
        text.lower()
    )
    normalized_text = re.sub(
        r"\s+",
        " ",
        normalized_text
    ).strip()

    detected_words = normalized_text.split()

    anchors = {
        "part 1": ["part 1"],
        "medical history": ["medical history"],
        "family history": ["family history"],
        "student experiences": [
            "student experienced",
            "has the student experienced",
        ],
        "psychosocial history": ["psychosocial history"],
        "part 2": ["part 2"],
        "physical examination": ["physical examination"],
    }

    matched_anchors = []

    for anchor_name, variants in anchors.items():
        anchor_found = False

        for variant in variants:
            target_words = variant.split()
            target_length = len(target_words)

            for start in range(
                len(detected_words) - target_length + 1
            ):
                candidate_words = detected_words[
                    start:start + target_length
                ]

                candidate = " ".join(candidate_words)

                similarity = SequenceMatcher(
                    None,
                    candidate,
                    variant
                ).ratio()

                if similarity >= 0.78:
                    anchor_found = True
                    break

            if anchor_found:
                break

        if anchor_found:
            matched_anchors.append(anchor_name)


    # Require multiple section headings, including a Part heading.
    has_part_heading = (
        "part 1" in matched_anchors
        or "part 2" in matched_anchors
    )

    return (
        has_part_heading
        and len(matched_anchors) >= 4
    )


# ============================================================
# 3. IMAGE AND COORDINATE HELPERS
# ============================================================

def scale_template_region(region, image_width, image_height):
    """
    Converts original CMDI template coordinates to the dimensions
    of the image currently being processed.
    """

    x_min, y_min, x_max, y_max = region

    scale_x = image_width / TEMPLATE_WIDTH
    scale_y = image_height / TEMPLATE_HEIGHT

    return (
        round(x_min * scale_x),
        round(y_min * scale_y),
        round(x_max * scale_x),
        round(y_max * scale_y)
    )

def get_text_by_region_overlap(
        ocr_results,
        x_min,
        y_min,
        x_max,
        y_max
    ):
    """
    Returns the highest-confidence OCR detection whose
    bounding box overlaps the specified region.
    """

    matches = []

    for item in ocr_results:
        text = (item.get("text") or "").strip()
        box = item.get("bounding_box")

        if not text or not box or len(box) < 4:
            continue

        x1, y1, x2, y2 = box[:4]

        overlaps = (
            x1 <= x_max
            and x2 >= x_min
            and y1 <= y_max
            and y2 >= y_min
        )

        if overlaps:
            matches.append(item)

    if not matches:
        return None

    best_match = max(
        matches,
        key=lambda item: item.get("confidence", 0)
    )

    return best_match.get("text", "").strip() or None



def get_text_in_region(ocr_results, x_min, y_min, x_max, y_max):
    """
    Returns the highest-confidence OCR detection whose bounding-box
    center falls inside the specified region.
    """

    matches = []

    for item in ocr_results:
        text = (item.get("text") or "").strip()
        box = item.get("bounding_box")

        if not text or not box or len(box) < 4:
            continue

        x1, y1, x2, y2 = box[:4]

        center_x = (x1 + x2) / 2
        center_y = (y1 + y2) / 2

        if (
            x_min <= center_x <= x_max
            and y_min <= center_y <= y_max
        ):
            matches.append(item)

    if not matches:
        return None

    best_match = max(
        matches,
        key=lambda item: item.get("confidence", 0)
    )

    return best_match.get("text", "").strip() or None


def get_text_in_template_region(
    ocr_results,
    region,
    image_width,
    image_height,
    field_confidence=None,
    field_path=None
):
    """
    Extracts OCR text from a CMDI template region.

    Optionally records the confidence of the exact OCR
    detection selected for the field.
    """

    scaled_region = scale_template_region(
        region,
        image_width,
        image_height
    )

    if field_confidence is None or field_path is None:
        return get_text_in_region(
            ocr_results,
            *scaled_region
        )

    match = get_ocr_match_in_region(
        ocr_results,
        *scaled_region
    )

    field_confidence[field_path] = (
        match.get("confidence")
        if match else None
    )

    return (
        match.get("text", "").strip() or None
        if match else None
    )

def get_ocr_match_by_region_overlap(
    ocr_results,
    x_min,
    y_min,
    x_max,
    y_max
):
    matches = []

    for item in ocr_results:
        text = (item.get("text") or "").strip()
        box = item.get("bounding_box")

        if not text or not box or len(box) < 4:
            continue

        x1, y1, x2, y2 = box[:4]

        if (
            x1 <= x_max
            and x2 >= x_min
            and y1 <= y_max
            and y2 >= y_min
        ):
            matches.append(item)

    if not matches:
        return None

    return max(
        matches,
        key=lambda item: item.get("confidence", 0)
    )


def get_ocr_match_in_region(
    ocr_results,
    x_min,
    y_min,
    x_max,
    y_max
):
    matches = []

    for item in ocr_results:
        text = (item.get("text") or "").strip()
        box = item.get("bounding_box")

        if not text or not box or len(box) < 4:
            continue

        x1, y1, x2, y2 = box[:4]

        center_x = (x1 + x2) / 2
        center_y = (y1 + y2) / 2

        if (
            x_min <= center_x <= x_max
            and y_min <= center_y <= y_max
        ):
            matches.append(item)

    if not matches:
        return None

    return max(
        matches,
        key=lambda item: item.get("confidence", 0)
    )


def extract_value_after_colon(text):
    """
    Removes a printed field label when OCR detects the label
    and its filled-in value together.
    """

    if not text or ":" not in text:
        return text

    value = text.split(":", 1)[1].strip()

    return value or None


# ============================================================
# 4. CHECKBOX DETECTION
# ============================================================

def has_slash_mark(image, region):
    """
    Detects a diagonal handwritten mark inside an answer cell.

    Uses the original image and excludes lines near cell borders.
    """

    x_min, y_min, x_max, y_max = scale_template_region(
        region,
        image.shape[1],
        image.shape[0]
    )

    # Exclude a small margin to avoid table borders.
    margin = 3

    x_min += margin
    y_min += margin
    x_max -= margin
    y_max -= margin

    cell = image[y_min:y_max, x_min:x_max]

    if cell.size == 0:
        return False

    gray = cv2.cvtColor(
        cell,
        cv2.COLOR_BGR2GRAY
    )

    _, binary = cv2.threshold(
        gray,
        0,
        255,
        cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU
    )

    lines = cv2.HoughLinesP(
        binary,
        rho=1,
        theta=np.pi / 180,
        threshold=3,
        minLineLength=4,
        maxLineGap=3
    )

    cell_height, cell_width = binary.shape

    if lines is None:
        return False


    for line in lines:
        x1, y1, x2, y2 = line[0]

        dx = abs(x2 - x1)
        dy = abs(y2 - y1)

        # Reject horizontal lines.
        if dy < 4:
            continue

        # Surgery No and Family History checkboxes may
        # produce steep or vertical slash segments.
        is_family_history_region = (
            514 <= region[1] <= 720
            and 887 <= region[0] <= 971
        )

        if dx == 0:
            if (
                region == (839, 808, 887, 822)
                or is_family_history_region
            ):
                slope = 10.0
            else:
                continue
        else:
            slope = dy / dx

        center_x = (x1 + x2) / 2
        center_y = (y1 + y2) / 2

        # Reject candidates close to cell borders.
        if not (
            cell_width * 0.20
            <= center_x
            <= cell_width * 0.80
        ):
            continue

        if not (
            cell_height * 0.10
            <= center_y
            <= cell_height * 0.90
        ):
            continue

        # Accept diagonal handwritten marks.
        if 0.25 <= slope <= 10.0:
            return True

    return False


def get_checkbox_answer(image, no_region, yes_region):
    """
    Determines the selected answer from No and Yes cells.

    Returns:
        "No"  - only the No cell is marked.
        "Yes" - only the Yes cell is marked.
        None  - neither or both cells are marked.
    """

    no_marked = has_slash_mark(image, no_region)
    yes_marked = has_slash_mark(image, yes_region)

    if no_marked and not yes_marked:
        return "No"

    if yes_marked and not no_marked:
        return "Yes"

    return None


def assign_yes_no_answer(target, answer):
    """
    Stores a checkbox result using separate No and Yes fields.

    An ambiguous or blank answer leaves both fields as None.
    """

    target["no"] = "No" if answer == "No" else None
    target["yes"] = "Yes" if answer == "Yes" else None


# ============================================================
# 5. EMPTY STRUCTURED RECORD
# ============================================================

def create_empty_structured_record():
    """
    Creates an empty structured CMDI Health Record.

    The structure follows the mapped field names and nesting.

    Student signature, signature date, and school physician
    signature are intentionally excluded.

    Original OCR detections remain separate.
    """

    return {
        "part_1": {

            # ------------------------------------------------
            # SECTION 1: STUDENT AND FAMILY INFORMATION
            # ------------------------------------------------

            "shs_grade_level": None,
            "section": None,
            "college_course": None,
            "level_and_block": None,
            "student_name": None,
            "civil_status": None,
            "gender": None,
            "preferred_gender": None,
            "student_address": None,
            "student_contact_number": None,
            "age": None,
            "birthday": None,
            "birthplace": None,
            "nationality": None,
            "religion": None,

            "spouse_name_if_married": None,
            "spouse_contact_number": None,
            "spouse_address": None,
            "spouse_occupation": None,

            "mother_guardian_name": None,
            "mother_guardian_contact_number": None,
            "mother_guardian_address": None,
            "mother_guardian_occupation": None,

            "father_name": None,
            "father_contact_number": None,
            "father_address": None,
            "father_occupation": None,

            # ------------------------------------------------
            # SECTION 2: MEDICAL HISTORY
            # ------------------------------------------------

            "medical_history": {
                field: {
                    "no": None,
                    "yes": None
                }
                for field in [
                    "allergy",
                    "anemia",
                    "asthma",
                    "behavior_problem",
                    "bleeding_problem",
                    "chicken_pox",
                    "convulsion",
                    "diabetes",
                    "ear_problem",
                    "eating_disorder",
                    "eye_problem",
                    "dengue",
                    "epilepsy",
                    "fainting",
                    "fracture",
                    "hearing_problem",
                    "heart_problem",
                    "indigestion",
                    "insomnia",
                    "intestinal_worm",
                    "kidney_disease",
                    "liver_disease",
                    "lung_disease",
                    "measles",
                    "mumps",
                    "pneumonia",
                    "skin_problem",
                    "speech_problem",
                    "spine_disorder",
                    "tonsillitis",
                    "tuberculosis",
                    "typhoid_fever",
                    "others"
                ]
            },

            # ------------------------------------------------
            # SECTION 3: FAMILY HISTORY
            # ------------------------------------------------

            "family_history": {
                field: {
                    "no": None,
                    "yes": None
                }
                for field in [
                    "allergy",
                    "cancer",
                    "bleeding_problem",
                    "diabetes",
                    "epilepsy",
                    "heart_problem",
                    "hypertension",
                    "kidney_disease",
                    "mental_problem",
                    "obesity",
                    "stroke",
                    "tuberculosis"
                ]
            },

            # ------------------------------------------------
            # SECTION 4: STUDENT EXPERIENCES
            # ------------------------------------------------

            "student_experiences": {
                "hospitalization": {
                    "no": None,
                    "yes": None,
                    "reason": None
                },
                "surgery_operation": {
                    "no": None,
                    "yes": None,
                    "reason": None
                },
                "special_medication": {
                    "no": None,
                    "yes": None,
                    "what_drugs": None
                }
            },

            # ------------------------------------------------
            # SECTION 5: BOYS' AND GIRLS' HEALTH
            # ------------------------------------------------

            "boys_health": {
                "circumcision": {
                    "done": None,
                    "not_done": None
                }
            },

            "girls_health": {
                "age_of_menarche": None,
                "last_menstrual_period": None,
                "cycle": {
                    "regular_days": None,
                    "irregular_days": None
                },
                "flow": {
                    "minimal": None,
                    "moderate": None,
                    "profuse": None
                }
            },

            # ------------------------------------------------
            # SECTION 6: PSYCHOSOCIAL HISTORY
            # ------------------------------------------------

            "psychosocial_history": {
                "close_friend": {
                    "yes": None,
                    "no": None,
                    "only_one": None,
                    "more_than_one": None
                },
                "drive": {
                    "yes": None,
                    "no": None,
                    "regularly": {
                        "no": None,
                        "yes": None
                    }
                },
                "drink_alcohol": {
                    "yes": None,
                    "no": None,
                    "how_often": None,
                    "how_much": None
                },
                "smoke": {
                    "yes": None,
                    "no": None,
                    "sticks_per_day": None,
                    "since_when": None
                },
                "illicit_drugs": {
                    "yes": None,
                    "no": None,
                    "kind": None,
                    "regular_use": {
                        "no": None,
                        "yes": None
                    }
                },
                "abuse_experienced": {
                    "yes": None,
                    "no": None
                },
                "abuse": {
                    "physical": {
                        "yes": None,
                        "no": None
                    },
                    "sexual": {
                        "yes": None,
                        "no": None
                    },
                    "verbal": {
                        "yes": None,
                        "no": None
                    }
                }
            }
        },

        "part_2": {

            # ------------------------------------------------
            # SECTION 8: PHYSICAL EXAMINATION
            # ------------------------------------------------

            "physical_examination": {
                field: {
                    "column_1": None,
                    "column_2": None,
                    "column_3": None,
                    "column_4": None
                }
                for field in [
                    "date",
                    "bmi",
                    "weight",
                    "height",
                    "bp",
                    "pulse",
                    "skin",
                    "head",
                    "eyes_vision",
                    "ears_hearing",
                    "nose",
                    "mouth",
                    "gum",
                    "throat",
                    "neck",
                    "chest",
                    "lungs",
                    "abdomen",
                    "limbs",
                    "neuro"
                ]
            },

            # ------------------------------------------------
            # SECTION 9: FINDINGS AND RECOMMENDATIONS
            # ------------------------------------------------

            "findings_and_recommendations": {
                "other_significant_findings": None,
                "fitness_certification": {
                    "fit_for_enrollment": None,
                    "not_fit_for_enrollment": None,
                    "pending_reason": None
                },
                "impressions": None,
                "recommendations": None
            },

            # ------------------------------------------------
            # SECTION 10: PHYSICIAN DETAILS
            # ------------------------------------------------

            "physician_details": {
                "license_number": None,
                "date_of_examination": None
            }
        }
    }



# ============================================================
# 6. SECTION 2: MEDICAL HISTORY EXTRACTION
# ============================================================

def extract_medical_history(image, part_1):
    """
    Extracts No/Yes checkbox answers for medical history.

    Uses the 66 individually mapped CSV ROIs converted
    to the 1339 x 2048 CMDI template coordinates.
    """

    medical_history_rois = {
        "allergy": {
            "no": (284, 516, 342, 532),
            "yes": (342, 518, 392, 534),
        },
        "anemia": {
            "no": (284, 536, 342, 552),
            "yes": (344, 536, 392, 552),
        },
        "asthma": {
            "no": (286, 554, 342, 574),
            "yes": (344, 554, 390, 574),
        },
        "behavior_problem": {
            "no": (282, 570, 344, 592),
            "yes": (344, 570, 390, 592),
        },
        "bleeding_problem": {
            "no": (284, 592, 342, 610),
            "yes": (344, 590, 390, 612),
        },
        "chicken_pox": {
            "no": (282, 608, 342, 628),
            "yes": (344, 608, 390, 630),
        },
        "convulsion": {
            "no": (284, 630, 342, 646),
            "yes": (346, 626, 392, 650),
        },
        "diabetes": {
            "no": (282, 646, 340, 664),
            "yes": (344, 646, 390, 666),
        },
        "ear_problem": {
            "no": (284, 664, 344, 684),
            "yes": (344, 664, 390, 684),
        },
        "eating_disorder": {
            "no": (282, 682, 340, 702),
            "yes": (344, 684, 392, 704),
        },
        "eye_problem": {
            "no": (282, 704, 342, 720),
            "yes": (344, 704, 390, 720),
        },
        "dengue": {
            "no": (284, 724, 342, 738),
            "yes": (348, 724, 390, 738),
        },
        "epilepsy": {
            "no": (284, 744, 342, 758),
            "yes": (346, 744, 392, 756),
        },
        "fainting": {
            "no": (282, 760, 340, 776),
            "yes": (346, 760, 392, 776),
        },
        "fracture": {
            "no": (286, 778, 338, 794),
            "yes": (344, 778, 388, 796),
        },
        "hearing_problem": {
            "no": (286, 796, 342, 816),
            "yes": (344, 796, 388, 816),
        },
        "heart_problem": {
            "no": (286, 818, 340, 834),
            "yes": (346, 816, 392, 830),
        },
        "indigestion": {
            "no": (286, 834, 342, 850),
            "yes": (344, 834, 390, 852),
        },
        "insomnia": {
            "no": (286, 854, 338, 868),
            "yes": (344, 854, 392, 870),
        },
        "intestinal_worm": {
            "no": (284, 872, 342, 892),
            "yes": (344, 872, 390, 890),
        },
        "kidney_disease": {
            "no": (286, 892, 342, 908),
            "yes": (346, 890, 390, 910),
        },
        "liver_disease": {
            "no": (284, 910, 344, 928),
            "yes": (344, 910, 392, 924),
        },
        "lung_disease": {
            "no": (286, 928, 342, 944),
            "yes": (344, 928, 390, 944),
        },
        "measles": {
            "no": (284, 946, 344, 966),
            "yes": (344, 946, 392, 966),
        },
        "mumps": {
            "no": (284, 966, 342, 980),
            "yes": (348, 964, 392, 980),
        },
        "pneumonia": {
            "no": (282, 984, 340, 1000),
            "yes": (342, 982, 390, 1002),
        },
        "skin_problem": {
            "no": (284, 1004, 344, 1018),
            "yes": (344, 1004, 390, 1020),
        },
        "speech_problem": {
            "no": (284, 1020, 340, 1040),
            "yes": (344, 1018, 392, 1040),
        },
        "spine_disorder": {
            "no": (284, 1040, 340, 1058),
            "yes": (342, 1038, 390, 1058),
        },
        "tonsillitis": {
            "no": (286, 1060, 344, 1076),
            "yes": (342, 1058, 394, 1076),
        },
        "tuberculosis": {
            "no": (284, 1076, 342, 1098),
            "yes": (342, 1074, 392, 1096),
        },
        "typhoid_fever": {
            "no": (282, 1098, 342, 1112),
            "yes": (342, 1096, 392, 1114),
        },
        "others": {
            "no": (282, 1116, 344, 1134),
            "yes": (342, 1114, 392, 1130),
        },
    }

    for field, regions in medical_history_rois.items():

        answer = get_checkbox_answer(
            image,
            regions["no"],
            regions["yes"]
        )

        assign_yes_no_answer(
            part_1["medical_history"][field],
            answer
        )




# ============================================================
# 7. SECTION 3: FAMILY HISTORY EXTRACTION
# ============================================================

def extract_family_history(image, part_1):
    """
    Extracts No/Yes checkbox answers for family history.

    Uses the 24 individually mapped CSV ROIs converted
    to the 1339 x 2048 CMDI template coordinates.
    """

    family_history_rois = {
        "allergy": {
            "no": (887, 514, 969, 530),
            "yes": (969, 514, 1045, 532),
        },
        "cancer": {
            "no": (889, 534, 967, 548),
            "yes": (971, 534, 1045, 550),
        },
        "bleeding_problem": {
            "no": (891, 552, 967, 566),
            "yes": (971, 554, 1047, 568),
        },
        "diabetes": {
            "no": (889, 572, 969, 586),
            "yes": (973, 572, 1047, 586),
        },
        "epilepsy": {
            "no": (891, 590, 969, 606),
            "yes": (971, 588, 1047, 606),
        },
        "heart_problem": {
            "no": (891, 608, 969, 624),
            "yes": (971, 608, 1045, 624),
        },
        "hypertension": {
            "no": (891, 626, 967, 644),
            "yes": (971, 628, 1045, 644),
        },
        "kidney_disease": {
            "no": (889, 646, 967, 660),
            "yes": (971, 646, 1047, 662),
        },
        "mental_problem": {
            "no": (891, 664, 967, 680),
            "yes": (971, 664, 1047, 680),
        },
        "obesity": {
            "no": (891, 684, 967, 700),
            "yes": (971, 684, 1047, 700),
        },
        "stroke": {
            "no": (891, 704, 967, 718),
            "yes": (969, 702, 1049, 718),
        },
        "tuberculosis": {
            "no": (891, 720, 967, 738),
            "yes": (969, 720, 1047, 736),
        },
    }

    for field, regions in family_history_rois.items():

        answer = get_checkbox_answer(
            image,
            regions["no"],
            regions["yes"]
        )

        assign_yes_no_answer(
            part_1["family_history"][field],
            answer
        )



# ============================================================
# 8. SECTION 4: STUDENT EXPERIENCES EXTRACTION
# ============================================================


def extract_student_experiences(
    image,
    ocr_results,
    image_width,
    image_height,
    part_1,
    field_confidence=None,
    field_prefix="part_1.student_experiences"
):
    """
    Extracts hospitalization, surgery/operation, and
    special-medication information.

    Uses the 9 individually mapped CSV ROIs converted
    to the 1339 x 2048 CMDI template coordinates.
    """

    experiences = part_1["student_experiences"]

    # Hospitalization
    answer = get_checkbox_answer(
        image,
        no_region=(839, 788, 891, 802),
        yes_region=(931, 788, 967, 804)
    )

    assign_yes_no_answer(
        experiences["hospitalization"],
        answer
    )

    hospitalization_match = get_ocr_match_by_region_overlap(
        ocr_results,
        *scale_template_region(
            (1035, 788, 1231, 804),
            image_width,
            image_height
        )
    )

    field_confidence[f"{field_prefix}.hospitalization.reason"] = (
        hospitalization_match.get("confidence")
        if hospitalization_match else None
    )

    reason = (
        hospitalization_match.get("text", "").strip() or None
        if hospitalization_match else None
    )

    if reason:
        reason = re.sub(
            r"(?i)^reason\s*:\s*",
            "",
            reason
        ).strip()

    experiences["hospitalization"]["reason"] = reason or None

    # Surgery / Operation
    answer = get_checkbox_answer(
        image,
        no_region=(839, 808, 887, 822),
        yes_region=(927, 808, 969, 822)
    )

    assign_yes_no_answer(
        experiences["surgery_operation"],
        answer
    )

    experiences["surgery_operation"]["reason"] = (
        get_text_in_template_region(
            ocr_results,
            (1035, 808, 1231, 822),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.surgery_operation.reason"
        )
    )

    # Special medication
    answer = get_checkbox_answer(
        image,
        no_region=(839, 826, 889, 838),
        yes_region=(929, 826, 969, 840)
    )

    assign_yes_no_answer(
        experiences["special_medication"],
        answer
    )

    experiences["special_medication"]["what_drugs"] = (
        get_text_in_template_region(
            ocr_results,
            (1065, 824, 1231, 840),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.special_medication.what_drugs"
        )
    )



# ============================================================
# 9. SECTION 5: BOYS' AND GIRLS' HEALTH EXTRACTION
# ============================================================


def extract_boys_and_girls_health(
    image,
    ocr_results,
    image_width,
    image_height,
    part_1,
    field_confidence=None,
    field_prefix="part_1"
):
    """
    Extracts boys' and girls' health information using
    the 9 individually mapped CSV ROIs converted to
    the 1339 x 2048 CMDI template coordinates.
    """

    boys = part_1["boys_health"]
    girls = part_1["girls_health"]

    # ------------------------------------------------
    # BOYS' HEALTH: CIRCUMCISION
    # ------------------------------------------------

    circumcision_rois = {
        "done": (955, 888, 1013, 904),
        "not_done": (1153, 886, 1211, 904)
    }

    circumcision_marks = {
        field: has_slash_mark(image, region)
        for field, region in circumcision_rois.items()
    }

    if sum(circumcision_marks.values()) == 1:
        if circumcision_marks["done"]:
            boys["circumcision"]["done"] = "Done"
        else:
            boys["circumcision"]["not_done"] = "Not Done"

    # ------------------------------------------------
    # GIRLS' HEALTH: TEXT FIELDS
    # ------------------------------------------------

    girls["age_of_menarche"] = get_text_in_template_region(
        ocr_results,
        (847, 922, 951, 938),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.girls_health.age_of_menarche"
    )

    last_menstrual_period_match = get_ocr_match_by_region_overlap(
        ocr_results,
        *scale_template_region(
            (1143, 922, 1227, 938),
            image_width,
            image_height
        )
    )

    field_confidence[f"{field_prefix}.girls_health.last_menstrual_period"] = (
        last_menstrual_period_match.get("confidence")
        if last_menstrual_period_match else None
    )

    last_menstrual_period = (
        last_menstrual_period_match.get("text", "").strip() or None
        if last_menstrual_period_match else None
    )

    if last_menstrual_period:
        last_menstrual_period = re.sub(
            r"(?i)^last\s+menstrual\s+period\s*",
            "",
            last_menstrual_period
        ).strip()

    girls["last_menstrual_period"] = last_menstrual_period or None


    girls["cycle"]["regular_days"] = get_text_in_template_region(
        ocr_results,
        (831, 946, 901, 958),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.girls_health.cycle.regular_days"
    )

    girls["cycle"]["irregular_days"] = get_text_in_template_region(
        ocr_results,
        (1057, 944, 1135, 958),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.girls_health.cycle.irregular_days"
    )

    # ------------------------------------------------
    # GIRLS' HEALTH: MENSTRUAL FLOW
    # ------------------------------------------------

    flow_rois = {
        "minimal": (827, 962, 891, 976),
        "moderate": (965, 960, 1047, 976),
        "profuse": (1107, 962, 1185, 976)
    }

    flow_marks = {
        field: has_slash_mark(image, region)
        for field, region in flow_rois.items()
    }

    if sum(flow_marks.values()) == 1:
        for field, marked in flow_marks.items():
            if marked:
                girls["flow"][field] = field.capitalize()



# ============================================================
# 10. SECTION 1: STUDENT AND FAMILY INFORMATION EXTRACTION
# ============================================================

def extract_student_and_family_information(
    ocr_results,
    image_width,
    image_height,
    part_1,
    field_confidence=None,
    field_prefix="part_1"
):
    """
    Extracts student, spouse, mother/guardian, and father
    information using the verified Section 1 ROI coordinates.
    """

    student = part_1

    # --------------------------------------------------------
    # Student Information
    # --------------------------------------------------------

    student["shs_grade_level"] = get_text_in_template_region(
        ocr_results,
        (186, 154, 274, 178),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.shs_grade_level"
    )

    student["section"] = get_text_in_template_region(
        ocr_results,
        (342, 150, 480, 180),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.section"
    )

    student["college_course"] = get_text_in_template_region(
        ocr_results,
        (182, 184, 274, 200),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.college_course"
    )

    student["level_and_block"] = get_text_in_template_region(
        ocr_results,
        (382, 182, 484, 202),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.level_and_block"
    )

    student["student_name"] = get_text_in_template_region(
        ocr_results,
        (110, 220, 610, 246),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.student_name"
    )

    student["civil_status"] = get_text_in_template_region(
        ocr_results,
        (721, 222, 831, 246),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.civil_status"
    )

    student["gender"] = get_text_in_template_region(
        ocr_results,
        (915, 208, 1009, 246),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.gender"
    )

    student["preferred_gender"] = get_text_in_template_region(
        ocr_results,
        (1163, 212, 1293, 246),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.preferred_gender"
    )

    student["student_address"] = get_text_in_template_region(
        ocr_results,
        (136, 252, 919, 274),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.student_address"
    )

    student["student_contact_number"] = get_text_in_template_region(
        ocr_results,
        (1119, 250, 1289, 274),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.student_contact_number"
    )

    student["age"] = get_text_in_template_region(
        ocr_results,
        (126, 278, 194, 298),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.age"
    )

    student["birthday"] = get_text_in_template_region(
        ocr_results,
        (280, 276, 398, 298),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.birthday"
    )

    student["birthplace"] = get_text_in_template_region(
        ocr_results,
        (488, 276, 616, 298),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.birthplace"
    )

    nationality_match = get_ocr_match_by_region_overlap(
        ocr_results,
        *scale_template_region(
            (713, 278, 913, 298),
            image_width,
            image_height
        )
    )

    field_confidence[f"{field_prefix}.nationality"] = (
        nationality_match.get("confidence")
        if nationality_match else None
    )

    student["nationality"] = (
        nationality_match.get("text", "").strip() or None
        if nationality_match else None
    )

    student["religion"] = get_text_in_template_region(
        ocr_results,
        (1111, 278, 1289, 298),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.religion"
    )

    student["level_and_block"] = extract_value_after_colon(
        student["level_and_block"]
    )

    student["nationality"] = extract_value_after_colon(
        student["nationality"]
    )

    # --------------------------------------------------------
    # Spouse Information
    # --------------------------------------------------------

    student["spouse_name_if_married"] = get_text_in_template_region(
        ocr_results,
        (246, 296, 909, 322),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.spouse_name_if_married"
    )

    student["spouse_contact_number"] = get_text_in_template_region(
        ocr_results,
        (148, 320, 394, 348),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.spouse_contact_number"
    )

    student["spouse_address"] = get_text_in_template_region(
        ocr_results,
        (486, 326, 907, 346),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.spouse_address"
    )

    student["spouse_occupation"] = get_text_in_template_region(
        ocr_results,
        (1119, 326, 1293, 346),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.spouse_occupation"
    )

    # --------------------------------------------------------
    # Mother / Guardian Information
    # --------------------------------------------------------

    student["mother_guardian_name"] = get_text_in_template_region(
        ocr_results,
        (246, 350, 913, 374),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.mother_guardian_name"
    )

    student["mother_guardian_contact_number"] = get_text_in_template_region(
        ocr_results,
        (160, 374, 392, 394),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.mother_guardian_contact_number"
    )

    student["mother_guardian_address"] = get_text_in_template_region(
        ocr_results,
        (488, 374, 909, 396),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.mother_guardian_address"
    )

    student["mother_guardian_occupation"] = get_text_in_template_region(
        ocr_results,
        (1119, 370, 1289, 394),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.mother_guardian_occupation"
    )

    # --------------------------------------------------------
    # Father Information
    # --------------------------------------------------------

    student["father_name"] = get_text_in_template_region(
        ocr_results,
        (166, 400, 911, 420),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.father_name"
    )

    student["father_contact_number"] = get_text_in_template_region(
        ocr_results,
        (158, 422, 390, 448),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.father_contact_number"
    )

    student["father_address"] = get_text_in_template_region(
        ocr_results,
        (480, 422, 913, 448),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.father_address"
    )

    student["father_occupation"] = get_text_in_template_region(
        ocr_results,
        (1115, 420, 1293, 448),
        image_width,
        image_height,
        field_confidence,
        f"{field_prefix}.father_occupation"
    )

    
def extract_psychosocial_history(
    image,
    ocr_results,
    image_width,
    image_height,
    part_1,
    field_confidence=None,
    field_prefix="part_1.psychosocial_history"
):
    psychosocial = part_1["psychosocial_history"]

    # --------------------------------------------------------
    # Close friend: Yes / No / Only 1 / More than 1
    # --------------------------------------------------------

    close_friend_rois = {
        "yes": (751, 1028, 799, 1044),
        "no": (839, 1028, 871, 1044),
        "only_one": (941, 1028, 977, 1042),
        "more_than_one": (1063, 1028, 1099, 1042)
    }

    close_friend_marks = {
        field: has_slash_mark(image, region)
        for field, region in close_friend_rois.items()
    }

    values = {
        "yes": "Yes",
        "no": "No",
        "only_one": "Only 1",
        "more_than_one": "More than 1"
    }

    for field, marked in close_friend_marks.items():
        if marked:
            psychosocial["close_friend"][field] = values[field]

    # --------------------------------------------------------
    # Drive
    # --------------------------------------------------------

    answer = get_checkbox_answer(
        image,
        (837, 1050, 871, 1064),
        (753, 1048, 795, 1062)
    )
    assign_yes_no_answer(psychosocial["drive"], answer)

    answer = get_checkbox_answer(
        image,
        (985, 1044, 1013, 1060),
        (1049, 1046, 1075, 1062)
    )
    assign_yes_no_answer(psychosocial["drive"]["regularly"], answer)

    # --------------------------------------------------------
    # Drink alcohol
    # --------------------------------------------------------

    answer = get_checkbox_answer(
        image,
        (839, 1068, 869, 1080),
        (755, 1066, 795, 1080)
    )
    assign_yes_no_answer(psychosocial["drink_alcohol"], answer)

    psychosocial["drink_alcohol"]["how_often"] = (
        get_text_in_template_region(
            ocr_results,
            (967, 1066, 1015, 1080),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.drink_alcohol.how_often"
        )
    )

    psychosocial["drink_alcohol"]["how_much"] = (
        get_text_in_template_region(
            ocr_results,
            (1103, 1066, 1163, 1080),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.drink_alcohol.how_much"
        )
    )

    # --------------------------------------------------------
    # Smoke
    # --------------------------------------------------------

    answer = get_checkbox_answer(
        image,
        (839, 1086, 871, 1098),
        (755, 1084, 795, 1100)
    )
    assign_yes_no_answer(psychosocial["smoke"], answer)

    psychosocial["smoke"]["sticks_per_day"] = (
        get_text_in_template_region(
            ocr_results,
            (969, 1086, 1015, 1098),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.smoke.sticks_per_day"
        )
    )

    psychosocial["smoke"]["since_when"] = (
        get_text_in_template_region(
            ocr_results,
            (1109, 1086, 1163, 1100),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.smoke.since_when"
        )
    )

    # --------------------------------------------------------
    # Illicit drugs
    # --------------------------------------------------------

    answer = get_checkbox_answer(
        image,
        (837, 1102, 871, 1118),
        (755, 1102, 795, 1118)
    )
    assign_yes_no_answer(psychosocial["illicit_drugs"], answer)

    psychosocial["illicit_drugs"]["kind"] = (
        get_text_in_template_region(
            ocr_results,
            (925, 1102, 989, 1118),
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.illicit_drugs.kind"
        )
    )

    answer = get_checkbox_answer(
        image,
        (1111, 1104, 1149, 1116),
        (1181, 1102, 1219, 1116)
    )
    assign_yes_no_answer(
        psychosocial["illicit_drugs"]["regular_use"], answer
    )

    # --------------------------------------------------------
    # Experienced abuse
    # --------------------------------------------------------

    answer = get_checkbox_answer(
        image,
        (839, 1124, 871, 1136),
        (757, 1122, 793, 1136)
    )
    assign_yes_no_answer(
        psychosocial["abuse_experienced"], answer
    )

    # --------------------------------------------------------
    # Types of abuse
    # --------------------------------------------------------

    abuse_rois = {
        "physical": {
            "no": (839, 1142, 867, 1156),
            "yes": (759, 1144, 795, 1156)
        },
        "sexual": {
            "no": (839, 1162, 871, 1174),
            "yes": (759, 1160, 799, 1174)
        },
        "verbal": {
            "no": (841, 1178, 873, 1190),
            "yes": (757, 1178, 793, 1190)
        }
    }

    for abuse_type, regions in abuse_rois.items():
        answer = get_checkbox_answer(
            image,
            regions["no"],
            regions["yes"]
        )
        assign_yes_no_answer(
            psychosocial["abuse"][abuse_type], answer
        )

def extract_physical_examination(
    ocr_results,
    image_width,
    image_height,
    part_2,
    field_confidence=None,
    field_prefix="part_2.physical_examination"
):
    physical = part_2["physical_examination"]

    regions = {
        "date": {
            "column_1": (224, 1352, 460, 1370),
            "column_2": (460, 1352, 689, 1370),
            "column_3": (689, 1354, 961, 1370),
            "column_4": (965, 1354, 1199, 1372),
        },
        "bmi": {
            "column_1": (224, 1372, 460, 1388),
            "column_2": (462, 1372, 683, 1390),
            "column_3": (689, 1370, 963, 1388),
            "column_4": (967, 1372, 1195, 1388),
        },
        "weight": {
            "column_1": (224, 1390, 462, 1408),
            "column_2": (460, 1390, 685, 1408),
            "column_3": (689, 1390, 963, 1406),
            "column_4": (963, 1390, 1199, 1406),
        },
        "height": {
            "column_1": (224, 1410, 460, 1426),
            "column_2": (462, 1410, 687, 1426),
            "column_3": (691, 1410, 963, 1426),
            "column_4": (965, 1410, 1197, 1426),
        },
        "bp": {
            "column_1": (224, 1428, 460, 1446),
            "column_2": (462, 1428, 687, 1444),
            "column_3": (689, 1428, 961, 1444),
            "column_4": (963, 1428, 1201, 1444),
        },
        "pulse": {
            "column_1": (226, 1446, 462, 1462),
            "column_2": (462, 1446, 685, 1462),
            "column_3": (689, 1444, 961, 1460),
            "column_4": (961, 1444, 1201, 1462),
        },
        "skin": {
            "column_1": (226, 1466, 462, 1482),
            "column_2": (460, 1466, 687, 1482),
            "column_3": (691, 1466, 959, 1482),
            "column_4": (963, 1464, 1201, 1482),
        },
        "head": {
            "column_1": (224, 1482, 460, 1500),
            "column_2": (464, 1484, 685, 1500),
            "column_3": (691, 1484, 963, 1500),
            "column_4": (967, 1484, 1199, 1500),
        },
        "eyes_vision": {
            "column_1": (224, 1502, 458, 1522),
            "column_2": (466, 1502, 687, 1522),
            "column_3": (689, 1502, 961, 1520),
            "column_4": (965, 1502, 1199, 1518),
        },
        "ears_hearing": {
            "column_1": (226, 1522, 460, 1538),
            "column_2": (462, 1522, 689, 1540),
            "column_3": (689, 1522, 963, 1538),
            "column_4": (967, 1522, 1199, 1538),
        },
        "nose": {
            "column_1": (226, 1540, 462, 1558),
            "column_2": (460, 1540, 689, 1554),
            "column_3": (689, 1540, 961, 1556),
            "column_4": (963, 1540, 1199, 1558),
        },
        "mouth": {
            "column_1": (226, 1558, 460, 1574),
            "column_2": (462, 1556, 687, 1574),
            "column_3": (687, 1556, 961, 1576),
            "column_4": (961, 1558, 1201, 1574),
        },
        "gum": {
            "column_1": (224, 1578, 462, 1592),
            "column_2": (460, 1576, 687, 1594),
            "column_3": (689, 1576, 961, 1594),
            "column_4": (963, 1574, 1201, 1596),
        },
        "throat": {
            "column_1": (224, 1596, 462, 1612),
            "column_2": (460, 1596, 687, 1612),
            "column_3": (687, 1596, 961, 1612),
            "column_4": (963, 1596, 1201, 1614),
        },
        "neck": {
            "column_1": (224, 1614, 462, 1632),
            "column_2": (458, 1614, 687, 1630),
            "column_3": (689, 1612, 963, 1634),
            "column_4": (965, 1612, 1201, 1632),
        },
        "chest": {
            "column_1": (224, 1634, 460, 1650),
            "column_2": (462, 1632, 685, 1650),
            "column_3": (685, 1634, 961, 1652),
            "column_4": (963, 1632, 1201, 1652),
        },
        "lungs": {
            "column_1": (224, 1652, 462, 1668),
            "column_2": (462, 1650, 687, 1670),
            "column_3": (687, 1650, 961, 1670),
            "column_4": (963, 1650, 1201, 1670),
        },
        "abdomen": {
            "column_1": (224, 1670, 462, 1688),
            "column_2": (462, 1670, 683, 1688),
            "column_3": (687, 1672, 961, 1688),
            "column_4": (963, 1670, 1201, 1688),
        },
        "limbs": {
            "column_1": (224, 1690, 460, 1706),
            "column_2": (460, 1690, 689, 1706),
            "column_3": (687, 1690, 961, 1706),
            "column_4": (963, 1688, 1201, 1706),
        },
        "neuro": {
            "column_1": (224, 1708, 460, 1726),
            "column_2": (460, 1708, 685, 1726),
            "column_3": (689, 1708, 963, 1724),
            "column_4": (963, 1708, 1197, 1724),
        },
    }

    for field, columns in regions.items():
        for column, region in columns.items():
            physical[field][column] = get_text_in_template_region(
                ocr_results,
                region,
                image_width,
                image_height,
                field_confidence,
                f"{field_prefix}.{field}.{column}"
            )

def extract_findings_and_recommendations(
    ocr_results,
    image_width,
    image_height,
    part_2,
    field_confidence=None,
    field_prefix="part_2.findings_and_recommendations"
):
    findings = part_2["findings_and_recommendations"]

    regions = {
        "other_significant_findings": (230, 1736, 1000, 1762),
        "fitness_certification": {
            "fit_for_enrollment": (206, 1768, 262, 1788),
            "not_fit_for_enrollment": (436, 1770, 490, 1788),
            "pending_reason": (892, 1770, 1209, 1788),
        },
        "impressions": (152, 1788, 566, 1858),
        "recommendations": (875, 1794, 1219, 1860),
    }

    for field, region in regions.items():
        if field == "fitness_certification":
            for certification_field, certification_region in region.items():
                findings["fitness_certification"][certification_field] = (
                    get_text_in_template_region(
                        ocr_results,
                        certification_region,
                        image_width,
                        image_height,
                        field_confidence,
                        f"{field_prefix}.fitness_certification.{certification_field}"
                    )
                )
        else:
            findings[field] = get_text_in_template_region(
                ocr_results,
                region,
                image_width,
                image_height,
                field_confidence,
                f"{field_prefix}.{field}"
            )

def extract_physician_details(
    ocr_results,
    image_width,
    image_height,
    part_2,
    field_confidence=None,
    field_prefix="part_2.physician_details"
):
    physician = part_2["physician_details"]

    regions = {
        "license_number": (597, 1918, 851, 1964),
        "date_of_examination": (929, 1918, 1145, 1962),
    }

    for field, region in regions.items():
        physician[field] = get_text_in_template_region(
            ocr_results,
            region,
            image_width,
            image_height,
            field_confidence,
            f"{field_prefix}.{field}"
        )

# ============================================================
# 11. MAIN STRUCTURED RECORD BUILDER
# ============================================================

def build_structured_record(
    ocr_results,
    image_width,
    image_height,
    image_path
):
    """
    Builds the structured CMDI Health Record.

    Extraction is organized by Health Record section.

    Original OCR detections are preserved separately under
    unmapped_ocr_text.
    """

    structured_record = create_empty_structured_record()

    part_1 = structured_record["part_1"]
    part_2 = structured_record["part_2"]
    field_confidence = {}

    # --------------------------------------------------------
    # Load original image for checkbox detection
    # --------------------------------------------------------

    image = cv2.imread(image_path)

    if image is None:
        raise ValueError(
            f"Unable to load image for structured extraction: {image_path}"
        )

    # --------------------------------------------------------
    # Section 1: Student and Family Information
    # --------------------------------------------------------

    extract_student_and_family_information(
        ocr_results,
        image_width,
        image_height,
        part_1,
        field_confidence,
        "part_1"
    )

    # --------------------------------------------------------
    # Section 2: Medical History
    # --------------------------------------------------------

    extract_medical_history(
        image,
        part_1
    )

    # --------------------------------------------------------
    # Section 3: Family History
    # --------------------------------------------------------

    extract_family_history(
        image,
        part_1
    )

    # --------------------------------------------------------
    # Section 4: Student Experiences
    # --------------------------------------------------------

    extract_student_experiences(
        image,
        ocr_results,
        image_width,
        image_height,
        part_1,
        field_confidence,
        "part_1.student_experiences"
    )

    # --------------------------------------------------------
    # Section 5: Boys' and Girls' Health
    # --------------------------------------------------------

    extract_boys_and_girls_health(
        image,
        ocr_results,
        image_width,
        image_height,
        part_1,
        field_confidence,
        "part_1"
    )

    # --------------------------------------------------------
    # Section 6: Psychosocial History
    # --------------------------------------------------------

    extract_psychosocial_history(
        image,
        ocr_results,
        image_width,
        image_height,
        part_1,
        field_confidence,
        "part_1.psychosocial_history"
    )

    # Section 8: Physical Examination

    extract_physical_examination(
        ocr_results,
        image_width,
        image_height,
        part_2,
        field_confidence,
        "part_2.physical_examination"
    )

    # Section 9: Findings and Recommendations
    extract_findings_and_recommendations(
        ocr_results,
        image_width,
        image_height,
        part_2,
        field_confidence,
        "part_2.findings_and_recommendations"
    )

    # Section 10: Physician Details
    extract_physician_details(
        ocr_results,
        image_width,
        image_height,
        part_2,
        field_confidence,
        "part_2.physician_details"
    )

    # --------------------------------------------------------
    # Preserve all original OCR detections
    # --------------------------------------------------------

    unmapped_ocr_text = [
        {
            "text": item.get("text"),
            "confidence": item.get("confidence"),
            "status": item.get("status"),
            "bounding_box": item.get("bounding_box"),
            "polygon": item.get("polygon")
        }
        for item in ocr_results
        if item.get("text")
    ]

    return {
        "record": structured_record,
        "unmapped_ocr_text": unmapped_ocr_text,
        "field_confidence": field_confidence
    }


import cv2
import json
import os

IMAGE_PATH = "healthrecord-1.png"
OUTPUT_PATH = "health_record_rois.json"

image = cv2.imread(IMAGE_PATH)

if image is None:
    raise FileNotFoundError(IMAGE_PATH)

HEIGHT, WIDTH = image.shape[:2]

# Full-page display settings
SCREEN_WIDTH = 1600
SCREEN_HEIGHT = 850

page_scale = min(
    SCREEN_WIDTH / WIDTH,
    SCREEN_HEIGHT / HEIGHT
)

page = cv2.resize(
    image,
    (round(WIDTH * page_scale), round(HEIGHT * page_scale))
)

mode = "page"
drawing = False
start_point = None
current_point = None

crop = None
crop_origin = (0, 0)
crop_scale = 1.0

# Load previously saved sections
if os.path.exists(OUTPUT_PATH):
    with open(OUTPUT_PATH, "r", encoding="utf-8-sig") as file:
        saved_data = json.load(file)

    sections = saved_data.get("sections", [])

    print(f"Loaded {len(sections)} existing sections.")

else:
    sections = []

current_section = None
rois = []


def page_to_original(point):
    return (
        round(point[0] / page_scale),
        round(point[1] / page_scale)
    )


def crop_to_original(point):
    return (
        round(crop_origin[0] + point[0] / crop_scale),
        round(crop_origin[1] + point[1] / crop_scale)
    )


def mouse_callback(event, x, y, flags, param):
    global drawing, start_point, current_point
    global mode, crop, crop_origin, crop_scale
    global current_section, rois

    if event == cv2.EVENT_LBUTTONDOWN:
        drawing = True
        start_point = (x, y)
        current_point = (x, y)

    elif event == cv2.EVENT_MOUSEMOVE and drawing:
        current_point = (x, y)

    elif event == cv2.EVENT_LBUTTONUP and drawing:
        drawing = False
        current_point = (x, y)

        if mode == "page":
            x1, y1 = page_to_original(start_point)
            x2, y2 = page_to_original(current_point)

            left = max(0, min(x1, x2))
            top = max(0, min(y1, y2))
            right = min(WIDTH, max(x1, x2))
            bottom = min(HEIGHT, max(y1, y2))

            if right - left < 5 or bottom - top < 5:
                return

            crop = image[top:bottom, left:right].copy()
            crop_origin = (left, top)

            crop_scale = min(
                SCREEN_WIDTH / crop.shape[1],
                SCREEN_HEIGHT / crop.shape[0]
            )

            cv2.resizeWindow(
                "Klaro Health Record ROI Mapper",
                round(crop.shape[1] * crop_scale),
                round(crop.shape[0] * crop_scale)
            )

            current_section = {
                "id": max(
                    [section["id"] for section in sections],
                    default=0
                ) + 1,
                "crop_coordinates": [left, top, right, bottom],
                "rois": []
            }

            mode = "crop"

            print("\nSelected section crop:")
            print("Coordinates:", current_section["crop_coordinates"])
            print("Draw field rectangles inside this crop.")

        elif mode == "crop":
            x1, y1 = crop_to_original(start_point)
            x2, y2 = crop_to_original(current_point)

            roi = [
                min(x1, x2),
                min(y1, y2),
                max(x1, x2),
                max(y1, y2)
            ]

            if roi[2] - roi[0] < 2 or roi[3] - roi[1] < 2:
                return

            current_section["rois"].append(roi)

            print(
                f"ROI {len(current_section['rois'])}: {tuple(roi)}"
            )


def draw_page():
    canvas = page.copy()

    for section in sections:
        x1, y1, x2, y2 = section["crop_coordinates"]

        p1 = (round(x1 * page_scale), round(y1 * page_scale))
        p2 = (round(x2 * page_scale), round(y2 * page_scale))

        cv2.rectangle(canvas, p1, p2, (0, 255, 0), 2)

    if drawing and start_point and current_point:
        cv2.rectangle(
            canvas, start_point, current_point, (0, 255, 255), 2
        )

    cv2.putText(
        canvas,
        "FULL PAGE: Drag to select a section | Q: Quit",
        (10, 25),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.6,
        (0, 0, 255),
        2
    )

    cv2.putText(
        canvas,
        "Previously selected sections are shown in green",
        (10, 52),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.5,
        (255, 0, 0),
        1
    )

    return canvas


def draw_crop():
    display_width = round(crop.shape[1] * crop_scale)
    display_height = round(crop.shape[0] * crop_scale)

    canvas = cv2.resize(crop, (display_width, display_height))

    for index, roi in enumerate(current_section["rois"], start=1):
        x1, y1, x2, y2 = roi

        local_x1 = round((x1 - crop_origin[0]) * crop_scale)
        local_y1 = round((y1 - crop_origin[1]) * crop_scale)
        local_x2 = round((x2 - crop_origin[0]) * crop_scale)
        local_y2 = round((y2 - crop_origin[1]) * crop_scale)

        cv2.rectangle(
            canvas,
            (local_x1, local_y1),
            (local_x2, local_y2),
            (0, 255, 0),
            2
        )

        cv2.putText(
            canvas,
            str(index),
            (local_x1, max(20, local_y1 - 5)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.6,
            (0, 255, 0),
            2
        )

    if drawing and start_point and current_point:
        cv2.rectangle(
            canvas, start_point, current_point, (0, 255, 255), 2
        )

    cv2.putText(
        canvas,
        f"CROP: {len(current_section['rois'])} ROIs | "
        "Drag: draw | U: undo | B: back",
        (10, 25),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (0, 0, 255),
        2
    )

    cv2.putText(
        canvas,
        "S: save | Q: quit",
        (10, 52),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (255, 0, 0),
        2
    )

    return canvas


window = "Klaro Health Record ROI Mapper"

cv2.namedWindow(window, cv2.WINDOW_NORMAL)
cv2.resizeWindow(
    window,
    page.shape[1],
    page.shape[0]
)
cv2.setMouseCallback(window, mouse_callback)

print("Klaro ROI Mapper")
print(f"Original image: {WIDTH} x {HEIGHT}")
print("\nFULL PAGE: Drag a rectangle around a section.")
print("CROP: Drag rectangles around individual fields.")
print("B: Return to full page.")
print("U: Undo last field ROI.")
print("S: Save all coordinates.")
print("Q: Quit.")

while True:
    if mode == "page":
        display = draw_page()
    else:
        display = draw_crop()

    cv2.imshow(window, display)

    key = cv2.waitKey(20) & 0xFF

    if key == ord("b") and mode == "crop":
        if current_section["rois"]:
            sections.append(current_section)

        current_section = None
        crop = None
        mode = "page"

        print("\nReturned to full page. Select another section.")

    elif key == ord("u") and mode == "crop":
        if current_section["rois"]:
            removed = current_section["rois"].pop()
            print("Removed ROI:", tuple(removed))

    elif key == ord("s"):
        # Include the current section without duplicating it
        data_sections = sections.copy()

        if current_section is not None and current_section["rois"]:
            existing_ids = [
                section["id"] for section in data_sections
            ]

            if current_section["id"] not in existing_ids:
                data_sections.append(current_section.copy())

        data = {
            "image": IMAGE_PATH,
            "image_width": WIDTH,
            "image_height": HEIGHT,
            "sections": data_sections
        }

        with open(OUTPUT_PATH, "w", encoding="utf-8") as file:
            json.dump(data, file, indent=4)

        print(
            f"\nSaved {len(data_sections)} sections to {OUTPUT_PATH}"
        )

    elif key == ord("q") or key == 27:
        break

cv2.destroyAllWindows()

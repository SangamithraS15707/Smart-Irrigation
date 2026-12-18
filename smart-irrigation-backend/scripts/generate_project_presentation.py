from pathlib import Path

from pptx import Presentation
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.util import Inches, Pt


ROOT = Path(__file__).resolve().parents[2]
OUTPUT = ROOT / "docs" / "SmartFarm_Project_Presentation_Updated.pptx"
WIDTH = 13.333
HEIGHT = 7.5

COLORS = {
    "forest": "183B2D",
    "green": "2E7655",
    "lime": "CBEA8B",
    "paper": "F4F7F1",
    "white": "FFFFFF",
    "ink": "1E3328",
    "muted": "607166",
    "line": "DCE5DD",
    "pale": "E8F0E8",
    "gold": "E7B85C",
    "red": "B96754",
    "blue": "DCEAF0",
}


def color(value: str) -> RGBColor:
    return RGBColor.from_string(COLORS.get(value, value))


def add_shape(
    slide,
    x: float,
    y: float,
    width: float,
    height: float,
    fill: str,
    radius: bool = True,
    line: str | None = None,
):
    kind = MSO_SHAPE.ROUNDED_RECTANGLE if radius else MSO_SHAPE.RECTANGLE
    shape = slide.shapes.add_shape(
        kind,
        Inches(x),
        Inches(y),
        Inches(width),
        Inches(height),
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = color(fill)
    if line:
        shape.line.color.rgb = color(line)
    else:
        shape.line.fill.background()
    return shape


def add_text(
    slide,
    text: str,
    x: float,
    y: float,
    width: float,
    height: float,
    size: float = 16,
    font_color: str = "ink",
    bold: bool = False,
    align=PP_ALIGN.LEFT,
    font_name: str = "Aptos",
):
    box = slide.shapes.add_textbox(
        Inches(x),
        Inches(y),
        Inches(width),
        Inches(height),
    )
    frame = box.text_frame
    frame.clear()
    frame.word_wrap = True
    frame.margin_left = Inches(0)
    frame.margin_right = Inches(0)
    frame.margin_top = Inches(0)
    frame.margin_bottom = Inches(0)
    frame.vertical_anchor = MSO_ANCHOR.MIDDLE
    paragraph = frame.paragraphs[0]
    paragraph.alignment = align
    run = paragraph.add_run()
    run.text = text
    run.font.name = font_name
    run.font.size = Pt(size)
    run.font.bold = bold
    run.font.color.rgb = color(COLORS.get(font_color, font_color))
    return box


def add_bullets(slide, lines: list[str], x: float, y: float, width: float, height: float, size: float = 14):
    box = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(width), Inches(height))
    frame = box.text_frame
    frame.clear()
    frame.word_wrap = True
    frame.margin_left = Inches(0.03)
    frame.margin_right = Inches(0.02)
    frame.margin_top = Inches(0.02)
    frame.margin_bottom = Inches(0.02)
    for index, line in enumerate(lines):
        paragraph = frame.paragraphs[0] if index == 0 else frame.add_paragraph()
        paragraph.text = f"- {line}"
        paragraph.level = 0
        paragraph.space_after = Pt(11)
        paragraph.font.name = "Aptos"
        paragraph.font.size = Pt(size)
        paragraph.font.color.rgb = color(COLORS["ink"])
    return box


def add_footer(slide, page: int, dark: bool = False) -> None:
    tone = "lime" if dark else "muted"
    add_text(slide, "SMART IRRIGATION | PROJECT OVERVIEW", 0.62, 7.12, 6.5, 0.18, 8, tone, True)
    add_text(slide, f"{page:02d}", 12.1, 7.08, 0.55, 0.2, 9, tone, True, PP_ALIGN.RIGHT)


def new_slide(presentation: Presentation, title: str, section: str, page: int):
    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = color(COLORS["paper"])
    add_text(slide, section.upper(), 0.65, 0.38, 4.5, 0.24, 9, "green", True)
    add_text(slide, title, 0.65, 0.75, 12, 0.62, 27, "forest", True)
    add_shape(slide, 0.65, 1.48, 0.72, 0.055, "lime", radius=False)
    add_footer(slide, page)
    return slide


def add_card(slide, x: float, y: float, width: float, height: float, title: str, body: list[str], accent: str = "green"):
    add_shape(slide, x, y, width, height, "white", line="line")
    add_shape(slide, x + 0.22, y + 0.25, 0.09, height - 0.5, accent, radius=False)
    add_text(slide, title, x + 0.48, y + 0.24, width - 0.72, 0.38, 16, "forest", True)
    add_bullets(slide, body, x + 0.49, y + 0.78, width - 0.77, height - 0.98, 12.5)


def build_deck() -> None:
    presentation = Presentation()
    presentation.slide_width = Inches(WIDTH)
    presentation.slide_height = Inches(HEIGHT)
    presentation.core_properties.title = "Smart Irrigation - Predictive Water Management"
    presentation.core_properties.subject = "End-to-end project overview and implementation boundaries"
    presentation.core_properties.author = "Smart Irrigation Project"

    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = color(COLORS["forest"])
    add_shape(slide, 9.18, -0.75, 5.2, 5.2, "green")
    add_shape(slide, 10.05, 0.22, 3.2, 3.2, "lime")
    add_shape(slide, 10.8, 1.0, 1.65, 1.65, "forest")
    add_text(slide, "SMART IRRIGATION PLATFORM", 0.82, 0.82, 5.6, 0.32, 11, "lime", True)
    add_text(slide, "Predictive water\nmanagement", 0.82, 1.55, 8.0, 1.55, 35, "white", True)
    add_text(slide, "Crop optimization through connected field data,\ntransparent recommendations, and farmer-first tools.", 0.84, 3.48, 7.2, 0.85, 17, "white")
    add_shape(slide, 0.84, 5.3, 5.7, 0.54, "green")
    add_text(slide, "PWA  |  FASTAPI  |  POSTGRESQL  |  ML", 1.05, 5.42, 5.35, 0.22, 10, "white", True)
    add_text(slide, "PROJECT PRESENTATION", 0.84, 6.62, 3.0, 0.2, 9, "lime", True)
    add_footer(slide, 1, dark=True)

    slide = new_slide(presentation, "The challenge: decisions need better context", "01 | Why this project", 2)
    add_text(slide, "A field decision is only as useful as the data behind it.", 0.68, 1.82, 11.6, 0.48, 20, "ink", True)
    add_card(slide, 0.68, 2.55, 3.82, 3.38, "Fragmented signals", [
        "Soil readings, weather, crop stage, and applied water live in separate places.",
        "Stale sensors and missing history are hard to spot.",
    ], "gold")
    add_card(slide, 4.75, 2.55, 3.82, 3.38, "Unclear recommendations", [
        "Need classification alone does not explain timing or estimated volume.",
        "Advice must show its assumptions and uncertainty.",
    ], "green")
    add_card(slide, 8.82, 2.55, 3.82, 3.38, "Farmer-first workflow", [
        "A practical system should support field management, records, alerts, and reports.",
        "The farmer remains in control of irrigation decisions.",
    ], "blue")

    slide = new_slide(presentation, "One workflow from field to farmer", "02 | End-to-end flow", 3)
    steps = [
        ("01", "Register", "Farmer creates an account, adds a field, and optionally links a sensor ID."),
        ("02", "Observe", "Authenticated readings and weather forecasts add current context."),
        ("03", "Recommend", "A classifier estimates need; a separate heuristic proposes timing and volume."),
        ("04", "Act & review", "Farmer logs applied water, receives opted-in alerts, and reviews history."),
    ]
    for index, (number, title, body) in enumerate(steps):
        x = 0.68 + index * 3.15
        add_shape(slide, x, 2.45, 2.82, 3.38, "white", line="line")
        add_text(slide, number, x + 0.24, 2.72, 0.7, 0.35, 13, "green", True)
        add_text(slide, title, x + 0.24, 3.32, 2.32, 0.4, 17, "forest", True)
        add_text(slide, body, x + 0.24, 3.88, 2.3, 1.43, 12, "muted")
        if index < 3:
            add_text(slide, ">", x + 2.84, 3.65, 0.28, 0.32, 18, "green", True, PP_ALIGN.CENTER)
    add_text(slide, "No automatic pump control: recommendations are decision support.", 0.7, 6.2, 11.7, 0.35, 12, "red", True)

    slide = new_slide(presentation, "Architecture: simple, connected, replaceable", "03 | Platform", 4)
    add_shape(slide, 0.72, 2.1, 3.25, 3.8, "white", line="line")
    add_text(slide, "FARMER EXPERIENCE", 1.0, 2.42, 2.7, 0.24, 10, "green", True)
    add_text(slide, "Next.js PWA", 1.0, 2.9, 2.7, 0.44, 20, "forest", True)
    add_bullets(slide, ["Fields and sensor readings", "Weather and recommendations", "Voice, language, alerts, reports"], 1.0, 3.62, 2.65, 1.6, 12)
    add_text(slide, "HTTPS + bearer token", 4.2, 3.52, 1.65, 0.42, 10, "green", True, PP_ALIGN.CENTER)
    add_shape(slide, 5.95, 2.1, 3.25, 3.8, "white", line="line")
    add_text(slide, "APPLICATION + DECISIONS", 6.22, 2.42, 2.7, 0.24, 10, "green", True)
    add_text(slide, "FastAPI service", 6.22, 2.9, 2.7, 0.44, 20, "forest", True)
    add_bullets(slide, ["Authentication and APIs", "Forecast-aware ML + rules", "Alerts, translation, reporting"], 6.22, 3.62, 2.65, 1.6, 12)
    add_text(slide, "SQL + HTTPS APIs", 9.42, 3.52, 1.4, 0.42, 10, "green", True, PP_ALIGN.CENTER)
    add_shape(slide, 10.98, 2.1, 1.7, 3.8, "forest")
    add_text(slide, "DATA", 11.24, 2.52, 1.2, 0.24, 10, "lime", True, PP_ALIGN.CENTER)
    add_text(slide, "PostgreSQL", 11.2, 3.02, 1.25, 0.64, 17, "white", True, PP_ALIGN.CENTER)
    add_text(slide, "External: OpenWeatherMap | Sarvam | Gemini", 0.76, 6.25, 11.7, 0.32, 12, "muted", True)

    slide = new_slide(presentation, "Recommendations: model plus transparent rules", "04 | Decision support", 5)
    add_card(slide, 0.72, 2.1, 3.8, 3.55, "Context gathered", [
        "Latest soil moisture and field sensor",
        "Temperature, humidity, next-24-hour rain",
        "Crop, growth stage, area, recent irrigation",
    ], "blue")
    add_card(slide, 4.76, 2.1, 3.8, 3.55, "Need classification", [
        "Random Forest predicts Low, Medium, or High",
        "Unknown crop or stage is rejected",
        "Out-of-range inputs can carry warnings",
    ], "green")
    add_card(slide, 8.8, 2.1, 3.8, 3.55, "Schedule estimate", [
        "Separate rule-based optimizer estimates timing and liters",
        "Recent water and forecast rain reduce the estimate",
        "Farmer verifies before acting",
    ], "gold")
    add_text(slide, "This is prototype decision support, not a calibrated agronomic prescription.", 0.78, 6.12, 11.8, 0.36, 12, "red", True)

    slide = new_slide(presentation, "Alerts and sensor health", "05 | Timely signals", 6)
    add_card(slide, 0.72, 2.12, 5.8, 3.63, "Configured alert triggers", [
        "Moisture threshold and high-confidence high-need prediction",
        "Critical high moisture and reporting-gap recovery",
        "Registered sensors monitored every five minutes",
        "Outage events are deduplicated, resolved after recovery, and shown in history",
    ], "green")
    add_card(slide, 6.82, 2.12, 5.8, 3.63, "Delivery and control", [
        "SMS/email alerts use existing provider integrations and remain subscription-dependent",
        "Per-field thresholds and SMS/email preferences are configurable",
        "SMS/email integrations and message content are intentionally unchanged",
    ], "gold")
    add_text(slide, "Sensor outages are logged in the app; the monitor is process-local, so run one API process.", 0.78, 6.12, 11.9, 0.36, 11, "red", True)

    slide = new_slide(presentation, "A usable field workflow, not just a model", "06 | Farmer experience", 7)
    add_card(slide, 0.72, 2.12, 3.8, 3.63, "Field operations", [
        "Create and edit fields with optional GPS and sensor IDs",
        "Prevent duplicate field names per farmer",
        "Capture readings and applied irrigation history",
    ], "green")
    add_card(slide, 4.76, 2.12, 3.8, 3.63, "Access and language", [
        "Responsive PWA with browser voice input and read-aloud",
        "English, Hindi, and Kannada translation via Sarvam",
        "Voice support depends on browser recognition and available voices",
    ], "blue")
    add_card(slide, 8.8, 2.12, 3.8, 3.63, "Guided assistance", [
        "Per-field assistant receives current context and recent history",
        "Unavailable facts are called out rather than invented",
        "Gemini and translation credentials stay on the backend",
    ], "gold")

    slide = new_slide(presentation, "Water accountability and shareable reports", "07 | Records", 8)
    add_shape(slide, 0.75, 2.15, 5.45, 3.85, "forest")
    add_text(slide, "LOG WATER APPLIED", 1.1, 2.58, 4.6, 0.28, 10, "lime", True)
    add_text(slide, "Liters + timestamp\n+ optional notes", 1.1, 3.15, 4.5, 1.08, 24, "white", True)
    add_text(slide, "Recent irrigation depth informs later schedules.", 1.1, 4.78, 4.5, 0.62, 13, "white")
    add_card(slide, 6.58, 2.15, 5.95, 1.72, "CSV export", ["Sensor observations and irrigation entries in one field report."], "green")
    add_card(slide, 6.58, 4.08, 5.95, 1.72, "Print / save PDF", ["Browser print layout for a portable field summary; no server PDF engine."], "blue")
    add_text(slide, "Manual records only: physical pumps and automatic metering are not connected.", 0.78, 6.28, 11.8, 0.3, 11, "red", True)

    slide = new_slide(presentation, "Model evidence: useful baseline, honest limits", "08 | Evaluation", 9)
    add_shape(slide, 0.75, 2.05, 5.65, 3.9, "white", line="line")
    add_text(slide, "10,000", 1.1, 2.55, 2.6, 0.62, 34, "forest", True)
    add_text(slide, "public labeled rows", 1.12, 3.23, 3.9, 0.3, 13, "muted", True)
    add_shape(slide, 1.1, 3.86, 2.25, 0.98, "pale")
    add_text(slide, "82.40%", 1.27, 4.03, 1.9, 0.34, 20, "green", True)
    add_text(slide, "accuracy", 1.28, 4.47, 1.7, 0.22, 10, "muted", True)
    add_shape(slide, 3.65, 3.86, 2.25, 0.98, "pale")
    add_text(slide, "73.83%", 3.82, 4.03, 1.9, 0.34, 20, "green", True)
    add_text(slide, "macro F1", 3.83, 4.47, 1.7, 0.22, 10, "muted", True)
    add_text(slide, "Random Forest selected by macro F1; Gradient Boosting has higher accuracy (85.30%).", 1.1, 5.2, 4.9, 0.45, 11, "muted")
    add_card(slide, 6.75, 2.05, 5.82, 3.9, "What the scores do not prove", [
        "Dataset may not represent local fields, seasons, or crop distribution",
        "Need labels are not measured water-volume targets",
        "Holdout metrics do not establish yield gains or water savings",
        "Volume and time are heuristics, not learned agronomy",
    ], "red")

    slide = new_slide(presentation, "Deployable foundation; no cloud lock-in", "09 | Delivery", 10)
    add_card(slide, 0.72, 2.12, 3.8, 3.63, "Local stack", [
        "Docker Compose: PostgreSQL, FastAPI, standalone Next.js",
        "Environment templates contain placeholders only",
        "Keep JWT and API secrets outside source control",
    ], "green")
    add_card(slide, 4.76, 2.12, 3.8, 3.63, "Quality pipeline", [
        "GitHub Actions runs lint, frontend build, backend tests",
        "Model training and container image builds are included",
        "No target-specific cloud deployment is configured",
    ], "blue")
    add_card(slide, 8.8, 2.12, 3.8, 3.63, "Operational next steps", [
        "Use managed PostgreSQL, backups, TLS, and secret management",
        "Configure exact production CORS origins",
        "Add device credentials and shared monitor scheduling before scaling",
    ], "gold")

    slide = new_slide(presentation, "What is delivered - and what remains", "10 | Scope and next steps", 11)
    add_card(slide, 0.72, 2.12, 5.8, 3.63, "Implemented", [
        "Farmer accounts, fields, readings, forecast-aware recommendations",
        "Irrigation history, CSV/print reports, alert history and sensor-health events",
        "Voice/language support, Docker setup, CI, technical docs, this deck",
    ], "green")
    add_card(slide, 6.82, 2.12, 5.8, 3.63, "Not included / future validation", [
        "SMS/email provider changes or paid subscriptions",
        "MQTT or per-device identity, pump automation, automatic metering",
        "Cloud-specific CD, multi-replica watchdog coordination",
        "Field trials, calibrated agronomy, load and cross-browser validation",
        "Offline mode is an offline notice, not cached authenticated data",
    ], "gold")
    add_text(slide, "NEXT: validate with farmers and field data before treating recommendations as operational guidance.", 0.78, 6.12, 11.8, 0.36, 11, "forest", True)

    slide = presentation.slides.add_slide(presentation.slide_layouts[6])
    slide.background.fill.solid()
    slide.background.fill.fore_color.rgb = color(COLORS["forest"])
    add_shape(slide, 9.7, 4.55, 4.2, 4.2, "green")
    add_shape(slide, 10.48, 5.28, 2.7, 2.7, "lime")
    add_shape(slide, 11.12, 5.9, 1.45, 1.45, "forest")
    add_text(slide, "Better field decisions,\nwith the farmer in control.", 0.86, 1.72, 9.6, 1.45, 32, "white", True)
    add_text(slide, "SMART IRRIGATION | PREDICTIVE WATER MANAGEMENT", 0.9, 3.55, 8.6, 0.3, 12, "lime", True)
    add_text(slide, "Thank you", 0.9, 5.85, 3.4, 0.5, 20, "white", True)
    add_footer(slide, 12, dark=True)

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    presentation.save(OUTPUT)
    print(f"Created {OUTPUT}")


if __name__ == "__main__":
    build_deck()

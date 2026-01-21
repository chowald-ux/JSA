#!/usr/bin/env python3
"""
Connection: Be an Ant - Leadership Team Offsite Presentation
Creates a 35-slide PowerPoint presentation using python-pptx
"""

from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE
from pptx.oxml.ns import nsmap
from pptx.oxml import parse_xml
import os

# =============================================================================
# DESIGN CONSTANTS
# =============================================================================

# Slide dimensions (16:9 widescreen)
SLIDE_WIDTH = Inches(13.333)
SLIDE_HEIGHT = Inches(7.5)

# Colors
COLOR_BACKGROUND = RGBColor(0x1a, 0x1a, 0x2e)  # Dark navy #1a1a2e
COLOR_WHITE = RGBColor(0xFF, 0xFF, 0xFF)        # White #FFFFFF
COLOR_ACCENT = RGBColor(0xD4, 0xA5, 0x74)       # Gold/orange #D4A574
COLOR_GRAY = RGBColor(0xB0, 0xB0, 0xB0)         # Light gray #B0B0B0
COLOR_DARK_GRAY = RGBColor(0x60, 0x60, 0x60)    # Darker gray for semi-transparent effects

# Font settings
FONT_FAMILY = "Arial"

# Font sizes (in points)
SIZE_HUGE = Pt(96)
SIZE_XLARGE = Pt(72)
SIZE_LARGE = Pt(60)
SIZE_TITLE = Pt(52)
SIZE_SUBTITLE = Pt(48)
SIZE_HEADING = Pt(44)
SIZE_SUBHEADING = Pt(40)
SIZE_BODY_LARGE = Pt(36)
SIZE_BODY = Pt(32)
SIZE_BODY_SMALL = Pt(28)
SIZE_CAPTION = Pt(24)


# =============================================================================
# HELPER FUNCTIONS
# =============================================================================

def set_slide_background(slide, color=COLOR_BACKGROUND):
    """Set the background color of a slide."""
    background = slide.background
    fill = background.fill
    fill.solid()
    fill.fore_color.rgb = color


def add_text_box(slide, left, top, width, height, text, font_size=SIZE_BODY,
                 font_color=COLOR_WHITE, bold=False, italic=False,
                 alignment=PP_ALIGN.LEFT, font_name=FONT_FAMILY,
                 vertical_anchor=MSO_ANCHOR.TOP):
    """Add a text box to the slide with specified formatting."""
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    tf.auto_size = None

    # Set vertical alignment
    tf.anchor = vertical_anchor

    p = tf.paragraphs[0]
    p.text = text
    p.font.size = font_size
    p.font.color.rgb = font_color
    p.font.bold = bold
    p.font.italic = italic
    p.font.name = font_name
    p.alignment = alignment

    return txBox


def add_multiline_text_box(slide, left, top, width, height, lines,
                           default_size=SIZE_BODY, default_color=COLOR_WHITE,
                           alignment=PP_ALIGN.LEFT, line_spacing=1.5):
    """
    Add a text box with multiple lines, each with custom formatting.

    lines: list of dicts with keys: text, size (optional), color (optional),
           bold (optional), italic (optional), space_after (optional in Pt)
    """
    txBox = slide.shapes.add_textbox(left, top, width, height)
    tf = txBox.text_frame
    tf.word_wrap = True
    tf.auto_size = None

    for i, line_info in enumerate(lines):
        if i == 0:
            p = tf.paragraphs[0]
        else:
            p = tf.add_paragraph()

        text = line_info.get('text', '')
        p.text = text
        p.font.size = line_info.get('size', default_size)
        p.font.color.rgb = line_info.get('color', default_color)
        p.font.bold = line_info.get('bold', False)
        p.font.italic = line_info.get('italic', False)
        p.font.name = FONT_FAMILY
        p.alignment = alignment

        # Add space after if specified
        if 'space_after' in line_info:
            p.space_after = line_info['space_after']
        else:
            p.space_after = Pt(12)

    return txBox


def add_placeholder_box(slide, left, top, width, height, label="IMAGE PLACEHOLDER"):
    """Add a placeholder rectangle for images/videos."""
    shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE, left, top, width, height
    )
    shape.fill.solid()
    shape.fill.fore_color.rgb = RGBColor(0x30, 0x30, 0x45)  # Slightly lighter than background
    shape.line.color.rgb = COLOR_ACCENT
    shape.line.width = Pt(2)

    # Add label text
    tf = shape.text_frame
    tf.word_wrap = True
    p = tf.paragraphs[0]
    p.text = label
    p.font.size = SIZE_CAPTION
    p.font.color.rgb = COLOR_GRAY
    p.font.name = FONT_FAMILY
    p.alignment = PP_ALIGN.CENTER
    tf.anchor = MSO_ANCHOR.MIDDLE

    return shape


def add_section_number(slide, number, left=Inches(5.5), top=Inches(2)):
    """Add a large semi-transparent section number."""
    txBox = slide.shapes.add_textbox(left, top, Inches(2.5), Inches(2))
    tf = txBox.text_frame
    p = tf.paragraphs[0]
    p.text = str(number)
    p.font.size = Pt(100)
    p.font.color.rgb = COLOR_ACCENT
    p.font.bold = True
    p.font.name = FONT_FAMILY
    p.alignment = PP_ALIGN.CENTER

    # Note: True transparency would require more complex XML manipulation
    # The accent color provides visual hierarchy

    return txBox


# =============================================================================
# SLIDE CREATION FUNCTIONS
# =============================================================================

def create_slide_1(prs):
    """Opening Question slide."""
    slide_layout = prs.slide_layouts[6]  # Blank layout
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    text = "Does anyone remember the exercise we did\nlast year when I introduced connection?"
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(2.75),
        width=Inches(11.333),
        height=Inches(2),
        text=text,
        font_size=SIZE_HEADING,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Add speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "Pause and let them answer. They should say \"the yarn.\""


def create_slide_2(prs):
    """The Yarn Reminder slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Left side: Image placeholder
    add_placeholder_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(5.5),
        height=Inches(6.5),
        label="IMAGE: Yarn web from offsite\nor interconnected threads/web"
    )

    # Right side: Text
    # Title
    add_text_box(
        slide,
        left=Inches(6.5),
        top=Inches(1),
        width=Inches(6),
        height=Inches(0.8),
        text="The Yarn",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.LEFT
    )

    # Body text
    body_lines = [
        {'text': 'You wrapped it around your fingers.', 'size': SIZE_BODY_SMALL},
        {'text': 'Answered personal questions.', 'size': SIZE_BODY_SMALL},
        {'text': 'Passed it on.', 'size': SIZE_BODY_SMALL, 'space_after': Pt(30)},
        {'text': 'By the end, we had a web connecting', 'size': SIZE_BODY_SMALL},
        {'text': 'everyone in this room.', 'size': SIZE_BODY_SMALL},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(6.5),
        top=Inches(2),
        width=Inches(6),
        height=Inches(4),
        lines=body_lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"That wasn't just an activity. That was a picture of what we're building--a leadership team so connected that when one person moves, everyone feels it.\""


def create_slide_3(prs):
    """The Football Coach slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Full-bleed image placeholder
    add_placeholder_box(
        slide,
        left=Inches(0),
        top=Inches(0),
        width=SLIDE_WIDTH,
        height=Inches(5.5),
        label="IMAGE: Steve Jones / Kimberly Papermakers\nor dramatic football team huddle"
    )

    # Dark gradient area at bottom (simulated with shape)
    gradient_shape = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(0), Inches(4.5),
        SLIDE_WIDTH, Inches(3)
    )
    gradient_shape.fill.solid()
    gradient_shape.fill.fore_color.rgb = COLOR_BACKGROUND
    gradient_shape.line.fill.background()

    # Text overlay at bottom
    lines = [
        {'text': 'Two years ago, a coach stood in this room', 'size': SIZE_BODY_LARGE},
        {'text': 'and showed us what connection looks like.', 'size': SIZE_BODY_LARGE, 'space_after': Pt(24)},
        {'text': 'Who remembers?', 'size': SIZE_BODY_LARGE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(5),
        width=Inches(11),
        height=Inches(2.2),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "Pause for response: \"Steve Jones, Kimberly.\" Then advance to next slide."


def create_slide_4(prs):
    """70 Wins. 5 State Championships slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Main stats - centered
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(2),
        width=Inches(12.333),
        height=Inches(1.2),
        text="70 Consecutive Wins",
        font_size=SIZE_XLARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(3.5),
        width=Inches(12.333),
        height=Inches(1.2),
        text="5 Straight State Championships",
        font_size=SIZE_LARGE,
        font_color=COLOR_ACCENT,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Attribution
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(5.5),
        width=Inches(12.333),
        height=Inches(0.6),
        text="Steve Jones | Kimberly High School | Wisconsin",
        font_size=SIZE_CAPTION,
        font_color=COLOR_GRAY,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"The longest winning streak in the nation at the time. Right here in Wisconsin. And when he stood in this room, he didn't talk about X's and O's. He talked about connection. He talked about knowing his players--really knowing them. Building relationships deep enough that he could push them, challenge them, hold them accountable. That's not a coincidence. That's the formula.\""


def create_slide_5(prs):
    """The Lesson from Jones - Quote slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Large decorative quote mark (opening)
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(1.5),
        width=Inches(2),
        height=Inches(1.5),
        text='\u201c',  # Left double quotation mark
        font_size=Pt(150),
        font_color=COLOR_ACCENT,
        bold=True,
        alignment=PP_ALIGN.LEFT
    )

    # Quote text
    add_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(2.8),
        width=Inches(10),
        height=Inches(2),
        text="You can't do this alone.\nNobody does it by themselves.",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_WHITE,
        italic=True,
        alignment=PP_ALIGN.CENTER
    )

    # Attribution
    add_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(5),
        width=Inches(10),
        height=Inches(0.6),
        text="-- Steve Jones",
        font_size=SIZE_CAPTION,
        font_color=COLOR_GRAY,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Connection was at the center of everything he built. He knew his players. He invested in them. And because of that, he could demand more from them than anyone else could. That's connection. That's what we're building here.\""


def create_slide_6(prs):
    """Two Years Later slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': 'The yarn.', 'size': SIZE_BODY_LARGE, 'color': COLOR_GRAY},
        {'text': 'The coach.', 'size': SIZE_BODY_LARGE, 'color': COLOR_GRAY, 'space_after': Pt(40)},
        {'text': 'Today we go deeper.', 'size': SIZE_SUBTITLE, 'color': COLOR_WHITE, 'bold': True},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2.5),
        width=Inches(11.333),
        height=Inches(3),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"So we've introduced connection. We've seen what it looks like at the highest level. Today I want us to go deeper--and I'm going to use a different metaphor.\""


def create_slide_7(prs):
    """The Question slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    add_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(2.5),
        width=Inches(11.833),
        height=Inches(2.5),
        text="What's the most successful\norganization on Earth?",
        font_size=SIZE_TITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Not the most profitable--the most successful at surviving, adapting, and thriving over time.\" Pause for guesses before advancing."


def create_slide_8(prs):
    """The Answer - Ant Colony slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Full-bleed image placeholder
    add_placeholder_box(
        slide,
        left=Inches(0),
        top=Inches(0),
        width=SLIDE_WIDTH,
        height=SLIDE_HEIGHT,
        label="IMAGE: Ant colony macro photography\nor army ants bridge"
    )

    # Dark overlay simulation
    overlay = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(0), Inches(0),
        SLIDE_WIDTH, SLIDE_HEIGHT
    )
    overlay.fill.solid()
    overlay.fill.fore_color.rgb = RGBColor(0x1a, 0x1a, 0x2e)
    overlay.line.fill.background()
    # Note: 40-50% opacity would require XML manipulation

    # Large centered text
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(2.75),
        width=Inches(12.333),
        height=Inches(2),
        text="THE ANT COLONY",
        font_size=SIZE_XLARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Ants have been around for 100 million years. A single colony can have millions of members working in perfect coordination. No org chart. No email. No Slack.\""


def create_slide_9(prs):
    """VIDEO - Ants Building a Bridge slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Video placeholder - full slide
    add_placeholder_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(12.333),
        height=Inches(5.5),
        label="VIDEO: Army Ants Building a Living Bridge\nSearch: \"ants bridge wasp nest Pubity\"\nDuration: ~60 seconds"
    )

    # Label text
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(6.2),
        width=Inches(12.333),
        height=Inches(0.8),
        text="VIDEO: Army Ants Building a Living Bridge",
        font_size=SIZE_BODY,
        font_color=COLOR_GRAY,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "(After video) \"No single ant decided to build that bridge. No leader gave the order. They each sensed what was needed and became part of the solution. Every ant in that bridge gave up their own mobility so others could move. They became infrastructure for each other. That's connection.\""


def create_slide_10(prs):
    """How Ants Work slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Left side: Image placeholder
    add_placeholder_box(
        slide,
        left=Inches(0.5),
        top=Inches(1),
        width=Inches(5),
        height=Inches(5.5),
        label="IMAGE: Ants following pheromone trail\nor dots connected by lines"
    )

    # Right side: Text
    add_text_box(
        slide,
        left=Inches(6),
        top=Inches(1.5),
        width=Inches(6.5),
        height=Inches(1),
        text="Every ant leaves a trail",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.LEFT
    )

    # Bullet points
    bullets = [
        {'text': '•  Information flows immediately', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
        {'text': '•  They show up without being asked', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
        {'text': '•  Tuned into what the colony needs', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(6),
        top=Inches(2.8),
        width=Inches(6.5),
        height=Inches(3),
        lines=bullets,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"When they find food, they don't hoard it--they mark the path so others can follow. When there's danger, they communicate it immediately. They're constantly tuned into what the colony needs. We're 850 people across three states. We can't all be in the same room. But we can all be leaving trails for each other.\""


def create_slide_11(prs):
    """Connection is How We Lead slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': "Connection isn't just about being friendly.", 'size': SIZE_BODY_LARGE, 'color': COLOR_GRAY},
        {'text': '', 'size': Pt(20)},  # Spacer
        {'text': 'Connection is how we lead.', 'size': SIZE_SUBTITLE, 'color': COLOR_WHITE, 'bold': True},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2.5),
        width=Inches(11.333),
        height=Inches(2.5),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "No additional notes--let the slide land, then advance."


def create_slide_12(prs):
    """The Best Leader You've Had slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': "Think about the best leader you've ever had.", 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': 'Someone who pushed you.', 'size': SIZE_BODY, 'color': COLOR_GRAY},
        {'text': 'Challenged you.', 'size': SIZE_BODY, 'color': COLOR_GRAY},
        {'text': 'Held you to a high standard.', 'size': SIZE_BODY, 'color': COLOR_GRAY, 'space_after': Pt(30)},
        {'text': "I'll bet that person knew you.", 'size': SIZE_SUBHEADING, 'color': COLOR_WHITE, 'bold': True},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(1.5),
        width=Inches(10),
        height=Inches(5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"They had a relationship with you. They'd invested in you. That's why you could hear it from them.\""


def create_slide_13(prs):
    """The Equation - Without Connection slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(1.2),
        width=Inches(10),
        height=Inches(0.8),
        text="Without connection:",
        font_size=SIZE_BODY,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    lines = [
        {'text': 'Accountability feels like criticism', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '', 'size': Pt(16)},
        {'text': 'Feedback feels like attack', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '', 'size': Pt(16)},
        {'text': 'High standards feel like unreasonable demands', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(2.2),
        width=Inches(10),
        height=Inches(4.5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "None--advance to next slide to show the contrast."


def create_slide_14(prs):
    """The Equation - With Connection slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(1.2),
        width=Inches(10),
        height=Inches(0.8),
        text="With connection:",
        font_size=SIZE_BODY,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    lines = [
        {'text': 'You can have the hard conversation', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '', 'size': Pt(16)},
        {'text': 'You can push because they trust you', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '', 'size': Pt(16)},
        {'text': 'The relationship can hold it', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(2.2),
        width=Inches(10),
        height=Inches(4.5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"That's why connection comes first. It's the foundation that everything else is built on.\""


def create_slide_15(prs):
    """Connection + Accountability slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Left column header
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(1.5),
        width=Inches(5),
        height=Inches(1.2),
        text="Connection\nwithout Accountability",
        font_size=SIZE_BODY,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER
    )

    # Left arrow
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(2.9),
        width=Inches(5),
        height=Inches(0.6),
        text="↓",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.CENTER
    )

    # Left result
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(3.5),
        width=Inches(5),
        height=Inches(0.8),
        text="Friendship",
        font_size=SIZE_BODY_LARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Right column header
    add_text_box(
        slide,
        left=Inches(7),
        top=Inches(1.5),
        width=Inches(5),
        height=Inches(1.2),
        text="Accountability\nwithout Connection",
        font_size=SIZE_BODY,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER
    )

    # Right arrow
    add_text_box(
        slide,
        left=Inches(7),
        top=Inches(2.9),
        width=Inches(5),
        height=Inches(0.6),
        text="↓",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.CENTER
    )

    # Right result
    add_text_box(
        slide,
        left=Inches(7),
        top=Inches(3.5),
        width=Inches(5),
        height=Inches(0.8),
        text="Management",
        font_size=SIZE_BODY_LARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Bottom centered text
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(5.2),
        width=Inches(11.333),
        height=Inches(1),
        text="We need both.",
        font_size=SIZE_HEADING,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Your job is to build relationships deep enough that you can hold people to a standard--and then actually hold them to it.\""


def create_slide_16(prs):
    """Our Competitive Advantage slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    add_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(2.5),
        width=Inches(11.833),
        height=Inches(2.5),
        text="Connection is our\ncompetitive advantage.",
        font_size=Pt(56),
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"This is how we walk into an acquired company and make them feel like family. It's how we integrated Temperature Control. It's how we'll integrate the next one. Companies don't join Tweet Garot because we have the best spreadsheets. They join because they feel something different about how we operate.\""


def create_slide_17(prs):
    """Section Header - With Each Other slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Large section number
    add_section_number(slide, "1", left=Inches(5.4), top=Inches(1.5))

    # Section title
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(3.5),
        width=Inches(12.333),
        height=Inches(1),
        text="WITH EACH OTHER",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Subtitle
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(4.6),
        width=Inches(12.333),
        height=Inches(0.6),
        text="The Leadership Team",
        font_size=SIZE_BODY_SMALL,
        font_color=COLOR_GRAY,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Let's start here in this room.\""


def create_slide_18(prs):
    """The Real Question slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Main question
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(0.8),
        width=Inches(11.333),
        height=Inches(0.8),
        text="How connected are we--really?",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.LEFT
    )

    # Clarification
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(1.7),
        width=Inches(11.333),
        height=Inches(0.6),
        text="Not friendly. Connected.",
        font_size=SIZE_BODY,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    # Sub-questions as bullets
    bullets = [
        {'text': '•  Do you know what\'s keeping the person', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
        {'text': '    across the table up at night?', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE, 'space_after': Pt(20)},
        {'text': '•  Do you know where they need help?', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE, 'space_after': Pt(20)},
        {'text': '•  Can you pick up the phone and say,', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
        {'text': '    "I think you\'re making a mistake"?', 'size': SIZE_BODY_SMALL, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2.6),
        width=Inches(11),
        height=Inches(4),
        lines=bullets,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Connection in this room is what enables us to hold each other accountable. If we don't have it, we become a group of people protecting our own silos instead of a leadership team pushing each other to be better.\""


def create_slide_19(prs):
    """Table Discussion #1 slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(12.333),
        height=Inches(0.6),
        text="TABLE DISCUSSION | 7 minutes",
        font_size=SIZE_CAPTION,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    # Discussion question
    add_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(2),
        width=Inches(11.833),
        height=Inches(4),
        text="\"What's the biggest thing on your plate\nright now--personal or professional--\nthat others at this table probably\ndon't know about?\"",
        font_size=SIZE_HEADING,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"This is trail-leaving in real time. Go.\""


def create_slide_20(prs):
    """Section Header - With Your Teams slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Large section number
    add_section_number(slide, "2", left=Inches(5.4), top=Inches(2))

    # Section title
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(4),
        width=Inches(12.333),
        height=Inches(1),
        text="WITH YOUR TEAMS",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Now let's talk about the teams you lead.\""


def create_slide_21(prs):
    """The Queen Doesn't Manage slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Optional image placeholder on left
    add_placeholder_box(
        slide,
        left=Inches(0.5),
        top=Inches(1.5),
        width=Inches(4),
        height=Inches(4.5),
        label="IMAGE: Ant queen illustration\n(optional)"
    )

    # Text on right
    lines = [
        {'text': "The queen doesn't give orders.", 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': "She doesn't approve decisions.", 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': 'She sets the conditions for', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'the colony to thrive--', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'and trusts the system.', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'italic': True},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(5),
        top=Inches(2),
        width=Inches(7.5),
        height=Inches(4),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Your job isn't to be the smartest person on your team. Your job is to create conditions where your people can connect, communicate, and execute without waiting for you. But here's the harder question...\""


def create_slide_22(prs):
    """The Harder Question slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': 'Do your people know you well enough', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': 'to hear hard feedback from you?', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE, 'space_after': Pt(40)},
        {'text': 'Have you built enough relationship that', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': 'when you push them, they lean in', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': 'instead of getting defensive?', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2),
        width=Inches(11.333),
        height=Inches(4),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "Let this sit for a moment before advancing."


def create_slide_23(prs):
    """The Conversation You Haven't Had slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': 'Some of you have team members', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'who are struggling.', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(24)},
        {'text': 'You know who they are.', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(24)},
        {'text': "You've been meaning to have", 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'a conversation.', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': "Why haven't you?", 'size': SIZE_HEADING, 'color': COLOR_ACCENT, 'bold': True},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1.5),
        top=Inches(1.5),
        width=Inches(10),
        height=Inches(5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Maybe the relationship isn't strong enough to hold it. Or maybe you have the relationship but you're not using it to lead.\""


def create_slide_24(prs):
    """Table Discussion #2 slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(12.333),
        height=Inches(0.6),
        text="TABLE DISCUSSION | 7 minutes",
        font_size=SIZE_CAPTION,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    # Discussion questions
    lines = [
        {'text': '1. "When was the last time you had a real', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '    conversation with someone on your team--', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '    not about work, just as a person?"', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': '2. "How would your team describe their', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': '    connection to you? To each other?"', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(1.8),
        width=Inches(11.5),
        height=Inches(5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "None--let them discuss."


def create_slide_25(prs):
    """Section Header - With Customers slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Large section number
    add_section_number(slide, "3", left=Inches(5.4), top=Inches(2))

    # Section title
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(4),
        width=Inches(12.333),
        height=Inches(1),
        text="WITH CUSTOMERS",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Same principle applies to customers.\""


def create_slide_26(prs):
    """Relentless slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(2.75),
        width=Inches(12.333),
        height=Inches(2),
        text="RELENTLESS",
        font_size=SIZE_HUGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Subtle accent underline
    line = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(4.5), Inches(4.8),
        Inches(4.333), Pt(4)
    )
    line.fill.solid()
    line.fill.fore_color.rgb = COLOR_ACCENT
    line.line.fill.background()

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Ants are relentless about serving the colony's needs. They don't get distracted. They don't take shortcuts. They don't decide some work is beneath them. Our colony includes our customers.\""


def create_slide_27(prs):
    """Vendor or Partner slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Left column header
    add_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(1),
        width=Inches(5.5),
        height=Inches(0.8),
        text="Vendor",
        font_size=SIZE_BODY_LARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Left column items
    left_items = [
        {'text': 'They manage us', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': 'We respond to problems', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': 'Transactional', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(2),
        width=Inches(5.5),
        height=Inches(2.5),
        lines=left_items,
        alignment=PP_ALIGN.CENTER
    )

    # Right column header
    add_text_box(
        slide,
        left=Inches(7),
        top=Inches(1),
        width=Inches(5.5),
        height=Inches(0.8),
        text="Partner",
        font_size=SIZE_BODY_LARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Right column items
    right_items = [
        {'text': 'We know their business', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': 'We tell them hard truths', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': 'Relational', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(7),
        top=Inches(2),
        width=Inches(5.5),
        height=Inches(2.5),
        lines=right_items,
        alignment=PP_ALIGN.CENTER
    )

    # Bottom question
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(5.2),
        width=Inches(12.333),
        height=Inches(1),
        text="Which are we?",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_ACCENT,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Can we have the hard conversation with a customer when a project is going sideways--or do we avoid it because the relationship isn't strong enough?\""


def create_slide_28(prs):
    """Table Discussion #3 slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(12.333),
        height=Inches(0.6),
        text="TABLE DISCUSSION | 6 minutes",
        font_size=SIZE_CAPTION,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    # Discussion questions
    lines = [
        {'text': '1. "When\'s the last time you personally', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': '    connected with a customer--not to solve', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': '    a problem, just to connect?', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': '    What did you learn?"', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': '2. "Where are the gaps in our customer', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': '    connections? Where are we reactive', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': '    instead of proactive?"', 'size': SIZE_BODY, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(1.6),
        width=Inches(11.5),
        height=Inches(5),
        lines=lines,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "None--let them discuss."


def create_slide_29(prs):
    """Section Header - Within Community slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Large section number
    add_section_number(slide, "4", left=Inches(5.4), top=Inches(2))

    # Section title
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(4),
        width=Inches(12.333),
        height=Inches(1),
        text="WITHIN THE COMMUNITY",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Finally, our communities.\""


def create_slide_30(prs):
    """Shaping the Ecosystem slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': "Ant colonies don't just exist", 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'in their environment.', 'size': SIZE_BODY, 'color': COLOR_WHITE, 'space_after': Pt(24)},
        {'text': 'They shape it.', 'size': SIZE_HEADING, 'color': COLOR_ACCENT, 'bold': True, 'space_after': Pt(24)},
        {'text': 'They aerate soil. Spread seeds.', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'Create ecosystems that benefit', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'far beyond their own colony.', 'size': SIZE_BODY, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2),
        width=Inches(11.333),
        height=Inches(4.5),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"Tweet Garot has been in these communities for 125 years. We're not just doing business--we're part of the fabric.\""


def create_slide_31(prs):
    """125 Years slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Full-bleed image placeholder
    add_placeholder_box(
        slide,
        left=Inches(0),
        top=Inches(0),
        width=SLIDE_WIDTH,
        height=SLIDE_HEIGHT,
        label="IMAGE: Tweet Garot historical photo\nor community/facility image"
    )

    # Dark gradient overlay simulation
    overlay = slide.shapes.add_shape(
        MSO_SHAPE.RECTANGLE,
        Inches(0), Inches(3.5),
        SLIDE_WIDTH, Inches(4)
    )
    overlay.fill.solid()
    overlay.fill.fore_color.rgb = COLOR_BACKGROUND
    overlay.line.fill.background()

    # Text overlay
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(4),
        width=Inches(11.333),
        height=Inches(1.2),
        text="125 Years",
        font_size=SIZE_XLARGE,
        font_color=COLOR_WHITE,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(5.4),
        width=Inches(11.333),
        height=Inches(1),
        text="We're not just doing business here.\nWe're part of the fabric.",
        font_size=SIZE_BODY,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"What trails are we leaving? What relationships are we building--not transactions, relationships? The kind where people know who we are and what we stand for.\""


def create_slide_32(prs):
    """The Legacy Question slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    lines = [
        {'text': 'What trails are we leaving?', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': 'What relationships are we building?', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': 'What do we want our legacy to be', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
        {'text': 'beyond the work we do?', 'size': SIZE_BODY_LARGE, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(2),
        width=Inches(11.333),
        height=Inches(4),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "None--let the questions land, then transition to discussion."


def create_slide_33(prs):
    """Table Discussion #4 slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Header
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.5),
        width=Inches(12.333),
        height=Inches(0.6),
        text="TABLE DISCUSSION | 5 minutes",
        font_size=SIZE_CAPTION,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.LEFT
    )

    # Discussion question
    add_text_box(
        slide,
        left=Inches(0.75),
        top=Inches(2),
        width=Inches(11.833),
        height=Inches(4),
        text="\"Beyond the buildings we've built,\nwhat has Tweet Garot contributed\nto our communities?\n\nWhat's missing?\"",
        font_size=SIZE_SUBHEADING,
        font_color=COLOR_WHITE,
        alignment=PP_ALIGN.CENTER,
        vertical_anchor=MSO_ANCHOR.MIDDLE
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "None--let them discuss."


def create_slide_34(prs):
    """Connection Summary - BE AN ANT slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Main headline
    add_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(0.8),
        width=Inches(12.333),
        height=Inches(1.2),
        text="BE AN ANT",
        font_size=SIZE_LARGE,
        font_color=COLOR_ACCENT,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Subhead
    lines = [
        {'text': 'Leave trails. Build relationships.', 'size': SIZE_BODY, 'color': COLOR_WHITE},
        {'text': 'Use those relationships to lead.', 'size': SIZE_BODY, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(0.5),
        top=Inches(2.2),
        width=Inches(12.333),
        height=Inches(1.2),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Bullet points
    bullets = [
        {'text': '•  With each other', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': '•  With your teams', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': '•  With customers', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
        {'text': '•  Within the community', 'size': SIZE_BODY_SMALL, 'color': COLOR_GRAY},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(4),
        top=Inches(3.8),
        width=Inches(5.333),
        height=Inches(2.8),
        lines=bullets,
        alignment=PP_ALIGN.LEFT
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "\"This is connection. This is the foundation. Now let's talk about what we build on it.\""


def create_slide_35(prs):
    """Transition to Accountability slide."""
    slide_layout = prs.slide_layouts[6]
    slide = prs.slides.add_slide(slide_layout)
    set_slide_background(slide)

    # Main text
    lines = [
        {'text': 'Connection is the foundation.', 'size': SIZE_SUBHEADING, 'color': COLOR_WHITE, 'space_after': Pt(30)},
        {'text': "Now let's talk about what", 'size': SIZE_SUBHEADING, 'color': COLOR_WHITE},
        {'text': 'we build on it.', 'size': SIZE_SUBHEADING, 'color': COLOR_WHITE},
    ]
    add_multiline_text_box(
        slide,
        left=Inches(1),
        top=Inches(1.8),
        width=Inches(11.333),
        height=Inches(2.5),
        lines=lines,
        alignment=PP_ALIGN.CENTER
    )

    # Arrow and next section
    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(4.8),
        width=Inches(11.333),
        height=Inches(0.6),
        text="→",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_ACCENT,
        alignment=PP_ALIGN.CENTER
    )

    add_text_box(
        slide,
        left=Inches(1),
        top=Inches(5.5),
        width=Inches(11.333),
        height=Inches(1),
        text="ACCOUNTABILITY",
        font_size=SIZE_SUBTITLE,
        font_color=COLOR_ACCENT,
        bold=True,
        alignment=PP_ALIGN.CENTER
    )

    # Speaker notes
    notes_slide = slide.notes_slide
    notes_slide.notes_text_frame.text = "Transition to break or next section."


# =============================================================================
# MAIN FUNCTION
# =============================================================================

def create_presentation():
    """Create the full presentation."""
    # Create presentation with 16:9 aspect ratio
    prs = Presentation()
    prs.slide_width = SLIDE_WIDTH
    prs.slide_height = SLIDE_HEIGHT

    print("Creating presentation: Connection - Be an Ant")
    print("=" * 50)

    # Create all slides
    slide_creators = [
        ("Slide 1: Opening Question", create_slide_1),
        ("Slide 2: The Yarn Reminder", create_slide_2),
        ("Slide 3: The Football Coach", create_slide_3),
        ("Slide 4: 70 Wins", create_slide_4),
        ("Slide 5: The Lesson from Jones", create_slide_5),
        ("Slide 6: Two Years Later", create_slide_6),
        ("Slide 7: The Question", create_slide_7),
        ("Slide 8: The Answer - Ant Colony", create_slide_8),
        ("Slide 9: VIDEO - Ants Bridge", create_slide_9),
        ("Slide 10: How Ants Work", create_slide_10),
        ("Slide 11: Connection is How We Lead", create_slide_11),
        ("Slide 12: Best Leader You've Had", create_slide_12),
        ("Slide 13: Without Connection", create_slide_13),
        ("Slide 14: With Connection", create_slide_14),
        ("Slide 15: Connection + Accountability", create_slide_15),
        ("Slide 16: Competitive Advantage", create_slide_16),
        ("Slide 17: Section - With Each Other", create_slide_17),
        ("Slide 18: The Real Question", create_slide_18),
        ("Slide 19: Table Discussion #1", create_slide_19),
        ("Slide 20: Section - With Your Teams", create_slide_20),
        ("Slide 21: The Queen Doesn't Manage", create_slide_21),
        ("Slide 22: The Harder Question", create_slide_22),
        ("Slide 23: Conversation You Haven't Had", create_slide_23),
        ("Slide 24: Table Discussion #2", create_slide_24),
        ("Slide 25: Section - With Customers", create_slide_25),
        ("Slide 26: Relentless", create_slide_26),
        ("Slide 27: Vendor or Partner", create_slide_27),
        ("Slide 28: Table Discussion #3", create_slide_28),
        ("Slide 29: Section - Within Community", create_slide_29),
        ("Slide 30: Shaping the Ecosystem", create_slide_30),
        ("Slide 31: 125 Years", create_slide_31),
        ("Slide 32: The Legacy Question", create_slide_32),
        ("Slide 33: Table Discussion #4", create_slide_33),
        ("Slide 34: Connection Summary - BE AN ANT", create_slide_34),
        ("Slide 35: Transition to Accountability", create_slide_35),
    ]

    for name, creator in slide_creators:
        print(f"Creating {name}...")
        creator(prs)

    # Save the presentation
    output_path = "Connection_Be_An_Ant.pptx"
    prs.save(output_path)
    print("=" * 50)
    print(f"Presentation saved: {output_path}")
    print(f"Total slides: {len(prs.slides)}")

    return output_path


if __name__ == "__main__":
    create_presentation()

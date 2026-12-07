"""Builds the Third Eye logo set as flat, outlined SVG files.

Run: python -I build_logo.py <font.ttf> <out_dir>
The wordmark is converted to vector outlines (no live fonts), so every file renders
identically anywhere.
"""
import sys
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

FONT_PATH = Path(sys.argv[1])
OUT = Path(sys.argv[2])
OUT.mkdir(parents=True, exist_ok=True)

NAVY, SLATE, WHITE = "#0F172A", "#334155", "#F8FAFC"
AMBER, EMERALD = "#D4A017", "#15803D"

LIGHT = dict(arm=NAVY, plate=SLATE, house=NAVY, bezel=SLATE, sky=WHITE, bld=SLATE,
             road=NAVY, dash=WHITE, pin=AMBER, pindot=NAVY, led=EMERALD, glint=WHITE,
             word=NAVY, mark=SLATE, mark_op="1")
DARK = dict(arm=WHITE, plate=WHITE, house=WHITE, bezel=SLATE, sky=NAVY, bld=SLATE,
            road=WHITE, dash=NAVY, pin=AMBER, pindot=NAVY, led=EMERALD, glint=WHITE,
            word=WHITE, mark=WHITE, mark_op=".55")

# ---------------------------------------------------------------- typography
def load(weight):
    return instancer.instantiateVariableFont(TTFont(FONT_PATH), {"wght": weight}, inplace=False)


def ntos(v):
    return ("%.2f" % v).rstrip("0").rstrip(".")


def text_path(font, text, size, tracking=0.0):
    gs, cmap = font.getGlyphSet(), font.getBestCmap()
    s = size / font["head"].unitsPerEm
    x, parts = 0.0, []
    for ch in text:
        g = gs[cmap[ord(ch)]]
        pen = SVGPathPen(gs, ntos=ntos)
        g.draw(TransformPen(pen, (s, 0, 0, -s, x, 0)))
        if pen.getCommands():
            parts.append(pen.getCommands())
        x += g.width * s + tracking * size
    return " ".join(parts), x - tracking * size


BOLD, MEDIUM = load(700), load(500)

# ---------------------------------------------------------------------- icon
CX, CY = 66, 68  # lens centre; icon artwork lives in a 120 x 120 box (bbox ~ 7..110 x 7..112)


def pin_path(cx, cy, r, tip):
    k, j = 0.92, 0.38
    return (f"M{ntos(cx)} {ntos(tip)} L{ntos(cx - r * k)} {ntos(cy + r * j)} "
            f"A{ntos(r)} {ntos(r)} 0 1 1 {ntos(cx + r * k)} {ntos(cy + r * j)} Z")


def half(y):  # half width of the road centre dash at depth y (perspective)
    return 0.5 + 0.05 * (y - 61)


DASHES = [(65, 68), (73, 78), (83, 90), (96, 104)]
ROAD = "63.5,61 68.5,61 96,104 36,104"
BUILDINGS = [(40, 50, 8, 11), (49, 44, 7, 17), (77, 47, 7, 14), (85, 53, 8, 8)]


def dash_polys():
    out = []
    for y1, y2 in DASHES:
        h1, h2 = half(y1), half(y2)
        out.append(f"{ntos(66 - h1)},{y1} {ntos(66 + h1)},{y1} {ntos(66 + h2)},{y2} {ntos(66 - h2)},{y2}")
    return out


RC = (74, 72)   # lens centre in the final 120 x 120 icon space
K = 0.917       # design-space ring (r=44, centre 66,68) is scaled to r~40.3 around RC
TILT = 35       # camera body points up and to the left


def ring_wrap(inner, mask=None):
    m = f' mask="url(#{mask})"' if mask else ""
    return (f'<g transform="translate({RC[0]} {RC[1]}) scale({K}) translate(-66 -68)">'
            f'<g{m}>{inner}</g></g>')


def camera_body(body, plate):
    x, y = RC
    return (f'<g transform="rotate({TILT} {x} {y})">'
            f'<rect x="{x - 60}" y="{y - 14}" width="60" height="28" rx="6" fill="{body}"/>'
            f'<rect x="{x - 67}" y="{y - 22}" width="7" height="44" rx="2.5" fill="{plate}"/></g>')


def icon_color(u, P, simple=False):
    """Full-colour icon. simple=True drops the skyline, dashes, LED and glint for tiny sizes."""
    pr = 6.8 if simple else 5.6
    px, py = (72, 79) if simple else (73, 79)
    g = [f'<clipPath id="{u}-w"><circle cx="{CX}" cy="{CY}" r="30"/></clipPath>',
         camera_body(P["arm"], P["plate"])]
    r = [f'<circle cx="{CX}" cy="{CY}" r="44" fill="{P["house"]}"/>',
         f'<circle cx="{CX}" cy="{CY}" r="36" fill="{P["bezel"]}"/>',
         f'<circle cx="{CX}" cy="{CY}" r="30" fill="{P["sky"]}"/>',
         f'<g clip-path="url(#{u}-w)">']
    if not simple:
        r += [f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{P["bld"]}"/>' for x, y, w, h in BUILDINGS]
    r.append(f'<polygon points="{ROAD}" fill="{P["road"]}"/>')
    if not simple:
        r += [f'<polygon points="{d}" fill="{P["dash"]}"/>' for d in dash_polys()]
    r.append("</g>")
    r.append(f'<path d="{pin_path(px, py, pr, py + pr * 1.9)}" fill="{P["pin"]}"/>')
    r.append(f'<circle cx="{px}" cy="{py}" r="{ntos(pr * 0.4)}" fill="{P["pindot"]}"/>')
    if not simple:
        r.append(f'<path d="M37.42 51.5 A33 33 0 0 1 52.05 38.09" fill="none" stroke="{P["glint"]}" '
                 f'stroke-width="2" stroke-linecap="round"/>')
        r.append(f'<circle cx="94.3" cy="39.7" r="2.6" fill="{P["led"]}"/>')
    return "\n".join(g) + "\n" + ring_wrap("\n".join(r))


def icon_mono(u, color):
    """One-colour icon. Knockouts are real holes (mask), so it works on any background."""
    ring = ("M22 68 a44 44 0 1 0 88 0 a44 44 0 1 0 -88 0 Z "
            "M28 68 a38 38 0 1 0 76 0 a38 38 0 1 0 -76 0 Z")
    pr, px, py = 5.6, 73, 79
    holes = ['<circle cx="94.3" cy="39.7" r="2.4" fill="#000"/>']
    holes += [f'<polygon points="{d}" fill="#000"/>' for d in dash_polys()]
    holes.append(f'<circle cx="{px}" cy="{py}" r="{ntos(pr * 0.4)}" fill="#000"/>')
    outer = round(44 * K, 2)
    defs = [f'<clipPath id="{u}-w"><circle cx="{CX}" cy="{CY}" r="33"/></clipPath>',
            f'<mask id="{u}-m" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">'
            f'<rect width="120" height="120" fill="#fff"/>{"".join(holes)}</mask>',
            f'<mask id="{u}-b" maskUnits="userSpaceOnUse" x="0" y="0" width="120" height="120">'
            f'<rect width="120" height="120" fill="#fff"/>'
            f'<circle cx="{RC[0]}" cy="{RC[1]}" r="{outer}" fill="#000"/></mask>']
    r = [f'<g fill="{color}">', f'<path d="{ring}" fill-rule="evenodd"/>',
         f'<g clip-path="url(#{u}-w)">']
    r += [f'<rect x="{x}" y="{y}" width="{w}" height="{h}"/>' for x, y, w, h in BUILDINGS]
    r.append(f'<polygon points="{ROAD}"/></g>')
    r.append(f'<path d="{pin_path(px, py, pr, py + pr * 1.9)}"/></g>')
    return ("\n".join(defs) + f'\n<g mask="url(#{u}-b)">{camera_body(color, color)}</g>\n' + ring_wrap("\n".join(r), mask=f"{u}-m"))


# ------------------------------------------------------------------- lockups
def svg(w, h, title, body, bg=None):
    rect = f'<rect width="{w}" height="{h}" fill="{bg}"/>' if bg else ""
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" '
            f'role="img" aria-label="{title}">\n<title>{title}</title>\n{rect}\n{body}\n</svg>\n')


W_LOCK, H_LOCK = 440, 324


def lockup(icon_markup, word_color, mark_color, mark_op):
    s = 1.7
    tx, ty = 220 - 60 * s, 24 - 16 * s
    wd, ww = text_path(BOLD, "Third Eye", 58, tracking=-0.012)
    md, mw = text_path(MEDIUM, "medvill", 14, tracking=0.34)
    return (f'<g transform="translate({ntos(tx)} {ntos(ty)}) scale({s})">\n{icon_markup}\n</g>\n'
            f'<path transform="translate({ntos(220 - ww / 2)} 258)" d="{wd}" fill="{word_color}"/>\n'
            f'<path transform="translate({ntos(220 - mw / 2)} 298)" d="{md}" fill="{mark_color}" opacity="{mark_op}"/>')


def tile(icon_markup, size, scale, radius_pct, bg=NAVY):
    tx = size / 2 - 60 * scale
    ty = size / 2 - 64 * scale
    r = size * radius_pct
    return (f'<rect width="{size}" height="{size}" rx="{ntos(r)}" fill="{bg}"/>\n'
            f'<g transform="translate({ntos(tx)} {ntos(ty)}) scale({scale})">\n{icon_markup}\n</g>')


files = {
    "third-eye-primary.svg": svg(W_LOCK, H_LOCK, "Third Eye logo, full colour",
                                 lockup(icon_color("a", LIGHT), LIGHT["word"], LIGHT["mark"], LIGHT["mark_op"])),
    "third-eye-primary-dark.svg": svg(W_LOCK, H_LOCK, "Third Eye logo, for dark backgrounds",
                                      lockup(icon_color("b", DARK), DARK["word"], DARK["mark"], DARK["mark_op"])),
    "third-eye-mono-navy.svg": svg(W_LOCK, H_LOCK, "Third Eye logo, one colour navy",
                                   lockup(icon_mono("c", NAVY), NAVY, NAVY, ".6")),
    "third-eye-mono-white.svg": svg(W_LOCK, H_LOCK, "Third Eye logo, one colour white",
                                    lockup(icon_mono("d", WHITE), WHITE, WHITE, ".6")),
    "third-eye-icon.svg": svg(120, 120, "Third Eye icon", icon_color("e", LIGHT)),
    "third-eye-icon-dark.svg": svg(120, 120, "Third Eye icon, for dark backgrounds", icon_color("f", DARK)),
    "third-eye-app-icon.svg": svg(512, 512, "Third Eye app icon", tile(icon_color("g", DARK), 512, 3.4, 0.22)),
    "favicon.svg": svg(64, 64, "Third Eye favicon", tile(icon_color("h", DARK, simple=True), 64, 0.48, 0.2)),
}
for name, markup in files.items():
    (OUT / name).write_text(markup, encoding="utf-8")
    print("wrote", name, len(markup), "bytes")

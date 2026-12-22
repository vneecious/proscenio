"""
Makes the regular and bold TrueType files that PowerPoint embeds, from a variable font or from fixed ones, web fonts
and CFF (.otf) outlines included. The embedding permission and the legal notices stay as they are. Needs `pip install fonttools brotli`.

  python3 scripts/office-fonts.py font.ttf --family "Inter" --out brands/acme/fonts
  python3 scripts/office-fonts.py regular.woff2 bold.woff2 --family "Inter" --out brands/acme/fonts
"""
import argparse
import re
from pathlib import Path

from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont, newTable
from fontTools.varLib import instancer

WINDOWS = (3, 1, 0x409)
STYLES = {"Regular": 400, "Bold": 700}
ITALIC, BOLD, REGULAR = 0x01, 0x20, 0x40
# How far a converted curve may be from the original, as a share of the letter size. Far below one pixel.
CURVE_ERROR = 0.001


def rename(font: TTFont, family: str, style: str) -> None:
    """PowerPoint finds an embedded font by these names. Web fonts often have none."""
    table = font["name"]
    version = table.getDebugName(5) or "Version 1.0"
    legal = {i: table.getDebugName(i) for i in (0, 7, 13, 14)}
    table.names = []
    postscript = re.sub(r"[^A-Za-z0-9]", "", family)
    names = {1: family, 2: style, 3: f"{version};{postscript}-{style}", 4: f"{family} {style}", 5: version}
    for name_id, text in {**names, 6: f"{postscript}-{style}", **legal}.items():
        if text:
            table.setName(text, name_id, *WINDOWS)


def to_true_type(font: TTFont) -> None:
    """Redraws CFF outlines as TrueType ones. The advances, and so the measures, do not change."""
    letters = font.getGlyphSet()
    glyphs = {}
    for name in font.getGlyphOrder():
        pen = TTGlyphPen(None)
        # TrueType draws its contours in the opposite direction.
        letters[name].draw(Cu2QuPen(pen, CURVE_ERROR * font["head"].unitsPerEm, reverse_direction=True))
        glyphs[name] = pen.glyph()
    font["loca"] = newTable("loca")
    font["glyf"] = glyf = newTable("glyf")
    glyf.glyphOrder = font.getGlyphOrder()
    glyf.glyphs = glyphs
    for name, glyph in glyphs.items():
        glyph.recalcBounds(glyf)
        advance, _ = font["hmtx"][name]
        font["hmtx"][name] = (advance, getattr(glyph, "xMin", 0))
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    limits = ("maxTwilightPoints", "maxStorage", "maxFunctionDefs", "maxInstructionDefs", "maxStackElements")
    for limit in (*limits, "maxSizeOfInstructions", "maxComponentElements"):
        setattr(maxp, limit, 0)
    maxp.maxZones = 1
    post = font["post"]
    post.formatType = 2.0
    post.extraNames = []
    post.mapping = {}
    for table in ("CFF ", "VORG"):
        if table in font:
            del font[table]
    font.sfntVersion = "\x00\x01\x00\x00"


def make(source: str, family: str, style: str, folder: Path) -> Path:
    font = TTFont(source)
    if "fvar" in font:
        axes = {axis.axisTag: axis.defaultValue for axis in font["fvar"].axes}
        font = instancer.instantiateVariableFont(font, {**axes, "wght": STYLES[style]})
        if "STAT" in font:
            del font["STAT"]
    if "CFF " in font:
        to_true_type(font)
    if "glyf" not in font:
        raise SystemExit(f"{source}: it has neither TrueType nor CFF outlines")
    rename(font, family, style)
    is_bold = style == "Bold"
    os2 = font["OS/2"]
    os2.usWeightClass = STYLES[style]
    os2.fsSelection = os2.fsSelection & ~(ITALIC | BOLD | REGULAR) | (BOLD if is_bold else REGULAR)
    font["head"].macStyle = int(is_bold)
    font.flavor = None
    target = folder / f"{re.sub(r'[^a-z0-9]+', '-', family.lower())}-{style.lower()}.ttf"
    font.save(target)
    return target


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("fonts", nargs="+", help="one variable font, or the regular and the bold files")
    parser.add_argument("--family", required=True, help="name of the family in the brand")
    parser.add_argument("--out", required=True, type=Path)
    options = parser.parse_args()
    if len(options.fonts) == 1 and "fvar" not in TTFont(options.fonts[0]):
        parser.error("give a variable font, or two files: regular and bold")
    if len(options.fonts) > 2:
        parser.error("give one variable font, or two files: regular and bold")
    options.out.mkdir(parents=True, exist_ok=True)
    for source, style in zip([options.fonts[0], options.fonts[-1]], STYLES):
        print(make(source, options.family, style, options.out))


if __name__ == "__main__":
    main()

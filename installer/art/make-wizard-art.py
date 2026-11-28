# SPDX-License-Identifier: GPL-2.0-or-later
"""Fadester Suite Setup's own artwork, made from the suite's three-fader icon.

Run from the repository root (needs Python 3 and Pillow):

    python installer/art/make-wizard-art.py           # writes the files below
    python installer/art/make-wizard-art.py --check   # only checks the committed files

Source: io.github.jbrick2070.fadester-for-obs.sdPlugin/imgs/plugin/plugin-icon@2x.png (512 x 512), the icon
Fadester for OBS shows in Stream Deck and on its release page. It carries no words, so one set of images serves
all 13 languages.

Writes, into installer/art:
- wizard-<percent>.png: the tall image on the left of the last wizard page (WizardImageFile), 202 x 386 at 100 %
  and the sizes Inno Setup names for 125, 150, 175, 200, 225 and 250 % display scaling: the faders on a transparent
  background, for Windows in light mode (the windows11 style's off-white page shows around them);
- wizard-small-<percent>.png: the small image at the top right of the other pages (WizardSmallImageFile), 58 x 58
  at 100 % and the sizes for the same steps, transparent too;
- wizard-dark-<percent>.png and wizard-small-dark-<percent>.png: the same, transparent too, with the unfilled
  tracks lightened so they show on the dark style's grey, for Windows in dark mode (WizardImageFileDynamicDark, WizardSmallImageFileDynamicDark; FadesterSuite.iss sets
  WizardStyle=modern dynamic windows11, so the wizard follows Windows' own light or dark setting);
- fadester-suite.ico: the setup's and the uninstaller's icon (SetupIconFile; Windows Installed apps shows it through
  UninstallDisplayIcon), 16 to 256 pixels;
- companion-small-<percent>.png: the small image of the Fadester Companion installer (FadesterCompanion.iss), the
  Companion's own app icon (tourbox/panel/fadester.ico, faders over a game controller) at the small image's sizes.
  The icon is a dark rounded tile with transparent corners, so one set serves light and dark mode. That installer's
  tall image is the suite's wizard-<percent>.png and wizard-dark-<percent>.png.
Inno Setup picks the image that fits the display's scaling from the list each script gives it.
"""

from pathlib import Path
import argparse
import sys

from PIL import Image, ImageDraw

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SOURCE = ROOT / "io.github.jbrick2070.fadester-for-obs.sdPlugin" / "imgs" / "plugin" / "plugin-icon@2x.png"
COMPANION_ICON = ROOT / "tourbox" / "panel" / "fadester.ico"

# Display scaling steps, and the image areas Inno Setup 6.6 and later documents for each (WizardImageFile and
# WizardSmallImageFile, default font and WizardSizePercent): it picks the file that fits best.
SCALES = (100, 125, 150, 175, 200, 225, 250)
LARGE = {100: (202, 386), 125: (269, 515), 150: (336, 643), 175: (403, 772), 200: (430, 824), 225: (498, 953), 250: (534, 1022)}
SMALL = {100: 58, 125: 77, 150: 97, 175: 116, 200: 124, 225: 143, 250: 159}
ICON_SIZES = (16, 24, 32, 48, 64, 128, 256)
# The unfilled part of each fader track in the icon, and the lighter shade it gets on a dark page, where the icon's own
# navy would hardly show against the dark style's grey.
TRACK, TRACK_ON_DARK = (30, 41, 59), (88, 102, 124)


def faders_only(icon, dark=False):
    """The icon with its square background made transparent, so only the faders stand on the page; for a dark page
    the unfilled track is lightened."""
    rgba = icon.convert("RGBA")
    width, height = rgba.size
    pixels = rgba.load()
    for y in range(height):
        # The background of this row, read at the icon's left edge (it changes a little from top to bottom).
        bg = pixels[2, y][:3]
        for x in range(width):
            r, g, b, a = pixels[x, y]
            distance = max(abs(r - bg[0]), abs(g - bg[1]), abs(b - bg[2]))
            alpha = min(a, max(0, min(255, round((distance - 4) * 40))))
            if dark and max(abs(r - TRACK[0]), abs(g - TRACK[1]), abs(b - TRACK[2])) <= 6:
                r, g, b = TRACK_ON_DARK
            pixels[x, y] = (r, g, b, alpha)
    return rgba


def large(icon, size, light=False):
    """The tall image: the faders in the upper part on a transparent background, so the page's own colour shows
    around them (the windows11 style's off-white in light mode, the dark style's grey in dark mode): no box."""
    image = Image.new("RGBA", size, (0, 0, 0, 0))
    width, height = size
    side = round(width * 0.9)
    faders = faders_only(icon, dark=not light).resize((side, side), Image.LANCZOS)
    image.paste(faders, ((width - side) // 2, round(height * 0.18)), faders)
    return image


def small(icon, size, light=False):
    """The small image: the faders alone on a transparent background, so the top panel's own colour shows around
    them in light and dark mode alike."""
    return faders_only(icon, dark=not light).resize(size, Image.LANCZOS)


def rounded(icon, size):
    """The icon as a rounded square, like the other Fadester apps' icons."""
    image = icon.resize((size, size), Image.LANCZOS).convert("RGBA")
    if size >= 32:
        mask = Image.new("L", (size * 4, size * 4), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * 4 - 1, size * 4 - 1], radius=size * 4 // 5, fill=255)
        image.putalpha(mask.resize((size, size), Image.LANCZOS))
    return image


def names(percent):
    """Each file of one scaling step with its size."""
    square = (SMALL[percent], SMALL[percent])
    return ((f"wizard-{percent}.png", LARGE[percent]), (f"wizard-small-{percent}.png", square),
            (f"wizard-dark-{percent}.png", LARGE[percent]), (f"wizard-small-dark-{percent}.png", square),
            (f"companion-small-{percent}.png", square))


def companion_icon():
    """The Companion's app icon at its largest size (256 x 256)."""
    with Image.open(COMPANION_ICON) as ico:
        ico.size = max(ico.info["sizes"])
        return ico.convert("RGBA")


def outputs(icon, companion):
    files = {}
    for percent in SCALES:
        files[f"companion-small-{percent}.png"] = companion.resize((SMALL[percent], SMALL[percent]), Image.LANCZOS)
        square = (SMALL[percent], SMALL[percent])
        files[f"wizard-{percent}.png"] = large(icon, LARGE[percent], light=True)
        files[f"wizard-small-{percent}.png"] = small(icon, square, light=True)
        files[f"wizard-dark-{percent}.png"] = large(icon, LARGE[percent])
        files[f"wizard-small-dark-{percent}.png"] = small(icon, square)
    return files


def check():
    problems = []
    for percent in SCALES:
        for name, size in names(percent):
            path = HERE / name
            if not path.exists():
                problems.append(f"missing {name}")
                continue
            with Image.open(path) as image:
                mode = "RGBA"
                if image.format != "PNG" or image.size != size or image.mode != mode:
                    problems.append(f"{name}: {image.format} {image.size} {image.mode}, expected PNG {size} {mode}")
    ico = HERE / "fadester-suite.ico"
    if not ico.exists():
        problems.append("missing fadester-suite.ico")
    else:
        with Image.open(ico) as image:
            have = sorted(s[0] for s in image.info.get("sizes", []))
            if have != sorted(ICON_SIZES):
                problems.append(f"fadester-suite.ico has sizes {have}, expected {sorted(ICON_SIZES)}")
    return problems


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="only check the committed files")
    args = parser.parse_args()
    if args.check:
        problems = check()
        for problem in problems:
            print(problem)
        return 1 if problems else 0
    icon = Image.open(SOURCE).convert("RGBA")
    for name, image in outputs(icon, companion_icon()).items():
        image.save(HERE / name, format="PNG")
        print(f"wrote installer/art/{name} {image.size[0]}x{image.size[1]}")
    biggest = rounded(icon, 256)
    biggest.save(HERE / "fadester-suite.ico", format="ICO", sizes=[(s, s) for s in ICON_SIZES])
    print("wrote installer/art/fadester-suite.ico")
    problems = check()
    for problem in problems:
        print(problem)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

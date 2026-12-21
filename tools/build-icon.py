"""Draws the app icon (an anvil in front of two blades) and writes web/icon.ico and web/icon.png, plus the two icons shown inside the app, which have no tile behind them. Needs Pillow."""
from PIL import Image, ImageDraw

S = 1024

def draw(ground, bone):
    im = Image.new("RGBA", (S, S))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((0, 0, S - 1, S - 1), radius=220, fill=ground)
    # the "II" as the game's logo cuts it: a flared, sharp-cornered head, a stem that narrows, a long point.
    # One flat red. Left stroke, mirrored for the right.
    for side in (1, -1):
        def poly(points, fill):
            d.polygon([(S / 2 - side * (S / 2 - x - 45), y) for x, y in points], fill=fill)  # 45: how far each stroke sits inward
        poly([(56, 62), (392, 62), (350, 150), (336, 300), (336, 790), (272, 968), (212, 800), (176, 700), (170, 250), (132, 148)], "#a3272b")
    # anvil: horn and face, waist, foot; its foot and waist (not the horn) centred between the spikes
    at = lambda x, y: (512 + (x - 537) * 1.1, 512 + (y - 640) * 1.1)
    for part in ([(112, 452), (330, 452), (330, 430), (892, 430), (892, 540), (760, 552), (668, 620), (656, 690), (418, 690), (408, 610), (356, 560), (244, 540)],
                 [(418, 690), (656, 690), (668, 762), (406, 762)]):
        d.polygon([at(*p) for p in part], fill=bone)
    d.rounded_rectangle((*at(300, 762), *at(774, 850)), radius=26, fill=bone)
    return im

im = draw("#1a1a19", "#e9e2d0")
im.resize((256, 256), Image.LANCZOS).save("web/icon.png")
im.save("web/icon.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
for name, bone in (("icon-ui", "#e9e2d0"), ("icon-light", "#23201a")):
    draw((0, 0, 0, 0), bone).resize((256, 256), Image.LANCZOS).save(f"web/{name}.png")

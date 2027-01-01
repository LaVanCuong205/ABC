"""Sinh bộ file demo "thật" cho Nexus Copyright: nhạc, âm báo, tranh, video bài giảng
và bản xem trước công khai của từng file.

Kết quả được lưu sẵn trong scripts/demo-assets/files nên KHÔNG cần chạy lại script này
để dùng dự án. Chỉ chạy khi muốn đổi nội dung demo:

    pip install pillow numpy
    set FFMPEG=C:\\duong\\dan\\ffmpeg.exe      (mặc định: lệnh `ffmpeg` trong PATH)
    python scripts/demo-assets/build.py

Mọi nội dung đều do script tự tổng hợp nên không vướng bản quyền bên thứ ba.
"""
import json
import math
import os
import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
TMP = HERE / ".tmp"
OUT.mkdir(exist_ok=True)
TMP.mkdir(exist_ok=True)

FFMPEG = os.environ.get("FFMPEG", "ffmpeg")
FONT_DIR = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
FONT_REGULAR = str(FONT_DIR / "segoeui.ttf")
FONT_BOLD = str(FONT_DIR / "segoeuib.ttf")
WATERMARK = "NEXUS · XEM TRƯỚC"


def ffmpeg(*args):
    subprocess.run([FFMPEG, "-y", "-hide_banner", "-loglevel", "error", *map(str, args)], check=True)


def clock(seconds):
    seconds = int(round(seconds))
    return f"{seconds // 60}:{seconds % 60:02d}"


# =============================================================================
# ÂM THANH
# =============================================================================
SR = 44100


def hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


def tone_axis(duration):
    return np.arange(int(duration * SR)) / SR


def electric_piano(midi, duration):
    t = tone_axis(duration)
    f = hz(midi)
    env = np.exp(-2.6 * t) * (1 - np.exp(-90 * t))
    wave_ = np.sin(2 * np.pi * f * t) + 0.38 * np.sin(4 * np.pi * f * t) * np.exp(-5 * t)
    wave_ += 0.12 * np.sin(6 * np.pi * f * t) * np.exp(-9 * t)
    return wave_ * env * (1 + 0.12 * np.sin(2 * np.pi * 4.3 * t))


def bass(midi, duration):
    t = tone_axis(duration)
    f = hz(midi)
    env = np.exp(-1.8 * t) * (1 - np.exp(-60 * t))
    return (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * env


def lead(midi, duration):
    t = tone_axis(duration)
    f = hz(midi) * (1 + 0.004 * np.sin(2 * np.pi * 5.2 * t))
    phase = 2 * np.pi * np.cumsum(f) / SR
    env = np.exp(-3.2 * t) * (1 - np.exp(-45 * t))
    return (np.sin(phase) + 0.22 * np.sin(2 * phase) + 0.08 * np.sin(3 * phase)) * env


def kick():
    t = tone_axis(0.32)
    freq = 110 * np.exp(-28 * t) + 44
    return np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-9 * t)


def snare(rng):
    t = tone_axis(0.22)
    return rng.standard_normal(t.size) * np.exp(-24 * t) * 0.55 + np.sin(2 * np.pi * 185 * t) * np.exp(-28 * t) * 0.4


def hat(rng):
    t = tone_axis(0.07)
    noise = np.diff(rng.standard_normal(t.size + 1))
    return noise * np.exp(-70 * t) * 0.5


def lowpass(signal, cutoff):
    spectrum = np.fft.rfft(signal, axis=0)
    freqs = np.fft.rfftfreq(signal.shape[0], 1 / SR)
    gain = 1 / np.sqrt(1 + (freqs / cutoff) ** 6)
    return np.fft.irfft(spectrum * gain[:, None], n=signal.shape[0], axis=0)


def lofi_track(seed, bpm, bars, progression, scale, length=None):
    """Bản lo-fi: hợp âm piano điện, bass, trống có swing, giai điệu và tiếng đĩa than."""
    rng = np.random.default_rng(seed)
    beat = 60 / bpm
    total = int((bars * 4 * beat + 3.0) * SR)
    mix = np.zeros((total, 2))

    def add(sound, at, left=1.0, right=1.0, delay_right=0.0):
        start = int(at * SR)
        end = min(total, start + sound.size)
        if end > start:
            mix[start:end, 0] += sound[: end - start] * left
        start_r = start + int(delay_right * SR)
        end_r = min(total, start_r + sound.size)
        if end_r > start_r:
            mix[start_r:end_r, 1] += sound[: end_r - start_r] * right

    swing = 0.09 * beat
    degree = len(scale) // 2
    for bar in range(bars):
        chord, root = progression[bar % len(progression)]
        t0 = bar * 4 * beat
        full = bar >= 2  # hai ô nhịp đầu chỉ có hợp âm để vào bài nhẹ nhàng

        for i, midi in enumerate(chord):  # rải hợp âm
            add(electric_piano(midi, 4 * beat) * 0.16, t0 + i * 0.035, delay_right=0.012)
        add(electric_piano(chord[1] + 12, 1.5 * beat) * 0.07, t0 + 2.5 * beat + swing, 0.6, 1.0)

        if full:
            add(bass(root, 1.6 * beat) * 0.34, t0)
            add(bass(root, 0.8 * beat) * 0.26, t0 + 2.5 * beat + swing)
            add(bass(root + 7, 0.8 * beat) * 0.2, t0 + 3.5 * beat + swing)
            for b in (0, 2.5):
                add(kick() * 0.6, t0 + b * beat + (swing if b % 1 else 0))
            for b in (1, 3):
                add(snare(rng) * 0.3, t0 + b * beat)
            for eighth in range(8):
                at = t0 + eighth * beat / 2 + (swing if eighth % 2 else 0)
                add(hat(rng) * (0.11 if eighth % 2 else 0.07), at, 0.8, 1.0)

            for eighth in range(8):  # giai điệu: bước ngẫu nhiên trên thang âm
                if rng.random() < (0.62 if eighth % 2 == 0 else 0.38):
                    degree = int(np.clip(degree + rng.integers(-2, 3), 0, len(scale) - 1))
                    length_beats = rng.choice([0.5, 1.0, 1.5])
                    at = t0 + eighth * beat / 2 + (swing if eighth % 2 else 0)
                    add(lead(scale[degree], length_beats * beat + 0.4) * 0.17, at, 1.0, 0.7)

    mix = lowpass(mix, 4200)
    crackle = (rng.random(total) < 0.0009) * rng.standard_normal(total) * 0.05
    hiss = rng.standard_normal(total) * 0.0035
    mix += (crackle + hiss)[:, None]
    wobble = 1 + 0.01 * np.sin(2 * np.pi * 0.35 * np.arange(total) / SR)
    mix *= wobble[:, None]

    if length:
        mix = mix[: int(length * SR)]
    n = mix.shape[0]
    mix[: int(0.4 * SR)] *= np.linspace(0, 1, int(0.4 * SR))[:, None]
    fade = int(3.0 * SR)
    mix[n - fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
    mix = np.tanh(mix * 1.6)
    return mix / np.abs(mix).max() * 0.89


def chime_pack():
    """Bốn âm báo ngắn kiểu chuông điện tử, cách nhau bằng khoảng lặng."""

    def bell(midi, duration, bright=0.5):
        t = tone_axis(duration)
        f = hz(midi)
        env = np.exp(-5.5 * t) * (1 - np.exp(-400 * t))
        s = np.sin(2 * np.pi * f * t + bright * np.sin(2 * np.pi * f * 2.0 * t) * np.exp(-6 * t))
        return (s + 0.3 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-9 * t)) * env

    patterns = [
        [(84, 0.0), (88, 0.11), (91, 0.22)],                # "Thành công": đi lên
        [(91, 0.0), (86, 0.14)],                           # "Tin nhắn": hai nốt
        [(79, 0.0), (83, 0.08), (86, 0.16), (91, 0.24), (95, 0.32)],  # "Mở khóa": rải nhanh
        [(88, 0.0), (88, 0.18), (81, 0.36)],               # "Nhắc nhở": lặp rồi hạ
    ]
    slot = 1.9
    total = int((slot * len(patterns) + 0.4) * SR)
    mix = np.zeros((total, 2))
    for index, pattern in enumerate(patterns):
        for midi, offset in pattern:
            sound = bell(midi, 1.4) * 0.5
            start = int((0.15 + index * slot + offset) * SR)
            pan = 0.5 + 0.25 * math.sin(midi)
            mix[start:start + sound.size, 0] += sound * (1 - pan)
            mix[start:start + sound.size, 1] += sound * pan
    return mix / np.abs(mix).max() * 0.85


def write_wav(path, samples):
    data = (np.clip(samples, -1, 1) * 32767).astype("<i2")
    with wave.open(str(path), "wb") as out:
        out.setnchannels(data.shape[1])
        out.setsampwidth(2)
        out.setframerate(SR)
        out.writeframes(data.tobytes())


# =============================================================================
# HÌNH ẢNH
# =============================================================================
def ridge(width, seed, roughness):
    """Đường đỉnh núi: tổng nhiều sóng sin với pha ngẫu nhiên (0..1)."""
    rng = np.random.default_rng(seed)
    x = np.linspace(0, 1, width)
    y = np.zeros(width)
    amplitude = 1.0
    for octave in range(1, 8):
        y += amplitude * np.sin(2 * np.pi * (x * octave * roughness + rng.random()))
        amplitude *= 0.55
    return (y - y.min()) / (y.max() - y.min())


def sunrise_painting(width=1600, height=1000, seed=0):
    yy = np.linspace(0, 1, height)[:, None]
    stops = [(0.0, (38, 22, 84)), (0.26, (150, 60, 130)), (0.44, (245, 130, 70)), (0.58, (255, 205, 120)), (1.0, (255, 235, 190))]
    sky = np.zeros((height, 1, 3))
    for (p0, c0), (p1, c1) in zip(stops, stops[1:]):
        mask = (yy >= p0) & (yy <= p1)
        a = np.clip((yy - p0) / (p1 - p0), 0, 1)
        sky = np.where(mask[..., None], np.array(c0) * (1 - a[..., None]) + np.array(c1) * a[..., None], sky)
    canvas = np.repeat(sky, width, axis=1)

    # Mặt trời và quầng sáng
    sx, sy, radius = width * 0.64, height * 0.40, height * 0.08
    gx, gy = np.meshgrid(np.arange(width), np.arange(height))
    dist = np.hypot(gx - sx, gy - sy)
    glow = np.exp(-(dist / (radius * 3.2)) ** 2)[..., None]
    canvas = canvas + glow * np.array([70, 55, 20])
    disk = np.clip((radius - dist) / 2.5, 0, 1)[..., None]
    canvas = canvas * (1 - disk) + np.array([255, 248, 225]) * disk

    # Các lớp núi, lớp sau nhạt (sương), lớp trước đậm
    layers = [
        (0.60, 0.13, 1.2, (196, 118, 150)),
        (0.67, 0.13, 1.7, (146, 84, 140)),
        (0.75, 0.14, 2.3, (100, 58, 124)),
        (0.84, 0.14, 3.0, (62, 38, 96)),
        (0.94, 0.13, 4.0, (30, 20, 58)),
    ]
    for index, (base, amp, rough, colour) in enumerate(layers):
        line = (base - ridge(width, 11 + seed + index * 7, rough) * amp) * height
        below = gy >= line[None, :]
        depth = np.clip((gy - line[None, :]) / (height * 0.22), 0, 1)[..., None]
        shade = np.array(colour) * (1 - 0.25 * depth) + np.array([255, 190, 150]) * 0.10 * (1 - depth)
        canvas = np.where(below[..., None], shade, canvas)
        mist_y = line.mean() + height * 0.075  # dải sương dưới chân mỗi lớp
        mist = np.exp(-((gy - mist_y) / (height * 0.05)) ** 2)[..., None] * 0.11 * below[..., None]
        canvas = canvas * (1 - mist) + np.array([255, 215, 190]) * mist

    rng = np.random.default_rng(5)
    canvas += rng.normal(0, 2.2, canvas.shape)  # hạt mịn như giấy vẽ
    image = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))

    draw = ImageDraw.Draw(image)  # đàn chim
    for bx, by, size in [(0.30, 0.30, 15), (0.335, 0.275, 11), (0.365, 0.315, 13), (0.41, 0.25, 9), (0.275, 0.345, 8)]:
        x, y = bx * width, by * height
        draw.line([(x - size, y - size * 0.45), (x, y), (x + size, y - size * 0.45)], fill=(45, 25, 70), width=3)
    return image


def old_quarter_painting(width=1600, height=1000, seed=0):
    rng = np.random.default_rng(21 + seed)
    horizon = int(height * 0.72)
    yy = np.linspace(0, 1, height)[:, None, None]
    sky = np.array([10, 14, 44]) * (1 - yy) + np.array([52, 40, 104]) * yy
    canvas = np.repeat(sky, width, axis=1)
    image = Image.fromarray(np.clip(canvas, 0, 255).astype(np.uint8))
    draw = ImageDraw.Draw(image)

    for _ in range(240):  # sao
        x, y = rng.integers(0, width), rng.integers(0, int(horizon * 0.6))
        b = int(rng.integers(120, 255))
        r = 2 if rng.random() < 0.12 else 1
        draw.ellipse([x - r, y - r, x + r, y + r], fill=(b, b, min(255, b + 20)))

    glow = Image.new("RGB", (width, height), (0, 0, 0))  # lớp phát sáng, làm mờ rồi cộng vào ảnh
    gdraw = ImageDraw.Draw(glow)
    mx, my, mr = int(width * 0.82), int(height * 0.16), 46
    gdraw.ellipse([mx - mr * 2, my - mr * 2, mx + mr * 2, my + mr * 2], fill=(60, 60, 90))
    draw.ellipse([mx - mr, my - mr, mx + mr, my + mr], fill=(250, 244, 214))
    draw.ellipse([mx - mr + 22, my - mr - 8, mx + mr + 22, my + mr - 8], fill=(18, 20, 56))  # trăng khuyết

    # Dãy nhà phố cổ: hai lớp, mái ngói và cửa sổ sáng đèn
    def houses(base_y, min_h, max_h, wall, roof, lit_chance, seed):
        local = np.random.default_rng(seed)
        x = -20
        while x < width:
            w = int(local.integers(110, 190))
            h = int(local.integers(min_h, max_h))
            top = base_y - h
            draw.rectangle([x, top, x + w, base_y], fill=wall)
            draw.polygon([(x - 10, top), (x + w // 2, top - int(h * 0.22)), (x + w + 10, top)], fill=roof)
            cols, rows = max(2, w // 48), max(2, h // 80)
            for r in range(rows):
                for c in range(cols):
                    wx = x + 16 + c * ((w - 32) // cols) + 4
                    wy = top + 22 + r * ((h - 40) // rows)
                    ww, wh = (w - 32) // cols - 12, min(44, (h - 40) // rows - 16)
                    if ww < 8 or wh < 8:
                        continue
                    if local.random() < lit_chance:
                        warm = (255, int(local.integers(170, 215)), int(local.integers(70, 120)))
                        draw.rectangle([wx, wy, wx + ww, wy + wh], fill=warm)
                        gdraw.rectangle([wx - 6, wy - 6, wx + ww + 6, wy + wh + 6], fill=(150, 90, 30))
                        draw.line([(wx + ww // 2, wy), (wx + ww // 2, wy + wh)], fill=wall, width=2)
                    else:
                        draw.rectangle([wx, wy, wx + ww, wy + wh], fill=tuple(max(0, v - 10) for v in wall))
            x += w + int(local.integers(-6, 10))

    houses(horizon, 220, 380, (30, 28, 66), (44, 30, 60), 0.35, 3 + seed)
    houses(horizon, 130, 250, (20, 18, 44), (56, 28, 40), 0.55, 8 + seed)

    # Dây đèn lồng giăng ngang phố
    for row, (y0, sag, count) in enumerate([(horizon - 330, 70, 11), (horizon - 210, 55, 9)]):
        points = []
        for i in range(count * 8 + 1):
            u = i / (count * 8)
            points.append((u * width, y0 + sag * 4 * u * (1 - u)))
        draw.line(points, fill=(18, 14, 30), width=3)
        for i in range(count):
            u = (i + 0.5) / count
            lx, ly = u * width, y0 + sag * 4 * u * (1 - u) + 26
            colour = [(232, 62, 52), (250, 150, 40), (240, 90, 60)][(i + row) % 3]
            draw.line([(lx, ly - 26), (lx, ly - 16)], fill=(18, 14, 30), width=2)
            draw.ellipse([lx - 19, ly - 23, lx + 19, ly + 23], fill=colour)
            draw.ellipse([lx - 8, ly - 17, lx + 6, ly + 15], fill=(255, 226, 150))
            draw.rectangle([lx - 9, ly - 27, lx + 9, ly - 21], fill=(60, 30, 20))
            draw.rectangle([lx - 7, ly + 21, lx + 7, ly + 26], fill=(60, 30, 20))
            draw.line([(lx, ly + 26), (lx, ly + 42)], fill=(250, 190, 80), width=2)
            gdraw.ellipse([lx - 58, ly - 58, lx + 58, ly + 58], fill=(170, 70, 30))

    glow = glow.filter(ImageFilter.GaussianBlur(34))
    lit = np.asarray(image).astype(float) + np.asarray(glow).astype(float) * 0.9

    # Mặt đường ướt phản chiếu ánh đèn
    street_h = height - horizon
    mirror = lit[horizon - street_h:horizon][::-1].copy()
    mirror_img = Image.fromarray(np.clip(mirror, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(7))
    ripple = np.asarray(mirror_img).astype(float)
    shift = (np.sin(np.arange(street_h) * 0.5) * 5).astype(int)
    for row in range(street_h):
        ripple[row] = np.roll(ripple[row], shift[row], axis=0)
    fade = np.linspace(0.55, 0.12, street_h)[:, None, None]
    lit[horizon:] = ripple * fade + np.array([8, 9, 26]) * (1 - fade)
    lit[horizon - 2:horizon + 2] = np.array([12, 10, 26])
    lit += rng.normal(0, 1.8, lit.shape)
    return Image.fromarray(np.clip(lit, 0, 255).astype(np.uint8))


def watermarked_preview(image, max_side=760):
    preview = image.convert("RGB")
    preview.thumbnail((max_side, max_side), Image.LANCZOS)
    layer = Image.new("RGBA", (preview.width * 2, preview.height * 2), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    font = ImageFont.truetype(FONT_BOLD, 22)
    for row, y in enumerate(range(0, layer.height, 110)):
        for x in range(-200 + (row % 2) * 150, layer.width, 300):
            draw.text((x, y), WATERMARK, font=font, fill=(255, 255, 255, 62))
    layer = layer.rotate(24, resample=Image.BICUBIC)
    left, top = (layer.width - preview.width) // 2, (layer.height - preview.height) // 2
    layer = layer.crop((left, top, left + preview.width, top + preview.height))
    return Image.alpha_composite(preview.convert("RGBA"), layer).convert("RGB")


# =============================================================================
# VIDEO BÀI GIẢNG
# =============================================================================
VW, VH, FPS, SS = 1280, 720, 24, 2  # vẽ ở độ phân giải gấp đôi rồi thu nhỏ để khử răng cưa
VIDEO_SECONDS = 44
BG = (15, 23, 42)
INK = (241, 245, 249)
MUTED = (148, 163, 184)
INDIGO = (129, 140, 248)
GREEN = (52, 211, 153)
RED = (248, 113, 113)
AMBER = (251, 191, 36)
PANEL = (30, 41, 59)

_fonts = {}


def font(size, bold=False):
    key = (size, bold)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(FONT_BOLD if bold else FONT_REGULAR, size * SS)
    return _fonts[key]


def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def ease(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)


def appear(t, start, duration=0.6):
    return ease((t - start) / duration)


class Pen:
    """Vẽ theo toạ độ logic 1280x720; độ mờ được giả lập bằng cách pha màu với nền."""

    def __init__(self, image):
        self.d = ImageDraw.Draw(image)

    def text(self, xy, content, size, colour=INK, alpha=1.0, bold=False, anchor="la", bg=BG):
        if alpha <= 0.01:
            return
        self.d.text((xy[0] * SS, xy[1] * SS), content, font=font(size, bold), fill=mix(bg, colour, alpha), anchor=anchor)

    def box(self, x, y, w, h, fill=None, outline=None, alpha=1.0, radius=14, width=2, bg=BG):
        if alpha <= 0.01:
            return
        self.d.rounded_rectangle(
            [x * SS, y * SS, (x + w) * SS, (y + h) * SS], radius=radius * SS,
            fill=mix(bg, fill, alpha) if fill else None,
            outline=mix(bg, outline, alpha) if outline else None, width=width * SS,
        )

    def circle(self, x, y, r, fill=None, outline=None, alpha=1.0, width=2, bg=BG):
        if alpha <= 0.01:
            return
        self.d.ellipse(
            [(x - r) * SS, (y - r) * SS, (x + r) * SS, (y + r) * SS],
            fill=mix(bg, fill, alpha) if fill else None,
            outline=mix(bg, outline, alpha) if outline else None, width=width * SS,
        )

    def line(self, points, colour, alpha=1.0, width=2):
        if alpha <= 0.01:
            return
        self.d.line([(x * SS, y * SS) for x, y in points], fill=mix(BG, colour, alpha), width=width * SS)


def make_background():
    gy, gx = np.mgrid[0:VH * SS, 0:VW * SS]
    glow = np.exp(-(((gx - VW * SS * 0.82) / (VW * SS * 0.5)) ** 2 + ((gy - VH * SS * 0.1) / (VH * SS * 0.6)) ** 2))
    base = np.array(BG)[None, None, :] + glow[..., None] * np.array([18, 16, 46])
    return Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))


def header(pen, title, alpha=1.0):
    pen.text((64, 44), "BÀI 1 · SỔ CÁI PHÂN TÁN", 17, INDIGO, alpha, bold=True)
    pen.text((64, 72), title, 42, INK, alpha, bold=True)


def bullet(pen, x, y, content, alpha, colour=INDIGO):
    pen.circle(x + 8, y + 19, 6, fill=colour, alpha=alpha)
    pen.text((x + 30, y), content, 27, INK, alpha)


def ledger_icon(pen, x, y, size, colour, alpha=1.0, bg=BG):
    pen.box(x - size * 0.4, y - size * 0.5, size * 0.8, size, fill=colour, alpha=alpha, radius=4, bg=bg)
    for i in range(3):
        ly = y - size * 0.24 + i * size * 0.24
        pen.d.line(
            [((x - size * 0.22) * SS, ly * SS), ((x + size * 0.22) * SS, ly * SS)],
            fill=mix(bg, BG, alpha), width=max(2, int(size * 0.07 * SS)),
        )


def scene_title(pen, t):
    pen.text((VW / 2, 196), "KHÓA HỌC BLOCKCHAIN CHO NGƯỜI MỚI BẮT ĐẦU", 20, INDIGO, appear(t, 0.2), bold=True, anchor="ma")
    pen.text((VW / 2, 250), "Bài 1", 34, MUTED, appear(t, 0.7), anchor="ma")
    pen.text((VW / 2, 300), "Sổ cái phân tán là gì?", 68, INK, appear(t, 1.0), bold=True, anchor="ma")
    pen.text((VW / 2, 412), "Giảng viên: Nguyễn Hoài An", 24, MUTED, appear(t, 1.8), anchor="ma")
    for i in range(5):  # chuỗi khối trang trí trượt vào từ phải
        a = appear(t, 2.0 + i * 0.25)
        x = 400 + i * 100 + (1 - a) * 60
        pen.box(x, 520, 64, 64, fill=PANEL, outline=INDIGO, alpha=a, radius=12)
        if i < 4:
            pen.line([(x + 64, 552), (x + 100, 552)], INDIGO, a * 0.8, 3)


def scene_central(pen, t):
    header(pen, "Sổ cái truyền thống")
    cx, cy = 340, 410
    failed = appear(t, 6.6, 0.5)
    centre_colour = mix(INDIGO, RED, failed)
    users = [(cx + 215 * math.cos(a), cy + 190 * math.sin(a)) for a in (math.radians(d) for d in (200, 250, 300, 20, 100, 150))]
    for i, (ux, uy) in enumerate(users):
        a = appear(t, 0.6 + i * 0.15)
        pen.line([(cx, cy), (ux, uy)], mix(MUTED, RED, failed), a * 0.6, 2)
        pen.circle(ux, uy, 26, fill=PANEL, outline=MUTED, alpha=a)
        pen.circle(ux, uy - 7, 8, fill=MUTED, alpha=a, bg=PANEL)
        pen.box(ux - 13, uy + 4, 26, 14, fill=MUTED, alpha=a, radius=7, bg=PANEL)
    a = appear(t, 0.3)
    pen.box(cx - 78, cy - 62, 156, 124, fill=PANEL, outline=centre_colour, alpha=a, radius=18, width=3)
    ledger_icon(pen, cx, cy - 12, 56, centre_colour, a, bg=PANEL)
    pen.text((cx, cy + 30), "SỔ CÁI", 17, INK, a, bold=True, anchor="ma", bg=PANEL)
    if failed > 0:
        pen.line([(cx - 96, cy - 80), (cx + 96, cy + 80)], RED, failed, 6)
        pen.line([(cx + 96, cy - 80), (cx - 96, cy + 80)], RED, failed, 6)
    bullet(pen, 680, 250, "Một tổ chức duy nhất giữ sổ", appear(t, 1.6))
    bullet(pen, 680, 320, "Mọi người phải tin bên giữ sổ", appear(t, 3.6))
    bullet(pen, 680, 390, "Bên giữ sổ gặp sự cố hoặc gian lận", appear(t, 6.2), RED)
    pen.text((710, 430), "→ cả hệ thống bị ảnh hưởng", 27, RED, appear(t, 6.9))


def scene_distributed(pen, t):
    header(pen, "Sổ cái phân tán")
    cx, cy, radius = 340, 415, 180
    nodes = [(cx + radius * math.cos(math.radians(-90 + i * 60)), cy + radius * math.sin(math.radians(-90 + i * 60))) for i in range(6)]
    a_all = appear(t, 0.3)
    for i in range(6):
        for j in range(i + 1, 6):
            pen.line([nodes[i], nodes[j]], MUTED, a_all * 0.28, 1)
    send = (t - 4.2) / 2.4  # giao dịch lan từ nút 0 tới các nút còn lại
    if 0 < send < 1:
        for j in range(1, 6):
            p = ease(send)
            x = nodes[0][0] + (nodes[j][0] - nodes[0][0]) * p
            y = nodes[0][1] + (nodes[j][1] - nodes[0][1]) * p
            pen.line([nodes[0], (x, y)], AMBER, 0.7, 3)
            pen.circle(x, y, 8, fill=AMBER)
    for i, (nx, ny) in enumerate(nodes):
        a = appear(t, 0.4 + i * 0.12)
        confirmed = appear(t, 7.2 + i * 0.12, 0.4)
        has_tx = 1.0 if (i == 0 and t > 3.6) else appear(t, 6.5, 0.3)
        colour = mix(mix(INDIGO, AMBER, has_tx), GREEN, confirmed)
        pen.circle(nx, ny, 40, fill=PANEL, outline=colour, alpha=a, width=3)
        ledger_icon(pen, nx, ny, 38, colour, a, bg=PANEL)
    pen.text((cx, cy - 12), "6 nút", 22, MUTED, a_all, bold=True, anchor="ma")
    pen.text((cx, cy + 16), "6 bản sao", 18, MUTED, a_all, anchor="ma")
    bullet(pen, 680, 250, "Mỗi nút giữ một bản sao của sổ", appear(t, 1.4))
    bullet(pen, 680, 320, "Giao dịch được gửi tới mọi nút", appear(t, 4.2), AMBER)
    bullet(pen, 680, 390, "Đa số đồng thuận thì mới ghi sổ", appear(t, 7.4), GREEN)
    pen.text((710, 430), "→ không còn một điểm lỗi duy nhất", 27, GREEN, appear(t, 8.4))


def scene_chain(pen, t):
    header(pen, "Vì sao gọi là “chuỗi khối”?")
    hashes = ["0000…0000", "9f3a…c21e", "4b7d…08aa", "e150…7f93", "a2c8…5d10"]
    tamper = appear(t, 7.4, 0.5)
    broken = appear(t, 8.3, 0.5)
    for i in range(4):
        a = appear(t, 0.8 + i * 1.3)
        x, y, w, h = 58 + i * 300, 230, 250, 170
        is_tampered = i == 1
        after = i > 1
        edge = mix(INDIGO, RED, tamper if is_tampered else (broken if after else 0))
        pen.box(x, y, w, h, fill=PANEL, outline=edge, alpha=a, radius=16, width=3)
        pen.text((x + 20, y + 16), f"Khối #{i + 1}", 25, INK, a, bold=True, bg=PANEL)
        pen.text((x + 20, y + 62), "khối trước", 15, MUTED, a, bg=PANEL)
        pen.text((x + 20, y + 82), hashes[i], 21, mix(INK, RED, broken if after and i == 2 else 0), a, bg=PANEL)
        pen.text((x + 20, y + 116), "mã băm", 15, MUTED, a, bg=PANEL)
        own = hashes[i + 1] if not is_tampered else ("9f3a…c21e" if tamper < 0.5 else "77b0…e4d2")
        pen.text((x + 20, y + 136), own, 21, mix(GREEN, RED, tamper if is_tampered else 0), a, bg=PANEL)
        if i < 3:
            link = appear(t, 1.5 + i * 1.3)
            cut = broken if i >= 1 else 0
            pen.line([(x + w, y + h / 2), (x + 300, y + h / 2)], mix(INDIGO, RED, cut), link, 4)
            if i == 1 and broken > 0:
                pen.text((x + w + 25, y + h / 2 - 44), "≠", 34, RED, broken, bold=True, anchor="ma")
    if tamper > 0:
        pen.text((58 + 300 + 125, 196), "bị sửa dữ liệu", 19, RED, tamper, bold=True, anchor="ma")
    bullet(pen, 64, 458, "Mỗi khối lưu mã băm của khối đứng trước nó", appear(t, 5.4))
    bullet(pen, 64, 526, "Sửa một khối → mã băm đổi → mọi liên kết phía sau bị gãy", appear(t, 8.0), RED)


def scene_summary(pen, t):
    pen.text((64, 44), "BÀI 1 · SỔ CÁI PHÂN TÁN", 17, INDIGO, 1, bold=True)
    pen.text((64, 72), "Tóm tắt", 42, INK, 1, bold=True)
    bullet(pen, 64, 200, "Sổ cái phân tán: nhiều nút cùng giữ một cuốn sổ giống nhau", appear(t, 0.4), GREEN)
    bullet(pen, 64, 270, "Ghi sổ cần đa số đồng thuận, không cần tin một bên nào", appear(t, 1.0), GREEN)
    bullet(pen, 64, 340, "Các khối móc nối bằng mã băm nên không thể âm thầm sửa", appear(t, 1.6), GREEN)
    a = appear(t, 2.6)
    pen.box(64, 450, 1152, 110, fill=PANEL, outline=INDIGO, alpha=a, radius=18)
    pen.text((96, 472), "BÀI TIẾP THEO", 16, INDIGO, a, bold=True, bg=PANEL)
    pen.text((96, 500), "Bài 2 · Hàm băm và cây Merkle", 32, INK, a, bold=True, bg=PANEL)


SCENES = [(0, 5, scene_title), (5, 15, scene_central), (15, 27, scene_distributed), (27, 38, scene_chain), (38, VIDEO_SECONDS, scene_summary)]


def render_frame(t, background, background_small):
    start, end, draw_scene = next(s for s in SCENES if s[0] <= t < s[1] or s[1] == VIDEO_SECONDS)
    canvas = background.copy()
    draw_scene(Pen(canvas), t - start)
    pen = Pen(canvas)
    pen.d.rectangle([0, (VH - 6) * SS, VW * SS, VH * SS], fill=PANEL)
    pen.d.rectangle([0, (VH - 6) * SS, int(VW * SS * t / VIDEO_SECONDS), VH * SS], fill=INDIGO)
    pen.text((VW - 64, VH - 44), "© Nguyễn Hoài An · Nexus Copyright", 15, MUTED, 0.8, anchor="ra")
    frame = canvas.reduce(SS)
    fade = min(ease((t - start) / 0.45), ease((end - t) / 0.45) if end < VIDEO_SECONDS else ease((end - t) / 1.2))
    return Image.blend(background_small, frame, fade) if fade < 1 else frame


def render_lesson_video(audio_path, out_path):
    background = make_background()
    background_small = background.reduce(SS)
    process = subprocess.Popen(
        [FFMPEG, "-y", "-hide_banner", "-loglevel", "error",
         "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{VW}x{VH}", "-r", str(FPS), "-i", "-",
         "-i", str(audio_path),
         "-c:v", "libx264", "-preset", "slow", "-crf", "22", "-pix_fmt", "yuv420p",
         "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", str(out_path)],
        stdin=subprocess.PIPE,
    )
    total = VIDEO_SECONDS * FPS
    for index in range(total):
        process.stdin.write(render_frame(index / FPS, background, background_small).tobytes())
        if index % 120 == 0:
            print(f"    video {index}/{total} khung hình", flush=True)
    process.stdin.close()
    if process.wait() != 0:
        raise RuntimeError("ffmpeg không mã hóa được video")


# =============================================================================
# VĂN BẢN
# =============================================================================
def text_excerpt(text):
    """Cùng quy tắc với frontend (lib/preview.js): ~22% đầu, cắt tại cuối dòng."""
    size = len(text)
    take = max(min(400, size // 2), min(1800, round(size * 0.22)))
    cut = text.rfind("\n", int(take * 0.7), take)
    excerpt = text[: cut if cut > 0 else take].rstrip()
    return excerpt, round(len(excerpt) * 100 / max(size, 1))


# =============================================================================
# CHẠY
# =============================================================================
def main():
    manifest = {}

    def entry(key, file, mime, preview=None, poster=None):
        manifest[key] = {"file": file, "type": mime, "preview": preview, "poster": poster}

    print("1/5 Văn bản và mã nguồn...")
    for key, file, mime, fmt in [
        ("solidity", "solidity-co-ban-den-nang-cao.md", "text/markdown", "markdown"),
        ("marketplace", "marketplace-starter.sol", "text/plain", "code"),
        ("essay", "tieu-luan-kinh-te-so.txt", "text/plain", "text"),
    ]:
        text = (OUT / file).read_text(encoding="utf-8")
        excerpt, percent = text_excerpt(text)
        preview_file = f"{Path(file).stem}.preview.txt"
        (OUT / preview_file).write_text(excerpt, encoding="utf-8", newline="\n")
        entry(key, file, mime, {
            "file": preview_file, "type": "text/plain", "kind": "text", "format": fmt,
            "note": f"Trích khoảng {percent}% nội dung",
        })

    print("2/5 Nhạc lo-fi...")
    d_dorian = [57, 60, 62, 64, 65, 67, 69, 72, 74, 76]
    progression = [([50, 53, 57, 60], 38), ([47, 50, 53, 55], 43), ([48, 52, 55, 59], 36), ([45, 48, 52, 55], 33)]
    track = lofi_track(seed=7, bpm=78, bars=16, progression=progression, scale=d_dorian)
    write_wav(TMP / "lofi.wav", track)
    ffmpeg("-i", TMP / "lofi.wav", "-c:a", "libmp3lame", "-b:a", "192k",
           "-metadata", "title=Hà Nội đêm", "-metadata", "artist=Trần Quốc Bình", OUT / "ha-noi-dem-lofi.mp3")
    ffmpeg("-i", TMP / "lofi.wav", "-t", "20", "-af", "afade=t=out:st=18:d=2", "-ac", "1", "-ar", "32000",
           "-c:a", "libmp3lame", "-b:a", "96k", OUT / "ha-noi-dem-lofi.preview.mp3")
    entry("lofi", "ha-noi-dem-lofi.mp3", "audio/mpeg", {
        "file": "ha-noi-dem-lofi.preview.mp3", "type": "audio/mpeg", "kind": "audio",
        "note": f"Nghe thử 20 giây đầu · bản gốc dài {clock(track.shape[0] / SR)}",
    })

    print("3/5 Bộ âm báo...")
    chimes = chime_pack()
    write_wav(OUT / "pixel-chime.wav", chimes)
    ffmpeg("-i", OUT / "pixel-chime.wav", "-t", "3.7", "-af", "afade=t=out:st=3.2:d=0.5", "-ac", "1", "-ar", "32000",
           "-c:a", "libmp3lame", "-b:a", "96k", OUT / "pixel-chime.preview.mp3")
    entry("chime", "pixel-chime.wav", "audio/wav", {
        "file": "pixel-chime.preview.mp3", "type": "audio/mpeg", "kind": "audio",
        "note": f"Nghe thử 2 trong 4 âm báo · bản gốc dài {clock(chimes.shape[0] / SR)}",
    })

    print("4/5 Tranh số...")
    for key, file, painter in [
        ("sunrise", "binh-minh-tren-nui.png", sunrise_painting),
        ("oldquarter", "pho-co-len-den.png", old_quarter_painting),
    ]:
        image = painter()
        image.save(OUT / file, optimize=True)
        preview_file = f"{Path(file).stem}.preview.jpg"
        watermarked_preview(image).save(OUT / preview_file, quality=72, optimize=True)
        entry(key, file, "image/png", {
            "file": preview_file, "type": "image/jpeg", "kind": "image",
            "note": f"Ảnh thu nhỏ có watermark · bản gốc {image.width}×{image.height}",
        })

    print("5/5 Video bài giảng...")
    c_major = [60, 62, 64, 67, 69, 72, 74, 76, 79]
    calm = [([48, 52, 55, 59], 36), ([45, 48, 52, 55], 33), ([41, 45, 48, 52], 41), ([43, 47, 50, 53], 43)]
    music = lofi_track(seed=19, bpm=84, bars=16, progression=calm, scale=c_major, length=VIDEO_SECONDS) * 0.6
    write_wav(TMP / "lesson.wav", music)
    video = OUT / "blockchain-bai-1-so-cai-phan-tan.mp4"
    render_lesson_video(TMP / "lesson.wav", video)
    clip = 12
    watermark = "drawtext=fontfile='{}':text='{}':fontcolor=white@0.35:fontsize=22:x=(w-text_w)/2:y=h*0.46".format(
        FONT_BOLD.replace("\\", "/").replace(":", "\\:"), WATERMARK)
    ffmpeg("-i", video, "-t", clip, "-vf", f"scale=640:-2,{watermark},fade=t=out:st={clip - 1}:d=1",
           "-af", f"afade=t=out:st={clip - 1}:d=1", "-c:v", "libx264", "-preset", "slow", "-crf", "30",
           "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "64k", "-ac", "1", "-movflags", "+faststart",
           OUT / "blockchain-bai-1-so-cai-phan-tan.preview.mp4")
    ffmpeg("-ss", "3.5", "-i", video, "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4",
           OUT / "blockchain-bai-1-so-cai-phan-tan.poster.jpg")
    entry("lesson", video.name, "video/mp4", {
        "file": "blockchain-bai-1-so-cai-phan-tan.preview.mp4", "type": "video/mp4", "kind": "video",
        "note": f"Xem thử {clip} giây đầu, độ phân giải thấp · bản gốc dài {clock(VIDEO_SECONDS)}",
    }, poster="blockchain-bai-1-so-cai-phan-tan.poster.jpg")

    (OUT / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    for item in sorted(OUT.iterdir()):
        print(f"  {item.stat().st_size / 1024:9.1f} KB  {item.name}")
    for item in TMP.iterdir():
        item.unlink()
    TMP.rmdir()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()

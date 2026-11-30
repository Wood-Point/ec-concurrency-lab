"""Locally generated SVG product illustrations.

No external image hosts are used. Each illustration is generated from a small
palette + shape recipe so the entire storefront works offline.
"""

from __future__ import annotations

from fastapi import APIRouter, Query, Response

router = APIRouter(prefix="/art", tags=["art"])

ART: dict[str, dict] = {
    "hotate": {
        "label": "北海道 ほたて",
        "sub": "HOKKAIDO SCALLOP",
        "bg1": "#e7f5fa",
        "bg2": "#b9e1f0",
        "accent": "#f08a5d",
        "ink": "#174b63",
    },
    "matcha": {
        "label": "宇治 抹茶",
        "sub": "UJI MATCHA TERRINE",
        "bg1": "#eef4df",
        "bg2": "#c7d9a8",
        "accent": "#5d7c3a",
        "ink": "#31451e",
    },
    "earbuds": {
        "label": "SORA Pod Pro",
        "sub": "WIRELESS AUDIO",
        "bg1": "#e8edf7",
        "bg2": "#b8c6e2",
        "accent": "#ff5c5c",
        "ink": "#202b46",
    },
    "console": {
        "label": "NEBULA X",
        "sub": "NEXT-GEN CONSOLE",
        "bg1": "#ece8ff",
        "bg2": "#b9afe8",
        "accent": "#ff4f9a",
        "ink": "#281b53",
    },
    "figure": {
        "label": "星海のリリィ",
        "sub": "1/7 SCALE FIGURE",
        "bg1": "#fff1e6",
        "bg2": "#f7c5b5",
        "accent": "#d23f57",
        "ink": "#5b263e",
    },
    "wallet": {
        "label": "西陣織 長財布",
        "sub": "NISHIJIN CRAFTS",
        "bg1": "#f5ede2",
        "bg2": "#ddc6a6",
        "accent": "#9e2b25",
        "ink": "#3e2b1e",
    },
    "sneakers": {
        "label": "KAZE 3",
        "sub": "LIGHT RUNNING",
        "bg1": "#eaf6f1",
        "bg2": "#b9ded0",
        "accent": "#ff7a3d",
        "ink": "#1f4b3f",
    },
    "skincare": {
        "label": "KOMEKO",
        "sub": "RICE BRAN CARE",
        "bg1": "#fdf0ec",
        "bg2": "#f3cfc4",
        "accent": "#b65d5d",
        "ink": "#5d2b2b",
    },
    "rice": {
        "label": "山形 有機玄米",
        "sub": "ORGANIC BROWN RICE",
        "bg1": "#f6f2e4",
        "bg2": "#ded3b4",
        "accent": "#7a8f4e",
        "ink": "#3e4225",
    },
    "backpack": {
        "label": "帆布リュック",
        "sub": "CANVAS DAYPACK",
        "bg1": "#eef0e8",
        "bg2": "#c8cdb9",
        "accent": "#a8613d",
        "ink": "#363b2b",
    },
    "watch": {
        "label": "LUMEN S2",
        "sub": "SMART HEALTH WATCH",
        "bg1": "#eef3f7",
        "bg2": "#b9cbd8",
        "accent": "#35a186",
        "ink": "#18303c",
    },
    "diffuser": {
        "label": "ひのきアロマ",
        "sub": "HINOKI DIFFUSER",
        "bg1": "#f6efe7",
        "bg2": "#decfbc",
        "accent": "#8b6245",
        "ink": "#443223",
    },
    "cherry": {
        "label": "佐藤錦 さくらんぼ",
        "sub": "YAMAGATA CHERRY",
        "bg1": "#fff0f0",
        "bg2": "#f4c2c4",
        "accent": "#b20f2e",
        "ink": "#591c2b",
    },
    "books": {
        "label": "星降る街の魔法使い",
        "sub": "MANGA COLLECTION",
        "bg1": "#eef1ff",
        "bg2": "#c5c8ea",
        "accent": "#5b5db3",
        "ink": "#23254c",
    },
    "default": {
        "label": "SAKURA MART",
        "sub": "SIMULATED GOODS",
        "bg1": "#f7efe9",
        "bg2": "#e5c7c1",
        "accent": "#c62828",
        "ink": "#421616",
    },
}


def _shape(key: str, accent: str, ink: str) -> str:
    """Return a simple vector product illustration for a key."""
    if key == "hotate":
        return f"""
        <g transform="translate(400 370)">
          <path d="M-190 40 C-150 -120 150 -120 190 40 C110 130 -110 130 -190 40 Z" fill="#faf3e5" stroke="{ink}" stroke-width="7"/>
          <path d="M-140 25 C-90 -50 90 -50 140 25" fill="none" stroke="{accent}" stroke-width="8" opacity=".6"/>
          <path d="M-100 35 L-62 -35 M-55 48 L-28 -50 M0 52 L0 -58 M55 48 L28 -50 M100 35 L62 -35" stroke="{ink}" stroke-width="4" opacity=".22"/>
          <circle cx="-160" cy="52" r="28" fill="{accent}"/>
          <circle cx="160" cy="52" r="28" fill="{accent}"/>
          <circle cx="0" cy="-82" r="18" fill="{accent}" opacity=".75"/>
        </g>"""
    if key == "matcha":
        return f"""
        <g transform="translate(400 370)">
          <rect x="-150" y="-20" width="300" height="150" rx="22" fill="#fbf7ec" stroke="{ink}" stroke-width="7"/>
          <rect x="-150" y="-20" width="300" height="48" rx="18" fill="#658545"/>
          <path d="M-150 28 C-80 78 80 20 150 62 L150 130 L-150 130 Z" fill="#8ca65b" opacity=".55"/>
          <ellipse cx="0" cy="-26" rx="130" ry="36" fill="#d8e8bf"/>
          <path d="M-84 -34 C-20 -62 30 -10 90 -42" stroke="{ink}" stroke-width="4" fill="none" opacity=".35"/>
          <circle cx="-42" cy="-28" r="14" fill="{accent}"/>
          <circle cx="44" cy="-42" r="8" fill="{accent}" opacity=".7"/>
          <path d="M-140 28 C-80 78 80 20 140 56" stroke="#f1e8d4" stroke-width="5" fill="none" opacity=".8"/>
        </g>"""
    if key == "earbuds":
        return f"""
        <g transform="translate(400 370)">
          <rect x="-130" y="-20" width="260" height="190" rx="74" fill="#fbfbfd" stroke="{ink}" stroke-width="7"/>
          <path d="M-130 60 C-30 110 30 110 130 60" fill="none" stroke="{accent}" stroke-width="8" opacity=".5"/>
          <g transform="translate(-72 -75)">
            <path d="M0 0 C55 -10 70 26 25 52 C-10 70 -40 35 -30 12 C-24 -2 -12 -4 0 0Z" fill="{ink}"/>
            <rect x="-26" y="35" width="20" height="85" rx="10" fill="{ink}" transform="rotate(18 -10 60)"/>
            <circle cx="5" cy="20" r="10" fill="{accent}"/>
          </g>
          <g transform="translate(76 -75) scale(-1 1)">
            <path d="M0 0 C55 -10 70 26 25 52 C-10 70 -40 35 -30 12 C-24 -2 -12 -4 0 0Z" fill="{ink}"/>
            <rect x="-26" y="35" width="20" height="85" rx="10" fill="{ink}" transform="rotate(18 -10 60)"/>
            <circle cx="5" cy="20" r="10" fill="{accent}"/>
          </g>
        </g>"""
    if key == "console":
        return f"""
        <g transform="translate(400 365) rotate(-6)">
          <rect x="-180" y="-112" width="360" height="222" rx="34" fill="#2f2857" stroke="{ink}" stroke-width="7"/>
          <rect x="-148" y="-74" width="296" height="142" rx="18" fill="#100d26"/>
          <path d="M-130 20 C-40 -50 30 58 118 -20" stroke="{accent}" stroke-width="8" fill="none"/>
          <circle cx="112" cy="26" r="15" fill="#7ce0d3"/>
          <circle cx="-116" cy="-36" r="11" fill="#f3d477"/>
          <rect x="-210" y="16" width="55" height="160" rx="27" fill="{accent}" stroke="{ink}" stroke-width="6"/>
          <rect x="155" y="16" width="55" height="160" rx="27" fill="{accent}" stroke="{ink}" stroke-width="6"/>
          <circle cx="-183" cy="65" r="15" fill="{ink}" opacity=".65"/>
          <circle cx="183" cy="65" r="15" fill="{ink}" opacity=".65"/>
        </g>"""
    if key == "figure":
        return f"""
        <g transform="translate(400 325)">
          <circle cx="0" cy="-155" r="72" fill="#f8d9c9" stroke="{ink}" stroke-width="5"/>
          <path d="M-80 -180 C-70 -260 70 -260 80 -180 C50 -225 -50 -225 -80 -180Z" fill="#4c3152"/>
          <path d="M-92 -82 C-20 -110 20 -110 92 -82 C110 30 125 155 80 210 L-80 210 C-125 155 -110 30 -92 -82Z" fill="{accent}" stroke="{ink}" stroke-width="5"/>
          <path d="M-92 -82 C-130 20 -150 110 -125 205" stroke="{ink}" stroke-width="4" fill="none" opacity=".3"/>
          <path d="M92 -82 C130 20 150 110 125 205" stroke="{ink}" stroke-width="4" fill="none" opacity=".3"/>
          <circle cx="-45" cy="-160" r="6" fill="{ink}"/>
          <circle cx="45" cy="-160" r="6" fill="{ink}"/>
          <path d="M-22 -133 C-8 -119 8 -119 22 -133" stroke="{ink}" stroke-width="4" fill="none"/>
          <path d="M0 -260 L18 -288 L36 -260" fill="#f3c85b"/>
        </g>"""
    if key == "wallet":
        return f"""
        <g transform="translate(400 375) rotate(-5)">
          <rect x="-220" y="-95" width="440" height="205" rx="24" fill="#2d2320" stroke="{ink}" stroke-width="7"/>
          <path d="M-220 -30 L220 -30" stroke="{accent}" stroke-width="6"/>
          <path d="M-220 35 L220 35" stroke="#c9a16b" stroke-width="2" stroke-dasharray="8 8" opacity=".7"/>
          <path d="M-160 -55 h72 v40 h-72z M-60 -55 h72 v40 h-72z M40 -55 h72 v40 h-72z" fill="{accent}" opacity=".55"/>
          <rect x="125" y="-18" width="105" height="78" rx="14" fill="#3c302b" stroke="#c9a16b" stroke-width="3"/>
          <circle cx="196" cy="21" r="12" fill="#e2bf83"/>
          <path d="M-200 55 h90" stroke="#e2bf83" stroke-width="3"/>
        </g>"""
    if key == "sneakers":
        return f"""
        <g transform="translate(410 390) rotate(-8)">
          <path d="M-235 30 C-185 -70 -120 -35 -82 -95 C-55 -140 5 -105 12 -45 C80 25 160 15 220 85 C250 120 220 155 160 155 L-195 155 C-245 155 -265 90 -235 30Z" fill="#fbfaf5" stroke="{ink}" stroke-width="8"/>
          <path d="M-220 100 C-100 100 100 70 235 128" stroke="{accent}" stroke-width="18" fill="none" opacity=".8"/>
          <path d="M-80 -60 C-40 -15 30 15 90 8 M-45 -32 C-10 5 45 25 100 20" stroke="{ink}" stroke-width="4" fill="none" opacity=".3"/>
          <path d="M120 85 C165 88 190 110 215 124" stroke="{ink}" stroke-width="4" fill="none"/>
        </g>"""
    if key == "skincare":
        return f"""
        <g transform="translate(400 380)">
          <rect x="-160" y="-130" width="125" height="285" rx="24" fill="#fbf4ef" stroke="{ink}" stroke-width="6"/>
          <rect x="-145" y="-190" width="95" height="65" rx="16" fill="#d8a39c" stroke="{ink}" stroke-width="5"/>
          <rect x="-148" y="10" width="100" height="90" rx="12" fill="#fff7f3" stroke="{ink}" stroke-width="3"/>
          <text x="-98" y="68" font-size="22" text-anchor="middle" fill="{ink}" font-family="sans-serif">LOTION</text>
          <rect x="45" y="-65" width="130" height="220" rx="24" fill="#f2dcd4" stroke="{ink}" stroke-width="6"/>
          <rect x="65" y="-125" width="88" height="70" rx="12" fill="#9f655f" stroke="{ink}" stroke-width="5"/>
          <text x="110" y="70" font-size="22" text-anchor="middle" fill="{ink}" font-family="sans-serif">MILK</text>
          <path d="M-30 175 C-10 150 20 165 40 140" stroke="{accent}" stroke-width="5" fill="none"/>
          <circle cx="20" cy="-205" r="6" fill="{accent}"/>
          <circle cx="42" cy="-222" r="4" fill="{accent}" opacity=".6"/>
        </g>"""
    if key == "rice":
        return f"""
        <g transform="translate(400 380)">
          <path d="M-150 -130 L150 -130 L180 190 L-180 190 Z" fill="#efe4c7" stroke="{ink}" stroke-width="7"/>
          <path d="M-150 -130 C-105 -175 105 -175 150 -130" fill="#f7eed8" stroke="{ink}" stroke-width="6"/>
          <rect x="-80" y="-38" width="160" height="150" rx="12" fill="#f8f2df" stroke="{ink}" stroke-width="4"/>
          <text x="0" y="15" text-anchor="middle" font-size="28" font-family="sans-serif" fill="{ink}">有機玄米</text>
          <text x="0" y="55" text-anchor="middle" font-size="20" font-family="sans-serif" fill="{accent}">5 KG</text>
          <g fill="{accent}" opacity=".6">
            <ellipse cx="-130" cy="100" rx="8" ry="15" transform="rotate(-20 -130 100)"/>
            <ellipse cx="-105" cy="145" rx="8" ry="15" transform="rotate(25 -105 145)"/>
            <ellipse cx="130" cy="110" rx="8" ry="15" transform="rotate(20 130 110)"/>
            <ellipse cx="105" cy="155" rx="8" ry="15" transform="rotate(-25 105 155)"/>
          </g>
        </g>"""
    if key == "backpack":
        return f"""
        <g transform="translate(400 380)">
          <path d="M-120 -150 C-120 -215 120 -215 120 -150" fill="none" stroke="{ink}" stroke-width="16"/>
          <rect x="-155" y="-115" width="310" height="300" rx="72" fill="#7e8b67" stroke="{ink}" stroke-width="7"/>
          <rect x="-95" y="-72" width="190" height="160" rx="38" fill="#aab38e" stroke="{ink}" stroke-width="4"/>
          <path d="M-155 0 C-195 75 -165 150 -115 178" fill="none" stroke="{ink}" stroke-width="20" opacity=".55"/>
          <path d="M155 0 C195 75 165 150 115 178" fill="none" stroke="{ink}" stroke-width="20" opacity=".55"/>
          <rect x="-25" y="-118" width="50" height="45" rx="8" fill="#b46f43"/>
          <circle cx="0" cy="105" r="18" fill="#e0bd72" stroke="{ink}" stroke-width="4"/>
        </g>"""
    if key == "watch":
        return f"""
        <g transform="translate(400 360)">
          <rect x="-78" y="-250" width="156" height="185" rx="42" fill="#465a69" stroke="{ink}" stroke-width="5"/>
          <rect x="-78" y="65" width="156" height="185" rx="42" fill="#465a69" stroke="{ink}" stroke-width="5"/>
          <rect x="-135" y="-105" width="270" height="210" rx="58" fill="#151f27" stroke="{ink}" stroke-width="7"/>
          <rect x="-112" y="-82" width="224" height="164" rx="42" fill="#183a36"/>
          <circle cx="0" cy="0" r="55" fill="none" stroke="{accent}" stroke-width="9" stroke-dasharray="240 100"/>
          <path d="M0 -30 L0 0 L35 25" stroke="#f0fffb" stroke-width="7" fill="none"/>
          <circle cx="0" cy="0" r="8" fill="#f0fffb"/>
          <text x="0" y="145" text-anchor="middle" font-size="20" fill="#f0fffb" font-family="sans-serif">LUMEN</text>
        </g>"""
    if key == "diffuser":
        return f"""
        <g transform="translate(400 375)">
          <path d="M-125 50 C-110 180 110 180 125 50 Z" fill="#d9c3a5" stroke="{ink}" stroke-width="7"/>
          <ellipse cx="0" cy="50" rx="125" ry="35" fill="#edddc6" stroke="{ink}" stroke-width="5"/>
          <path d="M-70 -15 C-100 -95 -40 -135 0 -205 C40 -135 100 -95 70 -15" fill="#f4e8d8" stroke="{ink}" stroke-width="6" opacity=".9"/>
          <path d="M-40 -50 C-60 -100 0 -135 15 -175" fill="none" stroke="#94a9a1" stroke-width="5" opacity=".6"/>
          <path d="M25 -55 C15 -95 45 -125 40 -155" fill="none" stroke="#94a9a1" stroke-width="4" opacity=".5"/>
          <path d="M-75 115 C-30 140 30 140 75 115" stroke="{accent}" stroke-width="5" fill="none"/>
          <rect x="-55" y="95" width="110" height="45" rx="23" fill="#8b6245" opacity=".8"/>
          <circle cx="0" cy="118" r="9" fill="#f3e5cd"/>
        </g>"""
    if key == "cherry":
        return f"""
        <g transform="translate(400 350)">
          <path d="M-20 -170 C-100 -100 -80 40 -115 110" stroke="#4e6c32" stroke-width="10" fill="none"/>
          <path d="M0 -175 C60 -100 60 25 75 100" stroke="#4e6c32" stroke-width="10" fill="none"/>
          <path d="M-10 -180 C50 -220 120 -215 170 -170 C110 -130 40 -135 -10 -180Z" fill="#7e9b4e" stroke="{ink}" stroke-width="4"/>
          <circle cx="-120" cy="135" r="75" fill="{accent}" stroke="{ink}" stroke-width="6"/>
          <circle cx="75" cy="130" r="68" fill="#d22c43" stroke="{ink}" stroke-width="6"/>
          <circle cx="-143" cy="112" r="18" fill="#ff8c98" opacity=".55"/>
          <circle cx="51" cy="108" r="14" fill="#ff8c98" opacity=".55"/>
        </g>"""
    if key == "books":
        return f"""
        <g transform="translate(400 370) rotate(-3)">
          <g transform="translate(-15 80) rotate(-8)">
            <rect x="-190" y="-35" width="360" height="78" rx="10" fill="#ece8db" stroke="{ink}" stroke-width="5"/>
            <path d="M-165 -35 v78 M150 -35 v78" stroke="#b6a88d" stroke-width="3"/>
          </g>
          <g transform="translate(0 10) rotate(4)">
            <rect x="-170" y="-55" width="340" height="95" rx="10" fill="#cdd2ef" stroke="{ink}" stroke-width="5"/>
            <rect x="-125" y="-55" width="30" height="95" fill="{accent}" opacity=".8"/>
            <text x="25" y="8" text-anchor="middle" font-size="24" font-family="sans-serif" fill="{ink}">星降る街の</text>
            <text x="25" y="34" text-anchor="middle" font-size="20" font-family="sans-serif" fill="{ink}">魔法使い 全20巻</text>
          </g>
          <g transform="translate(20 -70) rotate(-4)">
            <rect x="-150" y="-45" width="300" height="90" rx="10" fill="#f5efe3" stroke="{ink}" stroke-width="5"/>
            <path d="M-100 -45 v90" stroke="{accent}" stroke-width="8" opacity=".7"/>
          </g>
          <path d="M-210 -115 L-180 -130 L-150 -115" stroke="#d8b25c" stroke-width="5" fill="none"/>
          <circle cx="170" cy="-150" r="8" fill="#d8b25c"/>
        </g>"""
    return f"""
    <g transform="translate(400 370)">
      <rect x="-170" y="-150" width="340" height="300" rx="36" fill="#f7efe9" stroke="{ink}" stroke-width="7"/>
      <text x="0" y="20" text-anchor="middle" font-size="44" font-family="sans-serif" fill="{ink}">桜</text>
    </g>"""


@router.get("/{image_key}.svg", include_in_schema=False)
async def product_art(
    image_key: str,
    view: str = Query("front", pattern="^(front|side|detail|thumb)$"),
) -> Response:
    art = ART.get(image_key, ART["default"])
    inner = _shape(image_key, art["accent"], art["ink"])
    transform = ""
    extra_label = True
    if view == "side":
        transform = "translate(800 0) scale(-1 1)"
        extra_label = False
    elif view == "detail":
        transform = "translate(-120 -80) scale(1.35)"
        extra_label = False
    elif view == "thumb":
        transform = "translate(80 60) scale(.84)"

    dots = "".join(
        f'<circle cx="{x}" cy="{y}" r="{r}" fill="{art["accent"]}" opacity="{opacity}"/>'
        for x, y, r, opacity in [
            (90, 110, 8, 0.28),
            (710, 140, 16, 0.18),
            (660, 690, 10, 0.3),
            (130, 620, 20, 0.15),
            (720, 420, 5, 0.35),
        ]
    )
    labels = (
        f"""
        <g>
          <rect x="56" y="608" width="688" height="132" rx="28" fill="#ffffff" opacity=".82"/>
          <text x="92" y="665" font-size="38" font-family="'Yu Gothic','Hiragino Kaku Gothic ProN','Noto Sans JP',sans-serif" font-weight="700" fill="{art['ink']}">{art['label']}</text>
          <text x="94" y="704" font-size="18" letter-spacing="3" font-family="'Arial Narrow',sans-serif" fill="{art['accent']}">{art['sub']}</text>
          <text x="704" y="699" text-anchor="end" font-size="15" letter-spacing="2" font-family="sans-serif" fill="{art['ink']}" opacity=".55">SIMULATION</text>
        </g>"""
        if extra_label
        else ""
    )
    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800" role="img" aria-label="{art['label']}（模拟商品图）">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="{art['bg1']}"/>
          <stop offset="1" stop-color="{art['bg2']}"/>
        </linearGradient>
        <pattern id="grid" width="44" height="44" patternUnits="userSpaceOnUse">
          <path d="M44 0 H0 V44" fill="none" stroke="{art['ink']}" stroke-width="1" opacity=".055"/>
        </pattern>
        <filter id="shadow" x="-30%" y="-30%" width="160%" height="160%">
          <feDropShadow dx="0" dy="20" stdDeviation="18" flood-color="{art['ink']}" flood-opacity=".18"/>
        </filter>
      </defs>
      <rect width="800" height="800" fill="url(#bg)"/>
      <rect width="800" height="800" fill="url(#grid)"/>
      <circle cx="400" cy="330" r="270" fill="#fff" opacity=".23"/>
      {dots}
      <g filter="url(#shadow)" transform="{transform}">{inner}</g>
      {labels}
      <g transform="translate(56 54)">
        <rect width="142" height="34" rx="17" fill="{art['ink']}" opacity=".85"/>
        <text x="71" y="23" text-anchor="middle" font-size="13" font-family="sans-serif" fill="#fff" letter-spacing="2">SAKURA MART</text>
      </g>
    </svg>"""
    return Response(
        content=svg,
        media_type="image/svg+xml",
        headers={"Cache-Control": "public, max-age=3600"},
    )

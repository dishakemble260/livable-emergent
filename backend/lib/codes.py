"""Configurable code generator (Settings → Item codes). Codes are unique across stock items, assets and catalogs."""

import re

from lib.db import db
from models.settings import Settings

TOKENS = ("{PREFIX}", "{DIV}", "{CAT}", "{MRPBAND}", "{DISC}", "{SERIAL}")


def _abbr(text: str, n: int = 3) -> str:
    letters = re.sub(r"[^A-Za-z]", "", text or "").upper()
    return (letters[:n] or "GEN").ljust(n, "X")


def mrp_band(mrp: float) -> str:
    """A = under ₹1,000, B = ₹1,000–1,999 … Z = ₹25,000 and above (selling price, never cost)."""
    return chr(ord("A") + min(25, int(max(mrp, 0) // 1000)))


def render_head_tail(s: Settings, *, prefix: str | None = None, division: str = "", category: str = "", mrp: float = 0,
                     discountable: bool = True) -> tuple[str, str]:
    t = s.code_template if "{SERIAL}" in s.code_template else s.code_template + "{SERIAL}"
    rep = {"{PREFIX}": prefix if prefix is not None else s.code_prefix, "{DIV}": _abbr(division, 2), "{CAT}": _abbr(category),
           "{MRPBAND}": mrp_band(mrp), "{DISC}": "D" if discountable else "N"}
    for k, v in rep.items():
        t = t.replace(k, v)
    head, _, tail = t.partition("{SERIAL}")
    return head, tail


async def taken_codes() -> set[str]:
    codes = {d["code"] async for d in db.products.find({}, {"code": 1}) if d.get("code")}
    codes |= {d["code"] async for d in db.assets.find({}, {"code": 1}) if d.get("code")}
    return codes


async def next_codes(s: Settings, count: int = 1, taken: set[str] | None = None, **kw) -> list[str]:
    taken = taken if taken is not None else await taken_codes()
    head, tail = render_head_tail(s, **kw)
    rx = re.compile(f"^{re.escape(head)}(\\d+){re.escape(tail)}$")
    seq = max([int(m.group(1)) for c in taken if (m := rx.match(c))], default=0)
    out = []
    while len(out) < count:
        seq += 1
        code = f"{head}{seq:0{s.serial_digits}d}{tail}"
        if code not in taken:
            out.append(code)
            taken.add(code)
    return out

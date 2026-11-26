"""Company logo: a company admin can PUT a small PNG data URL on their own trial company
(logo appears on GET /companies and is cleared by DELETE); a non-admin (staff) gets 403
attempting it on the company they belong to (no write happens there).
"""
import base64
import zlib

import httpx

from tests.helpers_clerk import auth_headers, get_tokens

API = "http://localhost:8001/api"


def _tiny_png_data_url() -> str:
    """8x8 PNG with real pixel variation (not a solid color), per image testing rules."""
    width, height = 8, 8
    rows = []
    for y in range(height):
        row = bytearray([0])  # filter type 0
        for x in range(width):
            row += bytes([(x * 30) % 256, (y * 30) % 256, ((x + y) * 20) % 256])
        rows.append(bytes(row))
    raw = b"".join(rows)

    def chunk(tag: bytes, data: bytes) -> bytes:
        c = tag + data
        return len(data).to_bytes(4, "big") + c + (zlib.crc32(c) & 0xFFFFFFFF).to_bytes(4, "big")

    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = width.to_bytes(4, "big") + height.to_bytes(4, "big") + bytes([8, 2, 0, 0, 0])
    idat = zlib.compress(raw)
    png = sig + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")
    return "data:image/png;base64," + base64.b64encode(png).decode()


def test_admin_uploads_and_removes_logo_on_own_company():
    tokens = get_tokens()
    h = auth_headers(tokens, "pending")
    created = httpx.post(f"{API}/companies", json={"name": "tscheck-logo-co"}, headers=h, timeout=30)
    assert created.status_code == 200, created.text
    co = created.json()
    h2 = {**h, "X-Company-Id": co["id"]}

    try:
        data_url = _tiny_png_data_url()
        r = httpx.put(f"{API}/company/logo", headers=h2, timeout=30, json={"data_url": data_url})
        assert r.status_code == 200, r.text
        assert r.json()["logo"] == data_url

        companies = httpx.get(f"{API}/companies", headers=h, timeout=30).json()
        mine = next(c for c in companies if c["id"] == co["id"])
        assert mine["logo"] == data_url, mine

        r2 = httpx.delete(f"{API}/company/logo", headers=h2, timeout=30)
        assert r2.status_code == 200, r2.text
        assert r2.json()["logo"] == ""
    finally:
        httpx.patch(f"{API}/companies/{co['id']}", json={"archived": True}, headers=h, timeout=30)


def test_staff_gets_403_on_logo():
    tokens = get_tokens()
    h = {**auth_headers(tokens, "staff"), "X-Company-Id": tokens["company_main"]}
    r = httpx.put(f"{API}/company/logo", headers=h, timeout=30, json={"data_url": _tiny_png_data_url()})
    assert r.status_code == 403, r.text

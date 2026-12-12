"""Tests for the QR code endpoints."""

import io
import re
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor, TimeoutError
from typing import Any
from urllib.parse import unquote
from xml.etree import ElementTree

import httpx
import pytest
import qrcode
from fastapi.testclient import TestClient
from PIL import Image
from qrcode.constants import ERROR_CORRECT_Q
from sqlalchemy import event, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal, engine
from app.models import Form, FormStatus, QRCode, Response, User
from app.schemas.qr_code import ImageFormat
from app.services import form_service, qr_code_service

API = "/api/v1"
ORIGIN = "http://localhost:3000"
Json = dict[str, Any]

# Method, path and body of every endpoint.
FORM_ENDPOINTS = [
    ("GET", "/forms/{id}/qr-codes", None),
    ("POST", "/forms/{id}/qr-codes", {"label": "Table 1"}),
]
QR_ENDPOINTS = [("GET", "/qr-codes/{id}/image", None), ("DELETE", "/qr-codes/{id}", None)]


class Api:
    """The QR code API as seen by one user."""

    def __init__(self, client: TestClient, headers: dict[str, str]) -> None:
        self.client, self.headers = client, headers

    def send(self, method: str, path: str, expect: int = 200, **kwargs: Any) -> httpx.Response:
        response = self.client.request(method, API + path, headers=self.headers, **kwargs)
        assert response.status_code == expect, response.text
        return response

    def create(self, form: Form, label: str = "Table 1") -> Json:
        path = f"/forms/{form.id}/qr-codes"
        return self.send("POST", path, 201, json={"label": label}).json()

    def list(self, form: Form) -> list[Json]:
        return self.send("GET", f"/forms/{form.id}/qr-codes").json()

    def image(self, qr_code: Json, **params: str) -> httpx.Response:
        return self.send("GET", f"/qr-codes/{qr_code['id']}/image", params=params)


@pytest.fixture
def api(client: TestClient, user: User, as_user: Callable[[User], dict[str, str]]) -> Api:
    return Api(client, as_user(user))


@pytest.fixture
def other_api(
    client: TestClient, other_user: User, as_user: Callable[[User], dict[str, str]]
) -> Api:
    return Api(client, as_user(other_user))


@pytest.fixture
def make_form(db: Session, user: User) -> Callable[..., Form]:
    def _make(owner: User = user, **fields: Any) -> Form:
        form = Form(user_id=owner.id, title="Cafe feedback", **fields)
        db.add(form)
        db.commit()
        return form

    return _make


@pytest.fixture
def form(make_form: Callable[..., Form]) -> Form:
    return make_form()


@pytest.fixture
def statements() -> Iterator[list[str]]:
    """Collect the SQL statements that run during the test."""
    seen: list[str] = []

    def _record(_conn: Any, _cursor: Any, statement: str, *_: Any) -> None:
        seen.append(statement)

    event.listen(engine, "before_cursor_execute", _record)
    yield seen
    event.remove(engine, "before_cursor_execute", _record)


def expected_modules(url: str) -> list[list[bool]]:
    """The QR matrix of the URL at level Q, including a quiet zone of four modules."""
    code = qrcode.QRCode(error_correction=ERROR_CORRECT_Q, border=4)
    code.add_data(url)
    code.make(fit=True)
    return [[bool(module) for module in row] for row in code.get_matrix()]


# --- Access -----------------------------------------------------------------


@pytest.mark.parametrize(("method", "path", "body"), FORM_ENDPOINTS + QR_ENDPOINTS)
def test_requires_login(raw_client: TestClient, method: str, path: str, body: Json | None) -> None:
    response = raw_client.request(method, API + path.format(id=1), json=body)
    assert response.status_code == 401
    assert response.json()["code"] == "UNAUTHORIZED"


@pytest.mark.parametrize(("method", "path", "body"), FORM_ENDPOINTS)
def test_other_users_form_is_not_found(
    api: Api, other_api: Api, form: Form, method: str, path: str, body: Json | None
) -> None:
    qr_code = api.create(form)
    error = other_api.send(method, path.format(id=form.id), 404, json=body).json()
    assert error == {"detail": "Form not found", "code": "NOT_FOUND"}
    assert api.list(form) == [qr_code]


@pytest.mark.parametrize(("method", "path", "body"), QR_ENDPOINTS)
def test_other_users_qr_code_is_not_found(
    api: Api, other_api: Api, form: Form, method: str, path: str, body: Json | None
) -> None:
    qr_code = api.create(form)
    error = other_api.send(method, path.format(id=qr_code["id"]), 404, json=body).json()
    missing = other_api.send(method, path.format(id=999), 404, json=body).json()
    assert error == missing == {"detail": "QR code not found", "code": "NOT_FOUND"}
    assert api.list(form) == [qr_code]


@pytest.mark.parametrize("item_id", [0, -1, 999, 2**31, 10**30])
@pytest.mark.parametrize(("method", "path", "body"), FORM_ENDPOINTS + QR_ENDPOINTS)
def test_missing_id(api: Api, method: str, path: str, body: Json | None, item_id: int) -> None:
    api.send(method, path.format(id=item_id), 404, json=body)


# --- Create -----------------------------------------------------------------


def test_create(api: Api, form: Form, db: Session) -> None:
    qr_code = api.create(form, "  Table 4  ")
    stored = db.scalars(select(QRCode)).one()
    assert qr_code == {
        "id": stored.id,
        "form_id": form.id,
        "label": "Table 4",
        "url": f"{ORIGIN}/f/{form.public_id}?src={stored.token}",
        "scan_count": 0,
        "response_count": 0,
        "created_at": qr_code["created_at"],
    }
    assert api.list(form) == [qr_code]


@pytest.mark.parametrize("status", list(FormStatus))
def test_create_for_any_form_status(
    api: Api, make_form: Callable[..., Form], status: FormStatus
) -> None:
    api.create(make_form(status=status))


def test_same_label_gets_its_own_url(api: Api, form: Form) -> None:
    assert api.create(form)["url"] != api.create(form)["url"]


@pytest.mark.parametrize("label", ["x", "x" * 100, "😀" * 100, "मेज़ नंबर 4", " " + "x" * 100 + " "])
def test_valid_labels(api: Api, form: Form, label: str) -> None:
    assert api.create(form, label)["label"] == label.strip()


@pytest.mark.parametrize(
    "body",
    [
        {},
        {"label": None},
        {"label": 4},
        {"label": ""},
        {"label": " \t\n\u00a0"},
        {"label": "\u200b\u200d"},
        {"label": "x" * 101},
        {"label": "Table\x004"},
    ],
)
def test_invalid_labels(api: Api, form: Form, body: Json) -> None:
    api.send("POST", f"/forms/{form.id}/qr-codes", 422, json=body)
    assert api.list(form) == []


def test_lone_surrogate_in_label(api: Api, form: Form) -> None:
    api.send("POST", f"/forms/{form.id}/qr-codes", 422, content=b'{"label": "\\ud800"}')


def test_limit_per_form(
    api: Api, make_form: Callable[..., Form], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(qr_code_service, "MAX_QR_CODES_PER_FORM", 2)
    full, other = make_form(), make_form()
    first = api.create(full)
    api.create(full)
    error = api.send("POST", f"/forms/{full.id}/qr-codes", 409, json={"label": "x"}).json()
    assert error["code"] == "QR_CODE_LIMIT_REACHED"
    api.create(other)
    api.send("DELETE", f"/qr-codes/{first['id']}", 204)
    api.create(full)


def test_limit_holds_for_simultaneous_requests(
    api: Api, form: Form, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(qr_code_service, "MAX_QR_CODES_PER_FORM", 3)

    path = f"{API}/forms/{form.id}/qr-codes"

    def _create(_: int) -> int:
        return api.client.post(path, headers=api.headers, json={"label": "x"}).status_code

    with ThreadPoolExecutor(8) as pool:
        assert sorted(pool.map(_create, range(8))) == [201] * 3 + [409] * 5
    assert len(api.list(form)) == 3


# --- URL --------------------------------------------------------------------


@pytest.mark.parametrize("frontend_url", ["https://feedback.example", "https://feedback.example/"])
def test_url_uses_frontend_url(
    api: Api, form: Form, db: Session, monkeypatch: pytest.MonkeyPatch, frontend_url: str
) -> None:
    monkeypatch.setattr(settings, "FRONTEND_URL", frontend_url)
    qr_code = api.create(form)
    token = db.scalars(select(QRCode.token)).one()
    assert qr_code["url"] == f"https://feedback.example/f/{form.public_id}?src={token}"


# --- List -------------------------------------------------------------------


def test_list_counts_and_order(api: Api, make_form: Callable[..., Form], db: Session) -> None:
    form, other = make_form(), make_form()
    first, second, third = (api.create(form, label) for label in ("A", "B", "C"))
    elsewhere = api.create(other, "Elsewhere")
    for qr_id, form_id, count in [
        (first["id"], form.id, 2),
        (third["id"], form.id, 1),
        (None, form.id, 4),
        (elsewhere["id"], other.id, 3),
    ]:
        db.add_all(Response(form_id=form_id, qr_code_id=qr_id) for _ in range(count))
    db.get_one(QRCode, second["id"]).scan_count = 7
    # Equal times must still give a stable order.
    db.query(QRCode).update({QRCode.created_at: func.now()})
    db.commit()

    rows = [(row["label"], row["scan_count"], row["response_count"]) for row in api.list(form)]
    assert rows == [("C", 0, 1), ("B", 7, 0), ("A", 0, 2)]
    assert [row["response_count"] for row in api.list(other)] == [3]


def test_list_is_empty_for_new_form(api: Api, form: Form) -> None:
    assert api.list(form) == []


def test_list_query_count_does_not_grow(api: Api, form: Form, statements: list[str]) -> None:
    api.create(form)
    statements.clear()
    api.list(form)
    with_one = len(statements)
    for _ in range(5):
        api.create(form)
    statements.clear()
    assert len(api.list(form)) == 6
    assert len(statements) == with_one


# --- Image ------------------------------------------------------------------


@pytest.mark.parametrize("params", [{}, {"format": "png"}])
def test_png(api: Api, form: Form, params: dict[str, str]) -> None:
    qr_code = api.create(form)
    response = api.image(qr_code, **params)
    assert response.headers["content-type"] == "image/png"
    assert response.headers["cache-control"] == "private"
    assert response.headers["content-disposition"].startswith(
        'attachment; filename="qr-Table-1.png"'
    )

    image = Image.open(io.BytesIO(response.content))
    assert image.format == "PNG"
    modules = expected_modules(qr_code["url"])
    size = len(modules)
    assert image.width == image.height >= 1000
    assert image.width % size == 0

    # Every module, quiet zone included, matches the matrix that encodes the URL.
    box = image.width // size
    drawn = [
        [image.getpixel((x * box + box // 2, y * box + box // 2)) == 0 for x in range(size)]
        for y in range(size)
    ]
    assert drawn == modules
    assert not any(any(row) for row in modules[:4] + modules[-4:])
    assert not any(any(row[:4] + row[-4:]) for row in modules)


def test_svg(api: Api, form: Form) -> None:
    qr_code = api.create(form)
    response = api.image(qr_code, format="svg")
    assert response.headers["content-type"].startswith("image/svg+xml")
    assert response.headers["cache-control"] == "private"
    assert 'filename="qr-Table-1.svg"' in response.headers["content-disposition"]

    modules = expected_modules(qr_code["url"])
    root = ElementTree.fromstring(response.content)
    assert root.tag == "{http://www.w3.org/2000/svg}svg"
    # A viewBox in modules is what lets the image scale.
    assert root.attrib["viewBox"] == f"0 0 {len(modules)} {len(modules)}"
    background, path = root
    assert background.attrib["fill"] == "white"
    assert background.attrib["width"] == background.attrib["height"] == "100%"
    drawn = {(int(x), int(y)) for x, y in re.findall(r"M(\d+),(\d+)", path.attrib["d"])}
    assert drawn == {
        (x, y) for y, row in enumerate(modules) for x, module in enumerate(row) if module
    }


@pytest.mark.parametrize("value", ["gif", "PNG", ""])
def test_invalid_format(api: Api, form: Form, value: str) -> None:
    api.send("GET", f"/qr-codes/{api.create(form)['id']}/image", 422, params={"format": value})


def test_long_frontend_url_still_meets_the_minimum_width() -> None:
    content = qr_code_service.render_image(f"https://example.com/{'x' * 500}", ImageFormat.PNG)
    assert Image.open(io.BytesIO(content)).width >= 1000


@pytest.mark.parametrize(
    ("label", "ascii_name", "full_name"),
    [
        ("Table 4", "qr-Table-4.png", "qr-Table 4.png"),
        ("Café", "qr-Cafe.png", "qr-Café.png"),
        ("मेज़ नंबर 4", "qr-4.png", "qr-मेज़ नंबर 4.png"),
        ("मेज़", "qr-{id}.png", "qr-मेज़.png"),
        ("👩‍🍳", "qr-{id}.png", "qr-👩‍🍳.png"),
        ("../../etc/passwd", "qr-etc-passwd.png", "qr-.. .. etc passwd.png"),
        ('a"; filename="evil.exe', "qr-a-filename-evil-exe.png", "qr-a ; filename= evil.exe.png"),
        ("a\r\nSet-Cookie: x=1", "qr-a-Set-Cookie-x-1.png", "qr-a Set-Cookie x=1.png"),
        ("a\u202egnp.exe", "qr-agnp-exe.png", "qr-a gnp.exe.png"),
        ("???", "qr-{id}.png", "qr-{id}.png"),
        ("100% \\ 'ok'", "qr-100-ok.png", "qr-100% 'ok'.png"),
    ],
)
def test_filename(api: Api, form: Form, label: str, ascii_name: str, full_name: str) -> None:
    qr_code = api.create(form, label)
    response = api.image(qr_code)
    header = response.headers["content-disposition"]
    match = re.fullmatch(
        r"attachment; filename=\"([A-Za-z0-9.-]+)\"; filename\*=UTF-8''([A-Za-z0-9%._~-]+)", header
    )
    assert match, header
    assert match[1] == ascii_name.format(id=qr_code["id"])
    assert unquote(match[2]) == full_name.format(id=qr_code["id"])
    assert "set-cookie" not in response.headers


def test_filename_fits_file_systems(api: Api, form: Form) -> None:
    header = api.image(api.create(form, "😀" * 100)).headers["content-disposition"]
    name = unquote(header.split("UTF-8''")[1], errors="strict")
    assert len(name.encode()) <= 255
    assert re.fullmatch("qr-😀+\\.png", name)


# --- Delete -----------------------------------------------------------------


def test_delete_keeps_responses(api: Api, form: Form, db: Session) -> None:
    gone, kept = api.create(form, "Gone"), api.create(form, "Kept")
    db.add_all(Response(form_id=form.id, qr_code_id=qr["id"]) for qr in (gone, gone, kept))
    db.commit()

    response = api.send("DELETE", f"/qr-codes/{gone['id']}", 204)
    assert response.content == b""
    assert [row["label"] for row in api.list(form)] == ["Kept"]
    qr_ids = db.scalars(select(Response.qr_code_id).order_by(Response.id)).all()
    assert qr_ids == [None, None, kept["id"]]
    api.send("GET", f"/qr-codes/{gone['id']}/image", 404)
    api.send("DELETE", f"/qr-codes/{gone['id']}", 404)


def test_delete_twice_at_once(api: Api, form: Form) -> None:
    path = f"{API}/qr-codes/{api.create(form)['id']}"
    with ThreadPoolExecutor(4) as pool:
        codes = pool.map(lambda _: api.client.delete(path, headers=api.headers), range(4))
        assert sorted(response.status_code for response in codes) == [204, 404, 404, 404]


def test_delete_waits_for_a_running_submission(api: Api, form: Form, db: Session) -> None:
    """A submission that already looked the QR code up must still be saved."""
    qr_code = api.create(form)
    with SessionLocal() as submission, ThreadPoolExecutor(1) as pool:
        submission.scalar(select(Form.id).where(Form.id == form.id).with_for_update(read=True))
        path = f"{API}/qr-codes/{qr_code['id']}"
        deletion = pool.submit(api.client.delete, path, headers=api.headers)
        try:
            with pytest.raises(TimeoutError):
                deletion.result(timeout=0.5)
            submission.add(Response(form_id=form.id, qr_code_id=qr_code["id"]))
            submission.commit()
        finally:
            submission.rollback()
        assert deletion.result(timeout=10).status_code == 204
    assert db.scalars(select(Response.qr_code_id)).all() == [None]


def test_deleting_the_form_deletes_its_qr_codes(
    api: Api, form: Form, user: User, db: Session
) -> None:
    qr_code = api.create(form)
    form_service.delete_form(db, form.id, user.id)
    api.send("GET", f"/qr-codes/{qr_code['id']}/image", 404)

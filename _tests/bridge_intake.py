"""Run python3 _tests/bridge_intake.py [built site directory]. No network access."""

from html.parser import HTMLParser
from pathlib import Path
import sys


class MainContent(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.inside = False
        self.elements = []
        self.feed(page.read_text(encoding="utf-8"))

    def handle_starttag(self, tag, attrs):
        if tag == "main":
            self.inside = True
        elif self.inside:
            self.elements.append((tag, dict(attrs)))

    def handle_endtag(self, tag):
        if tag == "main":
            self.inside = False


def check(page, anchor, survey_id):
    elements = MainContent(page).elements
    def attributes(tag):
        return [attrs for name, attrs in elements if name == tag]

    assert not attributes("iframe"), page
    form, = attributes("form")
    assert form["data-native-intake"] == survey_id and "data-analytics-form" not in form
    assert form["action"] == f"https://bridge-api.slk.one/api/v1/forms/{survey_id}/inline"
    assert form["method"] == "post" and form["enctype"] == "multipart/form-data"
    assert not form.get("target")
    assert any(item.get("id") == anchor for item in attributes("section"))
    assert any("data-verification" in attrs for attrs in attributes("div"))
    assert any("data-success" in attrs for attrs in attributes("div"))
    labels = {item.get("for") for item in attributes("label")}
    controls = attributes("input") + attributes("textarea") + attributes("select")
    inputs = {item["name"]: item for item in controls if item.get("name") != "_gotcha"}
    for attrs in inputs.values():
        assert attrs["id"] in labels
    assert "required" in inputs["name"] and inputs["email"]["type"] == "email"
    assert "required" in inputs["email"]
    if anchor == "application":
        assert set(inputs) == {"name", "email", "role", "resume"}
        assert "required" in inputs["role"]
        assert {o["value"] for o in attributes("option")} == {"", "Consultant", "Management Consultant"}
        assert any(i.get("type") == "file" and i["name"] == "resume" for i in controls)
        assert any(i.get("name") == "resume" for i in attributes("textarea"))
        assert any(a.get("href") == "#application" and not a.get("target") for a in attributes("a"))
        assert not any(a.get("href", "").startswith("mailto:hr@") for a in attributes("a"))
    else:
        assert set(inputs) == {"name", "email", "message", "phone"}
        assert "required" in inputs["message"] and "required" not in inputs["phone"]
    print(f"PASS {page}")


if __name__ == "__main__":
    site = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
    check(site / "contact.html", "contact-form", "89b08d00-fe09-4a8f-9b7d-c111b6f2b1b2")
    for page in ("careers.html", "management-consultant/index.html"):
        check(site / page, "application", "0f62acfd-f84c-4fc6-8143-0050707b536d")

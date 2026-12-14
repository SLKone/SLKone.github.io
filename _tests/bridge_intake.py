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
    frames = [attrs for tag, attrs in elements if tag == "iframe"]
    assert len(frames) == 1, page
    frame = frames[0]
    assert frame["id"] == anchor and frame["title"].strip(), page
    assert frame["src"] == f"https://bridge.slk.one/surveys/view/{survey_id}?embed=1", page
    assert frame["referrerpolicy"] == "no-referrer", page
    assert set(frame["sandbox"].split()) == {"allow-forms", "allow-scripts", "allow-same-origin"}, page
    assert not any(tag == "form" or "data-analytics-form" in attrs for tag, attrs in elements), page
    if anchor == "application":
        links = [attrs for tag, attrs in elements if tag == "a"]
        assert any(a.get("href") == "#application" and not a.get("target") for a in links), page
        assert not any(a.get("href", "").startswith("mailto:hr@") for a in links), page
    print(f"PASS {page}")


if __name__ == "__main__":
    site = Path(sys.argv[1] if len(sys.argv) > 1 else "_site")
    check(site / "contact.html", "contact-form", "89b08d00-fe09-4a8f-9b7d-c111b6f2b1b2")
    for page in ("careers.html", "management-consultant/index.html"):
        check(site / page, "application", "0f62acfd-f84c-4fc6-8143-0050707b536d")

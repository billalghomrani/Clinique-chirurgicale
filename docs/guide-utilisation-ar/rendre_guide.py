"""Rend guide/guide.html en PDF (Edge), remplit les numéros de page du sommaire, puis exporte des aperçus PNG."""
import re
import sys
from pathlib import Path

import pypdfium2 as pdfium
from playwright.sync_api import sync_playwright

ICI = Path(__file__).parent
HTML = ICI / "guide.html"
PDF = ICI.parent / "guide-utilisation-ar.pdf"
APERCUS = ICI / "apercus"


def pages_des_marqueurs(chemin):
    doc = pdfium.PdfDocument(str(chemin))
    trouves = {}
    for i in range(len(doc)):
        texte = doc[i].get_textpage().get_text_range()
        for m in re.finditer(r"@@(\d\d)@@", texte):
            trouves.setdefault(m.group(1), i + 1)
    return trouves, len(doc)


def rendre(page):
    page.pdf(path=str(PDF), format="A4", print_background=True, prefer_css_page_size=True)


with sync_playwright() as p:
    navigateur = p.chromium.launch(channel="msedge", headless=True)
    page = navigateur.new_page()
    page.goto(HTML.as_uri())
    page.wait_for_load_state("networkidle")
    page.evaluate("document.fonts.ready")
    rendre(page)
    numeros, total = pages_des_marqueurs(PDF)
    print("marqueurs:", numeros, "pages:", total)
    page.evaluate(
        """(numeros) => {
            for (const el of document.querySelectorAll('[data-p]')) el.textContent = numeros[el.dataset.p] ?? '?'
        }""",
        numeros,
    )
    rendre(page)
    verif, total = pages_des_marqueurs(PDF)
    if verif != numeros:
        print("ATTENTION: la pagination a changé après remplissage", verif)
        sys.exit(1)
    navigateur.close()

APERCUS.mkdir(exist_ok=True)
for f in APERCUS.glob("*.png"):
    f.unlink()
doc = pdfium.PdfDocument(str(PDF))
for i in range(len(doc)):
    doc[i].render(scale=1.1).to_pil().save(APERCUS / f"p{i + 1:02d}.png")
print("ok", PDF, len(doc), "pages")

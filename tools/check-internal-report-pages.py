"""Validate actual paginated Chromium output, not just screen/DOM height."""
from pathlib import Path
from pypdf import PdfReader

folder = Path(__file__).resolve().parent.parent / 'outputs' / 'internal-report-layout'
for name in ['four', 'six', 'image', 'partial', 'client', 'sixclient', 'one', 'two']:
    reader = PdfReader(folder / (name + '.pdf'))
    texts = [' '.join(page.extract_text().split()) for page in reader.pages]
    assert 'Полный состав категорий' in texts[1], name
    assert 'Легенда гистограммы' in texts[1] and 'В категории' in texts[1], name
    assert all(label in texts[0] for label in ['Материалы', 'Изготовление', 'Проектирование', 'Монтаж']), name
    assert 'Ещё ' not in ''.join(texts), name
    assert 'Только для внутреннего использования.' in texts[0], name
    assert any('Экономика партии' in text for text in texts[2:]), name
    assert reader.pages[0].mediabox.width > reader.pages[0].mediabox.height, name
    assert all(p.mediabox.width < p.mediabox.height for p in reader.pages[1:]), name
    if name == 'client':
        assert 'Готовые клиентские цены с НДС' in texts[0], name
    if name == 'partial':
        assert 'Итоговая стоимость и прибыль не определены.' in texts[0], name
    print('PASS PDF:', name, '— complete dashboard on page 1; portrait details from page 2')

reader=PdfReader(folder / 'borderless.pdf')
assert 'Только для внутреннего использования.' in ' '.join(reader.pages[0].extract_text().split())
assert 'Легенда гистограммы' in reader.pages[1].extract_text()
print('PASS PDF: borderless overview and legend remain on separate complete sheets')

import pdfplumber
with pdfplumber.open(folder / 'borderless.pdf') as document:
    for page in document.pages:
        words=page.extract_words()
        assert min(w['x0'] for w in words)>=16
        assert page.width-max(w['x1'] for w in words)>=16
        assert min(w['top'] for w in words)>=16
        assert page.height-max(w['bottom'] for w in words)>=16
print('PASS PDF: every borderless page retains at least 5.6mm around text')

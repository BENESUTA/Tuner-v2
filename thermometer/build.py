#!/usr/bin/env python3
"""Assemble thermometer/index.html (one self-contained file) from thermometer/src.

    python3 thermometer/build.py

src/index.src.html holds the page with placeholders that are replaced by the other files:
  /*ICONS*/ src/icons.html   /*CSS*/ src/style.css   /*DSP*/ src/dsp.js   /*I18N*/ src/i18n.js   /*APP*/ src/app.js
"""
from pathlib import Path

HERE = Path(__file__).resolve().parent
SRC = HERE / 'src'


def main():
    page = (SRC / 'index.src.html').read_text(encoding='utf-8')
    parts = {
        '/*ICONS*/': 'icons.html',
        '/*CSS*/': 'style.css',
        '/*DSP*/': 'dsp.js',
        '/*I18N*/': 'i18n.js',
        '/*APP*/': 'app.js',
    }
    for key, name in parts.items():
        if page.count(key) != 1:
            raise SystemExit(f'placeholder {key} must appear exactly once in index.src.html')
        text = (SRC / name).read_text(encoding='utf-8').rstrip('\n')
        if '</script' in text.lower() and name.endswith('.js'):
            raise SystemExit(f'{name} must not contain </script')
        page = page.replace(key, text)
    out = HERE / 'index.html'
    out.write_text(page, encoding='utf-8')
    print(f'wrote {out.relative_to(HERE.parent)} ({len(page.encode("utf-8")):,} bytes)')


if __name__ == '__main__':
    main()

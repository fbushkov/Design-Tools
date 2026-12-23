#!/usr/bin/env python3
"""Список утверждений карточки для проверяющего: все весомые и случайная выборка остальных.

  python3 tools/sample.py approaches/okr-setting-session        выборка по умолчанию
  python3 tools/sample.py sources/rumelt-2011-good-bad-strategy 30

Весомое — цифра, сильная формулировка («всегда», «главный», «единственный»), гипотеза к вопросу, цитата.
Выбирает скрипт, а не проверяющий и не автор карточки, поэтому удобные места не отберёшь.
"""
import random, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SKIP = ("Моя позиция", "Как я его адаптирую", "Где это пригодилось")
PAGE = re.compile(r"\bс\. ?\d|\b[Гг]л\. ?\d")
STRONG = re.compile(r"всегда|никогда|нельзя|только|единствен|главн|сам(?:ый|ая|ое|ые)\b|требует|доказ|почти все|невозможн|обязательн|\bне работает|любо[йемг]", re.I)


def claims(text):
    """Строка таблицы — одно утверждение, остальное делится по ссылкам на страницы."""
    section = ""
    for n, line in enumerate(text.split("\n"), 1):
        if line.startswith("## "):
            section = line[3:].strip()
        if section.startswith(SKIP) or not PAGE.search(line):
            continue
        if line.startswith("|"):
            yield n, section, line.strip()
            continue
        # Утверждение заканчивается скобкой со страницей.
        for part in re.findall(r".+?\([^()]*(?:\bс\.|[Гг]л\.) ?\d[^()]*\)[.;,]?|.+$", line):
            if PAGE.search(part):
                yield n, section, part.strip()


def weighty(section, text):
    prose = re.sub(r"\([^()]*(?:\bс\.|[Гг]л\.) ?\d[^()]*\)|\]\([^)]*\)", "", text)
    return section in ("Вопросы для диагностики", "Цитаты") or bool(re.search(r"\d", prose) or STRONG.search(prose))


def main(argv):
    if not argv or argv[0].startswith("-"):
        sys.exit(__doc__)
    card, extra = argv[0].removesuffix(".md"), int(argv[1]) if len(argv) > 1 else 15
    rows = list(claims((ROOT / f"{card}.md").read_text()))
    heavy = [r for r in rows if weighty(r[1], r[2])]
    rest = [r for r in rows if r not in heavy]
    # Меньше 20 утверждений порог 5 % не различает, поэтому короткая карточка проверяется целиком.
    extra = max(extra, 20 - len(heavy))
    # Зерно от имени карточки: повторный запуск даёт тот же список.
    picked = sorted(random.Random(card).sample(rest, min(extra, len(rest))))
    for title, part in (("ВЕСОМЫЕ", heavy), ("СЛУЧАЙНЫЕ", picked)):
        print(f"== {title}: {len(part)}")
        for n, section, text in part:
            print(f"[стр. {n}, {section}] {text}")
    print(f"всего утверждений со страницей: {len(rows)}, к проверке: {len(heavy) + len(picked)}")


if __name__ == "__main__":
    main(sys.argv[1:])

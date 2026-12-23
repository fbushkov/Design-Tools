#!/usr/bin/env python3
"""Проверка базы: поля карточек по словарю, ссылки, связи в обе стороны, сравнения авторов и страницы без автора.

  python3 tools/check.py          ошибки и итог
  python3 tools/check.py --todo   ещё и список карточек, которые предстоит пройти

Смысл ссылок скрипт не проверяет: это делает агент verifier, дату его проверки хранит поле verified.
"""
import datetime, re, sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
KINDS = ["problems", "approaches", "sources", "cases"]


def taxonomy():
    text = (ROOT / "taxonomy.md").read_text()
    def codes(heading):
        m = re.search(rf"^## {heading}.*?$(.*?)(?=^## |\Z)", text, re.S | re.M)
        return set(re.findall(r"^(?:- |\| )`([a-z0-9-]+)`", m.group(1), re.M)) if m else set()
    return codes("Направления"), codes("Категории проблем")


def contours():
    """Категории, у которых в таблице контуров указан контур, и допустимые коды контуров."""
    text = (ROOT / "taxonomy.md").read_text()
    m = re.search(r"^## Контуры бизнеса.*?$(.*?)(?=^## |\Z)", text, re.S | re.M)
    if not m:
        return set(), {}
    block = m.group(1)
    codes = set(re.findall(r"^- `([a-z-]+)`", block, re.M))
    rows = {c: [x.strip() for x in d.split(",")] for c, d in re.findall(r"^\| `([a-z-]+)` \| ([^|]+)\|", block, re.M)}
    return codes, rows


def load():
    cards, errors = {}, []
    for kind in KINDS:
        for f in sorted((ROOT / kind).glob("*.md")):
            m = re.match(r"^---\n(.*?)\n---\n", f.read_text(), re.S)
            if not m:
                errors.append(f"{kind}/{f.name}: нет шапки")
                continue
            meta = yaml.safe_load(m.group(1)) or {}
            if meta.get("id") != f.stem:
                errors.append(f"{kind}/{f.name}: id «{meta.get('id')}» не совпадает с именем файла")
            cards[(kind, f.stem)] = meta
    return cards, errors


# Сравнение авторов: место ему в разборе, а не в карточке (решение автора, 22.12.2026).
# Имя после «против» отличает «HDL против Хилла» от «могут использовать против человека».
COMPARE = re.compile(
    r"[Пп]ротив\s+(?:[А-ЯЁ][а-яё]|[A-Z])"
    r"|\b[Сс]пор(?:ит|ят)?\s+(?:со?\s+[А-ЯЁA-Z]|внутри базы|между\s+[А-ЯЁA-Z])"
    r"|\b[Рр]асхо(?:ждени[ея]|дится|дятся)\s+(?:внутри базы|между\s+[А-ЯЁA-Z]|со?\s+[А-ЯЁA-Z])"
    r"|\b[Вв]озражает\s+[А-ЯЁA-Z]")
# В этих разделах имена и споры уместны: список источников и слова самого автора базы.
FREE_SECTIONS = ("Смежные и спорные", "Моя позиция", "Как я его адаптирую")
UNNAMED = re.compile(r"\(с\. ?\d[^)]*\)")


def body_issues(kind, cid, meta):
    """Сравнения авторов и страницы без имени автора: (сравнения, страницы, есть ли раздел «Смежные»)."""
    text = (ROOT / kind / f"{cid}.md").read_text().split("\n---\n", 1)[1]
    compare, unnamed = [], []
    many = kind == "problems" or len(as_list(meta.get("sources"))) > 1
    for section in re.split(r"\n(?=## )", text):
        head = section.lstrip("# \n").split("\n")[0]
        if head.startswith(FREE_SECTIONS):
            continue
        for line in section.split("\n"):
            compare += [line[max(0, m.start() - 40):m.end() + 40].strip() for m in COMPARE.finditer(line)]
            if many:
                unnamed += UNNAMED.findall(line)
    return compare, unnamed, "\n## Смежные и спорные источники" in text


def as_list(v):
    return v if isinstance(v, list) else ([] if v in (None, "") else [v])


def main():
    directions, categories = taxonomy()
    contour_codes, contour_rows = contours()
    cards, errors = load()
    for c in sorted(categories):
        if contour_codes and c not in contour_rows:
            errors.append(f"taxonomy.md: у категории «{c}» нет контура в таблице контуров")
    for c, ds in contour_rows.items():
        if c not in categories:
            errors.append(f"taxonomy.md: в таблице контуров неизвестная категория «{c}»")
        for d in ds:
            if d not in contour_codes:
                errors.append(f"taxonomy.md: у категории «{c}» неизвестный контур «{d}»")
    ids = {k: {i for (kk, i) in cards if kk == k} for k in KINDS}
    # Поле, на какой тип карточек ссылается, и обратное поле, которое должно ссылаться назад.
    links = {
        "problems": {"approaches": ("approaches", "solves"), "cases": ("cases", "problems")},
        "approaches": {"solves": ("problems", "approaches"), "sources": ("sources", "approaches")},
        "sources": {"approaches": ("approaches", "sources")},
        "cases": {"problems": ("problems", "cases"), "approaches": ("approaches", None)},
    }
    for (kind, cid), meta in cards.items():
        where = f"{kind}/{cid}"
        for d in as_list(meta.get("directions")):
            if d not in directions:
                errors.append(f"{where}: направления «{d}» нет в taxonomy.md")
        for c in as_list(meta.get("category")) + as_list(meta.get("categories")):
            if c not in categories:
                errors.append(f"{where}: категории «{c}» нет в taxonomy.md")
        if kind == "approaches":
            fit, harm = as_list(meta.get("stages_fit")), as_list(meta.get("stages_harm"))
            for v in fit + harm:
                if v not in (1, 2, 3, 4):
                    errors.append(f"{where}: в stages_fit/stages_harm значение «{v}», нужны уровни 1–4")
            both = set(fit) & set(harm)
            if both:
                errors.append(f"{where}: уровни {sorted(both)} одновременно в stages_fit и stages_harm")
        for field, (target, back) in links[kind].items():
            for ref in as_list(meta.get(field)):
                if ref not in ids[target]:
                    # Кандидаты в подходы допустимы, пока куратор не создал карточку.
                    if kind == "sources" and target == "approaches":
                        continue
                    errors.append(f"{where}: в {field} ссылка на несуществующий {target}/{ref}")
                elif back and cid not in as_list(cards[(target, ref)].get(back)):
                    errors.append(f"{where}: {target}/{ref} не ссылается обратно в поле {back}")
    # Короткие имена нужны аналитику для ссылок в разборах, поэтому они обязательны и уникальны.
    cites = {}
    for (kind, cid), meta in cards.items():
        if kind != "sources":
            continue
        c = meta.get("cite")
        if not c:
            errors.append(f"sources/{cid}: нет поля cite")
        elif c in cites:
            errors.append(f"sources/{cid}: cite «{c}» уже занят sources/{cites[c]}")
        else:
            cites[c] = cid
    # Пройденная карточка (есть раздел «Смежные») держит правило о сравнениях, сверенная (verified) — ещё и имена у страниц.
    # Остальные только считаются, пока до них не дошла очередь.
    total, verified, todo = 0, 0, []
    for (kind, cid), meta in cards.items():
        if kind == "cases":
            continue
        where, date = f"{kind}/{cid}", meta.get("verified")
        total += 1
        if date:
            verified += 1
            if not isinstance(date, datetime.date) or date > datetime.date.today() + datetime.timedelta(days=1):
                errors.append(f"{where}: verified «{date}», нужна прошедшая дата ГГГГ-ММ-ДД")
        if kind == "sources":
            continue
        compare, unnamed, done = body_issues(kind, cid, meta)
        if done or date:
            errors += [f"{where}: сравнение авторов вне раздела «Смежные»: «{c}»" for c in compare]
        if date:
            errors += [f"{where}: страница без автора: {u}" for u in unnamed]
            if not done:
                errors.append(f"{where}: verified есть, а раздела «Смежные и спорные источники» нет")
        elif compare or unnamed or not done:
            todo.append((not done, len(compare), len(unnamed), where))
    if "--todo" in sys.argv[1:]:
        for no_section, c, u, where in sorted(todo, reverse=True):
            print(f"{where}: {'не пройдена, ' if no_section else ''}сравнений {c}, страниц без автора {u}")
    for e in errors:
        print(e)
    print(f"сверено с книгами: {verified} из {total}; "
          f"не пройдено карточек: {sum(t[0] for t in todo)}, страниц без автора: {sum(t[2] for t in todo)}")
    print(f"карточек: {len(cards)}, ошибок: {len(errors)}")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()

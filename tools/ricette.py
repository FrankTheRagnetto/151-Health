#!/usr/bin/env python3
"""ricette.py — la copia delle ricette per Food di 151 Health.

Le ricette restano dove l'utente le scrive (una cartella di note markdown, una nota = una ricetta, sottocartella =
categoria, sezioni «## Info», «## Ingredients», «## Preparation»). Questo script le LEGGE e basta, e scrive una
copia in sola lettura che Health sa leggere:
  --box  DIR   → DIR/ricette.json.gz (la cartella dei dati di Health sulla Box; il telefono la prende da lì)
  --apk  FILE  → FILE (www/data/ricette.json, dentro l'APK: Food ha le ricette anche senza Box)
Scrive solo se le ricette sono cambiate (la data `fatto` non conta), sempre atomico (file temporaneo col PID
accanto, poi replace). Una nota che non si legge si salta e si dice su stderr; la cartella assente = errore.

Formato: { v: 1, fatto: ISO, ricette: [ { id, nome, cat, info: { time, cost }, ing: [ { n, q } ], passi: [testo] } ] }

    python3 tools/ricette.py --vault "<cartella ricette>" --box "<box>/health/dati" [--apk www/data/ricette.json]
"""
import argparse, datetime, gzip, json, os, re, sys, unicodedata

UNITA = r"(?:kg|g|gr|mg|ml|cl|dl|l|cups?|tbsp|tsp|cans?|slices?|pinch(?:es)?|cloves?|scoops?|spoons?|teaspoons?|tablespoons?|pieces?|pcs|handfuls?|bunch(?:es)?)\b\.?"
NUM = r"(?:\d+(?:[.,/]\d+)?|[½⅓⅔¼¾⅛])(?:\s*[½⅓⅔¼¾⅛])?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?"
QTA = re.compile(r"^\s*(" + NUM + r"\s*" + UNITA + r"|" + NUM + r")\s+(.*)$", re.I)


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-") or "r"


def pulisci(t):
    t = re.sub(r"\*\*(.+?)\*\*", r"\1", t)
    t = re.sub(r"\*(.+?)\*", r"\1", t)
    t = re.sub(r"\[\[([^\]|]+)\|?([^\]]*)\]\]", lambda m: m.group(2) or m.group(1), t)
    return re.sub(r"\s+", " ", t).strip()


def ingrediente(riga):
    riga = pulisci(riga)
    m = QTA.match(riga)
    if m:
        return {"n": m.group(2).strip(), "q": m.group(1).strip()}
    return {"n": riga, "q": ""}


def leggi(path, cat):
    testo = open(path, encoding="utf-8").read()
    testo = re.sub(r"\A---\n.*?\n---\n", "", testo, flags=re.S)
    sez, cur = {}, None
    for riga in testo.splitlines():
        h = re.match(r"^#{1,3}\s+(.*?)\s*$", riga)
        if h:
            cur = h.group(1).strip().lower(); sez[cur] = []; continue
        if cur is not None and riga.strip():
            sez[cur].append(riga.strip())
    voci = lambda rr: [re.sub(r"^(?:[-*]|\d+[.)])\s+", "", r) for r in rr if re.match(r"^(?:[-*]|\d+[.)])\s+", r)]
    info = {}
    for r in voci(sez.get("info", [])):
        m = re.match(r"^\*\*(.+?):?\*\*:?\s*(.*)$", r)
        if m:
            info[m.group(1).strip().rstrip(":").lower()] = pulisci(m.group(2))
    ing = [ingrediente(r) for r in voci(sez.get("ingredients", sez.get("ingredienti", [])))]
    prep = sez.get("preparation", sez.get("preparazione", sez.get("steps", [])))
    passi = [pulisci(r) for r in (voci(prep) or [r for r in prep if not r.startswith(("|", ">", "!["))])]
    nome = os.path.splitext(os.path.basename(path))[0]
    nome = unicodedata.normalize("NFKC", nome)          # «Lent𝐢l» → «Lentil»
    return {"id": slug(cat + "-" + nome), "nome": nome, "cat": cat,
            "info": {k: v for k, v in (("time", info.get("time", "")), ("cost", info.get("cost", ""))) if v},
            "ing": [i for i in ing if i["n"]], "passi": [p for p in passi if p]}


def raccogli(radice):
    out = []
    for cart, _dirs, files in os.walk(radice):
        rel = os.path.relpath(cart, radice)
        cat = "Other" if rel == "." else rel.split(os.sep)[0]
        for f in sorted(files):
            if not f.endswith(".md"):
                continue
            try:
                out.append(leggi(os.path.join(cart, f), cat))
            except Exception as e:  # una nota storta non ferma le altre
                print("ricette: salto %s (%s)" % (f, e), file=sys.stderr)
    out.sort(key=lambda r: (r["cat"], r["nome"].lower()))
    return out


def atomico(dest, dati):
    tmp = "%s.%d.tmp" % (dest, os.getpid())
    with open(tmp, "wb") as fh:
        fh.write(dati)
        fh.flush(); os.fsync(fh.fileno())
    os.replace(tmp, dest)


def vecchie(dest, gz):
    try:
        b = open(dest, "rb").read()
        return json.loads(gzip.decompress(b) if gz else b).get("ricette")
    except Exception:
        return None


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--vault", required=True, help="la cartella delle note-ricetta (sola lettura)")
    ap.add_argument("--box", help="cartella dei dati di Health sulla Box: ci va ricette.json.gz")
    ap.add_argument("--apk", help="file ricette.json da mettere dentro l'APK")
    a = ap.parse_args()
    if not os.path.isdir(a.vault):
        sys.exit("ricette: la cartella %s non c'è" % a.vault)
    ricette = raccogli(a.vault)
    doc = {"v": 1, "fatto": datetime.datetime.now().astimezone().isoformat(timespec="seconds"), "ricette": ricette}
    testo = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    scritti = []
    for dest, gz in ((os.path.join(a.box, "ricette.json.gz") if a.box else None, True), (a.apk, False)):
        if not dest:
            continue
        if not os.path.isdir(os.path.dirname(os.path.abspath(dest))):
            sys.exit("ricette: la cartella di %s non c'è (Box non montata?)" % dest)
        if vecchie(dest, gz) == ricette:
            continue
        atomico(dest, gzip.compress(testo, mtime=0) if gz else testo)
        scritti.append(dest)
    print("ricette: %d lette, %s" % (len(ricette), ("scritte in " + ", ".join(scritti)) if scritti else "niente di cambiato"))


if __name__ == "__main__":
    main()

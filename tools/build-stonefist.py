"""Builds web/stonefist.js from poe2db's Way of the Stonefist page: each glove modifier and what it becomes,
and the transformed version of every unique glove. One page, text only. Re-run after a patch."""
import re, json, html, urllib.request

req = urllib.request.Request("https://poe2db.tw/us/Way_of_the_Stonefist", headers={"User-Agent": "mod-map-builder"})
page = urllib.request.urlopen(req, timeout=60).read().decode("utf-8")

def text(s):
    s = re.sub(r"<div>.*?</div>", "", s, flags=re.S)   # where the modifier comes from
    s = re.sub(r'<span class="badge[^>]*>.*?</span>', "", s)
    s = re.sub(r'<span class="ndash">.*?</span>', "-", s)
    s = re.sub(r"<br\s*/?>", "\n", s)
    s = html.unescape(re.sub(r"<[^>]+>", "", s))
    out = []
    for x in (x.strip() for x in s.split("\n")):
        if not x or x.startswith("local "): continue
        if out and x[0].islower(): out[-1] += " " + x   # one modifier wrapped over two rows
        else: out.append(x)
    return out

mods_tab = page[page.index('id="Modifiers"'):]
mods = []
for row in re.findall(r"<tr[^>]*>(.*?)</tr>", mods_tab[:mods_tab.index("</table>")], re.S):
    cells = re.findall(r"<td[^>]*>(.*?)</td>", row, re.S)
    if len(cells) == 2: mods.append([text(cells[0]), text(cells[1])])

u = page[page.index('id="FistsofStoneUniques"'):page.index('id="Modifiers"')]
uniques = {}
for block in u.split('<div class="flex-grow-1 ms-2">')[1:]:
    name = re.search(r'class="uniqueName">(.*?)</span>', block)
    lines = [l for m in re.findall(r'<div class="explicitMod">(.*?)</div>', block, re.S) for l in text(m)]
    if name and lines: uniques[html.unescape(name.group(1))] = lines

assert len(mods) > 350 and len(uniques) > 30, (len(mods), len(uniques))
open("web/stonefist.js", "w", encoding="utf-8", newline="\n").write(
    "const STONEFIST=" + json.dumps({"mods": mods, "uniques": uniques}, ensure_ascii=False, separators=(",", ":")) + ";\n")
print(len(mods), "modifiers,", len(uniques), "uniques")

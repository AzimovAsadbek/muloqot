"""Generate a private, offline error-review player beside the licensed originals."""

import argparse
import json
from pathlib import Path
from urllib.parse import quote

from dataset import private_file, write_once
from decode import decode
from panel import arrays, held_out, language_material, read_panel
from temporal import rank

PAGE = """<!doctype html>
<html lang="uz"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; media-src 'self' file:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Imkon AI · Imo-ishora sinovi</title>
<style>
*{box-sizing:border-box}body{font:1rem/1.55 system-ui,sans-serif;background:#f6f7f2;color:#183a31;margin:0}
main{max-width:62rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1{font-size:clamp(2rem,5vw,3.5rem);line-height:1.08;margin:.5rem 0 1rem}
h2{font-size:1.4rem;margin:0 0 .8rem}h3{font-size:1rem;margin:1rem 0 .2rem}p{margin:.3rem 0 1rem}
section{background:white;padding:clamp(1rem,3vw,2rem);margin:1.2rem 0;border:1px solid #bccdc4;border-radius:.6rem}
label{display:block;font-weight:650;margin:.5rem 0}select,input,button{font:inherit;min-height:44px;padding:.45rem .65rem;max-width:100%}
button{background:#124a3c;color:white;border:0;border-radius:.3rem;padding-inline:1rem;cursor:pointer}
video{display:block;max-width:100%;width:32rem;max-height:22rem;background:#17241e;margin:1rem 0;object-fit:contain}
video[hidden]{display:none}a{color:#124a3c}:focus-visible{outline:3px solid #a44408;outline-offset:3px}
</style><main><p>Imkon AI · Tadqiqot</p><h1>Imo-ishora modelini sinash</h1>
<p>Bu 12 ta yozuvda Ozarbayjon imo-ishora tili ishlatilgan. Uchta gap va modelning taxminlarini solishtiring. Sahifa videolarni shu qurilmadagi fayllardan ochadi.</p>
<section><h2>Videodan gapni tanish</h2><label for="recording">Sinov yozuvi</label><select id="recording"></select>
<video id="recognition" controls playsinline muted preload="metadata" aria-label="Tanlangan sinov yozuvi"></video>
<div aria-live="polite"><h3>Mualliflar bergan gap</h3><p id="reference" lang="az"></p>
<h3>Model tanlagan gap</h3><p id="candidate" lang="az"></p><p id="verdict"></p>
<h3>Neyron model chiqargan glosslar</h3><p id="glosses" lang="az"></p></div></section>
<section><h2>Gapdan asl ishora videosiga</h2>
<label for="sentence">Ozarbayjoncha to‘liq gap</label><input id="sentence" list="sentences" size="32"><datalist id="sentences"></datalist>
<button id="show" type="button">Videoni topish</button><p role="status" id="status"></p>
<video id="generation" controls playsinline muted preload="none" aria-label="Gapga mos asl video" hidden></video></section>
<p>Manba: Nigar Alishzade va Jamaladdin Hasanov, AzSLD. <a href="https://zenodo.org/records/14222948">Korpus va CC BY 4.0 shartlari</a>.</p></main>
<script id="panel" type="application/json">__PANEL__</script>
<script>
const rows=JSON.parse(document.getElementById('panel').textContent);
const el=id=>document.getElementById(id);
for(const row of rows) el('recording').add(new Option(row.id,row.id));
for(const sentence of new Set(rows.map(r=>r.reference))) el('sentences').append(new Option(sentence,sentence));
function selectRecording(){
 const row=rows.find(r=>r.id===el('recording').value);
 el('recognition').src=row.media;
 el('reference').textContent=row.reference;
 el('candidate').textContent=row.candidate;
 el('verdict').textContent=row.correct?'Model shu yozuv uchun mos gapni tanladi.':'Model bu yozuv uchun boshqa gapni tanladi.';
 el('glosses').textContent=row.glosses.join(' · ')||'Gloss chiqmadi.';
}
el('recording').addEventListener('change',selectRecording);
selectRecording();
el('sentence').value=rows[0].reference;
function clearGeneration(){
 const video=el('generation');video.pause();video.removeAttribute('src');video.load();video.hidden=true;el('status').textContent='';
}
el('sentence').addEventListener('input',clearGeneration);
function showGeneration(){
 clearGeneration();
 const row=rows.find(r=>r.reference.normalize('NFC')===el('sentence').value.trim().normalize('NFC'));
 if(!row){el('status').textContent='Bu gap uchun korpusda mos video yo‘q.';return;}
 el('generation').src=row.media;el('generation').hidden=false;el('status').textContent='Mualliflarning shu gapga mos yozuvi topildi.';
}
el('show').addEventListener('click',showGeneration);
el('sentence').addEventListener('keydown',e=>{if(e.key==='Enter')showGeneration()});
</script></html>"""


def build_player(root, checkpoint):
    rows = read_panel(root)
    texts = language_material(root)
    features = [arrays(root, row)[1]["fusion"] for row in rows]
    panel = []
    for i, row in enumerate(rows):
        refs = [
            (other["class_id"], features[j])
            for j, other in enumerate(rows)
            if held_out(row, other)
        ]
        candidate = rank(features[i], refs)[0][0]
        final = list(decode(root, checkpoint, row["video_id"]))[-1]
        media = private_file(root, row["media"]).relative_to(root.resolve())
        panel.append(
            {
                "id": row["video_id"],
                "media": quote(media.as_posix()),
                "reference": texts[row["class_id"]],
                "candidate": texts[candidate],
                "correct": candidate == row["class_id"],
                "glosses": final["glosses"],
            }
        )
    # Source data cannot terminate its inert JSON script element.
    serialized = json.dumps(panel, ensure_ascii=False).replace("<", "\\u003c")
    return PAGE.replace("__PANEL__", serialized).encode()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("root", type=Path)
    p.add_argument("checkpoint", type=Path)
    p.add_argument("--name", default="review.html")
    args = p.parse_args()
    if Path(args.name).name != args.name or not args.name.endswith(".html"):
        p.error("Choose an HTML basename inside the private corpus")
    write_once(args.root / args.name, build_player(args.root, args.checkpoint))

#!/usr/bin/env python3
"""Measure the 39 regular export triads captured by tests/qa/export-visual.qa.ts."""
import argparse
import concurrent.futures
import json
import os
import subprocess
import zipfile
from pathlib import Path
from PIL import Image
import fitz
import numpy as np
from scipy.ndimage import binary_closing, gaussian_filter, label, uniform_filter
from statistics import mean
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("directory", type=Path)
parser.add_argument("--expect-count", type=int, default=39,
                    help="expected number of complete template triads (default: 39)")
parser.add_argument("--min-docx-dossier", type=float, metavar="PERCENT",
                    help="optional minimum mean DOCX matching area per dossier (three equally weighted pages)")
args = parser.parse_args()
ROOT = args.directory.resolve()
SOFFICE = os.environ.get("CVCC_SOFFICE", "soffice")
PARTS=('cover','letter','cv')
def ssim(a,b):
    def filt(a): return uniform_filter(a,size=(7,7,1))
    a=np.asarray(a,dtype=float); b=np.asarray(b,dtype=float)
    ma=filt(a); mb=filt(b)
    va=(filt(a*a)-ma*ma)*49/48; vb=(filt(b*b)-mb*mb)*49/48
    v=(filt(a*b)-ma*mb)*49/48
    return float((((2*ma*mb+6.5025)*(2*v+58.5225))/((ma*ma+mb*mb+6.5025)*(va+vb+58.5225)))[3:-3,3:-3].mean())
def screen(i): return i.convert('RGB').resize((265,375),Image.Resampling.LANCZOS)
def render(p):
    pix=p.get_pixmap(matrix=fitz.Matrix(1.5,1.5),alpha=False)
    return screen(Image.frombytes('RGB',(pix.width,pix.height),pix.samples))
def scan(case):
    local = case/'writer'
    local.mkdir(exist_ok=True)
    writer = local/'dossier.pdf'
    docx = case/'dossier.docx'
    if not writer.exists() or writer.stat().st_mtime < docx.stat().st_mtime:
        result=subprocess.run([SOFFICE,'-env:UserInstallation='+ (local/'profile').as_uri(),
                               '--headless','--convert-to','pdf:writer_pdf_Export','--outdir', str(local), str(docx)],capture_output=True,text=True,timeout=75,
                               env={**os.environ,'XDG_CACHE_HOME':str(ROOT/'cache')})
        if not writer.exists(): raise ValueError(result.stdout+result.stderr)
    with fitz.open(case/'app-export.pdf') as pdf, fitz.open(writer) as word:
        if len(pdf)!=3 or len(word)!=3: raise ValueError(f'{len(pdf)} PDF / {len(word)} DOCX pages')
        score = []
        for j, part in enumerate(PARTS):
            a = screen(Image.open(case/f'app-{part}.png')); p = render(pdf[j]); w = render(word[j])
            def changed(x, y):
                smooth = lambda i: gaussian_filter(np.array(i, dtype=float), sigma=(1,1,0))
                return float(np.mean(np.max(np.abs(smooth(x)-smooth(y)),axis=2)>32))
            score.append(dict(part=part,pdf=ssim(a,p),docx=ssim(a,w),pdf_docx=ssim(p,w),
                              pdf_area=1-changed(a,p), docx_area=1-changed(a,w)))

        with zipfile.ZipFile(docx) as doc:
            xml=doc.read('word/document.xml')
            if b'<w:t' not in xml or b'<wp:anchor' not in xml: raise ValueError('missing native text or images')
        issues=[]
        person=json.loads((case/'fixture.json').read_text())['cv']['data']['person']
        pix=word[2].get_pixmap(matrix=fitz.Matrix(2,2),alpha=False)
        rgb=np.frombuffer(pix.samples,dtype=np.uint8).reshape((pix.height,pix.width,3)).astype(int)
        # Read the visible swatch on the CV, not the Writer source-sprite boxes:
        # those may disclose cropped-out tiles that do not occlude anything.
        portrait_colors=((221,103,88),(74,135,180),(230,192,98))
        pics=[np.max(np.abs(rgb-c),axis=2)<=11 for c in portrait_colors]
        photo=[]
        mask = binary_closing(np.logical_or.reduce(pics), iterations=2)
        components, _ = label(mask)
        counts = np.bincount(components.ravel())
        counts[0] = 0
        object_id = int(np.argmax(counts))
        portrait = components == object_id
        if object_id and all(np.count_nonzero(c & portrait)>100 for c in pics):
            y,x=np.where(portrait)
            photo.append((x.min()/2,y.min()/2,(x.max()+1)/2,(y.max()+1)/2))
        else: issues.append(("portrait", "swatch not isolated"))
        for marker in ('adresse','plzOrt','telefon','email'):
            text=person[marker]
            hits=word[2].search_for(text)
            if not hits: issues.append((marker,'missing text'))
            for hit in hits:
                amount=max([((hit & fitz.Rect(box)).get_area()/hit.get_area()) for box in photo] or [0])
                if amount>.25: issues.append((marker,round(amount*100)))
        return (case.name,dict(scores=score,issues=issues,photo=photo))
cases=[c for c in sorted(ROOT.iterdir()) if (c/'dossier.docx').exists() and (c/'app-export.pdf').exists()]
if args.expect_count <= 0:
    parser.error("--expect-count must be positive")
if args.min_docx_dossier is not None and not 0 <= args.min_docx_dossier <= 100:
    parser.error("--min-docx-dossier must be between 0 and 100")
if len(cases) != args.expect_count:
    raise SystemExit(f"Expected {args.expect_count} complete export triads, found {len(cases)}.")
rows={}
with concurrent.futures.ThreadPoolExecutor(max_workers=4) as workers:
    jobs={workers.submit(scan,c):c for c in cases}
    for job in concurrent.futures.as_completed(jobs):
        try: k,v=job.result();rows[k]=v
        except Exception as e: print(jobs[job].name,e)
(ROOT/'scores.json').write_text(json.dumps(rows,indent=2))
if rows:
    for p in [*PARTS,'all']:
        print(len(rows),p,{k:round(100*mean(s[k] for r in rows.values() for s in r['scores'] if s['part']==p or p=='all'),3) for k in ('pdf','docx','pdf_docx','pdf_area','docx_area')})
    for s,name,p in sorted((s['docx'],k,s['part']) for k,r in rows.items() for s in r['scores'])[:16]: print(name,p,round(100*s,2))
    print('review',[(k,r['issues']) for k,r in rows.items() if r['issues']])

if len(rows) != len(cases):
    raise SystemExit("One or more triads could not be measured.")

if args.min_docx_dossier is not None:
    below_minimum = []
    for name, row in sorted(rows.items()):
        area = 100 * mean(s["docx_area"] for s in row["scores"])
        print(f"Dossier {name}: {area:.3f}%")
        if area < args.min_docx_dossier:
            below_minimum.append(name)
    if below_minimum:
        raise SystemExit(f"Dossiers below {args.min_docx_dossier:g}%: {', '.join(below_minimum)}")

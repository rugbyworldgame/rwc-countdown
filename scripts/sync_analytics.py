"""Install the shared loader in all public HTML documents, including future pages."""
from pathlib import Path
import re,sys
ROOT=Path(__file__).resolve().parents[1]
TAG='<script src="/assets/js/analytics.js?v=20260926" defer></script>'
EDITOR=ROOT/'library/categories.html'
LOADER=re.compile(r"""<script\b[^>]*\ssrc\s*=\s*["']/assets/js/analytics\.js(?:\?[^"']*)?["'][^>]*>\s*</script>""",re.I)
# The shared menu loads analytics itself when it finds no explicit tag.
MENU=re.compile(r"""<script\b[^>]*\ssrc\s*=\s*["'](?:/|\.\./)menu\.js(?:\?[^"']*)?["']""",re.I)
def pages():
 for p in ROOT.rglob('*.html'):
  if any(x.startswith('.') or x in {'node_modules','dist','scripts','worker','checks'} for x in p.relative_to(ROOT).parts): continue
  if re.search(r'<html\b',p.read_text(),re.I): yield p
errors=[]
for p in pages():
 s=p.read_text()
 path=p.relative_to(ROOT)
 if p==EDITOR and MENU.search(s):
  errors.append(f'{path}: menu.js would add analytics to the editor')
  continue
 expected=[] if p==EDITOR else [TAG]
 if LOADER.findall(s)==expected: continue
 if '--check' not in sys.argv:
  updated=LOADER.sub('',s)
  if p!=EDITOR:
   updated=updated.replace('</head>',TAG+'</head>',1)
  if LOADER.findall(updated)==expected:
   p.write_text(updated)
   continue
 errors.append(f'{path}: expected {len(expected)} current analytics script(s)')
if errors: raise SystemExit('Analytics coverage failed:\n'+'\n'.join(errors))
print('Analytics coverage: all public HTML documents checked.')

"""Create one-file HTML preview from the production React build."""
from pathlib import Path
import re, base64
root=Path(__file__).resolve().parents[1]
dist=root/'frontend/dist'
out=Path(__import__('sys').argv[1]) if len(__import__('sys').argv)>1 else root/'design/previews'
out.mkdir(parents=True,exist_ok=True)
html=(dist/'index.html').read_text()
jsfile=re.search(r'<script type="module"[^>]*src="([^"]+)"[^>]*></script>',html).group(1)
cssfile=re.search(r'<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>',html).group(1)
js=(dist/jsfile.lstrip('/')).read_text()
css=(dist/cssfile.lstrip('/')).read_text()
def data_url(p,mime): return f'data:{mime};base64,'+base64.b64encode(p.read_bytes()).decode()
js=js.replace('/images/community-cutout.png',data_url(dist/'images/community-cutout.png','image/png'))
css=re.sub(r'url\(["\']?(/fonts/[^\)"\']+)["\']?\)',lambda m:'url("'+data_url(dist/m.group(1).lstrip('/'),'font/ttf')+'")',css)
css=css.replace('/images/lab-background.png',data_url(dist/'images/lab-background.png','image/png'))
html=re.sub(r'<script type="module"[^>]*src="[^"]+"[^>]*></script>','',html)
html=re.sub(r'<link rel="stylesheet"[^>]*href="[^"]+"[^>]*>','',html)
html=html.replace('</head>',f'<style>{css}</style></head>').replace('</body>',f'<script type="module">{js}</script></body>')
(out/'The-Lab-Landing.html').write_text(html)
(out/'The-Lab-Design-System.html').write_text(html.replace('<body>','<body data-preview="design">'))

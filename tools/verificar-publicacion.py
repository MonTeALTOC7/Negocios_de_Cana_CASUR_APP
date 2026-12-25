#!/usr/bin/env python3
"""Compara byte por byte lo que sirve GitHub Pages con el código de origin/main. Solo lee.
Uso: git fetch origin main && python3 tools/verificar-publicacion.py      (después de que termine el despliegue de Pages)
Termina con código 1 si algo difiere. Justo después de publicar puede diferir unos segundos: repetir."""
import concurrent.futures as cf, os, subprocess, sys, time
from urllib.parse import quote
URL = 'https://montealtoc7.github.io/Negocios_de_Cana_CASUR_APP/'
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
git = lambda *a: subprocess.run(['git', *a], cwd=REPO, capture_output=True, check=True).stdout
files = [f for f in git('ls-tree', '-r', '-z', '--name-only', 'origin/main').decode().strip('\0').split('\0')
         if f.startswith(('core/', 'modules/', 'shared/', 'master/', 'private/')) or f in ('index.html', '404.html', 'app.js', 'sw.js', 'manifest.webmanifest')]
def differs(f):
    want = git('show', 'origin/main:' + f)
    for _ in range(3):
        r = subprocess.run(['curl', '-s', '-f', '-m', '60', URL + quote(f) + '?v=' + os.urandom(4).hex()], capture_output=True)
        if r.returncode == 0 and r.stdout == want: return None
        time.sleep(1)
    return f
with cf.ThreadPoolExecutor(16) as ex: bad = [x for x in ex.map(differs, files) if x]
print(f'{len(files)} archivos comparados con origin/main {git("rev-parse", "--short", "origin/main").decode().strip()} · distintos: {len(bad)}')
for f in bad[:20]: print('  ' + f)
sys.exit(1 if bad else 0)

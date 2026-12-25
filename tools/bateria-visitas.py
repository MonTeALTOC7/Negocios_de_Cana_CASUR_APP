#!/usr/bin/env python3
"""Batería completa de Visitas: pantallas, compatibilidad con versiones publicadas, unitarias y backend. Datos sintéticos, todo local.
Uso: python3 tools/bateria-visitas.py CARPETA_DE_SALIDA [filtro …]      filtro: nombre exacto o prefijo con *, p. ej. 'compat-*' qa-visitas-f7
Tarda 8 a 10 minutos (4 a la vez). Necesita Playwright con Chromium, PostgreSQL 16, poppler, LibreOffice y python3 con openpyxl, y
`npm ci` hecho en infra/visitas. Un registro .log por suite en la carpeta de salida; termina con código 1 si algo falla.
Al publicar una versión, agregarla a VERSIONES con su commit de main."""
import functools, glob, http.server, os, re, shutil, subprocess, sys, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor
# (versión, commit, secciones de qa-visitas-compat.cjs). «a»: actualización y datos · «b»: retorno · «c»: F4 · «d»: conflictos.
VERSIONES = [('1.21.0', '422b000', 'a,b'), ('1.21.0', '422b000', 'c'), ('1.20.0', '562e56c', 'a,b'), ('1.20.0', '562e56c', 'c'), ('1.19.0', '62b142c', 'a,b'), ('1.19.0', '62b142c', 'c'),
             ('1.18.0', 'df984d9', 'a,b'), ('1.18.0', 'df984d9', 'c'), ('1.17.0', 'b73b36d', 'a'), ('1.16.0', '9590de9', 'a'), ('1.15.0', '3e4e0f0', 'a'), ('1.14.1', 'a1e89c8', 'a'), ('1.14.0', '5000af7', 'a'),
             ('1.14.0', '5000af7', 'd'), ('1.13.0', '0f4c3ed', 'a'), ('1.12.0', '054d1ce', 'a'), ('1.11.0', 'aff6254', 'a'), ('1.10.0', '8e0612a', 'a,b')]
if len(sys.argv) < 2: sys.exit(__doc__)
REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); OUT = os.path.abspath(sys.argv[1]); only = sys.argv[2:]; os.makedirs(OUT, exist_ok=True)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
def serve(root):
    s = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=root)); threading.Thread(target=s.serve_forever, daemon=True).start(); return f'http://127.0.0.1:{s.server_port}/'
old = tempfile.mkdtemp(prefix='visitas-1150-'); subprocess.run(f'git archive 3e4e0f0 | tar -x -C "{old}"', shell=True, cwd=REPO, check=True)   # qa-visitas-f3 compara con 1.15.0
BASE, OLD = serve(REPO), serve(old); jobs = []; add = lambda name, cmd, env={}: jobs.append((name, cmd, env))
for f in sorted(glob.glob(REPO + '/tools/qa-visitas*.cjs')):
    n = os.path.basename(f)[:-4]
    if n in ('qa-visitas-compat', 'qa-visitas-update'): continue
    if n == 'qa-visitas-f5':
        for k in ('paridad', 'documentos,fotos', 'sinred'): add(f"{n}-{k.replace(',', '-')}", ['node', f, BASE, f"{OUT}/{n}-{k.replace(',', '-')}", k])
    elif n == 'qa-visitas-f3':
        for k in re.search(r'const SECTIONS = \{([^}]*)\}', open(f).read()).group(1).split(','): add(f'{n}-{k.strip()}', ['node', f, BASE, f'{OUT}/{n}-{k.strip()}', k.strip(), OLD])
    else: add(n, ['node', f, BASE, f'{OUT}/{n}'], {'QA_PORTS': {'qa-visitas-f4': '500', 'qa-visitas-f7': '600'}[n]} if n in ('qa-visitas-f4', 'qa-visitas-f7') else {})
add('qa-visitas-update', ['node', REPO + '/tools/qa-visitas-update.cjs', OUT + '/qa-visitas-update'])
actual = re.search(r"^  visitas: '([\d.]+)'", open(REPO + '/core/versions/versions.js').read(), re.M).group(1)
for i, (v, c, s) in enumerate(VERSIONES):
    name = f"compat-{v}-{s.replace(',', '')}"
    if s == 'c' and v == actual: print(f'NO APLICA {name}: el código todavía lleva el número {v}; no hay actualización que probar', flush=True); continue
    add(name, ['node', REPO + '/tools/qa-visitas-compat.cjs', f'{OUT}/{name}', c, s], {'QA_PORTS': str(1000 + i * 100)})   # puertos separados: corren a la vez
tests = sorted(glob.glob(REPO + '/tests/*.test.mjs')); add('unit', ['node', '--test', *tests])
match = lambda n: not only or any(n == o or (o.endswith('*') and n.startswith(o[:-1])) for o in only)
root = subprocess.run(['npm', 'root', '-g'], capture_output=True, text=True).stdout.strip(); NODE_PATH = os.pathsep.join(x for x in (os.environ.get('NODE_PATH'), '/opt/node-tools/node_modules', root) if x)
bad = []
def run(job):
    n, cmd, env = job; t = time.time()
    with open(f'{OUT}/{n}.log', 'w') as f:
        try: rc = subprocess.run(cmd, cwd=REPO, env={**os.environ, 'NODE_PATH': NODE_PATH, **env}, stdout=f, stderr=subprocess.STDOUT, timeout=1200).returncode
        except subprocess.TimeoutExpired: rc = 'sin terminar'
    lines = [l for l in open(f'{OUT}/{n}.log').read().split('\n') if l.strip()]; fails = [l[:300] for l in lines if re.match(r'\s*(FAIL|not ok|✖)', l)]; total = [l for l in lines if re.match(r'# (pass|fail) ', l)]
    if rc != 0: bad.append(n)
    print(f"{'BIEN ' if rc == 0 else 'FALLA'} {n} · {time.time() - t:.0f} s · {' '.join(total) if total else (lines[-1][:90] if lines else '')}", *fails[:8], sep='\n      ', flush=True)
try:
    with ThreadPoolExecutor(4) as ex: list(ex.map(run, [j for j in jobs if match(j[0])]))
    if match('backend'): run(('backend', ['npm', 'test', '--prefix', REPO + '/infra/visitas'], {}))   # solo, al final: comparte puertos con otras
finally: shutil.rmtree(old, ignore_errors=True)
print(f"\n{'TODO BIEN' if not bad else 'FALLARON: ' + ', '.join(bad)}"); sys.exit(1 if bad else 0)

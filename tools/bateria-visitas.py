#!/usr/bin/env python3
"""Batería de pruebas de Visitas: pantallas, compatibilidad con versiones publicadas, unitarias y backend. Datos sintéticos, todo local.

Uso:  python3 tools/bateria-visitas.py CARPETA [filtro …]     filtro: nombre exacto o prefijo con *, p. ej. 'compat-*' qa-visitas-f7
      python3 tools/bateria-visitas.py --requisitos           solo comprueba las dependencias
      python3 tools/bateria-visitas.py --lista                grupos, comprobaciones esperadas y requisitos
Opciones: --sin-aislar (una suite por vez, sin espacios de nombres) · --catalogo ARCHIVO (para probar esta herramienta).

Estados. APROBADA: terminó bien y ejecutó exactamente las comprobaciones que declara tools/bateria-visitas.json, todas correctas.
FALLIDA: ejecutó comprobaciones, pero algo falló, faltó o se interrumpió. NO EJECUTADA: no hay evidencia de ninguna comprobación
(falta un requisito o un archivo, no arrancó, salida vacía). NO APLICABLE: solo por una regla escrita en el catálogo.
Un código de salida 0 no alcanza para aprobar.

Salida: 0 todo lo elegido aprobado · 1 hay fallidas · 2 hay no ejecutadas, o nada que aprobar · 3 uso o catálogo inválido · 130 interrumpida.
Cada corrida crea una subcarpeta nueva con un .log por grupo y resumen.json. Requisitos: docs/VISITAS_CONTINUIDAD.md § 5."""
import ctypes, fcntl, fnmatch, functools, glob, hashlib, http.server, json, os, re, shutil, signal, socket, struct, subprocess, sys, tempfile, threading, time
from concurrent.futures import ThreadPoolExecutor

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APROBADA, FALLIDA, NO_EJECUTADA, NO_APLICABLE = 'APROBADA', 'FALLIDA', 'NO EJECUTADA', 'NO APLICABLE'
PUERTOS_LIBRES = '20000 29999'   # dentro del espacio privado: las conexiones salientes no pisan los puertos fijos de las suites

# ───────────── Clasificación: solo mira la evidencia ─────────────
TOTAL = re.compile(r'^(\d+)/(\d+) (?:PASS|FAIL|comprobaciones|controles superados)(?: · errores JS: (\d+))?$')
OMITIDA = re.compile(r'^(?:SKIP|OMITID[AO]|NO APLICA|NO DISPONIBLE)\b')
ERROR = re.compile(r'(?:\bError: |\w+Error\b.*: |: \w*Error\b)'), re.compile(r'(?:Error|error|Cannot find|not found|No such file)')   # de más a menos precisa
def mensaje(texto):
    lineas = [l.strip() for l in texto.split('\n') if l.strip()]; return next((l for e in ERROR for l in lineas if e.search(l)), lineas[-1] if lineas else '')[:200]

def leer_casur(texto):
    """Formato de tools/qa-visitas*.cjs: una línea «PASS · …» o «FAIL · …» por comprobación y un total «N/M PASS» al final."""
    lineas = [l.rstrip() for l in texto.split('\n') if l.strip()]
    bien = sum(l.startswith('PASS · ') for l in lineas); mal = [l for l in lineas if l.startswith('FAIL · ')]; totales = [(i, TOTAL.match(l)) for i, l in enumerate(lineas) if TOTAL.match(l)]; causas = []
    if not totales: causas.append('no llegó al resumen final')
    elif len(totales) > 1: causas.append(f'escribió {len(totales)} resúmenes finales')
    else:
        i, m = totales[0]; a, b, js = int(m[1]), int(m[2]), int(m[3] or 0)
        if any(l.startswith(('PASS · ', 'FAIL · ')) for l in lineas[i + 1:]): causas.append('siguió ejecutando después del resumen')
        if (a, b) != (bien, bien + len(mal)): causas.append(f'el resumen dice {a}/{b}, pero hay registro de {bien}/{bien + len(mal)}')
        if js: causas.append(f'{js} errores de JavaScript')
    omitidas = sum(bool(OMITIDA.match(l)) for l in lineas)
    return bien, mal, omitidas, causas

def leer_tap(texto):
    """Formato TAP de `node --test`. Un archivo sin pruebas cuenta como una prueba aprobada con el nombre del archivo: no se acepta."""
    r = {k: int(v) for k, v in re.findall(r'^# (tests|pass|fail|cancelled|skipped|todo) (\d+)$', texto, re.M)}; mal = [l.strip() for l in re.findall(r'^ *not ok .*$', texto, re.M)]; causas = []
    vacios = re.findall(r'^ok \d+ - (\S+\.test\.mjs)$', texto, re.M)
    if vacios: causas.append('archivos sin pruebas: ' + ', '.join(os.path.basename(v) for v in vacios))
    if len(r) < 6 or not re.search(r'^1\.\.\d+$', texto, re.M):
        causas.append('no llegó al resumen final'); return len(re.findall(r'^ *ok \d+', texto, re.M)) - len(vacios), mal, 0, causas
    if r['fail'] and not mal: mal = [f"{r['fail']} pruebas fallidas"]
    if r['cancelled']: causas.append(f"{r['cancelled']} pruebas canceladas")
    if r['tests'] != r['pass'] + r['fail'] + r['cancelled'] + r['skipped'] + r['todo']: causas.append('el resumen no cierra')
    return r['pass'] - len(vacios), mal, r['skipped'] + r['todo'], causas

def clasificar(g, fin, texto):
    """Devuelve (estado, causas, ejecutadas, fallidas). Cualquier duda impide aprobar."""
    if fin and not fin.get('arranco'): return NO_EJECUTADA, ['no arrancó: ' + fin.get('error', 'sin detalle')], 0, []
    bien, mal, omitidas, causas = (leer_tap if g['formato'] == 'tap' else leer_casur)(texto); bien = max(bien, 0); n = bien + len(mal); antes = []
    if not fin: antes.append('se interrumpió: el proceso que la vigilaba no informó cómo terminó')
    else:
        if fin['agotado']: antes.append(f"superó el límite de {g['limite']} s y se detuvo")
        elif fin['senal']: antes.append(f"interrumpida por la señal {fin['senal']}")
        elif fin['rc']: antes.append(f"terminó con código {fin['rc']}")
        if fin['sobrantes']: causas.append('dejó procesos vivos: ' + ', '.join(fin['sobrantes'][:4]))
    if omitidas: causas.append(f'{omitidas} comprobaciones omitidas')
    if n < g['total']: causas.append(f"ejecutó {n} de {g['total']} comprobaciones esperadas")
    if n > g['total']: causas.append(f"ejecutó {n} comprobaciones y el catálogo declara {g['total']}: si se agregaron pruebas, actualizar tools/bateria-visitas.json")
    if mal: antes.append(f'{len(mal)} comprobaciones fallidas')
    causas = antes + causas
    if n == 0:
        if not texto.strip(): causas.insert(0, 'no escribió nada')
        else: causas.insert(0, 'sin ninguna comprobación: ' + mensaje(texto))
        return NO_EJECUTADA, causas, 0, []
    return (FALLIDA if causas else APROBADA), causas, n, mal

# ───────────── Proceso vigilante: corre UNA suite y termina con todo lo que ella haya abierto ─────────────
def descendientes():
    padres = {}
    for d in os.listdir('/proc') if os.path.isdir('/proc') else []:
        if d.isdigit():
            try:
                campos = open(f'/proc/{d}/stat').read().rsplit(')', 1)[1].split()
                if campos[0] != 'Z': padres[int(d)] = int(campos[1])
            except OSError: pass
    vivos, cola = [], [os.getpid()]
    while cola: p = cola.pop(); hijos = [h for h, q in padres.items() if q == p]; vivos += hijos; cola += hijos
    return vivos

def nombre(pid):
    try: a = open(f'/proc/{pid}/cmdline').read().split('\0'); return ' '.join(os.path.basename(x) for x in a[:2] if x)[:60] or str(pid)
    except OSError: return str(pid)

def recoger():
    try:
        while os.waitpid(-1, os.WNOHANG)[0]: pass
    except ChildProcessError: pass

def limpiar(gracia):
    """Espera a que se cierren los auxiliares; lo que siga vivo se informa y se termina."""
    t = time.time()
    while descendientes() and time.time() - t < gracia: recoger(); time.sleep(.1)
    sobra = descendientes(); nombres = sorted({nombre(p) for p in sobra})
    for s, espera in ((signal.SIGINT, 3), (signal.SIGKILL, 3)):
        for p in descendientes():
            try: os.kill(p, s)
            except OSError: pass
        t = time.time()
        while descendientes() and time.time() - t < espera: recoger(); time.sleep(.1)
    return nombres

class Silencioso(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header('Cache-Control', 'no-store'); super().end_headers()
class Servidor(http.server.ThreadingHTTPServer):
    daemon_threads = True
    def handle_error(self, *a): pass   # el navegador corta conexiones al cerrar: no es un error de la prueba
def servir(raiz):
    s = Servidor(('127.0.0.1', 0), functools.partial(Silencioso, directory=raiz)); threading.Thread(target=s.serve_forever, daemon=True).start(); return f'http://127.0.0.1:{s.server_port}/'

def red_privada():
    """Dentro del espacio de red propio: loopback y una interfaz ficticia sin salida. Sin ella Chromium se declara «sin conexión»."""
    def atributo(t, d): return struct.pack('HH', 4 + len(d), t) + d + b'\0' * (-len(d) % 4)
    def crear(tipo):
        with socket.socket(socket.AF_NETLINK, socket.SOCK_RAW, 0) as s:
            s.bind((0, 0)); b = struct.pack('BxHiII', 0, 0, 0, 0, 0) + atributo(3, b'casur0\0') + atributo(18, atributo(1, tipo))   # RTM_NEWLINK: IFLA_IFNAME e IFLA_LINKINFO
            s.send(struct.pack('IHHII', 16 + len(b), 16, 0x605, 1, 0) + b); return struct.unpack('i', s.recv(4096)[16:20])[0] == 0
    if not (crear(b'dummy') or crear(b'veth')): raise OSError('no se pudo crear la interfaz ficticia')
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
        ip = lambda x: struct.pack('16sHH4s8x', b'casur0', socket.AF_INET, 0, socket.inet_aton(x))
        fcntl.ioctl(s, 0x8916, ip('192.0.2.1')); fcntl.ioctl(s, 0x891c, ip('255.255.255.0'))   # TEST-NET-1: reservada para documentación
        for _, n in socket.if_nameindex(): fcntl.ioctl(s, 0x8914, struct.pack('16sH14x', n.encode(), 0x41))
        for _ in range(50):
            if struct.unpack('16sH14x', fcntl.ioctl(s, 0x8913, struct.pack('16sH14x', b'casur0', 0)))[1] & 0x40: break
            time.sleep(.02)
        else: raise OSError('la interfaz ficticia no quedó activa')
    with open('/proc/sys/net/ipv4/ip_local_port_range', 'w') as f: f.write(PUERTOS_LIBRES)

def vigilar(archivo):
    g = json.load(open(archivo)); fin = {'arranco': False, 'rc': None, 'senal': None, 'agotado': False, 'sobrantes': [], 'seg': 0}
    def informar(): open(g['fin'] + '.tmp', 'w').write(json.dumps(fin)); os.replace(g['fin'] + '.tmp', g['fin'])
    def si_muere_la_bateria():   # la batería tiene abierta nuestra entrada: si se cierra, no dejamos nada vivo
        try: os.read(0, 1)
        finally:
            for p in descendientes():
                try: os.kill(p, signal.SIGKILL)
                except OSError: pass
            os._exit(1)
    try:
        if g['aislada']: red_privada()
        elif sys.platform == 'linux': ctypes.CDLL(None).prctl(36, 1, 0, 0, 0)   # los huérfanos quedan a nuestro cargo
        cmd = [a.replace('{BASE}', servir(REPO)) if '{BASE}' in a else a.replace('{ANTERIOR}', servir(g['anterior'])) if '{ANTERIOR}' in a else a for a in g['cmd']]
        t = time.time()
        with open(g['log'], 'w') as f: p = subprocess.Popen(cmd, cwd=g['cwd'], stdin=subprocess.DEVNULL, stdout=f, stderr=subprocess.STDOUT)
        fin['arranco'] = True
    except Exception as e: fin['error'] = f'{type(e).__name__}: {e}'[:200]; informar(); return
    threading.Thread(target=si_muere_la_bateria, daemon=True).start(); estado = None
    while estado is None:
        try: pid, st = os.waitpid(-1, os.WNOHANG)
        except ChildProcessError: break
        if pid == p.pid: estado = st
        elif not pid:
            if time.time() - t > g['limite']: fin['agotado'] = True; break
            time.sleep(.05)
    if estado is not None: c = os.waitstatus_to_exitcode(estado); fin.update(rc=max(c, 0), senal=signal.Signals(-c).name if c < 0 else None)
    fin['seg'] = round(time.time() - t, 1); s = limpiar(0 if fin['agotado'] else 5); fin['sobrantes'] = [] if fin['agotado'] else s; informar()

# ───────────── Requisitos ─────────────
def corre(cmd, espera=60, **k):
    try: r = subprocess.run(cmd, capture_output=True, text=True, timeout=espera, stdin=subprocess.DEVNULL, **k); return r.returncode, r.stdout.strip(), r.stderr.strip()
    except (OSError, subprocess.TimeoutExpired) as e: return -1, '', f'{type(e).__name__}: {e}'

def requisitos(entorno):
    """Cada comprobación devuelve (cumple, detalle). Se ejecuta solo si algún grupo elegido la necesita."""
    pg = re.sub(r'\D', '', os.environ.get('PG_VERSION', '16')) or '16'; binpg = f'/usr/lib/postgresql/{pg}/bin'
    def node(): rc, o, e = corre(['node', '--version']); v = re.match(r'v(\d+)', o); return bool(v and int(v[1]) >= 22), o or 'falta Node 22 o posterior'
    def python(): return corre(['python3', '--version'])[0] == 0 and sys.version_info >= (3, 9), 'Python ' + sys.version.split()[0]
    def chromium():
        rc, o, e = corre(['node', '-e', "const p=require('playwright');p.chromium.launch().then(async b=>{const t=await b.newPage();if(await t.evaluate(()=>6*7)!==42)throw Error('no evalúa');console.log('Playwright '+require('playwright/package.json').version+' · Chromium '+b.version());await b.close()}).catch(e=>{console.error(e.message.split('\\n')[0]);process.exit(1)})"], env=entorno, cwd=REPO)
        return rc == 0 and 'Chromium' in o, o if rc == 0 else 'Playwright no abre Chromium: ' + mensaje(e)
    def programas(lista, paquete):
        def f(): faltan = [x for x in lista if not shutil.which(x)]; return not faltan, f"falta {', '.join(faltan)} ({paquete})" if faltan else paquete
        return f
    def modulo(m):
        def f(): rc, o, e = corre(['python3', '-c', f'import {m}; print({m}.__version__)']); return rc == 0, f'{m} {o}' if rc == 0 else f'el python3 del PATH no tiene {m}'
        return f
    def postgres():
        faltan = [x for x in ('initdb', 'postgres', 'pg_ctl', 'pg_dump') if not os.path.exists(f'{binpg}/{x}')]
        if faltan: return False, f"falta PostgreSQL {pg} en {binpg}"
        if os.geteuid(): return False, 'hay que ejecutar como root: la prueba abre PostgreSQL con el usuario postgres'
        if not shutil.which('runuser') or not shutil.which('psql'): return False, 'falta runuser o psql'
        rc, o, e = corre(['runuser', '-u', 'postgres', '--', f'{binpg}/postgres', '--version']); return rc == 0, o or 'no existe el usuario postgres: ' + e[:120]
    def infra(): faltan = [m for m in ('pg', 'miniflare') if not os.path.isdir(f'{REPO}/infra/visitas/node_modules/{m}')]; return not faltan, f"falta {', '.join(faltan)}: npm ci --prefix infra/visitas" if faltan else 'infra/visitas instalado'
    return {'node': node, 'python': python, 'chromium': chromium, 'poppler': programas(['pdfinfo', 'pdftotext', 'pdftoppm', 'pdfimages'], 'poppler-utils'), 'libreoffice': programas(['soffice'], 'LibreOffice'),
            'openpyxl': modulo('openpyxl'), 'pillow': modulo('PIL'), 'postgres': postgres, 'infra': infra, 'git': programas(['git', 'bash', 'tar'], 'git, bash y tar')}

def commit_presente(c): return corre(['git', 'cat-file', '-e', c + '^{commit}'], cwd=REPO)[0] == 0

def lanzador():
    """Espacios de red, procesos y montaje privados. No cambia nada fuera de la suite. Devuelve (prefijo, descripción) o (None, motivo)."""
    if sys.platform != 'linux' or not shutil.which('unshare'): return None, 'el sistema no tiene unshare'
    for extra, texto in (([], 'espacios de red y procesos privados'), (['--user', '--map-root-user'], 'espacios privados sin ser root')):
        base = ['unshare', *extra, '--net', '--pid', '--mount', '--fork', '--kill-child', '--mount-proc']
        rc, _, e = corre([*base, sys.executable, os.path.abspath(__file__), '--probar-red'], 20)
        if rc == 0: return base, texto
    return None, 'el sistema no permite crear espacios de nombres: ' + (e.split('\n')[-1] or f'código {rc}')[:120]

# ───────────── Catálogo ─────────────
def cargar(archivo):
    c = json.load(open(archivo)); vistos = set()
    for g in c['grupos']:
        n = g['nombre']
        if not re.fullmatch(r'[\w.-]+', n) or n in vistos: raise ValueError(f'nombre repetido o inválido: {n}')
        if type(g['total']) is not int or g['total'] < 1: raise ValueError(f'{n}: falta el total de comprobaciones esperadas')
        if g['formato'] not in ('casur', 'tap') or not g['cmd']: raise ValueError(f'{n}: formato o comando inválido')
        vistos.add(n); g.setdefault('necesita', []); g.setdefault('commits', []); g.setdefault('seg', 30); g.setdefault('limite', max(300, g['seg'] * 5)); g.setdefault('cwd', '.')
    return c

def principal(args):
    aislar = '--sin-aislar' not in args; solo_req = '--requisitos' in args; lista = '--lista' in args; archivo = f'{REPO}/tools/bateria-visitas.json'; args = [a for a in args if a not in ('--sin-aislar', '--requisitos', '--lista')]
    if '--catalogo' in args: i = args.index('--catalogo'); archivo = args[i + 1] if i + 1 < len(args) else ''; del args[i:i + 2]
    if any(a.startswith('-') for a in args) or not (args or solo_req or lista): print(__doc__); return 3
    try: cat = cargar(archivo)
    except (OSError, ValueError, KeyError, TypeError) as e: print(f'Catálogo inválido ({archivo}): {type(e).__name__}: {e}'); return 3
    todos = cat['grupos']
    if lista:
        for g in todos: print(f"{g['nombre']} · {g['total']} comprobaciones · {', '.join(g['necesita'])}")
        return 0
    filtros = [] if solo_req else args[1:]; sobran = [f for f in filtros if not any(fnmatch.fnmatchcase(g['nombre'], f) for g in todos)]
    if sobran: print('Ningún grupo se llama así: ' + ', '.join(sobran)); return 3
    elegidos = [g for g in todos if not filtros or any(fnmatch.fnmatchcase(g['nombre'], f) for f in filtros)]; completa = len(elegidos) == len(todos)

    entorno = dict(os.environ); raiz = corre(['npm', 'root', '-g'])[1]; entorno['NODE_PATH'] = os.pathsep.join(x for x in (os.environ.get('NODE_PATH'), raiz) if x)
    pruebas = requisitos(entorno); usados = sorted({n for g in elegidos for n in g['necesita']}); req = {}
    for n in usados: req[n] = pruebas[n]() if n in pruebas else (False, 'requisito desconocido')
    prefijo, modo = lanzador() if aislar else (None, 'pedido con --sin-aislar')
    print('Requisitos:'); [print(f"  {'cumple' if ok else 'FALTA '} {n} · {d}") for n, (ok, d) in req.items()]
    print(f'Aislamiento: {modo}' if prefijo else f'SIN AISLAMIENTO ({modo}): una suite por vez; los puertos fijos pueden chocar con otros programas')
    if solo_req: return 0 if all(ok for ok, _ in req.values()) else 2

    salida = os.path.join(os.path.abspath(args[0]), time.strftime('%Y%m%d-%H%M%S-') + str(os.getpid())); os.makedirs(salida)
    codigo = lambda: (corre(['git', 'rev-parse', 'HEAD'], cwd=REPO)[1] or 'sin git', corre(['git', 'status', '--porcelain'], cwd=REPO)[1], hashlib.sha256(corre(['git', 'diff', 'HEAD'], cwd=REPO)[1].encode()).hexdigest())
    antes = codigo(); print(f"Código: {antes[0]}{' con cambios sin confirmar' if antes[1] else ''}\nRegistros: {salida}\n", flush=True)
    trabajo = tempfile.mkdtemp(prefix='casur-bat-'); os.chmod(trabajo, 0o755); resultados = {}; parar = threading.Event(); procesos = set(); candado = threading.Lock()
    anterior = trabajo + '/anterior'; os.mkdir(anterior)
    if any('{ANTERIOR}' in a for g in elegidos for a in g['cmd']) and commit_presente(cat['anterior']): subprocess.run(f"git archive {cat['anterior']} | tar -x -C '{anterior}'", shell=True, cwd=REPO, check=True)
    m = re.search(r"^  visitas: '([\d.]+)'", open(f'{REPO}/core/versions/versions.js').read(), re.M); actual = m[1] if m else None

    def anotar(g, estado, causas, n=0, mal=(), seg=0):
        with candado:
            resultados[g['nombre']] = {'estado': estado, 'ejecutadas': n, 'esperadas': g['total'], 'causas': causas, 'fallas': [x[:300] for x in mal], 'seg': seg}
            print(f"{estado:<13} {g['nombre']}" + (f" · {n - len(mal)}/{g['total']} · {seg:.0f} s" if n else ''), *[f'causa: {c}' for c in causas], *[x[:300] for x in mal[:8]], sep='\n                ', flush=True)
    def ejecutar(g):
        if parar.is_set(): return anotar(g, NO_EJECUTADA, ['la batería se interrumpió antes de empezarla'])
        try: _ejecutar(g)
        except Exception as e: anotar(g, NO_EJECUTADA, [f'error de la batería: {type(e).__name__}: {e}'])
    def _ejecutar(g):
        v = g.get('no_aplica_si_version')
        if v and v == actual: return anotar(g, NO_APLICABLE, [f'el código todavía lleva el número {v}: no hay actualización que probar'])
        cmd = []
        for a in g['cmd']:
            a = a.replace('{SALIDA}', f"{salida}/{g['nombre']}").replace('{REPO}', REPO)
            if '*' in a: x = sorted(glob.glob(a)); cmd += x or [a]
            else: cmd.append(a)
        faltan = [f'falta un requisito: {n} · {req[n][1]}' for n in g['necesita'] if not req[n][0]] + [f'falta el archivo {os.path.relpath(a, REPO)}' for a in cmd if a.startswith(REPO + '/') and not os.path.exists(a)]
        faltan += [f'falta el commit {c}: se necesita un clon con el historial completo' for c in g['commits'] if not commit_presente(c)]
        if faltan: return anotar(g, NO_EJECUTADA, faltan)
        tmp = tempfile.mkdtemp(prefix='t', dir=trabajo); os.chmod(tmp, 0o1777); spec = f"{trabajo}/{g['nombre']}.json"; fin = spec + '.fin'; log = f"{salida}/{g['nombre']}.log"
        json.dump({**g, 'cmd': cmd, 'cwd': os.path.join(REPO, g['cwd']), 'fin': fin, 'log': log, 'anterior': anterior, 'aislada': bool(prefijo)}, open(spec, 'w'))
        p = subprocess.Popen([*(prefijo or []), sys.executable, os.path.abspath(__file__), '--vigilar', spec], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, env={**entorno, 'TMPDIR': tmp}, start_new_session=True)
        with candado: procesos.add(p)
        if parar.is_set(): p.stdin.close()
        espera = threading.Timer(g['limite'] + 60, p.kill); espera.start(); dicho = p.stdout.read().decode(errors='replace').strip(); p.wait(); espera.cancel()
        with candado: procesos.discard(p)
        texto = open(log, errors='replace').read() if os.path.exists(log) else ''; estado_fin = json.load(open(fin)) if os.path.exists(fin) else None
        estado, causas, n, mal = clasificar(g, estado_fin, texto)
        if parar.is_set() and not estado_fin: causas.insert(0, 'la batería se interrumpió')
        elif not estado_fin and dicho: causas.append('vigilante: ' + dicho.split('\n')[-1][:200])
        anotar(g, estado, causas, n, mal, (estado_fin or {}).get('seg', 0)); shutil.rmtree(tmp, ignore_errors=True)

    def detener(*_):
        parar.set()
        for p in list(procesos):
            try: p.stdin.close()
            except OSError: pass
    for s in (signal.SIGINT, signal.SIGTERM): signal.signal(s, detener)
    try:
        orden = sorted((g for g in elegidos if not g.get('sola')), key=lambda g: -g['seg'])   # las largas primero: termina antes
        with ThreadPoolExecutor(4 if prefijo else 1) as ex: list(ex.map(ejecutar, orden))
        for g in elegidos:
            if g.get('sola'): ejecutar(g)
        if completa:   # una suite nueva que nadie declaró no puede pasar inadvertida
            dichos = ' '.join(a for g in todos for a in g['cmd'])
            for f in sorted(glob.glob(os.path.join(REPO, cat['cubre']))) if cat.get('cubre') else []:
                if os.path.basename(f) not in dichos: anotar({'nombre': os.path.basename(f), 'total': 0}, NO_EJECUTADA, ['el catálogo no la declara'])
    finally: shutil.rmtree(trabajo, ignore_errors=True)

    despues = codigo(); cambio = despues != antes; cuenta = {e: sum(r['estado'] == e for r in resultados.values()) for e in (APROBADA, FALLIDA, NO_EJECUTADA, NO_APLICABLE)}; hechas = sum(r['ejecutadas'] - len(r['fallas']) for r in resultados.values()); debidas = sum(r['esperadas'] for r in resultados.values() if r['estado'] != NO_APLICABLE)
    bien = cuenta[APROBADA] > 0 and not cuenta[FALLIDA] and not cuenta[NO_EJECUTADA] and not cambio and not parar.is_set()
    veredicto = ('BATERÍA COMPLETA APROBADA' if completa else f'SELECCIÓN APROBADA · {len(elegidos)} de {len(todos)} grupos: no reemplaza a la batería completa') if bien else 'NO APROBADA'
    print(f"\nAPROBADAS {cuenta[APROBADA]} · FALLIDAS {cuenta[FALLIDA]} · NO EJECUTADAS {cuenta[NO_EJECUTADA]} · NO APLICABLES {cuenta[NO_APLICABLE]} · comprobaciones correctas {hechas} de {debidas} esperadas")
    if cambio: print('El código cambió durante la corrida: el resultado no vale.')
    for e in (FALLIDA, NO_EJECUTADA, NO_APLICABLE):
        if cuenta[e]: print(f"  {e}: " + ', '.join(n for n, r in resultados.items() if r['estado'] == e))
    print(veredicto)
    json.dump({'veredicto': veredicto, 'cuenta': cuenta, 'comprobaciones': {'correctas': hechas, 'esperadas': debidas}, 'codigo': {'commit': antes[0], 'cambios_sin_confirmar': bool(antes[1]), 'cambio_durante_la_corrida': cambio}, 'aislamiento': modo if prefijo else None,
               'requisitos': {n: {'cumple': ok, 'detalle': d} for n, (ok, d) in req.items()}, 'grupos': resultados}, open(salida + '/resumen.json', 'w'), ensure_ascii=False, indent=1)
    return 130 if parar.is_set() else 0 if bien else 1 if cuenta[FALLIDA] or cambio else 2

if __name__ == '__main__':
    if len(sys.argv) == 3 and sys.argv[1] == '--vigilar': vigilar(sys.argv[2]); sys.stdout.flush(); os._exit(0)
    if sys.argv[1:] == ['--probar-red']: red_privada(); sys.exit(0)
    sys.exit(principal(sys.argv[1:]))

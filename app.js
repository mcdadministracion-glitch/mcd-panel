// =====================================================================
//  MCD · PANEL WEB (Supabase) · la pantalla
// =====================================================================
//  - Entra con correo y contraseña (Supabase Auth). Solo ve datos quien esté
//    dado de alta en la tabla "usuarios" (lo comprueba la base de datos).
//  - Lee las tablas directamente (con permisos por fila) y escribe SOLO a
//    través de las funciones panel_* del servidor, que validan y auditan.
//  - Todo texto que viene de documentos se pinta como TEXTO, nunca como HTML.
// =====================================================================
'use strict';
var CFG = window.MCD_CONFIG || {};
if (!CFG.SUPABASE_URL || !CFG.SUPABASE_ANON_KEY) {
  document.getElementById('vista').textContent = 'Falta config.js con la dirección del proyecto y la clave pública.';
  throw new Error('config');
}
// SEGURIDAD (19-nov-2026): el panel no arranca dentro de un marco de otra web. Si no, una web ajena podría
// meterlo escondido y hacer que la persona pulse sus botones sin saberlo ("clickjacking").
function enUnMarco() { try { return window.top !== window.self; } catch (e) { return true; } }
if (enUnMarco()) {
  var vistaMarco = document.getElementById('vista'); vistaMarco.textContent = '';
  var enlaceMarco = document.createElement('a'); enlaceMarco.href = location.href.split('#')[0]; enlaceMarco.target = '_blank'; enlaceMarco.rel = 'noopener noreferrer';
  enlaceMarco.textContent = 'Abrir el panel en su propia pestaña';
  vistaMarco.appendChild(document.createTextNode('Por seguridad, el panel no funciona dentro de otra página. ')); vistaMarco.appendChild(enlaceMarco);
  throw new Error('marco');
}
if (!window.supabase || !window.supabase.createClient) {
  document.getElementById('vista').textContent = 'No se ha podido cargar una parte del panel (la conexión con la base de datos). Comprueba la conexión a internet y recarga la página.';
  throw new Error('supabase-js');
}
// SEGURIDAD (19-nov-2026): enlaces con datos de sesión (access_token=...).
// Solo se aceptan los de los correos de invitación y de "He olvidado la contraseña" (type=invite o recovery), que
// Supabase manda SIEMPRE tras la almohadilla (#). Cualquier otro se borra ANTES de crear el cliente, para que no
// cambie la sesión de quien lo abre. Y si en este navegador ya hay una sesión abierta de OTRA cuenta, el enlace
// tampoco se usa: hay que salir primero.
// Ojo: supabase-js lee los datos de la almohadilla Y de la consulta (?access_token=...), y la consulta manda. Por
// eso aquí se juntan las dos igual que hace él; y una sesión que llega en la consulta no se acepta nunca (Supabase
// no las manda así: solo puede ser un enlace preparado por otra persona).
var CLAVES_SESION_ENLACE = ['access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type',
  'provider_token', 'provider_refresh_token', 'error', 'error_code', 'error_description', 'code'];
function parametrosEnlace(almohadilla, consulta) {
  var r = new URLSearchParams('');
  [String(almohadilla || '').replace(/^#/, ''), String(consulta || '').replace(/^\?/, '')].forEach(function (t) {
    try { new URLSearchParams(t).forEach(function (v, k) { r.set(k, v); }); } catch (e) { /* un "%" roto: se ignora */ }
  });
  return r;
}
function consultaTraeSesion(consulta) {
  var p = parametrosEnlace('', consulta);
  return !!(p.get('access_token') || p.get('refresh_token') || p.get('error_description') || p.get('code'));
}
// La consulta (?...) sin ningún dato de sesión; lo demás se conserva
function consultaSinSesion(consulta) {
  var p; try { p = new URLSearchParams(String(consulta || '').replace(/^\?/, '')); } catch (e) { return ''; }
  CLAVES_SESION_ENLACE.forEach(function (k) { p.delete(k); });
  var t = p.toString(); return t ? '?' + t : '';
}
function correoDelToken(token) {
  try {
    var parte = String(token || '').split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    var datos = JSON.parse(decodeURIComponent(escape(atob(parte + '==='.slice((parte.length + 3) % 4)))));
    // SEGURIDAD (26-nov-2026): solo vale si tiene forma de correo corto. Este texto lo pone quien prepara el enlace (aquí
    // todavía no se ha comprobado con nadie) y se enseña en un aviso: con frases o saltos de línea servía para engañar.
    var correo = String(datos.email || '').toLowerCase();
    return /^[^\s@()<>,;:"'\\]{1,64}@[a-z0-9.-]{1,100}$/.test(correo) ? correo : '';
  } catch (e) { return ''; }
}
// Dónde guarda supabase-js la sesión en este navegador
function claveSesionGuardada() {
  try { return 'sb-' + new URL(CFG.SUPABASE_URL).hostname.split('.')[0] + '-auth-token'; } catch (e) { return ''; }
}
function correoDeLaSesionGuardada() {
  try {
    var guardada = JSON.parse(localStorage.getItem(claveSesionGuardada()) || 'null');
    return guardada && guardada.user && guardada.user.email ? String(guardada.user.email).toLowerCase() : '';
  } catch (e) { return ''; }
}
// Devuelve qué hacer con el enlace: 'nada' (no trae sesión), 'contrasena' (invitación o recuperación válida),
// 'otra-cuenta' (hay otra sesión abierta) o 'quitar' (trae una sesión que no es de invitación ni recuperación,
// o trae datos de sesión en la consulta)
function revisarEnlace(almohadilla, correoGuardado, consulta) {
  if (consultaTraeSesion(consulta)) return 'quitar';
  var p = parametrosEnlace(almohadilla, consulta), tipo = p.get('type') || '';
  if (!p.get('access_token') && !p.get('refresh_token')) return 'nada';
  if (tipo !== 'invite' && tipo !== 'recovery') return 'quitar';
  var delEnlace = correoDelToken(p.get('access_token'));
  if (correoGuardado && delEnlace !== correoGuardado) return 'otra-cuenta';
  return 'contrasena';
}
var ENLACE = revisarEnlace(location.hash, correoDeLaSesionGuardada(), location.search);
var CORREO_DEL_ENLACE = ENLACE === 'otra-cuenta' ? correoDelToken(parametrosEnlace(location.hash, location.search).get('access_token')) : '';
// SEGURIDAD (26-nov-2026): la sesión del enlace bueno (invitación o recuperación) se saca de la dirección AQUÍ y la
// dirección se limpia SIEMPRE antes de crear el cliente. supabase-js ya no la lee (detectSessionInUrl: false) porque:
//  - al leerla dejaba el enlace entero, con la sesión dentro, en el historial del navegador (botón Atrás);
//  - si el enlace era falso (cualquiera puede escribir uno con el correo de otra persona), le cerraba la sesión a quien
//    lo abría. Ahora el panel lo comprueba primero con el servidor (más abajo, en el arranque) y, si no vale, no toca nada.
var SESION_DEL_ENLACE = null;
if (ENLACE === 'contrasena') {
  var datosEnlace = parametrosEnlace(location.hash, '');
  SESION_DEL_ENLACE = { access_token: datosEnlace.get('access_token') || '', refresh_token: datosEnlace.get('refresh_token') || '' };
}
if (ENLACE !== 'nada') history.replaceState(null, '', location.pathname + consultaSinSesion(location.search));
var sb = window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });

// ---------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------
function h(etiqueta, atributos, hijos) {
  var el = document.createElement(etiqueta);
  Object.keys(atributos || {}).forEach(function (k) {
    if (k === 'class') el.className = atributos[k];
    else if (k.indexOf('on') === 0) el.addEventListener(k.slice(2), atributos[k]);
    else if (atributos[k] !== null && atributos[k] !== undefined && atributos[k] !== false) el.setAttribute(k, atributos[k]);
  });
  [].concat(hijos === undefined ? [] : hijos).forEach(function (x) {
    if (x === null || x === undefined || x === false) return;
    el.appendChild(typeof x === 'object' ? x : document.createTextNode(String(x)));
  });
  return el;
}
function euros(v) {
  if (v === '' || v === null || v === undefined || isNaN(Number(v))) return v === undefined || v === null ? '' : String(v);
  return Number(v).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}
function costeEuros(v) { var n = Number(v) || 0; return n.toLocaleString('es-ES', { minimumFractionDigits: n < 1 ? 4 : 2, maximumFractionDigits: n < 1 ? 4 : 2 }) + ' €'; }
function fecha(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : (v === null || v === undefined ? '' : String(v)); }
function vence(v) { return v === null || v === undefined || v === '' ? 'No consta' : fecha(v); }
function hora(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.toLocaleTimeString('es-ES'); }
function tamano(b) { b = Number(b) || 0; return b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB'; }
function mesActual() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function texto(v) { return v === undefined || v === null ? '' : String(v); }
var DIAS_AVISO_ALBARAN = 45;   // lo confirma el servidor (panel_inicio.diasAvisoAlbaran)
function diasDesde(f) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(f || '')); if (!m) return null; return Math.floor((new Date() - new Date(+m[1], +m[2] - 1, +m[3])) / 864e5); }
function pillEsperaFactura(a) {
  var dias = diasDesde(a.fecha); if (dias === null) dias = a.dias_sin_factura;
  if (dias !== null && dias !== undefined && dias > DIAS_AVISO_ALBARAN) return h('span', { class: 'pill error', title: 'Lo normal es menos de ' + DIAS_AVISO_ALBARAN + ' días' }, 'Sin factura · ' + dias + ' días');
  return h('span', { class: 'pill', title: 'Es normal: la factura suele llegar después del albarán' }, 'Esperando factura' + (dias !== null && dias !== undefined ? ' · ' + dias + ' días' : ''));
}
// Gasolinera que manda la tabla de precios: solo sus repostajes se comparan. Se pone en config.js
// (GASOLINERA_TABLA_NOMBRE y GASOLINERA_TABLA_TEXTO, el mismo texto que COMBUSTIBLE_GASOLINERA_CON_TABLA).
var NOMBRE_GASOLINERA_TABLA = CFG.GASOLINERA_TABLA_NOMBRE || 'la gasolinera de la tabla';
var TEXTO_GASOLINERA_TABLA = null;
try { TEXTO_GASOLINERA_TABLA = CFG.GASOLINERA_TABLA_TEXTO ? new RegExp(CFG.GASOLINERA_TABLA_TEXTO) : null; } catch (e) { TEXTO_GASOLINERA_TABLA = null; }
function esNieves() {          // (el nombre es histórico: "¿es de la gasolinera de la tabla?")
  if (!TEXTO_GASOLINERA_TABLA) return false;
  return Array.prototype.some.call(arguments, function (x) { return TEXTO_GASOLINERA_TABLA.test(String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()); });
}
function pillEstado(t) {
  t = texto(t);
  var c = /PENDIENTE|Sin factura|Faltan|≠|ERROR/.test(t) ? 'error' : /Revisar|revisar|Duplicado|revisión|Revisión/.test(t) ? 'aviso' : /Procesado|Facturado|recibidos/.test(t) ? 'ok' : /^(Anexo|Va con)/.test(t) ? 'marca' : '';
  return t ? h('span', { class: 'pill ' + c }, t) : '';
}
function mensajeError(e) {
  var m = String(e && (e.message || e.error_description || e.msg) || e || 'Error desconocido');
  if (/Invalid login credentials/i.test(m)) return 'Correo o contraseña incorrectos.';
  if (/Email not confirmed/i.test(m)) return 'Tu correo aún no está confirmado.';
  if (/Password should be/i.test(m)) return 'La contraseña debe tener al menos 8 caracteres.';
  if (/User already registered/i.test(m)) return 'Ese correo ya tiene cuenta. Entra con tu contraseña.';
  if (/rate limit/i.test(m)) return 'Demasiados intentos seguidos. Espera unos minutos.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'No hay conexión con el servidor. Comprueba internet y vuelve a intentarlo.';
  if (/JWT expired/i.test(m)) return 'Tu sesión ha caducado (JWT expired). Vuelve a entrar.';
  return m;
}
// Peticiones a las funciones del servidor: devuelven el dato o lanzan un error con texto claro
function rpc(fn, args) {
  if (/^panel_(guardar|descartar|juntar|soltar|rechazar|reintentar|clase|confirmar)/.test(fn)) DOCUMENTOS_VISTOS = {};   // van a cambiar datos: los nombres se vuelven a pedir
  return conLimite(sb.rpc(fn, args || {}).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data; }));
}
// (25-nov-2026) Si el servidor no contesta, se dice a los 30 segundos en vez de dejar la pantalla esperando para siempre
var LIMITE_SERVIDOR = 30000;
function conLimite(promesa) {
  return new Promise(function (bien, mal) {
    var t = setTimeout(function () { mal(new Error('El servidor no contesta. Comprueba la conexión y vuelve a intentarlo; si era un cambio, actualiza la página antes para ver si se ha guardado.')); }, LIMITE_SERVIDOR);
    promesa.then(function (x) { clearTimeout(t); bien(x); }, function (e) { clearTimeout(t); mal(e); });
  });
}
function consulta(q) { return q.then(function (r) { if (r.error) throw new Error(r.error.message); return r; }); }

// ---------------------------------------------------------------------
// ACCESIBILIDAD (23-nov-2026, accesibilidad): piezas comunes para quien usa solo el teclado o un lector de
// pantalla (el programa que lee la pantalla en voz alta). Ver la auditoría de accesibilidad del 23-nov-2026.
// ---------------------------------------------------------------------
// (23-nov-2026, accesibilidad) Avisos que el lector de pantalla lee en voz alta. Las dos "regiones vivas"
// (#anuncio y #anuncioUrgente, en index.html) existen desde que se abre la página: así se leen siempre (un aviso
// que se crea ya con el texto dentro a menudo no se lee). Se vacía y se escribe un instante después para que
// también se lea un aviso igual al anterior.
function anunciar(t, urgente) {
  var e = document.getElementById(urgente ? 'anuncioUrgente' : 'anuncio'); if (!e || !t) return;
  e.textContent = '';
  setTimeout(function () { e.textContent = String(t); }, 60);
}
// (23-nov-2026, accesibilidad) Conservar el foco al repintar. Antes, cada vez que se repintaba la pantalla
// (un filtro, una pestaña, el refresco de 30 s, guardar una ficha...) el foco volvía al principio de la página y
// quien usa el teclado tenía que volver a tabular desde arriba. Cada control que se repinta lleva una clave
// estable (data-foco) y, después de repintar, el foco vuelve al control con la misma clave.
function claveFoco(el) {
  var a = el || document.activeElement, e = a && a.closest && a.closest('[data-foco]');
  return e ? e.getAttribute('data-foco') : null;
}
// Si el control ya no está (o está desactivado), se prueba con los de "otras" (por ejemplo, la otra flecha de la paginación)
var FOCO_ALTERNATIVO = { 'pag-ant': ['pag-sig', 'pag-texto'], 'pag-sig': ['pag-ant', 'pag-texto'],
  'pag-ant-arriba': ['pag-sig-arriba', 'pag-texto-arriba'], 'pag-sig-arriba': ['pag-ant-arriba', 'pag-texto-arriba'] };
function devolverFoco(clave, cursor) {
  if (!clave) return false;
  var claves = [clave].concat(FOCO_ALTERNATIVO[clave] || []);
  for (var i = 0; i < claves.length; i++) {
    var e = document.querySelector('[data-foco="' + (window.CSS && CSS.escape ? CSS.escape(claves[i]) : claves[i]) + '"]');
    if (e && !e.disabled && e.getClientRects().length) {
      e.focus({ preventScroll: true });
      if (cursor && i === 0) { try { e.setSelectionRange(cursor[0], cursor[1]); } catch (err) { /* campo sin cursor (fecha, número...) */ } }
      return true;
    }
  }
  return false;
}
// ¿Se ha quedado el foco "perdido" (en el fondo de la página)? Solo entonces se devuelve: así nunca se le quita
// el foco a quien está escribiendo en otro sitio.
function focoPerdido() { var a = document.activeElement; return !a || a === document.body || a === document.documentElement || !a.isConnected; }
// (23-nov-2026, accesibilidad) Un botón que se desactiva mientras trabaja (Descargar Excel...) pierde el foco en algunos
// navegadores (se va al principio de la página). Al terminar se le devuelve, si nadie lo ha puesto en otro sitio.
function botonOcupado(boton, si) {
  if (si) { boton.__teniaFoco = document.activeElement === boton; boton.disabled = true; return; }
  boton.disabled = false;
  if (boton.__teniaFoco && boton.isConnected && focoPerdido()) boton.focus({ preventScroll: true });
  boton.__teniaFoco = false;
}
function hayVentanaAbierta() { return document.getElementById('modal').classList.contains('abierto') || !!document.getElementById('hojaMas'); }
// Al cambiar de sección el foco va al título (h1): el lector de pantalla dice en qué sección se está
function enfocarTitulo() {
  var t = document.querySelector('#vista h1'); if (!t) return false;
  t.setAttribute('tabindex', '-1'); t.focus({ preventScroll: true }); return true;
}
// La fila siguiente (o la anterior) de una tabla, para cuando la fila con el foco desaparece (por ejemplo, al marcarla revisada)
function claveFilaVecina(el) {
  var tr = el && el.closest && el.closest('tr'); if (!tr) return null;
  var vecina = tr.nextElementSibling || tr.previousElementSibling, b = vecina && vecina.querySelector('[data-foco^="fila-"]');
  return b ? b.getAttribute('data-foco') : null;
}
// (23-nov-2026, accesibilidad) Con la ficha (o la hoja «Más») abierta, lo de detrás queda "inerte": no se llega a ello
// con el tabulador, ni con el cursor del lector de pantalla, ni con el ratón. Antes el lector podía salirse de la ficha.
// exceptoMas: con la hoja «Más» abierta se deja el botón «Más» (sirve para cerrarla).
function fondoInerte(si, exceptoMas) {
  var partes = ['.saltar', 'body > header', '#vista', '#pie'].map(function (s) { return document.querySelector(s); });
  if (exceptoMas) partes = partes.concat([].slice.call(document.querySelectorAll('#menu > :not(.nav-mas)')));
  else partes.push(document.getElementById('menu'));
  partes.forEach(function (e) {
    if (!e) return;
    e.inert = !!si;
    if (si) e.setAttribute('aria-hidden', 'true'); else e.removeAttribute('aria-hidden');
  });
}
// (23-nov-2026, accesibilidad) El título de la pestaña del navegador dice en qué sección (o ficha) se está.
// Nunca lleva el nombre de un documento (puede tener datos personales): como mucho el tipo y el ID.
var NOMBRES_VISTA = { inicio: 'Inicio', facturas: 'Facturas', albaranes: 'Albaranes', revision: 'Por revisar', todo: 'Todo por días', combustible: 'Combustible', tickets: 'Tickets',
  documentos: 'Archivos', negocio: 'Vencimientos y costes', camiones: 'Camiones', usuarios: 'Usuarios', historial: 'Historial' };
function tituloPagina(t) { document.title = (t || NOMBRES_VISTA[S.vista] || 'Panel') + ' · MCD'; }
// (23-nov-2026, accesibilidad) Mensajes debajo de un formulario: un error se anuncia en el momento (role="alert");
// lo demás, cuando el lector termine lo que está diciendo (role="status").
function mensajeEn(div, textoMensaje, clase) {
  div.setAttribute('role', clase === 'error' ? 'alert' : 'status');
  div.className = 'mensaje' + (clase ? ' ' + clase : ''); div.textContent = textoMensaje || '';
}
// (23-nov-2026, accesibilidad) Un campo con un error: se marca como no válido, se une al mensaje que dice por qué
// (aria-describedby) y recibe el foco. Al escribir en él, se quita la marca (si no estaba ya en rojo por otro motivo).
function campoConError(campo, idMensaje, sinFoco) {
  if (!campo) return;
  campo.setAttribute('aria-invalid', 'true');
  var d = (campo.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  if (d.indexOf(idMensaje) < 0) d.push(idMensaje);
  campo.setAttribute('aria-describedby', d.join(' ')); campo.setAttribute('data-error-de', idMensaje);
  if (!sinFoco) campo.focus();
  function quitar() { campoSinError(campo); campo.removeEventListener('input', quitar); campo.removeEventListener('change', quitar); }
  campo.addEventListener('input', quitar); campo.addEventListener('change', quitar);
}
function campoSinError(campo) {
  var id = campo && campo.getAttribute('data-error-de'); if (!id) return;
  var d = (campo.getAttribute('aria-describedby') || '').split(/\s+/).filter(function (x) { return x && x !== id; });
  if (d.length) campo.setAttribute('aria-describedby', d.join(' ')); else campo.removeAttribute('aria-describedby');
  campo.removeAttribute('data-error-de');
  if (campo.getAttribute('data-revisar') !== 'true') campo.removeAttribute('aria-invalid');
}

// ---------------------------------------------------------------------
// NOMBRE LEGIBLE DE UN DOCUMENTO (18-nov-2026)
// "VTX-0049" no le dice nada a quien revisa. En pantalla se enseña lo que la persona reconoce
// ("Almacenes Ejemplo · albarán 12345 · 16/11 · → Zaragoza") y el ID interno al lado, en pequeño.
// El nombre NUNCA sale del panel: ni a las funciones del servidor, ni al historial, ni a nombres de archivo.
// ---------------------------------------------------------------------
// sinTipo: no dice "albarán"/"factura" (para cuando ya lo dice el título): "Almacenes Ejemplo · nº 12345 · 16/11 · → Zaragoza"
function nombreDocumento(hoja, f, sinTipo) {
  if (!f) return '';                                            // sin datos: quien llama enseña el ID, como siempre
  function corto(v, n) { v = texto(v).replace(/\s+/g, ' ').trim(); return v.length > n ? v.slice(0, n - 1) + '…' : v; }
  function dia(v) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto(v)); return !m ? '' : m[3] + '/' + m[2] + (m[1] === String(new Date().getFullYear()) ? '' : '/' + m[1].slice(2)); }
  function hay(v) { return v !== null && v !== undefined && v !== ''; }
  var p = [];
  if (hoja === 'facturas' || hoja === 'albaranes') {
    var fac = hoja === 'facturas', tipo = texto(fac ? f.tipo_factura : f.tipo_albaran), numero = corto(fac ? f.num_factura : f.num_albaran, 20);
    // (30-nov-2026, petición de la persona) En un albarán figura el cliente final; lo que interesa es quién encarga el porte:
    // si se sabe (casilla Cliente), va delante y la empresa del papel detrás, entre paréntesis
    var encarga = fac ? '' : corto(f.cliente, 20);
    p.push(encarga ? encarga + (corto(f.nombre, 22) ? ' (' + corto(f.nombre, 22) + ')' : '')
      : corto(f.nombre, 28) || (/^Emitid/.test(tipo) ? 'Cliente sin nombre' : /^Recibid/.test(tipo) ? 'Proveedor sin nombre' : 'Sin nombre'));
    p.push(sinTipo ? (numero ? 'nº ' + numero : 'sin número') : (fac ? 'factura ' : esOrdenDeCarga(f) ? 'orden de carga ' : 'albarán ') + (numero || 'sin número'));
    p.push(dia(f.fecha) || 'sin fecha');
    if (fac) { if (hay(f.total)) p.push(euros(f.total)); }
    else if (f.destino) p.push('→ ' + corto(f.destino, 24));
    else if (f.origen) p.push('desde ' + corto(f.origen, 24));
    else if (hay(f.importe)) p.push(euros(f.importe));
  } else if (hoja === 'tickets') {
    var gas = f.categoria === 'Combustible', de = f.categoria && f.categoria !== 'Otros' ? (gas ? 'gasolina' : String(f.categoria).toLowerCase()) : '';
    p.push(corto(gas ? f.estacion || f.comercio : f.comercio, 28) || 'Comercio sin nombre');
    p.push(sinTipo ? de : 'ticket' + (de ? ' de ' + de : ''));
    p.push(dia(f.fecha) || 'sin fecha');
    if (hay(f.total)) p.push(euros(f.total));
  } else if (hoja === 'revision') {
    p.push('Sin leer');
    if (f.archivo_original) p.push(corto(f.archivo_original, 36));
    if (dia(f.fecha_alta)) p.push('llegó ' + dia(f.fecha_alta));
  }
  return p.filter(Boolean).join(' · ');
}
// Nombre + ID en pequeño, como elemento (para títulos, celdas y enlaces). Sin datos, solo el ID.
function etiquetaDocumento(hoja, f, id, sinTipo) {
  var n = nombreDocumento(hoja, f, sinTipo); id = id || (f && f.id_doc) || '';
  return h('span', { class: 'nombre-doc', 'data-id-doc': id || null, 'data-hoja-doc': hoja || null }, n ? [n, id ? h('small', { class: 'id-doc' }, id) : null] : (id || '—'));
}
// (9-dic-2026) El dato elegido como nombre en «Nombre» (ver MODOS_NOMBRE). '' si el documento no lo tiene.
function modosDe(vista) { var l = MODOS_POR_VISTA[vista]; return MODOS_NOMBRE.filter(function (m) { return !l || l.indexOf(m[0]) >= 0; }); }
function modoActual() {                     // lo elegido, si vale en esta sección (las facturas no tienen ruta ni referencia del viaje)
  return modosDe(S.vista).some(function (m) { return m[0] === S.mostrarComo; }) ? S.mostrarComo : 'nombre';
}
function valorComo(hoja, f, modo) {
  if (!f) return '';
  function t(v) { return texto(v).replace(/\s+/g, ' ').trim(); }
  var alb = hoja === 'albaranes', fac = hoja === 'facturas', tck = hoja === 'tickets';
  if (modo === 'referencia') return alb ? t(f.referencia_facturacion) : '';
  if (modo === 'numero') return t(fac ? f.num_factura : alb ? f.num_albaran : tck ? f.numero : '');
  if (modo === 'fecha') return fecha(hoja === 'revision' ? f.fecha_alta : f.fecha);
  if (modo === 'importe') { var v = alb ? f.importe : f.total; return v === null || v === undefined || v === '' ? '' : euros(v); }
  if (modo === 'quien') return alb ? [t(f.cliente), t(f.nombre)].filter(Boolean).join(' · ') : tck ? t(f.categoria === 'Combustible' ? f.estacion || f.comercio : f.comercio) : t(f.nombre);
  if (modo === 'empresa') return t(f.empresa);
  if (modo === 'matricula') return t(f.matricula);
  if (modo === 'ruta') return alb ? [t(f.origen), t(f.destino)].filter(Boolean).join(' → ') : '';
  return '';
}
// La primera celda de una lista según «Nombre» y «Ver»: el dato elegido en grande, el ID en pequeño y, en miniaturas, el
// nombre de siempre debajo. Al pasar el ratón se ve el nombre de siempre. normal = lo que se enseñaba hasta ahora.
function celdaComo(hoja, f, id, normal, cuadricula) {
  var modo = modoActual();
  if (modo === 'nombre') return cuadricula ? etiquetaDocumento(hoja, f, id) : normal;
  var v = valorComo(hoja, f, modo), nombre = nombreDocumento(hoja, f);
  return h('span', { class: 'nombre-doc nombre-como', title: nombre ? nombre + ' (' + id + ')' : id || null, 'data-id-doc': id || null, 'data-hoja-doc': hoja || null }, [
    v ? h('b', { class: 'valor-como' }, v) : h('span', { class: 'falta-como' }, FALTA_MODO[modo] || '—'),
    id ? h('small', { class: 'id-doc' }, id) : null,
    cuadricula && nombre ? h('span', { class: 'resto-nombre' }, nombre) : null]);
}
function tituloPrimeraColumna(normal) { var m = modoActual(); return m === 'nombre' ? normal : TITULO_MODO[m]; }
function enMiniaturas() { return S.vistaDocs === 'miniaturas'; }
// «Ver: Lista | Miniaturas» y «Nombre: …», en Facturas, Albaranes, Tickets y Todo por días
function controlesVista() {
  var ver = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Cómo ver los documentos' }, [['lista', 'Lista'], ['miniaturas', 'Miniaturas']].map(function (o) {
    var activo = S.vistaDocs === o[0];
    return h('button', { type: 'button', class: activo ? 'activo' : '', 'aria-pressed': activo ? 'true' : 'false', 'data-foco': 'ver-' + o[0], onclick: function () {
      if (activo) return;
      S.vistaDocs = o[0]; guardarPreferencia(CLAVE_VER_DOCUMENTOS, o[0]); S.focoPendiente = 'ver-' + o[0]; pintar();
    } }, o[1]);
  }));
  var como = h('select', { 'aria-label': 'Qué se ve como nombre de cada documento', 'data-foco': 'sel-como' }, modosDe(S.vista).map(function (m) { return h('option', { value: m[0] }, m[1]); }));
  como.value = modoActual();
  como.addEventListener('change', function () { S.mostrarComo = como.value; guardarPreferencia(CLAVE_NOMBRE_DOCUMENTOS, como.value); S.focoPendiente = 'sel-como'; pintar(); });
  return h('div', { class: 'controles-vista' }, [h('span', { class: 'campo-corto' }, ['Ver', ver]), h('label', { class: 'campo-corto' }, ['Nombre', como])]);
}
// "VTX-0049 (Almacenes Ejemplo · albarán 12345 · 16/11)" para preguntas y avisos, que solo admiten texto
function idConNombre(hoja, f, id) { var n = nombreDocumento(hoja, f); return n ? id + ' (' + n + ')' : id; }
function tituloFicha(titulo, hoja, f) {
  var n = nombreDocumento(hoja, f, true), id = (f && f.id_doc) || '';
  // (23-nov-2026, accesibilidad) data-pestana: lo que sale en la pestaña del navegador (tipo e ID, sin el nombre)
  return h('span', { class: 'nombre-doc', 'data-pestana': titulo + (id ? ' ' + id : '') }, [titulo + (n ? ' · ' + n : ''), id ? h('small', { class: 'id-doc' }, id) : null]);
}
// Una orden de carga se guarda con los albaranes, pero aparte (supabase/ordenes_carga.sql): no cuenta como albarán ni espera factura
function esOrdenDeCarga(f) { return !!f && f.clase === 'orden_carga'; }
function numeroId(id) { var m = /(\d+)\D*$/.exec(texto(id)); return m ? Number(m[1]) : 0; }
// «hoy 10:35», «ayer 18:02» o «05/12 09:10»: cabe en la columna de la fecha
function horaDeLlegada(iso) {
  var d = new Date(iso); if (isNaN(d)) return fecha(iso);
  var hora = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }), dia = fechaLocalIso(d), hoy = new Date(), ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  return dia === fechaLocalIso(hoy) ? 'hoy ' + hora : dia === fechaLocalIso(ayer) ? 'ayer ' + hora : dia.slice(8, 10) + '/' + dia.slice(5, 7) + ' ' + hora;
}
var LLEGADAS_POR_CAMINO = 6;                 // (9-dic-2026) Inicio: los últimos que han llegado por correo y, aparte, los subidos
var COLUMNAS_NOMBRE_ALBARAN = 'id_doc,num_albaran,nombre,fecha,origen,destino,importe,tipo_albaran,estado,clase,cliente';   // lo que hace falta para nombrar un albarán
// Datos mínimos de otros documentos de los que solo se tiene el ID (el principal de un pack, lo último que ha
// llegado...). Se guardan mientras no cambie nada. Si la consulta falla, se enseña el ID y ya está.
var DOCUMENTOS_VISTOS = {};                  // id -> { hoja, fila }
function buscarDocumentos(ids, hojas) {
  var faltan = [];
  (ids || []).forEach(function (i) { i = texto(i).trim(); if (i && !DOCUMENTOS_VISTOS[i] && faltan.indexOf(i) < 0) faltan.push(i); });
  function leer(hoja, columnas, lista) {
    if (!lista.length || (hojas && hojas.indexOf(hoja) < 0)) return Promise.resolve();
    return consulta(sb.from(hoja).select(columnas).in('id_doc', lista)).then(function (r) { (r.data || []).forEach(function (f) { DOCUMENTOS_VISTOS[f.id_doc] = { hoja: hoja, fila: f }; }); });
  }
  var tck = faltan.filter(function (i) { return /^TCK-/.test(i); }), rev = faltan.filter(function (i) { return /^REV-/.test(i); });
  var resto = faltan.filter(function (i) { return tck.indexOf(i) < 0 && rev.indexOf(i) < 0; });
  return Promise.all([
    leer('tickets', 'id_doc,fecha,comercio,estacion,categoria,total', tck),
    leer('revision', 'id_doc,archivo_original,fecha_alta', rev),
    leer('facturas', 'id_doc,empresa,tipo_factura,num_factura,fecha,nombre,total', resto),
    leer('albaranes', 'id_doc,empresa,tipo_albaran,num_albaran,fecha,nombre,origen,destino,importe,estado,clase', resto)
  ]).then(function () { return DOCUMENTOS_VISTOS; }, function () { return DOCUMENTOS_VISTOS; });
}
// Supabase devuelve como máximo 1000 filas por consulta: se piden por páginas hasta tenerlas todas.
// "crear" es una función que devuelve la consulta nueva cada vez (con su order para que las páginas no se mezclen).
// (2-dic-2026, auditoría) Si Supabase tiene un tope de filas MÁS BAJO que el paso, antes se paraba tras la primera página
// creyendo que no había más. Ahora se avanza lo que de verdad llegó y se para con una página vacía.
async function consultaTodo(crear, maximo) {
  var todas = [], desde = 0, paso = 1000; maximo = maximo || 50000;
  while (true) {
    var r = await consulta(crear().range(desde, desde + paso - 1)), d = r.data || [];
    todas = todas.concat(d);
    if (!d.length || todas.length >= maximo) return { data: todas, error: null };
    desde += d.length;
  }
}

// ---------------------------------------------------------------------
// Estado de la pantalla
// ---------------------------------------------------------------------
var EMPRESAS = [];
// (11-dic-2026, petición de la persona) «Empresas varias»: facturas que no son de ninguna empresa del grupo. Es la única que
// llega sin CIF. Se ve en su propio botón de Facturas y NO cuenta en «Todas», en los totales de Inicio, en Vencimientos ni en
// Combustible. Al buscar sí sale (la columna Empresa lo dice). '' = no hay.
var VARIAS = '';
function empresasPropias() { return EMPRESAS.filter(function (e) { return e !== VARIAS; }); }
var S = { vista: 'inicio', todoPor: 'subida', todoDias: 7, empresa: null, todasEmpresas: true, buscar: '', filtro: 'Activos', periodo: '', periodoComb: 'mes', periodoTck: '', estadoTck: '', catTck: 'comidas', gasTck: 'nieves', tablaComb: '', sentido: 'recibidos', pagina: 1, carpeta: '', mes: mesActual(), datos: null, pendientes: 0, rol: null, usuario: null, denegado: false,
  periodoHis: 'mes', tipoHis: 'cambios', usuarioHis: '', empresaHis: '', buscarCam: '', conIva: false };
// (9-dic-2026, petición de la persona) Cómo se ven los documentos en las listas: en LISTA o en MINIATURAS (los documentos en
// pequeño), y QUÉ dato hace de nombre («en el nombre, su referencia del viaje»). Se recuerda en este navegador; solo se guarda
// la elección (p. ej. «miniaturas», «referencia»), nunca nada de un documento.
var MODOS_NOMBRE = [['nombre', 'Lo de siempre (quién, número, fecha)'], ['referencia', 'Referencia del viaje'], ['numero', 'Número'], ['fecha', 'Fecha'],
  ['importe', 'Importe o total'], ['quien', 'Cliente o proveedor'], ['empresa', 'Empresa del grupo'], ['matricula', 'Matrícula'], ['ruta', 'Ruta (origen → destino)']];
var MODOS_POR_VISTA = { albaranes: null, todo: null,                       // null = todos
  facturas: ['nombre', 'numero', 'fecha', 'importe', 'quien', 'empresa', 'matricula'], tickets: ['nombre', 'numero', 'fecha', 'importe', 'quien', 'empresa', 'matricula'] };
var TITULO_MODO = { referencia: 'Ref. del viaje', numero: 'Número', fecha: 'Fecha', importe: 'Importe', quien: 'Cliente / proveedor', empresa: 'Empresa', matricula: 'Matrícula', ruta: 'Ruta' };
var FALTA_MODO = { referencia: 'sin referencia', numero: 'sin número', fecha: 'sin fecha', importe: 'sin importe', quien: 'sin nombre', empresa: 'sin empresa', matricula: 'sin matrícula', ruta: 'sin ruta' };
var CLAVE_VER_DOCUMENTOS = 'mcd-ver-documentos', CLAVE_NOMBRE_DOCUMENTOS = 'mcd-nombre-documentos';
function leerPreferencia(clave, validos, porDefecto) { try { var v = localStorage.getItem(clave); return validos.indexOf(v) >= 0 ? v : porDefecto; } catch (e) { return porDefecto; } }
function guardarPreferencia(clave, valor) { try { localStorage.setItem(clave, valor); } catch (e) { /* sin almacenamiento: solo mientras la página esté abierta */ } }
S.vistaDocs = leerPreferencia(CLAVE_VER_DOCUMENTOS, ['lista', 'miniaturas'], 'lista');
S.mostrarComo = leerPreferencia(CLAVE_NOMBRE_DOCUMENTOS, MODOS_NOMBRE.map(function (m) { return m[0]; }), 'nombre');
var VISTAS = [['inicio', 'Inicio'], ['facturas', 'Facturas'], ['albaranes', 'Albaranes'], ['revision', 'Por revisar'], ['todo', 'Todo por días'], ['combustible', 'Combustible'], ['tickets', 'Tickets'], ['documentos', 'Archivos'], ['negocio', 'Vencimientos'], ['camiones', 'Camiones']];
var temporizadorBusqueda = null, secuenciaCarga = 0;

// ---------------------------------------------------------------------
// Periodos (para filtrar listas y Excel)
// ---------------------------------------------------------------------
var PERIODOS = [['', 'Cualquier fecha'], ['mes', 'Este mes'], ['mes-1', 'Mes pasado'], ['trimestre', 'Este trimestre'], ['anio', 'Este año'], ['anio-1', 'Año pasado']];
function rangoPeriodo(p) {
  var d = new Date(), a = d.getFullYear(), m = d.getMonth();
  function iso(y, mm) { var f = new Date(Date.UTC(y, mm, 1)); return f.toISOString().slice(0, 10); }
  if (p === 'mes') return [iso(a, m), iso(a, m + 1)];
  if (p === 'mes-1') return [iso(a, m - 1), iso(a, m)];
  if (p === 'trimestre') { var t = m - m % 3; return [iso(a, t), iso(a, t + 3)]; }
  if (p === 'anio') return [iso(a, 0), iso(a + 1, 0)];
  if (p === 'anio-1') return [iso(a - 1, 0), iso(a, 0)];
  if (mesValido(p)) { var y = Number(p.slice(0, 4)), n = Number(p.slice(5, 7)) - 1; return [iso(y, n), iso(y, n + 1)]; }
  // (2-dic-2026, auditoría) Solo «Cualquier fecha» ('') es «sin límite de fechas». Un periodo desconocido o un mes mal
  // escrito («2026-13», «2026-00», el campo de mes vacío) NO se convierte en «todo el historial»: se para aquí, antes de consultar.
  if (p == null || p === '') return null;
  throw new Error('El periodo «' + String(p).slice(0, 20) + '» no es válido. Elige un mes del 01 al 12 (AAAA-MM).');
}
// Un mes escrito a mano: AAAA-MM con el mes del 01 al 12 y un año razonable (2000-2100)
function mesValido(p) { var m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(p || ''); return !!m && +m[1] >= 2000 && +m[1] <= 2100; }
// Las fechas exactas de un periodo, para decir ANTES de descargar qué se va a descargar
function fechasDelPeriodo(p) {
  var r = rangoPeriodo(p); if (!r) return 'todas las fechas, todo el historial';
  var fin = new Date(r[1] + 'T00:00:00Z'); fin.setUTCDate(fin.getUTCDate() - 1);
  return 'del ' + fechaCorta(r[0]) + ' al ' + fechaCorta(fin.toISOString().slice(0, 10));
}
function fechaCorta(iso) { return iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4); }
function nombrePeriodo(p) {
  var x = PERIODOS.filter(function (o) { return o[0] === p; })[0];
  return x ? x[1] : mesValido(p) ? p.slice(5, 7) + '/' + p.slice(0, 4) : 'Cualquier fecha';
}

// ---------------------------------------------------------------------
// EXCEL: solo facturas y albaranes, columnas en español y formatos útiles
// ---------------------------------------------------------------------
var EUR = 'eur', FECHA = 'fecha', PCT = 'pct';
var COLUMNAS_EXCEL = {
  facturas: [['empresa', 'Empresa'], ['tipo_factura', 'Tipo'], ['num_factura', 'Número de factura'], ['fecha', 'Fecha', FECHA], ['nif', 'NIF'],
    ['nombre', 'Cliente / proveedor'], ['concepto', 'Concepto'], ['matricula', 'Matrícula'], ['categoria_gasto', 'Categoría'],
    ['base_imponible', 'Base imponible (€)', EUR], ['iva_porcentaje', 'IVA (%)', PCT], ['cuota_iva', 'Cuota IVA (€)', EUR], ['retencion_irpf', 'Retención IRPF (€)', EUR],
    ['otros_importes', 'Otros importes (€)', EUR], ['total', 'Total (€)', EUR], ['fecha_vencimiento', 'Vencimiento', FECHA], ['estado_cobro_pago', 'Cobro / pago'],
    ['importe_cobrado_pagado', 'Cobrado / pagado (€)', EUR], ['fecha_cobro_pago', 'Fecha cobro / pago', FECHA], ['estado', 'Estado'],
    ['comprobacion_albaranes', 'Albaranes'], ['observaciones', 'Observaciones'], ['id_doc', 'ID interno']],
  albaranes: [['empresa', 'Empresa'], ['tipo_albaran', 'Tipo'], ['num_albaran', 'Número de albarán'], ['fecha', 'Fecha', FECHA], ['nif', 'NIF'], ['nombre', 'Cliente / proveedor'],
    ['matricula', 'Matrícula'], ['origen', 'Origen'], ['destino', 'Destino'], ['concepto', 'Concepto'], ['importe', 'Importe (€)', EUR],
    ['estado_factura', 'Facturación'], ['factura_vinculada', 'Factura vinculada'], ['dias_sin_factura', 'Días sin factura'], ['estado', 'Estado'],
    ['va_con', 'Va con (pack)'], ['referencias', 'Otras referencias'], ['codigo_conductor', 'Código del conductor'], ['referencia_facturacion', 'Referencia de facturación'],
    ['observaciones', 'Observaciones'], ['id_doc', 'ID interno']]
};
var TITULO_EXCEL = { facturas: 'Facturas', albaranes: 'Albaranes' };
var bibliotecaExcel;

// Número seguro para Excel: acepta "10,50" y nunca escribe NaN (un NaN estropea el archivo)
function numeroExcel(v) {
  if (v === null || v === undefined || v === '') return null;
  var s = String(v).replace(/\s/g, '');
  var n = typeof v === 'number' ? v : Number(s.indexOf(',') >= 0 ? s.replace(/\./g, '').replace(',', '.') : s);
  return isFinite(n) ? n : null;
}
// Un texto que viene de un documento nunca debe parecer una fórmula en Excel (ni si la hoja se guarda como CSV
// y se abre en otro programa). 19-nov-2026: se mira el primer carácter que no sea espacio, tabulador o salto de
// línea, y también los signos de ancho completo (＝ ＋ － ＠). Si empieza por uno, se le pone un apóstrofo delante.
function textoSeguroExcel(v) {
  if (typeof v !== 'string') return v;
  return /^[\s\u00a0\u3000]*[=+\-@\uff1d\uff0b\uff0d\uff20]/.test(v) || /^[\t\r\n]/.test(v) ? "'" + v : v;
}
// Importes escritos a mano en una ficha (19-nov-2026). En España "1.500" son mil quinientos, pero la base de datos
// lo leía como 1,5 y lo guardaba sin avisar. Ahora: "1.500,00" se entiende (punto de miles y coma decimal) y se manda
// como 1500.00; "1.500" (solo puntos de miles, sin coma) es dudoso y se pide escribirlo sin punto. Nada se adivina.
var CAMPOS_IMPORTE = ['base_imponible', 'iva_porcentaje', 'cuota_iva', 'retencion_irpf', 'otros_importes', 'total', 'importe', 'importe_cobrado_pagado'];
function importeEscrito(v, nombreCampo) {
  var t = String(v === null || v === undefined ? '' : v).trim().replace(/\s/g, '');
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(t)) return t.replace(/\./g, '').replace(',', '.');
  // «0.125» no puede ser de miles (empieza por 0): se deja pasar como 0,125
  if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(t))
    throw new Error('En «' + nombreCampo + '» has escrito ' + t + '. Si son ' + t.replace(/\./g, '') + ' euros, escríbelo sin punto (' + t.replace(/\./g, '') + ' o ' + t.replace(/\./g, '') + ',00); si son decimales, usa la coma (' + t.replace('.', ',') + ').');
  return String(v === null || v === undefined ? '' : v);
}
function prepararExcel() {
  if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
  if (!bibliotecaExcel) bibliotecaExcel = new Promise(function (resolve, reject) {
    var script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
    script.integrity = 'sha384-Pqp51FUN2/qzfxZxBCtF0stpc9ONI6MYZpVqmo8m20SoaQCzf+arZvACkLkirlPz';
    script.crossOrigin = 'anonymous';
    script.onload = function () { resolve(window.ExcelJS); };
    script.onerror = function () {
      bibliotecaExcel = null; script.remove();
      reject(new Error('No se pudo cargar el generador de Excel. Comprueba la conexión y vuelve a intentarlo.'));
    };
    document.head.appendChild(script);
  });
  return bibliotecaExcel;
}

// Emitidos (los hace la empresa del grupo) y recibidos (los hace otro y nos llegan), por separado
var SENTIDOS = [['recibidos', 'Recibidas', 'Recibidos'], ['emitidos', 'Emitidas', 'Emitidos'], ['', 'Todas', 'Todos']];
function valorSentido(tabla, sentido) {
  if (!sentido) return '';
  return tabla === 'facturas' ? (sentido === 'emitidos' ? 'Emitida' : 'Recibida') : (sentido === 'emitidos' ? 'Emitido' : 'Recibido');
}
function nombreSentido(tabla, sentido) {
  var s = SENTIDOS.filter(function (x) { return x[0] === (sentido || ''); })[0] || SENTIDOS[2];
  return tabla === 'facturas' ? s[1] : s[2];
}

// Consulta de facturas o albaranes con los mismos filtros que la pantalla.
// f = { tabla, empresa ('' = todas), sentido ('emitidos' / 'recibidos' / '' = todos), filtro, buscar, periodo }
var SIN_CLIENTE = '__sin';                   // valor del filtro «Sin cliente» (no puede ser el nombre de ninguno: lleva guiones bajos delante)
function consultaLista(f) {
  var tabla = f.tabla, campo = tabla === 'facturas' ? 'estado' : 'estado_factura';
  var q = sb.from(tabla).select('*', { count: 'exact' });
  if (f.empresa) q = q.eq('empresa', f.empresa);
  else if (VARIAS && !limpiarBusqueda(f.buscar || '')) q = q.neq('empresa', VARIAS);
  if (f.sentido) q = q.eq(tabla === 'facturas' ? 'tipo_factura' : 'tipo_albaran', valorSentido(tabla, f.sentido));
  // Albaranes: los anexos de un pack van dentro de su principal, no como filas sueltas. Al buscar sí salen,
  // para que el número de un anexo encuentre su pack.
  var sinAnexos = tabla === 'albaranes' && !f.conAnexos && !limpiarBusqueda(f.buscar || '');
  if (f.filtro === 'Activos') q = q.not('estado', 'in', sinAnexos ? '("Descartado","Duplicado","Anexo")' : '("Descartado","Duplicado")');
  else if (f.filtro === 'Descartado' || f.filtro === 'Duplicado' || f.filtro === 'Anexo') q = q.eq('estado', f.filtro);
  else if (f.filtro === 'Orden') q = q.eq('clase', 'orden_carga').not('estado', 'in', '("Descartado","Duplicado")');
  else if (f.filtro) q = q.eq(campo, f.filtro);
  // Las órdenes de carga no son albaranes: en la lista normal no salen (tienen su filtro). Al buscar sí, para encontrarlas por su número.
  if (tabla === 'albaranes' && f.filtro === 'Activos' && !limpiarBusqueda(f.buscar || '')) q = q.or('clase.is.null,clase.neq.orden_carga');
  // (30-nov-2026, petición de la persona) Albaranes por el cliente que encarga el porte (casilla Cliente); '__sin' = los que no lo tienen
  if (tabla === 'albaranes' && f.cliente) q = f.cliente === SIN_CLIENTE ? q.or('cliente.is.null,cliente.eq.""') : q.eq('cliente', f.cliente);
  var rango = rangoPeriodo(f.periodo);
  if (rango) q = q.gte('fecha', rango[0]).lt('fecha', rango[1]);
  // (9-dic-2026) Buscar de cualquier forma: fechas, importes, empresa, referencia… (ver interpretarBusqueda)
  if (limpiarBusqueda(f.buscar || '')) q = aplicarBusqueda(q, tabla, f.buscar);
  return q.order('fecha', { ascending: false, nullsFirst: false }).order('empresa').order('id_doc', { ascending: false });
}
function filtrosPantalla() {
  return { tabla: S.vista, empresa: S.todasEmpresas ? '' : S.empresa, sentido: S.sentido, filtro: S.filtro, buscar: S.buscar, periodo: S.periodo,
    cliente: S.vista === 'albaranes' ? S.cliente || '' : '' };
}

async function leerTodo(f, progreso) {
  var desde = 0, total, filas = [], vistos = new Set();
  do {
    var r = await consulta(consultaLista(f).range(desde, desde + 499));
    if (total === undefined) total = r.count || 0;
    if (r.count !== total) throw new Error('Los datos han cambiado durante la descarga. Vuelve a intentarlo.');
    r.data.forEach(function (x) {
      var id = x.empresa + '|' + x.id_doc;
      if (!vistos.has(id)) { vistos.add(id); filas.push(x); }
    });
    desde += r.data.length;
    if (progreso) progreso(filas.length, total);
    if (!r.data.length) break;
  } while (desde < total);
  if (f.tabla === 'albaranes' && f.filtro === 'Activos') filas = await conAnexosDebajo(filas);
  return filas;
}
// PACKS: anexos de los albaranes dados, agrupados por su principal ({ 'empresa|id': [anexos] })
async function anexosDe(filas) {
  var ids = filas.filter(function (x) { return x.estado !== 'Anexo'; }).map(function (x) { return x.id_doc; }), mapa = {};
  for (var i = 0; i < ids.length; i += 150) {
    var r = await consulta(sb.from('albaranes').select('*').eq('estado', 'Anexo').in('va_con', ids.slice(i, i + 150)).order('id_doc'));
    (r.data || []).forEach(function (a) { var k = a.empresa + '|' + a.va_con; (mapa[k] = mapa[k] || []).push(a); });
  }
  return mapa;
}
// Para el Excel: cada pack junto, con sus anexos justo debajo del albarán principal
async function conAnexosDebajo(filas) {
  var mapa = await anexosDe(filas), ya = new Set(filas.map(function (x) { return x.empresa + '|' + x.id_doc; })), salida = [];
  filas.forEach(function (x) {
    salida.push(x);
    (mapa[x.empresa + '|' + x.id_doc] || []).forEach(function (a) { if (!ya.has(a.empresa + '|' + a.id_doc)) salida.push(a); });
  });
  return salida;
}

function hojaExcel(libro, tabla, filas) {
  var cols = COLUMNAS_EXCEL[tabla], hoja = libro.addWorksheet(TITULO_EXCEL[tabla], { views: [{ state: 'frozen', ySplit: 1 }] });
  hoja.columns = cols.map(function (c) {
    var ancho = c[2] === EUR ? 16 : c[2] === FECHA ? 13 : c[2] === PCT ? 9 : /nombre|concepto|observaciones/.test(c[0]) ? 38 : Math.max(12, c[1].length + 2);
    return { header: c[1], key: c[0], width: ancho, style: c[2] === EUR ? { numFmt: '#,##0.00 "€"' } : c[2] === FECHA ? { numFmt: 'dd/mm/yyyy' } : {} };
  });
  filas.forEach(function (x) {
    var fila = {};
    cols.forEach(function (c) {
      var v = x[c[0]];
      if (c[0] === 'fecha_vencimiento' && (v === null || v === undefined || v === '')) v = 'No consta';
      else if (c[2] === FECHA && typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v)) v = new Date(v.slice(0, 10) + 'T00:00:00Z');
      else if ((c[2] === EUR || c[2] === PCT) && v !== null && v !== undefined && v !== '') v = numeroExcel(v);
      else if (v !== null && typeof v === 'object') v = JSON.stringify(v);
      v = textoSeguroExcel(v);            // evita fórmulas inyectadas desde un documento
      fila[c[0]] = v === undefined ? null : v;
    });
    hoja.addRow(fila);
  });
  var cab = hoja.getRow(1);
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } }; cab.height = 22; cab.alignment = { vertical: 'middle' };
  cab.eachCell(function (celda) { celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; });
  if (filas.length) {
    hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
    var totales = {}, ultima = filas.length + 1;
    var anexosEnLaHoja = tabla === 'albaranes' ? filas.filter(function (x) { return x.estado === 'Anexo'; }).length : 0;   // no cuentan como albaranes
    totales[cols[0][0]] = 'TOTAL (' + (filas.length - anexosEnLaHoja) + ')' + (anexosEnLaHoja ? ' + ' + anexosEnLaHoja + ' anexos' : '');
    cols.forEach(function (c, i) {
      if (c[2] === EUR) {
        var letra = hoja.getColumn(i + 1).letter;
        totales[c[0]] = { formula: 'SUBTOTAL(9,' + letra + '2:' + letra + ultima + ')' };
      }
    });
    var filaTotal = hoja.addRow(totales);
    filaTotal.font = { bold: true };
    filaTotal.eachCell(function (celda) { celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE7F0FF' } }; });
  }
  return hoja;
}

function hojaResumen(libro, facturas, albaranes, descripcion) {
  var hoja = libro.addWorksheet('Resumen');
  hoja.columns = [{ width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 14 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 18 }];
  hoja.addRow(['MCD · Resumen para la gestoría']).font = { bold: true, size: 14 };
  hoja.addRow([descripcion]).font = { color: { argb: 'FF5B6475' } };
  hoja.addRow(['Sin facturas descartadas ni duplicadas. Generado el ' + new Date().toLocaleString('es-ES')]).font = { color: { argb: 'FF5B6475' } };
  hoja.addRow([]);
  var cab = hoja.addRow(['Empresa', 'Emitidas', 'Base emitidas (€)', 'IVA repercutido (€)', 'Total emitidas (€)', 'Recibidas', 'Base recibidas (€)', 'IVA soportado (€)', 'Total recibidas (€)', 'Albaranes sin factura']);
  cab.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  cab.eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; c.alignment = { wrapText: true, vertical: 'middle' }; });
  cab.height = 32;
  var empresas = EMPRESAS.filter(function (e) { return facturas.some(function (f) { return f.empresa === e; }) || albaranes.some(function (a) { return a.empresa === e; }); });
  var primera = hoja.rowCount + 1;
  empresas.forEach(function (e) {
    function suma(tipo, campo) { return facturas.filter(function (f) { return f.empresa === e && f.tipo_factura === tipo; }).reduce(function (t, f) { return Math.round((t + (Number(f[campo]) || 0)) * 100) / 100; }, 0); }
    function cuenta(tipo) { return facturas.filter(function (f) { return f.empresa === e && f.tipo_factura === tipo; }).length; }
    hoja.addRow([e, cuenta('Emitida'), suma('Emitida', 'base_imponible'), suma('Emitida', 'cuota_iva'), suma('Emitida', 'total'),
      cuenta('Recibida'), suma('Recibida', 'base_imponible'), suma('Recibida', 'cuota_iva'), suma('Recibida', 'total'),
      albaranes.filter(function (a) { return a.empresa === e && a.estado_factura === 'PENDIENTE DE FACTURA'; }).length]);
  });
  var ultima = hoja.rowCount;
  if (empresas.length > 1) {
    var t = ['TOTAL'];
    'BCDEFGHIJ'.split('').forEach(function (l) { t.push({ formula: 'SUM(' + l + primera + ':' + l + ultima + ')' }); });
    hoja.addRow(t).font = { bold: true };
  }
  for (var r = primera; r <= hoja.rowCount; r++) [3, 4, 5, 7, 8, 9].forEach(function (c) { hoja.getRow(r).getCell(c).numFmt = '#,##0.00 "€"'; });
  if (!empresas.length) hoja.addRow(['No hay facturas ni albaranes en este periodo.']);
  return hoja;
}

function guardarLibro(libro, nombre) {
  return libro.xlsx.writeBuffer().then(function (buffer) {
    var url = URL.createObjectURL(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var enlace = h('a', { href: url, download: nombre.replace(/[<>:"/\\|?*\s]+/g, '_') + '.xlsx' });
    document.body.appendChild(enlace); enlace.click(); enlace.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  });
}

// Botón "Descargar Excel" de las listas: descarga TODO lo que coincide con los filtros (todas las páginas).
function botonExcelLista(d) {
  var estado = h('span', { class: 'estado-excel', role: 'status' });
  var boton = h('button', { type: 'button', class: 'boton descarga', onclick: async function () {
    var f = d.filtros; botonOcupado(boton, true); estado.textContent = 'Preparando…';
    try {
      var excel = await prepararExcel(), filas = await leerTodo(f, function (n, t) { estado.textContent = n + ' de ' + t + '…'; });
      var libro = new excel.Workbook(); libro.creator = 'MCD'; hojaExcel(libro, f.tabla, filas);
      await guardarLibro(libro, ['MCD', TITULO_EXCEL[f.tabla] + (f.sentido ? ' ' + nombreSentido(f.tabla, f.sentido).toLowerCase() : ''), f.empresa || 'todas', f.periodo ? nombrePeriodo(f.periodo) : '', new Date().toISOString().slice(0, 10)].filter(Boolean).join('_'));
      estado.textContent = filas.length + ' filas descargadas';
    } catch (e) { estado.textContent = 'No se ha descargado: ' + mensajeError(e); }
    finally { botonOcupado(boton, false); }
  } }, [iconoPanel('excel'), 'Descargar Excel']);
  boton.title = 'Descarga en Excel todo lo que coincide con los filtros (no solo esta página)';
  return h('div', { class: 'descarga-directa' }, [boton, estado]);
}

// Tarjeta de Inicio: Excel para la gestoría en dos clics (empresa + periodo).
function tarjetaExcelGestoria() {
  var empresa = h('select', { 'aria-label': 'Empresa del Excel' }, [h('option', { value: '' }, 'Todas las empresas')].concat(EMPRESAS.map(function (e) { return h('option', { value: e }, e); })));
  var periodo = h('select', { 'aria-label': 'Periodo del Excel' }, PERIODOS.map(function (p) { return h('option', { value: p[0] }, p[1]); }).concat([h('option', { value: 'elegir' }, 'Elegir un mes…')]));
  periodo.value = 'mes';
  // (23-nov-2026, accesibilidad) En Firefox y Safari el campo de mes es texto libre: se dice el formato (AAAA-MM)
  var mes = h('input', { type: 'month', 'aria-label': 'Mes del Excel (AAAA-MM)', placeholder: 'AAAA-MM', pattern: '\\d{4}-\\d{2}', hidden: 'hidden' }); mes.value = mesActual();
  var estado = h('span', { class: 'estado-excel', role: 'status', id: 'estado-excel-gestoria' });
  // (2-dic-2026, auditoría) Antes de descargar se ve QUÉ se va a descargar: la empresa y las fechas exactas. Un mes vacío
  // o mal escrito no es «Cualquier fecha»: se dice que falta el mes y no se consulta nada.
  var alcance = h('p', { class: 'sub alcance-excel' });
  function elegido() { return periodo.value === 'elegir' ? String(mes.value || '').trim() : periodo.value; }
  function pintarAlcance() {
    var p = elegido(), quien = empresa.value || 'todas las empresas';
    if (periodo.value === 'elegir' && !mesValido(p)) { alcance.textContent = 'Falta el mes: escríbelo como AAAA-MM (por ejemplo ' + mesActual() + ').'; return; }
    alcance.textContent = 'Se descargará: ' + quien + ' · ' + nombrePeriodo(p) + ' (' + fechasDelPeriodo(p) + ').';
  }
  periodo.addEventListener('change', function () { mes.hidden = periodo.value !== 'elegir'; pintarAlcance(); });
  mes.addEventListener('input', pintarAlcance); mes.addEventListener('change', pintarAlcance); empresa.addEventListener('change', pintarAlcance);
  var boton = h('button', { type: 'button', class: 'boton descarga', onclick: async function () {
    var p = elegido(), e = empresa.value;
    if (periodo.value === 'elegir' && !mesValido(p)) {
      estado.textContent = p ? 'No se ha descargado: el mes «' + p.slice(0, 20) + '» no es válido. Escríbelo como AAAA-MM, con el mes del 01 al 12.'
                             : 'No se ha descargado: falta el mes. Escríbelo como AAAA-MM (por ejemplo ' + mesActual() + ').';
      campoConError(mes, 'estado-excel-gestoria'); return;
    }
    if (p === '' && !(await confirmar('Vas a descargar TODO el historial de ' + (e || 'todas las empresas') + ', sin límite de fechas. Puede tardar.\n\n¿Seguir?', { si: 'Descargar todo', no: 'Cancelar' }))) return;
    botonOcupado(boton, true); estado.textContent = 'Preparando…';
    try {
      var excel = await prepararExcel(), base = { empresa: e, filtro: 'Activos', buscar: '', periodo: p };
      var facturas = await leerTodo(Object.assign({ tabla: 'facturas' }, base), function (n, t) { estado.textContent = 'Facturas ' + n + ' de ' + t + '…'; });
      var albaranes = await leerTodo(Object.assign({ tabla: 'albaranes' }, base), function (n, t) { estado.textContent = 'Albaranes ' + n + ' de ' + t + '…'; });
      var libro = new excel.Workbook(); libro.creator = 'MCD';
      hojaResumen(libro, facturas, albaranes, (e || 'Todas las empresas') + ' · ' + nombrePeriodo(p));
      hojaExcel(libro, 'facturas', facturas); hojaExcel(libro, 'albaranes', albaranes);
      await guardarLibro(libro, ['MCD', e || 'todas', nombrePeriodo(p), new Date().toISOString().slice(0, 10)].join('_'));
      estado.textContent = 'Descargado: ' + facturas.length + ' facturas y ' + albaranes.filter(function (a) { return a.estado !== 'Anexo'; }).length + ' albaranes';
    } catch (err) { estado.textContent = 'No se ha descargado: ' + mensajeError(err); }
    finally { botonOcupado(boton, false); }
  } }, [iconoPanel('excel'), 'Descargar Excel']);
  pintarAlcance();
  return h('section', { class: 'bloque tarjeta-excel', 'aria-label': 'Excel para la gestoría' }, [
    h('h2', {}, 'Excel para la gestoría'), h('p', { class: 'sub hueco-abajo' }, 'Resumen por empresa, facturas y albaranes del periodo, en un solo archivo.'),
    h('div', { class: 'excel-campos' }, [h('label', {}, ['Empresa', empresa]), h('label', {}, ['Periodo', periodo, mes]), boton]), alcance, estado]);
}

function iconoPanel(vista) {
  var trazos = {
    inicio:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    todo:'M4 5h16 M4 10h16 M4 15h16 M4 20h10',
    facturas:'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
    albaranes:'M2 6h12v10H2z M14 10h4l4 4v2h-8 M8 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0 M20 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    revision:'M12 3 2 20h20z M12 9v5 M12 17h.01',
    documentos:'M3 6h7l2 2h9v12H3z', negocio:'M4 3v17h17 M8 15v-4 M13 15V7 M18 15V5',
    combustible:'M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16 M3 21h12 M7 8h4 M14 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3',
    tickets:'M6 2h12v20l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 22z M9 7h6 M9 11h6 M9 15h4',
    historial:'M12 21a9 9 0 1 0 0-18 9 9 0 1 0 0 18 M12 7v5l3 2',
    buscar:'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 1 0 0 13 M15.5 15.5 21 21',
    camara:'M3 8h4l2-3h6l2 3h4v11H3z M12 17a4 4 0 1 0 0-8 4 4 0 1 0 0 8',
    camiones:'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-2.5z',
    excel:'M4 3h11l5 5v13H4z M14 3v6h6 M8 12l5 6 M13 12l-5 6', mas:'M4 6h16 M4 12h16 M4 18h16', subir:'M12 16V4 M7 9l5-5 5 5 M4 15v5h16v-5', usuarios:'M8 11a4 4 0 1 0 0-8 4 4 0 1 0 0 8 M2 21v-3a6 6 0 0 1 12 0v3 M16 7a3 3 0 0 1 0 6 M17 16a5 5 0 0 1 5 5'
  };
  var ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('class','icono-panel');
  path.setAttribute('d', trazos[vista]); svg.appendChild(path); return svg;
}

// Las secciones que puede ver quien ha entrado
// Secciones que ve cada usuario (20-nov-2026): las elige un administrador en Usuarios (usuarios.secciones, null = todas).
// Inicio se ve siempre y los administradores lo ven todo. OJO: esconde secciones; no es un candado de los datos.
function seccionVisible(v) {
  return v === 'inicio' || S.rol === 'Administrador' || !Array.isArray(S.secciones) || S.secciones.indexOf(v) >= 0;
}
function seccionesDelMenu() {
  var secciones = VISTAS.filter(function (v) { return seccionVisible(v[0]); });
  if (S.rol === 'Administrador') secciones.push(['usuarios', 'Usuarios'], ['historial', 'Historial']);
  return secciones;
}
// "Más" (móvil y ventanas estrechas): una hoja que sube desde la barra de abajo con el resto de secciones, con el
// mismo aspecto que el panel. Antes era el desplegable del sistema, que cada teléfono pinta a su manera (18-nov-2026).
var EN_LA_BARRA = ['inicio', 'revision'];
var AYUDA_SECCION = { facturas: 'Emitidas y recibidas', albaranes: 'Y sus packs', todo: 'Todo lo que entra, día a día', combustible: 'Precios y repostajes', tickets: 'Comidas, peajes, gasolina',
  documentos: 'Los archivos guardados', negocio: 'Cobros y pagos', camiones: 'Recambios por matrícula', usuarios: 'Quién puede entrar', historial: 'Quién hizo qué' };
function cerrarHojaMas(conFoco) {
  var hoja = document.getElementById('hojaMas'); if (!hoja) return;
  hoja.remove();
  if (!document.getElementById('modal').classList.contains('abierto')) fondoInerte(false, true);   // (23-nov-2026, accesibilidad) lo de detrás vuelve a funcionar
  var boton = document.querySelector('#menu .nav-mas');
  if (boton) { boton.setAttribute('aria-expanded', 'false'); boton.removeAttribute('aria-controls'); if (conFoco) boton.focus(); }
}
// (2-dic-2026, auditoría) Lo que va en «Más»: las secciones que no caben en la barra y, en pantallas estrechas (donde el
// botón «Buscar» de la cabecera no se ve), el buscador general. Sin nada que poner, «Más» no se enseña.
// (3-dic-2026, prototipo de diseño) La búsqueda general está siempre a la vista en la cabecera, también en el móvil (un
// botón con lupa): ya no hace falta repetirla dentro de «Más». Esta condición ya no se cumple nunca.
var ANCHO_SIN_BUSCAR = 'not all';
function opcionesMas() {
  var lista = seccionesDelMenu().filter(function (v) { return EN_LA_BARRA.indexOf(v[0]) < 0; });
  if (hayBuscador() && window.matchMedia && window.matchMedia(ANCHO_SIN_BUSCAR).matches) lista.unshift(['__buscar', 'Buscar']);
  return lista;
}
function abrirHojaMas() {
  if (document.getElementById('hojaMas')) { cerrarHojaMas(true); return; }             // pulsar "Más" otra vez la cierra
  // (23-nov-2026, accesibilidad) La hoja es una ventana (role="dialog"), no un menú: dentro hay botones normales y
  // la sección actual lleva aria-current. Antes se anunciaba como menú y el lector se perdía con el botón «Cerrar».
  var opciones = opcionesMas().map(function (v) {
    if (v[0] === '__buscar') return h('button', { type: 'button', class: 'hoja-opcion hoja-buscar', onclick: function () { cerrarHojaMas(false); abrirBuscador(); } },
      [iconoPanel('buscar'), h('span', { class: 'hoja-texto' }, [h('b', {}, 'Buscar'), h('small', {}, 'En todos los documentos')])]);
    return h('button', { type: 'button', class: 'hoja-opcion' + (S.vista === v[0] ? ' activo' : ''), 'aria-current': S.vista === v[0] ? 'page' : null,
      onclick: function () { cerrarHojaMas(false); irA(v[0]); } },
      [iconoPanel(v[0]), h('span', { class: 'hoja-texto' }, [h('b', {}, v[1]), AYUDA_SECCION[v[0]] ? h('small', {}, AYUDA_SECCION[v[0]]) : null])]);
  });
  var cerrar = h('button', { type: 'button', class: 'hoja-cerrar', 'aria-label': 'Cerrar el menú', onclick: function () { cerrarHojaMas(true); } }, 'Cerrar');
  var caja = h('div', { class: 'hoja-caja', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tituloHojaMas' }, [
    h('div', { class: 'hoja-cab' }, [h('b', { id: 'tituloHojaMas' }, 'Ir a…'), cerrar]), h('div', { class: 'hoja-opciones' }, opciones)]);
  var hoja = h('div', { id: 'hojaMas', class: 'hoja-mas', onclick: function (e) { if (e.target === hoja) cerrarHojaMas(false); } }, caja);
  // Teclado: Escape cierra; el tabulador da la vuelta dentro de la hoja; las flechas pasan de una opción a otra
  hoja.addEventListener('keydown', function (e) {
    var todos = opciones.concat([cerrar]), i = todos.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarHojaMas(true); }
    else if (e.key === 'Tab') { e.preventDefault(); todos[(i + (e.shiftKey ? todos.length - 1 : 1)) % todos.length].focus(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); opciones[(Math.max(-1, opciones.indexOf(document.activeElement)) + 1) % opciones.length].focus(); }
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); opciones[(opciones.indexOf(document.activeElement) + opciones.length - 1) % opciones.length].focus(); }
  });
  document.body.appendChild(hoja);
  fondoInerte(true, true);                     // (23-nov-2026, accesibilidad) lo de detrás queda inerte, salvo «Más», que la cierra
  var boton = document.querySelector('#menu .nav-mas'); if (boton) { boton.setAttribute('aria-expanded', 'true'); boton.setAttribute('aria-controls', 'hojaMas'); }
  (hoja.querySelector('.hoja-opcion.activo') || opciones[0] || cerrar).focus();
}
// (3-dic-2026, prototipo de diseño) El menú lateral se pliega (solo iconos) con el botón de la cabecera, como en ChatGPT o
// Claude. Solo en el ordenador: en el móvil el menú es la barra de abajo. Se recuerda en este navegador (un sí o no; nada
// de los documentos).
var CLAVE_MENU_PLEGADO = 'mcd-menu-plegado';
function menuPlegado() { try { return localStorage.getItem(CLAVE_MENU_PLEGADO) === '1'; } catch (e) { return false; } }
function ponerBotonPlegar() {
  var b = document.getElementById('btnPlegar'); if (!b) return;
  var hay = !!document.querySelector('#menu button'), plegado = hay && menuPlegado();
  b.hidden = !hay;
  document.body.classList.toggle('menu-plegado', plegado);
  b.setAttribute('aria-expanded', String(!plegado));
  b.setAttribute('aria-label', plegado ? 'Desplegar el menú lateral' : 'Plegar el menú lateral');
  b.title = plegado ? 'Desplegar el menú' : 'Plegar el menú (solo iconos)';
}
function alternarMenu() {
  try { localStorage.setItem(CLAVE_MENU_PLEGADO, menuPlegado() ? '0' : '1'); } catch (e) { /* sin almacenamiento: solo esta vez */
    document.body.classList.toggle('menu-plegado'); }
  ponerBotonPlegar();
  anunciar(menuPlegado() ? 'Menú plegado: solo iconos' : 'Menú desplegado');
}
function pintarMenu() {
  var nav = document.getElementById('menu');
  var clave = claveFoco();                     // (23-nov-2026, accesibilidad) el botón con el foco, para devolvérselo al repintar
  nav.textContent = '';
  if (!S.rol) { cerrarHojaMas(false); ponerBotonPlegar(); return; }
  var secciones = seccionesDelMenu();
  var subir = !puedeSubir() ? null : h('button', { type: 'button', class: 'nav-subir', title: 'Facturas, albaranes, tickets o tablas de precios', 'data-foco': 'nav-subir',
    onclick: function () { cerrarHojaMas(false); var e = document.getElementById('subidaGlobal'); if (e) e.click(); } }, [iconoPanel('subir'), h('span', {}, ['Subir', h('span', { class: 'solo-escritorio' }, ' documentos')])]);
  // En el móvil solo caben Inicio, Por revisar, Subir y "Más", que abre la hoja con las demás secciones
  var otra = EN_LA_BARRA.indexOf(S.vista) < 0, actual = secciones.filter(function (v) { return v[0] === S.vista; })[0];
  var abierta = !!document.getElementById('hojaMas');
  // (23-nov-2026, accesibilidad) «Más» abre una ventana (aria-haspopup="dialog") y solo apunta a ella mientras está abierta
  var mas = h('button', { type: 'button', class: 'nav-mas' + (otra ? ' activo' : ''), 'aria-haspopup': 'dialog', 'aria-expanded': String(abierta), 'aria-controls': abierta ? 'hojaMas' : null,
    'data-foco': 'nav-mas', title: 'Ver el resto de secciones', onclick: abrirHojaMas }, [iconoPanel('mas'), h('span', {}, otra && actual ? actual[1] : 'Más')]);
  // (23-nov-2026, accesibilidad) «Subir» y «Más» van en el código justo detrás de «Por revisar»: así el tabulador sigue en el
  // móvil el mismo orden que se ve en la barra de abajo (Inicio, Por revisar, Subir, Más). En el ordenador, «Subir» se
  // sigue viendo arriba del todo (CSS: order:-1).
  var puestos = false;
  function ponerSubirYMas() { if (puestos) return; puestos = true; if (subir) nav.appendChild(subir); if (opcionesMas().length || otra) nav.appendChild(mas); }
  // (3-dic-2026, prototipo de diseño) Menú en tres grupos, como las barras laterales de ChatGPT o Claude: lo de cada día
  // arriba (Inicio, Por revisar, Facturas, Albaranes, Camiones), las herramientas debajo y, para el administrador,
  // Administración. Los rótulos de grupo no son botones (el orden del tabulador y la barra del móvil no cambian). El texto
  // de cada botón va en .nav-texto: con el menú plegado solo se ve el icono, pero el lector sigue diciendo su nombre.
  var GRUPO = { inicio: 0, revision: 0, facturas: 0, albaranes: 0, camiones: 0, usuarios: 2, historial: 2 };
  var ordenados = secciones.slice().sort(function (a, b) {
    var ga = GRUPO[a[0]] === undefined ? 1 : GRUPO[a[0]], gb = GRUPO[b[0]] === undefined ? 1 : GRUPO[b[0]];
    return ga - gb || (ga === 0 ? ['inicio', 'revision', 'facturas', 'albaranes', 'camiones'].indexOf(a[0]) - ['inicio', 'revision', 'facturas', 'albaranes', 'camiones'].indexOf(b[0]) : 0);
  });
  var grupoAnterior = 0;
  ordenados.forEach(function (v) {
    var g = GRUPO[v[0]] === undefined ? 1 : GRUPO[v[0]];
    if (g !== grupoAnterior) { nav.appendChild(h('p', { class: 'nav-grupo', 'aria-hidden': 'true' }, g === 2 ? 'Administración' : 'Herramientas')); grupoAnterior = g; }
    var num = v[0] === 'revision' && S.pendientes ? h('span', { class: 'num' }, S.pendientes) : null;
    nav.appendChild(h('button', { class: 'nav-' + v[0] + (S.vista === v[0] ? ' activo' : ''), 'aria-current': S.vista === v[0] ? 'page' : null, 'data-foco': 'nav-' + v[0], title: v[1],
      onclick: function () { irA(v[0]); } }, [iconoPanel(v[0]), h('span', { class: 'nav-texto' }, v[1]), num]));
    if (v[0] === 'revision') ponerSubirYMas();
  });
  ponerSubirYMas();                            // (por si esta persona no ve «Por revisar»)
  ponerBotonPlegar();
  if (abierta) fondoInerte(true, true);        // los botones nuevos también quedan inertes mientras la hoja está abierta
  else if (clave && focoPerdido() && !hayVentanaAbierta()) devolverFoco(clave);
}
// ---------------------------------------------------------------------
// «Atrás» y «Adelante» del navegador (2-dic-2026, incidencia de la persona: en el móvil no podía volver atrás)
// ---------------------------------------------------------------------
// Antes, el panel cambiaba de sección y abría fichas sin decírselo al navegador: el gesto o el botón «Atrás» del teléfono
// SACABA del panel. Ahora cada sección y cada ficha abierta apuntan una entrada en el historial del navegador (pushState):
// «Atrás» cierra la ficha o vuelve a la sección anterior con su empresa, filtros, página, posición y foco; «Adelante» lo
// rehace. En Inicio, «Atrás» sale del panel como siempre (Inicio es la primera entrada).
// SEGURIDAD: en el historial del navegador solo va un número ({ mcd: 1, s: esta carga, n: número, capa: 0 o 1 }) y la
// dirección no cambia. La sección, los filtros, la búsqueda y la ficha se quedan en la memoria de esta pestaña
// (NAV.estados): nunca van a la dirección, al historial ni al almacenamiento del navegador, y se pierden al recargar o salir.
var NAV = { s: Math.random().toString(36).slice(2, 10), estados: {}, pila: [], pos: -1, ultimo: 0, saltar: 0, trasSalto: [], activo: false, reabriendo: false };
var CLAVES_NAV = ['vista', 'empresa', 'todasEmpresas', 'buscar', 'filtro', 'periodo', 'periodoComb', 'periodoTck', 'estadoTck', 'catTck', 'gasTck', 'tablaComb', 'sentido', 'pagina',
  'carpeta', 'mes', 'todoPor', 'todoDias', 'cliente', 'motivo', 'empresaRev', 'periodoHis', 'tipoHis', 'usuarioHis', 'empresaHis', 'buscarCam', 'conIva'];
var abridorFicha = null;                       // cómo volver a abrir la ficha que se está abriendo (para «Adelante»)
function entradaNav(n, capa) { return { mcd: 1, s: NAV.s, n: n, capa: capa ? 1 : 0 }; }
function empezarNav() {                        // al entrar al panel: la entrada de ahora es Inicio, la primera
  NAV.estados = {}; NAV.ultimo = 0; NAV.pila = [0]; NAV.pos = 0; NAV.saltar = 0; NAV.trasSalto = []; NAV.reabriendo = false; NAV.activo = true;
  try { history.replaceState(entradaNav(0, false), ''); } catch (e) { NAV.activo = false; }
}
function olvidarNav() { NAV.activo = false; NAV.estados = {}; NAV.pila = []; NAV.pos = -1; NAV.trasSalto = []; abridorFicha = null; }
function entradaActualNav() { return NAV.pos >= 0 ? NAV.estados[NAV.pila[NAV.pos]] || {} : {}; }
// Lo que hace falta para volver a una sección tal como estaba (solo en memoria)
function guardarFotoNav() {
  if (!NAV.activo || NAV.pos < 0 || entradaActualNav().capa) return;
  var f = {}; CLAVES_NAV.forEach(function (k) { f[k] = S[k]; });
  f.scroll = window.scrollY || 0; f.foco = claveFoco();
  if (f.foco === 'volver-seccion') f.foco = null;      // al rehacer con «Adelante», el foco va al título, no a «Volver»
  NAV.estados[NAV.pila[NAV.pos]] = { foto: f };
}
function apuntarNav(capa, datos) {             // una entrada nueva (sección o ficha) detrás de la actual
  if (!NAV.activo) return;
  if (NAV.saltar) { NAV.trasSalto.push(function () { apuntarNav(capa, datos); }); return; }   // se está deshaciendo una ficha: después
  var n = ++NAV.ultimo;
  NAV.pila = NAV.pila.slice(0, NAV.pos + 1).concat([n]); NAV.pos = NAV.pila.length - 1;
  NAV.estados[n] = datos || {};
  try { history.pushState(entradaNav(n, capa), ''); } catch (e) { /* sin historial: el panel sigue igual */ }
}
function saltarNav(pasos) { if (!pasos) return; NAV.saltar++; history.go(pasos); }
// La ficha se ha cerrado con su botón (o Escape, o tocando fuera): se quita su entrada para que «Atrás» no la "cierre" otra vez
function quitarCapaNav() {
  if (!NAV.activo || NAV.cerrandoPorNav || NAV.pos < 1 || !entradaActualNav().capa) return;
  NAV.pos--; saltarNav(-1);
}
function aplicarFotoNav(f) {
  if (!f || (f.vista !== 'inicio' && ['usuarios', 'historial'].indexOf(f.vista) < 0 && !seccionVisible(f.vista))) f = { vista: 'inicio' };
  clearTimeout(temporizadorBusqueda); cerrarVistaRapida(); esconderMiniGrande();
  CLAVES_NAV.forEach(function (k) { if (Object.prototype.hasOwnProperty.call(f, k)) S[k] = f[k]; });
  S.marcados = {}; S.firmaDatos = null;
  S.focoPendiente = f.foco || null; S.enfocarTitulo = !f.foco; S.scrollPendiente = f.scroll || 0;
  pintarMenu(); cargar(true);
}
// «← Volver» de las secciones: lo mismo que «Atrás» si la anterior es del panel; si no (se entró directamente), a Inicio
function volverNav() {
  if (NAV.activo && NAV.pos > 0) { history.back(); return; }
  irA('inicio');
}
function nombreVolverNav() {
  var anterior = NAV.activo && NAV.pos > 0 ? NAV.estados[NAV.pila[NAV.pos - 1]] : null;
  var v = anterior && anterior.foto ? anterior.foto.vista : 'inicio';
  return NOMBRES_VISTA[v] || 'Inicio';
}
window.addEventListener('popstate', function (e) {
  var st = e.state;
  if (!NAV.activo || !S.rol || S.denegado || !st || !st.mcd || st.s !== NAV.s) return;   // sin sesión o de otra carga: no se enseña nada
  var pos = NAV.pila.indexOf(st.n);
  if (NAV.saltar) {                            // un salto pedido por el propio panel: solo se apunta dónde se está
    NAV.saltar--; if (pos >= 0) NAV.pos = pos;
    if (!NAV.saltar) { var pendientes = NAV.trasSalto; NAV.trasSalto = []; pendientes.forEach(function (f) { f(); }); }
    return;
  }
  if (pos < 0) return;
  var desde = NAV.pos, quedarse = function () { saltarNav(desde - pos); };
  // Algo abierto encima (una pregunta, la vista rápida, el buscador, la hoja «Más»): «Atrás» lo cierra y no se cambia de pantalla
  if (preguntaAbierta) { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); quedarse(); return; }
  if (capaRapida) { cerrarVistaRapida(); quedarse(); return; }
  if (capaBuscador) { cerrarBuscador(); quedarse(); return; }
  if (document.getElementById('hojaMas')) { cerrarHojaMas(true); quedarse(); return; }
  var modal = document.getElementById('modal');
  var destino = NAV.estados[st.n] || {};
  if (modal.classList.contains('abierto')) {
    if (guardandoFicha) { quedarse(); return; }                                   // guardando: se espera
    if (comparacion) { quedarse(); volverDeLaComparacion(); return; }            // comparando: como Escape, vuelve a la ficha
    if (fichaSucia && fichaSucia()) {           // cambios sin guardar: la ficha se queda y se pregunta (cerrarModal pregunta)
      quedarse(); cerrarModal(); return;
    }
    NAV.cerrandoPorNav = true;
    try { cerrarModal(); } finally { NAV.cerrandoPorNav = false; }
    NAV.pos = pos;
    if (destino.foto && destino.foto.vista !== S.vista) aplicarFotoNav(destino.foto);   // (si se ha saltado más de una entrada)
    return;
  }
  if (destino.capa) {                          // «Adelante» hacia una ficha: se vuelve a abrir si se sabe cómo
    if (typeof destino.reabrir !== 'function') { quedarse(); return; }
    NAV.pos = pos; NAV.reabriendo = true;
    try { destino.reabrir(); } finally { NAV.reabriendo = false; }
    if (!modal.classList.contains('abierto')) { NAV.pos = desde; quedarse(); }
    return;
  }
  if (formularioTocado) {                      // un formulario a medias (Usuarios, caducidades...): se pregunta antes
    quedarse();
    confirmar('Hay cambios sin guardar en este formulario. ¿Salir sin guardarlos?', { si: 'Salir sin guardar', peligro: true }).then(function (ok) {
      if (!ok) return;
      formularioTocado = false;
      if (NAV.pos === desde) { guardarFotoNav(); NAV.pos = pos; NAV.saltar++; NAV.trasSalto.push(function () { aplicarFotoNav(destino.foto); }); history.go(pos - desde); }
    });
    return;
  }
  guardarFotoNav();
  NAV.pos = pos;
  aplicarFotoNav(destino.foto);
});
// SEGURIDAD (2-dic-2026): si el navegador devuelve esta página de su memoria (Atrás tras salir) y la sesión ya no está
// guardada, se recarga sin enseñar nada
window.addEventListener('pageshow', function (e) {
  if (!e.persisted) return;
  var guardada = null; try { guardada = localStorage.getItem(claveSesionGuardada()); } catch (err) { guardada = null; }
  if (!guardada) { olvidarNav(); document.getElementById('vista').textContent = ''; recargarSinSesion(); }
});

// extra (2-dic-2026, auditoría): filtros con los que se llega (p. ej. { empresaRev: 'Vertex' } desde «N por revisar» de Inicio).
// Se ponen ANTES de cargar, para que la primera vez que se pinta ya salga solo esa empresa.
function irA(vista, extra) {
  if (!S.rol || S.denegado) return;
  if (vista === S.vista) { if (extra) { Object.assign(S, extra); S.marcados = {}; pintar(); } return; }
  if (['usuarios', 'historial'].indexOf(vista) < 0 && !seccionVisible(vista)) return;      // sección escondida para este usuario
  guardarFotoNav();                            // (2-dic-2026) para volver a esta sección tal como está con «Atrás»
  clearTimeout(temporizadorBusqueda);
  // (23-nov-2026, accesibilidad) al llegar a la sección nueva, el foco va a su título (el lector dice dónde se está)
  S.focoPendiente = null; S.enfocarTitulo = true; S.firmaDatos = null;
  S.vista = vista; S.buscar = ''; S.cliente = ''; S.filtro = ['facturas', 'albaranes'].indexOf(vista) >= 0 ? 'Activos' : ''; S.pagina = 1; S.motivo = ''; S.empresaRev = ''; S.marcados = {};
  if (extra) Object.assign(S, extra);
  if (VARIAS && S.empresa === VARIAS && vista !== 'facturas') { S.empresa = empresasPropias()[0] || null; S.todasEmpresas = true; }
  pintarMenu(); cargar(true);
  window.scrollTo(0, 0);
  apuntarNav(false);
}
function pintarCabecera(ini) {
  var u = ini.usuario || {}, s = ini.servicio || {};
  var btnBuscar = document.getElementById('btnBuscar'); if (btnBuscar) btnBuscar.hidden = false;      // (30-nov-2026) el buscador general, ya con sesión
  VARIAS = (ini.empresas.filter(function (e) { return !e.cif; })[0] || {}).nombre || '';
  EMPRESAS = ini.empresas.map(function (e) { return e.nombre; });
  if (VARIAS) EMPRESAS = empresasPropias().concat(VARIAS);      // siempre la última
  if (EMPRESAS.indexOf(S.empresa) < 0) S.empresa = EMPRESAS[0] || null;
  S.rol = u.rol; S.usuario = u; S.secciones = ini.misSecciones || null;
  var cont = document.getElementById('usuario'); cont.textContent = '';
  cont.appendChild(h('span', { class: 'nombre-usuario' }, u.nombre || u.email || ''));
  cont.appendChild(h('span', { class: 'pill marca' }, u.rol || ''));
  cont.appendChild(h('button', { class: 'boton', onclick: salir }, 'Salir'));
  var p = document.getElementById('estadoServicio'); p.hidden = false;
  var vivo = s.conocido && (Date.now() - new Date(s.latido).getTime()) < 3 * 60 * 1000;
  p.className = 'pill ' + (vivo ? 'ok' : s.conocido ? 'error' : '');
  p.textContent = vivo ? 'Servicio en marcha' : s.conocido ? 'Servicio parado' : 'Servicio: sin datos';
  document.getElementById('pie').hidden = false;
}

// ---------------------------------------------------------------------
// Entrada (correo y contraseña)
// ---------------------------------------------------------------------
function pantallaAcceso(modo, aviso) {
  modo = modo || 'entrar';
  var vista = document.getElementById('vista'); vista.textContent = '';
  document.getElementById('menu').textContent = ''; document.getElementById('usuario').textContent = '';
  document.getElementById('estadoServicio').hidden = true; document.getElementById('pie').hidden = true;
  var email = h('input', { type: 'email', autocomplete: 'username', required: 'required', placeholder: 'nombre@empresa.com' });
  // (23-nov-2026, accesibilidad) la contraseña también es obligatoria al entrar (antes solo lo decía el error del servidor)
  var clave = h('input', { type: 'password', autocomplete: modo === 'nueva' ? 'new-password' : 'current-password', minlength: '8', placeholder: 'Mínimo 8 caracteres', required: modo === 'entrar' ? 'required' : null });
  var mensaje = h('div', { class: 'mensaje' + (aviso ? ' ' + aviso.tipo : ''), role: 'alert', 'aria-live': 'assertive' }, aviso ? aviso.texto : '');
  var titulos = { entrar: 'Entrar', olvido: 'Recuperar contraseña', nueva: 'Guardar contraseña' };
  tituloPagina(titulos[modo]);                 // (23-nov-2026, accesibilidad) «Entrar · MCD» en la pestaña del navegador
  // (2-dic-2026, auditoría y maqueta de Acceso) Cada pantalla tiene su propio título principal (h1): «Entrar», «Recuperar
  // contraseña» o «Guardar contraseña». Antes el único título era «Gestión documental» (un h2) y el lector de pantalla no
  // decía en qué pantalla se estaba.
  var ayuda = { entrar: 'Accede con el correo de tu empresa.',
    olvido: 'Te enviaremos un correo con un enlace para poner una contraseña nueva.',
    nueva: 'Elige la contraseña con la que entrarás al panel (mínimo 8 caracteres).' };
  var boton = h('button', { class: 'boton principal', type: 'submit' }, titulos[modo]);
  var form = h('form', { class: 'formulario', onsubmit: function (e) {
    e.preventDefault(); boton.disabled = true; mensaje.className = 'mensaje'; mensaje.textContent = 'Un momento…';
    var correo = email.value.trim().toLowerCase(), p;
    if (modo === 'entrar') p = sb.auth.signInWithPassword({ email: correo, password: clave.value });
    else if (modo === 'olvido') p = sb.auth.resetPasswordForEmail(correo, { redirectTo: location.origin + location.pathname });
    else p = sb.auth.updateUser({ password: clave.value });
    p.then(function (r) {
      if (r.error) throw r.error;
      if (modo === 'olvido') { pantallaAcceso('entrar', { tipo: 'ok', texto: 'Si el correo existe, recibirás un enlace para cambiar la contraseña.' }); return; }
      apuntarUso(true);                          // empieza a contar el tiempo sin uso desde esta entrada
      if (modo === 'nueva') { history.replaceState(null, '', location.pathname); arrancar(); return; }
      arrancar();
    }).catch(function (err) {
      // SEGURIDAD (26-nov-2026): al pedir el correo de recuperación la respuesta es SIEMPRE la misma. Supabase contesta
      // «espera 60 segundos» solo cuando el correo existe: enseñarlo servía para saber quién tiene cuenta. Solo se
      // distingue no tener conexión (ahí no se ha pedido nada).
      if (modo === 'olvido' && !/Failed to fetch|NetworkError|Load failed/i.test(String(err && err.message || ''))) {
        pantallaAcceso('entrar', { tipo: 'ok', texto: 'Si el correo existe, recibirás un enlace para cambiar la contraseña.' }); return;
      }
      boton.disabled = false; mensaje.className = 'mensaje error'; mensaje.textContent = mensajeError(err);
      if (mensaje.scrollIntoView) mensaje.scrollIntoView({ block: 'nearest' });   // en un móvil pequeño quedaba por debajo de la pantalla
      if (modo === 'entrar' && /Invalid login credentials/i.test(String(err && err.message || ''))) sb.rpc('panel_registrar_fallo', { p_email: correo }).then(null, function () {});
    });
  } }, [
    h('label', {}, ['Correo electrónico', email]),
    modo === 'olvido' ? null : h('label', {}, [modo === 'nueva' ? 'Contraseña nueva' : 'Contraseña', clave]),
    boton
  ]);
  if (modo === 'nueva') {
    email.disabled = true; email.required = false; clave.required = true;
    // Se dice siempre a qué cuenta se le pone la contraseña (como texto, nunca como HTML)
    var cuenta = h('p', { class: 'sub cuenta-nueva', role: 'status' }, '');
    form.insertBefore(cuenta, form.firstChild);
    sb.auth.getUser().then(function (r) {
      if (r.data && r.data.user) { email.value = r.data.user.email || ''; cuenta.textContent = 'Vas a poner contraseña a la cuenta: ' + (r.data.user.email || ''); }
    });
  }
  var enlaces = h('div', { class: 'enlaces' });
  if (modo === 'olvido') enlaces.appendChild(h('button', { type: 'button', onclick: function () { pantallaAcceso('entrar'); } }, 'Volver a entrar'));
  if (modo === 'entrar') enlaces.appendChild(h('button', { type: 'button', onclick: function () { pantallaAcceso('olvido'); } }, 'He olvidado la contraseña'));
  vista.appendChild(h('div', { class: 'acceso-marca' }, [h('img', { class: 'logo-acceso', src: 'logo.svg', alt: 'MCD' }), h('span', {}, 'Gestión documental')]));
  vista.appendChild(h('div', { class: 'tarjeta acceso' }, [h('p', { class: 'antetitulo' }, 'Acceso al panel'), h('h1', {}, titulos[modo]), h('p', { class: 'sub' }, ayuda[modo]), form, mensaje, enlaces,
    modo === 'entrar' ? h('p', { class: 'sub pie-acceso' }, '¿Necesitas acceso? Pídeselo al administrador.') : null]));
  (modo === 'nueva' ? clave : email).focus();
}
// SEGURIDAD (19-nov-2026): al salir se recarga la página entera. Así no queda en la pestaña nada de la persona
// anterior (lista de subidas, enlaces de miniaturas, la última ficha...) para quien entre después.
// Sin almohadilla ni datos de sesión en la consulta: un enlace viejo no vuelve a meter otra sesión al recargar
function recargarSinSesion() { location.replace(location.pathname + consultaSinSesion(location.search)); }
function quitarSesionDeEsteNavegador() { try { localStorage.removeItem(claveSesionGuardada()); } catch (e) { /* sin almacenamiento: no hay nada guardado */ } }
// Un aviso para la pantalla de entrada que sobrevive a la recarga (solo en esta pestaña, y se lee una vez)
var CLAVE_AVISO_ENTRADA = 'mcd-aviso-entrada';
var AVISOS_ENTRADA = {
  inactividad: 'Por seguridad, la sesión se ha cerrado sola por llevar mucho tiempo sin usar el panel. Vuelve a entrar.',
  caducada: 'Tu sesión ha caducado. Vuelve a entrar.',
  sinconexion: 'Sesión cerrada en este navegador. No había conexión para avisar al servidor: si era un ordenador compartido, entra otra vez cuando vuelva internet y pulsa «Salir».'
};
function dejarAvisoEntrada(cual) { try { sessionStorage.setItem(CLAVE_AVISO_ENTRADA, cual); } catch (e) { /* sin almacenamiento: no se avisa */ } }
function avisoEntradaPendiente() {
  var cual = '';
  try { cual = sessionStorage.getItem(CLAVE_AVISO_ENTRADA) || ''; sessionStorage.removeItem(CLAVE_AVISO_ENTRADA); } catch (e) { cual = ''; }
  return propia(AVISOS_ENTRADA, cual, '') ? { tipo: cual === 'sinconexion' ? 'ok' : 'error', texto: AVISOS_ENTRADA[cual] } : null;
}
// SEGURIDAD (26-nov-2026): «Salir» cierra SIEMPRE la sesión de este navegador. Antes, sin conexión, la sesión se quedaba
// abierta (solo salía un aviso) y la persona podía irse creyendo que había salido.
function cerrarSesion(aviso) {
  function fuera(avisoFinal) {
    ++secuenciaCarga; S.rol = null; S.datos = null; S.denegado = false; olvidarNav();
    try { localStorage.removeItem(CLAVE_ULTIMO_USO); } catch (e) { /* sin almacenamiento */ }
    if (avisoFinal) dejarAvisoEntrada(avisoFinal);
    recargarSinSesion();
  }
  function sinServidor() { quitarSesionDeEsteNavegador(); fuera(aviso || 'sinconexion'); }
  var hecho = false, limite = setTimeout(function () { if (!hecho) { hecho = true; sinServidor(); } }, 8000);
  sb.auth.signOut().then(function (r) {
    if (hecho) return; hecho = true; clearTimeout(limite);
    if (r && r.error) sinServidor(); else fuera(aviso);
  }, function () { if (hecho) return; hecho = true; clearTimeout(limite); sinServidor(); });
}
function salir() { cerrarSesion(''); }
function recargarPorSesionCaducada() {
  try {
    var ultima = Number(sessionStorage.getItem('mcd-recarga-caducada')) || 0;
    if (Date.now() - ultima < 120000) return false;
    sessionStorage.setItem('mcd-recarga-caducada', String(Date.now()));
  } catch (e) { return false; }
  dejarAvisoEntrada('caducada'); recargarSinSesion(); return true;
}
// SEGURIDAD (26-nov-2026): cierre por inactividad. Si nadie toca el panel (tecla, ratón o dedo; el refresco automático no
// cuenta) durante CERRAR_SESION_TRAS_HORAS (config.js; 12 si no se dice; 0 = nunca), la sesión se cierra sola. Antes
// duraba para siempre: bastaba abrir el panel en un ordenador o un móvil donde alguien entró hace semanas.
// La hora del último uso se comparte entre pestañas (localStorage): usar una mantiene abiertas las demás.
var HORAS_SIN_USO = CFG.CERRAR_SESION_TRAS_HORAS === undefined ? 12 : (Number(CFG.CERRAR_SESION_TRAS_HORAS) > 0 ? Number(CFG.CERRAR_SESION_TRAS_HORAS) : 0);
var CLAVE_ULTIMO_USO = 'mcd-ultimo-uso', ultimoUsoApuntado = 0;
function apuntarUso(ya) {
  var ahora = Date.now();
  if (!ya && ahora - ultimoUsoApuntado < 60000) return;      // como mucho una vez por minuto
  ultimoUsoApuntado = ahora;
  try { localStorage.setItem(CLAVE_ULTIMO_USO, String(ahora)); } catch (e) { /* sin almacenamiento: no se puede medir */ }
}
function demasiadoSinUso() {
  if (!HORAS_SIN_USO) return false;
  var t = 0; try { t = Number(localStorage.getItem(CLAVE_ULTIMO_USO)) || 0; } catch (e) { t = 0; }
  if (!t) { apuntarUso(true); return false; }                // primera vez (o sin apunte): empieza a contar ahora
  return Date.now() - t > HORAS_SIN_USO * 3600000;
}
['keydown', 'pointerdown', 'touchstart', 'wheel'].forEach(function (evento) {
  document.addEventListener(evento, function () { if (S.rol) apuntarUso(false); }, { capture: true, passive: true });
});
setInterval(function () { if (S.rol && demasiadoSinUso()) cerrarSesion('inactividad'); }, 60000);
// SEGURIDAD (26-nov-2026): si la sesión se cierra en OTRA pestaña (o caduca allí), esta se recarga: no se queda enseñando
// los datos de quien ya salió.
window.addEventListener('storage', function (e) {
  if (e.key && e.key === claveSesionGuardada() && e.oldValue && !e.newValue && S.rol) recargarSinSesion();
});

// ---------------------------------------------------------------------
// Carga de datos
// ---------------------------------------------------------------------
// forzar (30-nov-2026): tras una acción hecha en la propia lista (arrastrar a un pack, sacar de un pack) se repinta aunque el
// foco esté en los filtros (sin esto, el cambio no se veía hasta el refresco siguiente)
function cargar(mostrarCargando, conservarBarra, forzar) {
  if (S.denegado || !S.rol && S.vista !== 'inicio') return;
  var solicitud = { numero: ++secuenciaCarga, vista: S.vista, empresa: S.empresa, todasEmpresas: !!S.todasEmpresas, sentido: S.sentido, carpeta: S.carpeta, mes: S.mes, pagina: S.pagina, buscar: S.buscar, filtro: S.filtro, periodo: S.periodo, cliente: S.cliente || '', periodoComb: S.periodoComb, periodoTck: S.periodoTck, estadoTck: S.estadoTck,
    periodoHis: S.periodoHis, tipoHis: S.tipoHis, usuarioHis: S.usuarioHis, empresaHis: S.empresaHis, todoPor: S.todoPor, todoDias: S.todoDias, buscarCam: S.buscarCam };
  var vista = document.getElementById('vista');
  if (mostrarCargando) {
    // (23-nov-2026, accesibilidad) «Cargando…» borra lo de debajo: se apunta antes qué control tenía el foco para
    // devolvérselo al terminar (pintar). El resultado se anuncia al final; «Cargando…» ya no es una región viva.
    if (!S.focoPendiente) S.focoPendiente = claveFoco();
    var destino = conservarBarra && document.getElementById('cuerpo') || vista;
    destino.textContent = ''; destino.appendChild(h('div', { class: 'cargando' }, 'Cargando…'));
  }
  var promesa;
  if (solicitud.vista === 'inicio') promesa = Promise.all([rpc('panel_inicio'), rpc('panel_mis_secciones').catch(function () { return null; }),
    rpc('panel_llegadas', { p_cuantos: LLEGADAS_POR_CAMINO }).catch(function () { return null; })]).then(function (rs) {
    var d = rs[0]; if (d) d.misSecciones = rs[1] && Array.isArray(rs[1].secciones) ? rs[1].secciones : null;      // sin la función (SQL sin pegar): todas
    if (d) d.llegadas = rs[2] && Array.isArray(rs[2].correo) && Array.isArray(rs[2].casa) ? rs[2] : null;          // sin llegadas.sql: la lista de siempre
    return d;
  });
  else if (solicitud.vista === 'facturas' || solicitud.vista === 'albaranes') promesa = cargarTabla(solicitud);
  else if (solicitud.vista === 'revision') promesa = rpc('panel_revision');
  else if (solicitud.vista === 'todo') promesa = cargarTodo(solicitud);
  else if (solicitud.vista === 'combustible') promesa = cargarCombustible(solicitud);
  else if (solicitud.vista === 'tickets') promesa = cargarTickets(solicitud);
  else if (solicitud.vista === 'usuarios') promesa = consulta(sb.from('usuarios').select('*').order('email')).then(function (r) { return r.data; });
  else if (solicitud.vista === 'historial') promesa = cargarHistorial(solicitud);
  else if (solicitud.vista === 'negocio') promesa = Promise.all([rpc('panel_negocio', { p_empresa: solicitud.empresa, p_mes: solicitud.mes }),
    rpc('panel_caducidades', { p_empresa: solicitud.empresa }).catch(function () { return null; })]).then(function (rs) {
    var d = rs[0]; if (d) d.caducidades = rs[1]; return d;                   // null = no se han podido leer (SQL sin pegar)
  });
  else if (solicitud.vista === 'camiones') promesa = rpc('panel_camiones', { p_buscar: solicitud.buscarCam || '' });
  else promesa = cargarCarpeta(solicitud.carpeta);
  promesa.then(function (d) {
    if (solicitud.numero !== secuenciaCarga) return;
    if (!mostrarCargando && !forzar && ocupadoConExcel()) return;
    // (23-nov-2026, accesibilidad) El refresco automático ya no repinta si nada ha cambiado: repintar lo borra todo y el
    // lector de pantalla pierde por dónde iba leyendo. La "firma" lleva los datos, la sección con sus filtros y lo que
    // depende de la hora (servicio en marcha o parado, el día de hoy), para que un cambio de verdad siempre se vea.
    var firma = firmaDatos(solicitud, d);
    if (!mostrarCargando && firma === S.firmaDatos && vista.firstChild) {
      if (solicitud.vista === 'inicio') refrescarCopias();
      document.getElementById('actualizado').textContent = solicitud.vista === 'inicio' && d.hora ? 'Datos de Inicio a las ' + hora(d.hora) : 'Consulta recibida a las ' + new Date().toLocaleTimeString('es-ES');
      return;
    }
    S.firmaDatos = firma;
    var tablaAnterior = !mostrarCargando && vista.querySelector('.tabla');
    var desplazamiento = tablaAnterior && [tablaAnterior.scrollLeft, tablaAnterior.scrollTop];
    var anunciarTitulo = mostrarCargando && !S.enfocarTitulo;   // al cambiar de sección ya lo dice el título al recibir el foco
    S.datos = d;
    if (solicitud.vista === 'inicio') { if (d.diasAvisoAlbaran) DIAS_AVISO_ALBARAN = d.diasAvisoAlbaran; MINIATURAS = !!(d.servicio && d.servicio.miniaturas); pintarCabecera(d); S.pendientes = contarPendientes(d); pintarMenu(); }
    if (solicitud.vista === 'revision') { S.pendientes = contarDocumentosRevision(d); pintarMenu(); }
    pintar();
    if (S.alPintar) { var trasPintar = S.alPintar; S.alPintar = null; trasPintar(); }      // flechas de la ficha: fin de página
    var tablaActual = desplazamiento && vista.querySelector('.tabla');
    if (tablaActual) { tablaActual.scrollLeft = desplazamiento[0]; tablaActual.scrollTop = desplazamiento[1]; }
    if (mostrarCargando && S.scrollPendiente != null) { window.scrollTo(0, S.scrollPendiente); S.scrollPendiente = null; }   // «Atrás»/«Adelante»: donde estaba
    // (23-nov-2026, accesibilidad) Tras un filtro, una página o «Actualizar ahora», se dice qué ha salido («Facturas: 50 facturas»)
    if (mostrarCargando) {
      var cuenta = document.getElementById('contador') || vista.querySelector('.contador');
      if (cuenta && cuenta.textContent) anunciar((NOMBRES_VISTA[S.vista] || '') + ': ' + cuenta.textContent);
      else if (anunciarTitulo) { var t1 = vista.querySelector('h1'); if (t1) anunciar(t1.textContent); }
    }
    document.getElementById('actualizado').textContent = solicitud.vista === 'inicio' && d.hora ? 'Datos de Inicio a las ' + hora(d.hora) : 'Consulta recibida a las ' + new Date().toLocaleTimeString('es-ES');
  }).catch(function (e) {
    if (solicitud.numero !== secuenciaCarga) return;
    S.firmaDatos = null; S.alPintar = null; mostrarError(e);
  });
}
// (23-nov-2026, accesibilidad) Lo que hace falta comparar para saber si la pantalla ha cambiado (ver cargar)
function firmaDatos(solicitud, d) {
  var s = d && d.servicio, vivo = !!(s && s.conocido && (Date.now() - new Date(s.latido).getTime()) < 3 * 60 * 1000);
  var copia = Object.assign({}, solicitud); delete copia.numero;
  try { return JSON.stringify([copia, fechaLocalIso(new Date()), new Date().getHours() < 10, vivo, MINIATURAS, d]); } catch (e) { return String(Math.random()); }
}
function limpiarBusqueda(q) { return q.replace(/[,()"'\\%*]/g, ' ').trim().slice(0, 100); }

// ---------------------------------------------------------------------
// BUSCAR DE CUALQUIER FORMA (9-dic-2026, petición de la persona: «buscar por días, totales, empresa o referencia de
// factura… de cualquier forma cualquier resultado»). Lo escrito se parte en trozos y TODOS tienen que encajar (antes se
// buscaba la frase entera tal cual). Cada trozo vale de todas las formas que pueda querer decir, a la vez:
//   - palabras y números: en el número, la referencia del viaje, el cliente o proveedor, el NIF, la matrícula, la empresa,
//     el estado, el concepto, las notas…
//   - un día («15/11», «15/11/2026», «hoy», «ayer»), un mes («noviembre», «nov 2026», «11/2026») o un año («2026»):
//     por la FECHA del documento o por el DÍA EN QUE SE SUBIÓ;
//   - un importe («150», «150,50», «1.234,56 €», «>100 €», «<50»): por el total o el importe.
// Un trozo que puede ser varias cosas (un «150» puede ser un número o un importe) vale de cualquiera de ellas: buscar así
// nunca encuentra MENOS que buscar el texto tal cual. Solo lee: no hay nada nuevo en el servidor.
// ---------------------------------------------------------------------
var MESES_BUSQUEDA = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };
// las abreviaturas solo cuentan como mes si llevan el año detrás («nov 2026»): «mar» o «jul» solos son, casi siempre, parte de un nombre
var MESES_CORTOS = { ene: 1, feb: 2, mar: 3, abr: 4, may: 5, jun: 6, jul: 7, ago: 8, sep: 9, sept: 9, set: 9, oct: 10, nov: 11, dic: 12 };
var PALABRAS_VACIAS = ['de', 'del', 'la', 'el', 'los', 'las', 'y', 'en', 'a', 'al'];
var MAXIMO_TROZOS_BUSQUEDA = 6;            // más trozos no afinan más y alargan la consulta
var TEXTO_BUSQUEDA = {
  facturas: ['id_doc', 'num_factura', 'nombre', 'nif', 'matricula', 'concepto', 'observaciones', 'albaranes', 'empresa', 'estado', 'tipo_factura', 'categoria_gasto'],
  albaranes: ['id_doc', 'num_albaran', 'nombre', 'nif', 'matricula', 'concepto', 'observaciones', 'num_factura', 'origen', 'destino', 'referencias', 'cliente',
    'referencia_facturacion', 'empresa', 'estado', 'estado_factura', 'tipo_albaran', 'codigo_conductor', 'factura_vinculada'],
  tickets: ['id_doc', 'comercio', 'numero', 'matricula', 'concepto', 'estacion', 'categoria', 'empresa', 'estado', 'nif']
};
var IMPORTES_BUSQUEDA = { facturas: ['total', 'base_imponible'], albaranes: ['importe'], tickets: ['total'] };
function sinTildes(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
function diaValido(a, m, d) { var x = new Date(a, m - 1, d); return x.getFullYear() === a && x.getMonth() === m - 1 && x.getDate() === d; }
function isoDia(a, m, d) { return a + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0'); }
function diaSiguiente(iso) { var x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + 1); return fechaLocalIso(x); }
function mesSiguiente(a, m) { return m === 12 ? isoDia(a + 1, 1, 1) : isoDia(a, m + 1, 1); }
// «1.234,56» / «1234,56» / «150.5» / «150» -> número; null si no es un importe
function leerImporte(t) {
  t = String(t || '').replace(/\s/g, '');
  var n = null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) n = Number(t.replace(/\./g, '').replace(',', '.'));
  else if (/^\d+(,\d{1,2})?$/.test(t)) n = Number(t.replace(',', '.'));
  else if (/^\d+\.\d{1,2}$/.test(t)) n = Number(t);
  return n !== null && isFinite(n) && n < 1e10 ? Math.round(n * 100) / 100 : null;
}
// Lo escrito -> lista de trozos. Cada trozo: { texto, dias: [iso], rangos: [[desde, hasta]], importe: { op, valor }, etiqueta }
function interpretarBusqueda(q, hoy) {
  hoy = hoy || new Date();
  var anio = hoy.getFullYear(), mesHoy = hoy.getMonth() + 1;
  var palabras = String(q || '').slice(0, 100).trim().split(/\s+/).filter(Boolean), trozos = [];
  function textoDe(p) { var t = limpiarBusqueda(p); return t && t.length <= 60 ? t : ''; }
  function mesEnLetra(m) { return MESES[m - 1].toLowerCase(); }
  function anioDe(t) { var m = /^(\d{2}|\d{4})$/.exec(t); if (!m) return null; var a = Number(t); if (t.length === 2) a += 2000; return a >= 1990 && a <= 2099 ? a : null; }
  for (var i = 0; i < palabras.length && trozos.length < MAXIMO_TROZOS_BUSQUEDA; i++) {
    var p = palabras[i], pl = sinTildes(p).replace(/[.,;:]+$/, ''), sig = palabras[i + 1], m, a, d, n, t;
    var trozo = { texto: '', dias: [], rangos: [], importe: null, etiqueta: '' };
    // «150 €», «150 euros»: el símbolo puede ir pegado o separado
    var conEuro = /€$/.test(p) || /^(€|eur|euros?)$/i.test(sig || '');
    var numero = p.replace(/€$/, '');
    if (pl === 'hoy' || pl === 'ayer') {
      var x = new Date(hoy); if (pl === 'ayer') x.setDate(x.getDate() - 1);
      trozo.dias = [fechaLocalIso(x)]; trozo.etiqueta = pl + ' (' + fecha(trozo.dias[0]) + ')';
    } else if ((MESES_BUSQUEDA[pl] || MESES_CORTOS[pl]) && sig && (anioDe(sinTildes(sig) === 'de' ? palabras[i + 2] || '' : sig))) {
      // «noviembre 2026», «nov 2026», «noviembre de 2026»
      var conDe = sinTildes(sig) === 'de'; m = MESES_BUSQUEDA[pl] || MESES_CORTOS[pl]; a = anioDe(conDe ? palabras[i + 2] : sig);
      i += conDe ? 2 : 1;
      trozo.rangos = [[isoDia(a, m, 1), mesSiguiente(a, m)]]; trozo.etiqueta = mesEnLetra(m) + ' de ' + a;
    } else if (MESES_BUSQUEDA[pl]) {
      // «noviembre» sola: el último noviembre que ya ha llegado. Vale también como palabra (un nombre como «Julio»).
      m = MESES_BUSQUEDA[pl]; a = m > mesHoy ? anio - 1 : anio;
      trozo.rangos = [[isoDia(a, m, 1), mesSiguiente(a, m)]]; trozo.texto = textoDe(p); trozo.etiqueta = mesEnLetra(m) + ' de ' + a + ' o la palabra «' + trozo.texto + '»';
    } else if ((m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})$/.exec(p)) && diaValido(anioDe(m[3]) || 0, +m[2], +m[1])) {
      trozo.dias = [isoDia(anioDe(m[3]), +m[2], +m[1])]; trozo.texto = textoDe(p); trozo.etiqueta = 'el ' + fecha(trozo.dias[0]);
    } else if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(p)) && diaValido(+m[1], +m[2], +m[3])) {
      trozo.dias = [isoDia(+m[1], +m[2], +m[3])]; trozo.etiqueta = 'el ' + fecha(trozo.dias[0]);
    } else if ((m = /^(\d{1,2})[\/\-](\d{1,2})$/.exec(p)) && diaValido(anio, +m[2], +m[1]) && +m[2] <= 12) {
      // «15/11» sin año: de este año o del anterior (en enero se busca a menudo lo de diciembre)
      trozo.dias = [isoDia(anio, +m[2], +m[1])]; if (diaValido(anio - 1, +m[2], +m[1])) trozo.dias.push(isoDia(anio - 1, +m[2], +m[1]));
      trozo.texto = textoDe(p); trozo.etiqueta = 'el ' + m[1].padStart(2, '0') + '/' + m[2].padStart(2, '0') + ' (de ' + anio + ' o de ' + (anio - 1) + ')';
    } else if ((m = /^(\d{1,2})[\/\-](\d{4})$/.exec(p)) && +m[1] >= 1 && +m[1] <= 12 && anioDe(m[2])) {
      trozo.rangos = [[isoDia(+m[2], +m[1], 1), mesSiguiente(+m[2], +m[1])]]; trozo.texto = textoDe(p); trozo.etiqueta = mesEnLetra(+m[1]) + ' de ' + m[2];
    } else if ((m = /^([<>])=?(.+?)€?$/.exec(p)) && leerImporte(m[2]) !== null) {
      n = leerImporte(m[2]); trozo.importe = { op: m[1] === '>' ? 'gte' : 'lte', valor: n };
      trozo.etiqueta = 'importe de ' + euros(n) + (m[1] === '>' ? ' o más' : ' o menos');
    } else if ((n = leerImporte(numero)) !== null && (conEuro || /,/.test(numero))) {
      // con € o con coma decimal: es un importe seguro
      if (conEuro && !/€$/.test(p)) i += 1;
      trozo.importe = { op: 'eq', valor: n }; trozo.etiqueta = 'importe de ' + euros(n);
    } else if ((n = leerImporte(p)) !== null) {
      // «150», «150.50», «1.234», «722457», «2026»: número del documento, referencia… o importe; «2026» también el año
      // Un año no se busca además como importe, ni un número de 6 cifras o más (una referencia del viaje no es un total):
      // para buscar esos importes, con coma o con €.
      t = textoDe(p); trozo.texto = t;
      a = /^\d{4}$/.test(p) ? anioDe(p) : null;
      if (a) trozo.rangos = [[isoDia(a, 1, 1), isoDia(a + 1, 1, 1)]];
      else if (n < 100000) trozo.importe = { op: 'eq', valor: n };
      trozo.etiqueta = '«' + t + '»' + (a ? ' o el año ' + a : '') + (trozo.importe ? ' o un importe de ' + euros(n) : '');
    } else {
      t = textoDe(p);
      if (!t || (PALABRAS_VACIAS.indexOf(sinTildes(t)) >= 0 && palabras.length > 1)) continue;
      trozo.texto = t; trozo.etiqueta = '«' + t + '»';
    }
    trozos.push(trozo);
  }
  return trozos;
}
// Un trozo -> la condición para la base de datos («esto O esto O esto»); los trozos se juntan con Y (varios .or())
function condicionTrozo(tabla, trozo) {
  var c = [];
  if (trozo.texto) {
    var t = limpiarBusqueda(trozo.texto);
    if (t) TEXTO_BUSQUEDA[tabla].forEach(function (col) { c.push(col + '.ilike.%' + t + '%'); });
  }
  trozo.dias.forEach(function (d) {
    c.push('fecha.eq.' + d);
    c.push('and(creado_en.gte.' + inicioDiaLocal(d) + ',creado_en.lt.' + inicioDiaLocal(diaSiguiente(d)) + ')');
  });
  trozo.rangos.forEach(function (r) {
    c.push('and(fecha.gte.' + r[0] + ',fecha.lt.' + r[1] + ')');
    c.push('and(creado_en.gte.' + inicioDiaLocal(r[0]) + ',creado_en.lt.' + inicioDiaLocal(r[1]) + ')');
  });
  if (trozo.importe) IMPORTES_BUSQUEDA[tabla].forEach(function (col) { c.push(col + '.' + trozo.importe.op + '.' + trozo.importe.valor.toFixed(2)); });
  return c.join(',');
}
function aplicarBusqueda(q, tabla, texto) {
  interpretarBusqueda(texto).forEach(function (trozo) { var c = condicionTrozo(tabla, trozo); if (c) q = q.or(c); });
  return q;
}
// Lo que se ha entendido, para enseñarlo debajo de la búsqueda: «Busca: el 15/11/2026 y «vertex»»
function explicarBusqueda(texto) {
  var trozos = interpretarBusqueda(texto);
  if (!trozos.length) return '';
  var conFecha = trozos.some(function (x) { return x.dias.length || x.rangos.length; });
  return 'Busca: ' + trozos.map(function (x) { return x.etiqueta; }).join(' y ') +
    (trozos.length > 1 ? ' (todo a la vez)' : '') + '.' + (conFecha ? ' Las fechas valen por la fecha del documento o por el día en que se subió.' : '');
}
function cargarTabla(s) {
  var desde = (s.pagina - 1) * 50;
  var f = { tabla: s.vista, empresa: s.todasEmpresas ? '' : s.empresa, sentido: s.sentido, filtro: s.filtro, buscar: s.buscar, periodo: s.periodo,
    cliente: s.vista === 'albaranes' ? s.cliente || '' : '' };
  function cuenta(sentido) {               // cuántos hay de cada lado con los demás filtros iguales
    return consulta(consultaLista(Object.assign({}, f, { sentido: sentido })).range(0, 0)).then(function (r) { return r.count || 0; });
  }
  return Promise.all([consulta(consultaLista(f).range(desde, desde + 49)), cuenta('recibidos'), cuenta('emitidos'), cuenta('')]).then(function (rs) {
    var r = rs[0];
    var d = { filtros: f, paginada: true, pagina: s.pagina, tamano: 50, total: r.count || 0, filas: r.data || [],
      cuentas: { recibidos: rs[1], emitidos: rs[2], '': rs[3] }, anexos: {} };
    if (s.vista !== 'albaranes') return d;
    return anexosDe(d.filas).then(function (m) { d.anexos = m; return d; }, function () { return d; });   // si falla, la lista sale igual
  });
}
function contarPendientes(ini) { return ini.empresas.reduce(function (t, e) { return t + Number(e.documentosConAvisos || 0); }, 0) + Number(ini.enRevisionManual || 0) + Number(ini.ticketsRevisar || 0); }
function contarDocumentosRevision(lista) { var v = new Set(); lista.forEach(function (x) { v.add(x.empresa + '|' + x.hoja + '|' + x.id); }); return v.size; }
function mostrarError(e) {
  var msg = mensajeError(e);
  S.enfocarTitulo = false; S.focoPendiente = null;
  anunciar(msg.indexOf('ACCESO_DENEGADO') >= 0 ? 'No tienes acceso a este panel' : msg, true);   // (23-nov-2026, accesibilidad) el error se anuncia en el momento
  var vista = document.getElementById('vista'); vista.textContent = '';
  if (msg.indexOf('ACCESO_DENEGADO') >= 0) {
    S.denegado = true; tituloPagina('Sin acceso'); document.getElementById('menu').textContent = ''; document.getElementById('estadoServicio').hidden = true; document.getElementById('pie').hidden = true;
    sb.auth.getUser().then(function (r) {
      var correo = r.data && r.data.user ? r.data.user.email : '';
      vista.appendChild(h('div', { class: 'tarjeta aviso-total' }, [h('h1', {}, 'No tienes acceso a este panel'),
        h('p', {}, ['Has entrado como ', h('b', {}, correo), '. Pide al administrador que dé de alta ese correo en Usuarios.']),
        h('button', { class: 'boton', onclick: salir }, 'Salir')]));
    });
  } else if (/JWT|token|session|Auth session missing/i.test(msg)) {
    // SEGURIDAD (26-nov-2026): se recarga la página para que no quede en memoria nada de la sesión caducada (igual que
    // al salir). Solo una vez cada dos minutos: si el error sigue tras recargar, se pinta la entrada como antes.
    if (recargarPorSesionCaducada()) return;
    pantallaAcceso('entrar', { tipo: 'error', texto: 'Tu sesión ha caducado. Vuelve a entrar.' });
  } else {
    vista.appendChild(h('div', { class: 'tarjeta aviso-total' }, [h('h1', {}, 'No se han podido cargar los datos'), h('p', {}, msg),
      h('button', { class: 'boton', 'data-foco': 'reintentar', onclick: function () { cargar(true); } }, 'Reintentar')]));
  }
}
function pintar() {
  // (23-nov-2026, accesibilidad) Antes de borrar: qué control tiene el foco (y dónde está el cursor si es un campo de texto).
  // Sustituye al apaño que solo lo hacía con la búsqueda.
  var activo = document.activeElement, clave = claveFoco(), cursor = null;
  try { if (clave && activo && typeof activo.selectionStart === 'number') cursor = [activo.selectionStart, activo.selectionEnd]; } catch (e) { cursor = null; }
  var vista = document.getElementById('vista'); vista.textContent = ''; formularioTocado = false;
  var titulos = { inicio: 'Hola' + (S.usuario && S.usuario.nombre ? ', ' + S.usuario.nombre.split(' ')[0] : ''), facturas: 'Facturas', albaranes: 'Albaranes',
    revision: 'Por revisar', todo: 'Todo por días', combustible: 'Combustible', tickets: 'Tickets', documentos: 'Archivos', negocio: 'Vencimientos y costes', camiones: 'Camiones', usuarios: 'Usuarios del panel', historial: 'Historial de cambios' };
  var ayudas = { inicio: 'Esto es lo que hay hoy en el sistema.', facturas: 'Recibidas: las de proveedores. Emitidas: las que hacéis a vuestros clientes. Pulsa una para verla o corregirla.',
    albaranes: 'Recibidos: los de proveedores. Emitidos: los que hacéis vosotros. Pulsa uno para verlo.', revision: 'Lo que el programa no ha podido dar por bueno. Ábrelo, corrige lo que haga falta y márcalo como revisado.',
    combustible: 'Cada repostaje de las facturas de gasolinera comparado con el precio de ese día en la tabla que llega por correo.',
    tickets: 'Comidas, peajes, gasolina y otros gastos, por año y mes. Sube la foto y se lee sola. La gasolina de ' + NOMBRE_GASOLINERA_TABLA + ' y la de otras gasolineras van por separado.',
    todo: 'Todos los documentos que han entrado (facturas, albaranes, tickets y lo que está por clasificar), juntos y separados solo por días.',
    documentos: 'Los originales y las copias tachadas que se enviaron a la IA.', negocio: 'Pagos y cobros vencidos, coste por camión y movimientos del mes.',
    camiones: 'Lo que se ha comprado para cada camión (recambios y taller), con su justificante. Busca por matrícula y pulsa un camión para ver su ficha.',
    usuarios: 'Quién puede entrar al panel. El acceso es solo por invitación.',
    historial: 'Quién ha cambiado qué y cuándo: lo que hacen las personas en el panel y lo que hace el programa solo. Nadie puede borrarlo ni modificarlo; se guarda 2 años (protección de datos).' };
  // (2-dic-2026, incidencia del móvil) «← Volver»: visible en todas las secciones menos Inicio; hace lo mismo que «Atrás»
  var adonde = nombreVolverNav();
  var volver = S.vista !== 'inicio' ? h('button', { type: 'button', class: 'boton volver-seccion', 'data-foco': 'volver-seccion', 'aria-label': 'Volver a ' + adonde, onclick: volverNav },
    [h('span', { 'aria-hidden': 'true' }, '← '), 'Volver']) : null;
  if (S.vista !== 'inicio') vista.appendChild(h('div', { class: 'cab-vista' }, [h('div', {}, [volver, h('h1', {}, titulos[S.vista]), h('p', { class: 'sub' }, ayudas[S.vista])])]));
  ({ inicio: vInicio, facturas: vFacturas, albaranes: vAlbaranes, revision: vRevision, todo: vTodo, combustible: vCombustible, tickets: vTickets, documentos: vDocumentos, usuarios: vUsuarios, negocio: vNegocio, camiones: vCamiones, historial: vHistorial })[S.vista](vista, S.datos);
  // (23-nov-2026, accesibilidad) Después de pintar: el título de la pestaña y el foco donde estaba. Nunca se mueve el foco si
  // hay una ficha (o la hoja «Más») abierta ni si alguien lo tiene en otro sitio (por ejemplo, escribiendo en otro campo).
  if (!hayVentanaAbierta()) {
    tituloPagina();
    if (S.enfocarTitulo) enfocarTitulo();
    else if (focoPerdido()) {
      var pedida = clave || S.focoPendiente;
      if (!devolverFoco(pedida, clave ? cursor : null) && !devolverFoco(S.focoAlternativo) && pedida) enfocarTitulo();
    }
    S.focoAlternativo = null;
  }
  S.focoPendiente = null; S.enfocarTitulo = false;
}

// ---------------------------------------------------------------------
// INICIO
// ---------------------------------------------------------------------
function vInicio(v, d) {
  var s = d.servicio || {};
  function sumar(campo) { return d.empresas.reduce(function (n, e) { return n + (VARIAS && e.nombre === VARIAS && campo !== 'documentosConAvisos' ? 0 : Number(e[campo] || 0)); }, 0); }
  function cuantos(n, uno, varios) { return n + ' ' + (n === 1 ? uno : varios); }
  // (3-dic-2026, prototipo de diseño: jerarquía, espacio y grupos como en Apple; una sola acción dominante)
  // 1) Lo único importante al entrar: lo que hay por revisar. La cifra sale UNA vez (antes: título, señal amarilla gigante,
  //    menú y cada empresa). El desglose va en una línea y la acción dominante es «Revisar pendientes».
  var pendientes = contarPendientes(d), conAvisos = sumar('documentosConAvisos'), manual = Number(d.enRevisionManual || 0), tickets = Number(d.ticketsRevisar || 0);
  var partes = [];
  if (conAvisos) partes.push(cuantos(conAvisos, 'factura o albarán con algún aviso', 'facturas o albaranes con algún aviso'));
  if (manual) partes.push(cuantos(manual, 'documento que no se pudo leer solo', 'documentos que no se pudieron leer solos'));
  if (tickets) partes.push(cuantos(tickets, 'ticket', 'tickets'));
  var lead = partes.length > 1 ? partes.slice(0, -1).join(', ') + ' y ' + partes[partes.length - 1] + '.' : partes.length ? partes[0] + '.' : '';
  var hoy = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  var verRevision = seccionVisible('revision');
  var subirAqui = puedeSubir() ? h('button', { type: 'button', class: 'boton secundario-claro', 'data-foco': 'inicio-subir', onclick: function () {
    var e = document.getElementById('subidaGlobal'); if (e) e.click(); } }, [iconoPanel('subir'), ' Subir documentos']) : null;
  v.appendChild(h('section', { class: 'foco foco-limpio' + (pendientes ? '' : ' al-dia'), 'aria-labelledby': 'tituloInicio' }, [
    h('p', { class: 'dia' }, hoy),
    h('h1', { id: 'tituloInicio' }, pendientes ? cuantos(pendientes, 'documento por revisar', 'documentos por revisar') : 'Todo revisado'),
    h('p', { class: 'lead' }, pendientes ? lead : 'No hay nada pendiente. Lo que llegue por correo o subáis aquí se lee solo.'),
    h('div', { class: 'acciones' }, [
      pendientes && verRevision ? h('button', { type: 'button', class: 'boton principal accion-dominante', 'data-foco': 'empezar', onclick: function () { irA('revision'); } }, 'Revisar pendientes') : null,
      // con algo por revisar, «Subir» ya está en el menú y en la tarjeta de abajo: aquí solo si no hay nada que revisar
      pendientes && verRevision ? null : subirAqui])]));

  // 2) Accesos: Facturas, Albaranes y Camiones, cada uno con su cifra (se pulsan)
  function acceso(clave, nombre, valor, ayuda) {
    if (!seccionVisible(clave)) return null;
    return h('button', { type: 'button', class: 'acceso-inicio' + (clave !== 'camiones' ? ' metrica' : ''), 'data-foco': 'metrica-' + clave, onclick: function () { S.todasEmpresas = true; irA(clave); } }, [
      h('span', { class: 'acceso-icono' }, iconoPanel(clave)),
      h('span', { class: 'metrica-texto' }, [h('span', { class: 'metrica-nombre' }, nombre), valor === null ? null : h('strong', {}, String(valor)), h('span', { class: 'metrica-ayuda' }, ayuda)]),
      h('span', { class: 'acceso-flecha', 'aria-hidden': 'true' }, '›')]);
  }
  var accesos = [
    acceso('facturas', 'Facturas', sumar('facturas'), sumar('recibidas') + ' recibidas · ' + sumar('emitidas') + ' emitidas'),
    acceso('albaranes', 'Albaranes', sumar('albaranes'), sumar('pendientes') + ' esperando factura' + (sumar('tardanFactura') ? ' · ' + sumar('tardanFactura') + ' con retraso' : '')),
    acceso('camiones', 'Camiones', null, 'Recambios por matrícula')].filter(Boolean);
  if (accesos.length) v.appendChild(h('section', { class: 'grupo-inicio', 'aria-labelledby': 'tituloAccesos' }, [h('h2', { id: 'tituloAccesos', class: 'rotulo-grupo' }, 'Accesos'),
    h('div', { class: 'metricas accesos', role: 'group', 'aria-label': 'Resumen' }, accesos)]));

  // 3) Subir documentos (quien puede)
  if (puedeSubir()) v.appendChild(tarjetaSubir());

  var columnas = h('div', { class: 'inicio-columnas' });
  var izquierda = h('div', { class: 'columna' }), derecha = h('div', { class: 'columna' });
  columnas.appendChild(izquierda); columnas.appendChild(derecha); v.appendChild(columnas);

  // 4a) Empresas: una lista agrupada; «por revisar» de cada una es un enlace discreto, no otro contador amarillo
  izquierda.appendChild(h('section', { class: 'bloque grupo-lista' }, [h('h2', { class: 'rotulo-grupo' }, 'Empresas'), h('div', { class: 'lista-empresas' }, d.empresas.slice().sort(function (a, b) { return (a.nombre === VARIAS) - (b.nombre === VARIAS); }).map(function (e) {
    return h('div', { class: 'empresa-fila' }, [
      h('div', { class: 'empresa-nombre' }, [h('b', {}, e.nombre), /^(\d{8}|[XYZ]\d{7})[A-Z]$/i.test(e.cif || '') ? h('span', { class: 'sub' }, 'Persona') : h('span', { class: 'sub' }, e.cif ? 'CIF ' + e.cif : 'Facturas que no son de vuestras empresas')]),
      h('div', { class: 'empresa-datos' }, [
        // (23-nov-2026, accesibilidad) cada botón dice de qué empresa es («20 facturas de JR»): antes había varios «20 facturas» iguales
        h('button', { type: 'button', class: 'dato', 'aria-label': (e.facturas || 0) + ' facturas de ' + e.nombre, 'data-foco': 'emp-fac-' + e.nombre, onclick: function () { S.empresa = e.nombre; S.todasEmpresas = false; irA('facturas'); } }, [h('b', {}, String(e.facturas || 0)), ' facturas']),
        VARIAS && e.nombre === VARIAS ? null : h('button', { type: 'button', class: 'dato', 'aria-label': (e.albaranes || 0) + ' albaranes de ' + e.nombre, 'data-foco': 'emp-alb-' + e.nombre, onclick: function () { S.empresa = e.nombre; S.todasEmpresas = false; irA('albaranes'); } }, [h('b', {}, String(e.albaranes || 0)), ' albaranes']),
        Number(e.documentosConAvisos) && verRevision ? h('button', { type: 'button', class: 'dato aviso', 'aria-label': e.documentosConAvisos + ' por revisar de ' + e.nombre, 'data-foco': 'emp-rev-' + e.nombre, onclick: function () { irA('revision', { empresaRev: e.nombre }); } }, [h('b', {}, String(e.documentosConAvisos)), ' por revisar']) : null])]);
  }))]));

  // 4b) Lo último que ha llegado
  // Primero el nombre del archivo; en cuanto se sabe qué es, lo que se reconoce ("Almacenes Ejemplo · albarán 12345 · 16/11"). El ID, en pequeño.
  // (9-dic-2026, petición de la persona) Separado por dónde ha llegado: un día con muchas fotos ya no deja fuera lo del correo
  // (panel_llegadas, supabase/llegadas.sql). Sin esa función en la base de datos, la lista de siempre.
  function listaUltimos(lista, conHora) {
    var ul = h('ul', { class: 'ultimos' }, lista.map(function (x) {
      var hoja = x.hoja === 'tickets' ? 'tickets' : /^REV-/.test(x.id) || x.hoja === 'revision' ? 'revision' : 'documentos', visto = DOCUMENTOS_VISTOS[x.id];
      var cuando = conHora && x.hora ? horaDeLlegada(x.hora) : fecha(x.fecha);
      return h('li', { 'data-id': x.id }, [h('button', { type: 'button', class: 'ultimo-nombre', title: 'Abrir este documento', 'data-foco': 'ultimo-' + x.id,
        onclick: function () { abrirDocumento(x.id, hoja === 'tickets' ? 'tickets' : undefined); } }, [
        cajaMiniatura(hoja, x.id),
        h('span', { class: 'ultimo-archivo' + (visto ? ' con-nombre' : '') }, visto ? nombreDocumento(visto.hoja, visto.fila) : x.archivo || ''), h('small', { class: 'id-doc' }, x.id)]),
        h('span', { class: 'ultimo-empresa' }, x.empresa), pillEstado(x.estado), h('span', { class: 'ultimo-fecha' }, cuando)]);
    }));
    buscarDocumentos(lista.map(function (x) { return x.id; })).then(function (vistos) {
      [].forEach.call(ul.children, function (li) {
        var v = vistos[li.getAttribute('data-id')], hueco = li.querySelector('.ultimo-archivo');
        if (v && hueco) { hueco.textContent = nombreDocumento(v.hoja, v.fila); hueco.classList.add('con-nombre'); }
      });
    });
    return ul;
  }
  var bloqueUltimos;
  if (d.llegadas) {
    var porCorreo = listaUltimos(d.llegadas.correo, true), deCasa = listaUltimos(d.llegadas.casa, true);
    bloqueUltimos = h('section', { class: 'bloque grupo-lista llegadas' }, [h('h2', { class: 'rotulo-grupo' }, 'Lo último que ha llegado'),
      h('h3', { class: 'rotulo-llegada', id: 'llegadas-correo' }, 'Por correo'),
      d.llegadas.correo.length ? porCorreo : h('p', { class: 'vacio' }, 'Todavía no ha llegado nada por correo.'),
      h('h3', { class: 'rotulo-llegada', id: 'llegadas-casa' }, 'Subido desde el panel o la carpeta'),
      d.llegadas.casa.length ? deCasa : h('p', { class: 'vacio' }, 'Todavía no se ha subido nada.'),
      seccionVisible('todo') ? h('button', { type: 'button', class: 'boton enlace suelto', 'data-foco': 'ir-todo', onclick: function () { irA('todo'); } }, 'Ver todo lo que ha entrado, por días') : null]);
    porCorreo.setAttribute('aria-labelledby', 'llegadas-correo'); deCasa.setAttribute('aria-labelledby', 'llegadas-casa');
  } else {
    var ul = listaUltimos(d.ultimos, false);
    bloqueUltimos = h('section', { class: 'bloque grupo-lista' }, [h('h2', { class: 'rotulo-grupo' }, 'Lo último que ha llegado'), d.ultimos.length ? ul : h('p', { class: 'vacio' }, 'Aún no ha llegado ningún documento.')]);
  }
  derecha.appendChild(bloqueUltimos);
  ponerMiniaturas(bloqueUltimos);

  // 5) Herramientas secundarias, agrupadas y según el rol: el Excel para la gestoría y las secciones de consulta; para el
  //    administrador, además, Administración (usuarios, historial y coste de la IA)
  var secundarias = [['todo', 'Todo por días'], ['combustible', 'Combustible'], ['tickets', 'Tickets'], ['documentos', 'Archivos'], ['negocio', 'Vencimientos']].filter(function (x) { return seccionVisible(x[0]); });
  function enlaceHerramienta(x) {
    return h('button', { type: 'button', class: 'herramienta', 'data-foco': 'herr-' + x[0], onclick: function () { irA(x[0]); } },
      [iconoPanel(x[0]), h('span', { class: 'hoja-texto' }, [h('b', {}, x[1]), AYUDA_SECCION[x[0]] ? h('small', {}, AYUDA_SECCION[x[0]]) : null])]);
  }
  var herramientas = h('section', { class: 'grupo-inicio grupo-herramientas', 'aria-labelledby': 'tituloHerramientas' }, [h('h2', { id: 'tituloHerramientas', class: 'rotulo-grupo' }, 'Herramientas'),
    h('div', { class: 'herramientas-rejilla' }, [tarjetaExcelGestoria(), secundarias.length ? h('div', { class: 'lista-herramientas' }, secundarias.map(enlaceHerramienta)) : null])]);
  v.appendChild(herramientas);
  if (S.rol === 'Administrador') {
    v.appendChild(h('section', { class: 'grupo-inicio administracion', 'aria-labelledby': 'tituloAdmin' }, [h('h2', { id: 'tituloAdmin', class: 'rotulo-grupo' }, 'Administración'),
      h('div', { class: 'lista-herramientas' }, [enlaceHerramienta(['usuarios', 'Usuarios']), enlaceHerramienta(['historial', 'Historial']),
        h('div', { class: 'herramienta dato-fijo' }, [iconoPanel('negocio'), h('span', { class: 'hoja-texto' }, [h('b', {}, 'Coste de la IA'), h('small', {}, costeEuros(d.costeMes) + ' este mes')])])])]));
  }

  // 6) Estado del servicio en una línea
  var vivo = s.conocido && (Date.now() - new Date(s.latido).getTime()) < 3 * 60 * 1000;
  v.appendChild(h('p', { class: 'linea-servicio' }, s.conocido ? [
    h('span', { class: 'punto ' + (vivo ? 'ok' : 'error') }), vivo ? 'Servicio en marcha' : 'Servicio parado (¿está encendido el ordenador?)',
    ' · última señal ' + hora(s.latido), ' · Gmail ' + (s.gmail_conectado ? 'conectado' : 'desconectado'),
    s.ultima_vuelta ? ' · última vuelta ' + hora(s.ultima_vuelta.hora) : '',
    // (10-dic-2026, «que no sea tan alarmante») sin saldo en la IA: en pausa, sin rojo
    s.ultima_vuelta && s.ultima_vuelta.pausa === 'saldo' ? h('span', { class: 'pausa-saldo' }, ' · Lectura en pausa hasta que haya saldo en la IA: lo nuevo espera y se leerá solo') : null
  ] : 'El servicio aún no ha enviado su estado.'));
  if (S.rol === 'Administrador') lineaCopias(v);
}

// Copias de seguridad (solo administrador): la del día en este ordenador y la de Google Drive
function fechaLocalIso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function lineaCopias(v) {
  var linea = h('p', { class: 'linea-servicio linea-copias', role: 'status' }, 'Comprobando las copias de seguridad…'); v.appendChild(linea);
  rellenarCopias(linea);
}
// (23-nov-2026, accesibilidad) Inicio ya no se repinta entero si nada ha cambiado (ver cargar): la línea de las copias,
// que se lee aparte, se vuelve a mirar sola. Solo se toca si dice otra cosa (así el lector no la repite cada 30 s).
function refrescarCopias() {
  var l = document.querySelector('#vista .linea-copias'); if (l && S.rol === 'Administrador') rellenarCopias(l);
}
function rellenarCopias(destino) {
  var linea = h('p', { class: destino.className });
  function poner() {
    if (destino.className === linea.className && destino.textContent === linea.textContent) return;
    destino.className = linea.className; destino.textContent = '';
    while (linea.firstChild) destino.appendChild(linea.firstChild);
  }
  consulta(sb.from('estado_servicio').select('latido,datos').eq('clave', 'copias').maybeSingle()).then(function (r) {
    var e = r.data && r.data.datos || null; linea.className = 'linea-servicio linea-copias'; linea.textContent = '';
    // Vale la de hoy; hasta las 10:00 también la de ayer (el ordenador puede encenderse tarde)
    var hoy = fechaLocalIso(new Date()), ayer = fechaLocalIso(new Date(Date.now() - 864e5)), temprano = new Date().getHours() < 10;
    function reciente(f) { return !!f && (f >= hoy || (temprano && f >= ayer)); }
    if (!e) {
      linea.appendChild(h('span', { class: 'punto' }));
      linea.appendChild(document.createTextNode('Copias de seguridad: aún sin datos (se hacen cada día a partir de las 2:00).'));
      poner(); return;
    }
    var okL = reciente(e.ultima_local), okE = reciente(e.ultima_externa), estado = okL && okE ? 'ok' : okL ? 'aviso' : 'error';
    linea.className = 'linea-servicio linea-copias ' + estado;
    linea.appendChild(h('span', { class: 'punto ' + estado }));
    linea.appendChild(document.createTextNode('Copia de seguridad · en este ordenador: ' + (e.ultima_local ? fecha(e.ultima_local) : 'ninguna') + (okL ? ' ✔' : ' ✖') +
      ' · en ' + (e.externa || 'Google Drive') + ': ' + (e.ultima_externa ? fecha(e.ultima_externa) : 'ninguna') + (okE ? ' ✔' : ' ✖')));
    if (e.error && !(okL && okE)) linea.appendChild(h('span', { class: 'detalle-copias' }, e.error));
    poner();
  }).catch(function () { linea.className = 'linea-servicio linea-copias'; linea.textContent = 'No se ha podido comprobar el estado de las copias de seguridad.'; poner(); });
}

// Documentos subidos en esta sesión y lo que ha pasado con cada uno (sobrevive al refresco automático de Inicio)
var SUBIDAS = [];
function huellaArchivo(f) {
  return f.arrayBuffer().then(function (datos) { return crypto.subtle.digest('SHA-256', datos); }).then(function (h) {
    return Array.from(new Uint8Array(h)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  });
}
// ¿Ya hay un documento registrado con esa huella? Devuelve dónde está (o null)
async function buscarRegistro(huella) {
  var d = await consulta(sb.from('documentos').select('id_doc,empresa,estado,observaciones').eq('hash_sha256', huella).limit(1));
  if (d.data && d.data[0]) {
    var x = d.data[0];
    if (x.estado === 'Duplicado') {
      // Otro archivo del mismo documento: no se añadió. Se enlaza al que ya estaba (si se sabe cuál es).
      var m = /como ([A-Z]+-\d+)/.exec(x.observaciones || ''), original = m ? m[1] : '';
      var rep = { repetido: true, hoja: null, titulo: 'Documento', empresa: x.empresa, id: original || x.id_doc, estado: 'Duplicado', original: original };
      if (original) {
        var fo = await consulta(sb.from('facturas').select('id_doc').eq('empresa', x.empresa).eq('id_doc', original).limit(1));
        if (fo.data && fo.data[0]) { rep.hoja = 'facturas'; rep.titulo = 'Factura'; }
        else { var ao = await consulta(sb.from('albaranes').select('id_doc').eq('empresa', x.empresa).eq('id_doc', original).limit(1));
          if (ao.data && ao.data[0]) { rep.hoja = 'albaranes'; rep.titulo = 'Albarán'; } }
      }
      return rep;
    }
    var f = await consulta(sb.from('facturas').select('id_doc,estado,tipo_factura,num_factura,nombre,fecha,total').eq('empresa', x.empresa).eq('id_doc', x.id_doc).limit(1));
    if (f.data && f.data[0]) return { hoja: 'facturas', titulo: 'Factura', empresa: x.empresa, id: x.id_doc, estado: f.data[0].estado, fila: f.data[0] };
    var a = await consulta(sb.from('albaranes').select('id_doc,estado,tipo_albaran,num_albaran,nombre,fecha,origen,destino,importe').eq('empresa', x.empresa).eq('id_doc', x.id_doc).limit(1));
    if (a.data && a.data[0]) return { hoja: 'albaranes', titulo: 'Albarán', empresa: x.empresa, id: x.id_doc, estado: a.data[0].estado, fila: a.data[0] };
    return { hoja: null, titulo: 'Documento', empresa: x.empresa, id: x.id_doc, estado: '' };
  }
  var t = await consulta(sb.from('tickets').select('*').eq('hash_sha256', huella).limit(1));
  if (t.data && t.data[0]) return { hoja: 'tickets', titulo: 'Ticket', empresa: '', id: t.data[0].id_doc, estado: t.data[0].estado, ticket: t.data[0] };
  var r = await consulta(sb.from('revision').select('id_doc,motivo').eq('hash_sha256', huella).limit(1));
  if (r.data && r.data[0]) return { hoja: 'revision', titulo: 'Revisión manual', empresa: '_revision', id: r.data[0].id_doc, estado: 'Revisión manual', motivo: r.data[0].motivo };
  return null;
}
function pintarSubidas() {
  // (23-nov-2026, accesibilidad) Antes la lista entera era una región viva y se repintaba cada 5 s («Leyendo… (25 s)»): el lector
  // la leía entera una y otra vez. Ahora se anuncia cada documento solo cuando cambia su estado (subido, registrado, repetido, fallo).
  SUBIDAS.forEach(function (s) {
    var clave = (s.clase || '') + '|' + (/^Leyendo el documento|^Subido\. Esperando|^Comprobando|^Subiendo/.test(s.texto) ? 'en marcha' : s.texto);
    if (s.anunciado === clave) return;
    var antes = s.anunciado; s.anunciado = clave;
    if (/^Comprobando|^Subiendo/.test(s.texto)) return;                               // pasos de un instante
    if (antes && antes.split('|')[1] === 'en marcha' && clave.split('|')[1] === 'en marcha') return;
    anunciar(s.nombre + ': ' + s.texto, s.clase === 'fallo');
  });
  var ul = document.getElementById('listaSubidas'); if (!ul) return;
  ul.textContent = ''; ul.hidden = !SUBIDAS.length;
  SUBIDAS.slice(-8).reverse().forEach(function (s) {
    var abrir = s.registro && s.registro.hoja ? h('button', { type: 'button', class: 'boton enlace', onclick: function () {
      if (s.registro.hoja === 'tickets') fichaTicket(s.registro.ticket);
      else abrirFichaPorId(s.registro.titulo, s.registro.empresa, s.registro.hoja, s.registro.id); } }, 'Abrir') : null;
    ul.appendChild(h('li', { class: 'subida ' + (s.clase || '') }, [h('span', { class: 'punto ' + (s.clase === 'exito' ? 'ok' : s.clase === 'fallo' ? 'error' : 'espera') }),
      h('span', { class: 'subida-nombre' }, s.nombre), abrir, h('span', { class: 'subida-estado' }, s.texto)]));
  });
}
// breve: solo "Factura VTX-0050 de Vertex" (para el aviso de abajo)
function textoRegistro(x, breve) {
  if (breve && !x.repetido && x.hoja !== 'revision') return x.titulo + ' ' + x.id + (x.empresa && x.empresa !== '_revision' ? ' de ' + x.empresa : '');
  if (x.hoja === 'revision') return 'necesita revisión manual (' + (x.motivo || 'no se pudo leer') + ')';
  if (x.repetido) return 'REPETIDO: este documento ya estaba registrado' + (x.original ? ' como ' + x.original + ' de ' + x.empresa : ' en ' + x.empresa) + '. No se ha añadido otra vez.';
  if (x.hoja === 'tickets') {
    var rep = /Posible repetido de (TCK-\d+)/.exec(x.ticket.observaciones || '');
    return 'Ticket ' + x.id + ' · ' + x.ticket.categoria + (x.ticket.total !== null && x.ticket.total !== undefined ? ' · ' + euros(x.ticket.total) : '') +
      (rep ? ' · ¿REPETIDO? Se parece a ' + rep[1] + ': revísalo' : x.estado === 'Revisar' ? ' · revisar' : '');
  }
  var nombre = x.fila ? nombreDocumento(x.hoja, x.fila, true) : '';          // "Almacenes Ejemplo · nº 12345 · 16/11 · → Zaragoza"
  return x.titulo + ' ' + x.id + (nombre ? ' (' + nombre + ')' : '') + (x.empresa && x.empresa !== '_revision' ? ' de ' + x.empresa : '') + (x.estado ? ' · ' + x.estado : '');
}
async function seguirSubida(s) {
  var inicio = Date.now();
  while (Date.now() - inicio < 5 * 60 * 1000) {
    await new Promise(function (r) { setTimeout(r, 5000); });
    try {
      var x = await buscarRegistro(s.huella);
      if (x) {
        s.registro = x; s.clase = x.hoja === 'revision' || x.estado === 'Revisar' || x.repetido ? 'aviso' : 'exito';
        s.texto = x.repetido ? textoRegistro(x) : 'Registrado: ' + textoRegistro(x); pintarSubidas();
        if (x.repetido || /Posible repetido/.test((x.ticket && x.ticket.observaciones) || '')) avisoBreve('Ojo: ' + s.nombre + ' parece repetido');
        if (S.vista === 'inicio' || S.vista === 'revision' || (S.vista === 'tickets' && x.hoja === 'tickets')) cargar(false);
        if (/^tachado_/.test(s.nombre) && x.hoja && x.hoja !== 'revision') avisoBreve(s.nombre.replace(/^tachado_|\.pdf$/g, '') + ' ya está leído: ' + textoRegistro(x, true) + '. Pulsa "Abrir" para revisar sus datos.');
        return;
      }
      var segundos = Math.round((Date.now() - inicio) / 1000);
      s.texto = segundos < 20 ? 'Subido. Esperando a que el servicio lo recoja…' : 'Leyendo el documento… (' + segundos + ' s)'; pintarSubidas();
    } catch (e) { /* se reintenta en la siguiente vuelta */ }
  }
  s.clase = 'aviso'; s.texto = 'Sigue en cola. Aparecerá cuando el servicio lo lea (¿está encendido el ordenador del servicio?)'; pintarSubidas();
}

// UNA SOLA SUBIDA para todo: facturas, albaranes, tickets y tablas de precios. El servicio decide qué es cada cosa.
// (27-nov-2026, petición de la persona) Al subir se puede decir de qué CLIENTE son los documentos (a quién se le hace el
// porte) y que VAN JUNTOS (papeles del mismo porte: un pack). El panel lo apunta en la base de datos con la huella de cada
// archivo justo antes de subirlo (panel_registrar_subida); el programa del ordenador lo usa al registrarlo y COMPRUEBA el
// cliente con sus pistas (si no coincide, lo deja en Revisar). Sin tocar nada, subir sigue como siempre.
var OPCIONES_SUBIDA = { cliente: '', otro: false, juntos: false, lote: '', cuantos: 0, ultimo: 0 };
var CLIENTES_SUBIDA = null;                 // los nombres para elegir (se piden una vez)
var MINUTOS_PAQUETE = 15;                   // un paquete que lleva este rato sin recibir nada se da por terminado
// (9-dic-2026, petición de la persona: «a veces me despisto y marco la casilla que no es») Tras subir con un cliente elegido o
// con «Van juntos», se enseña un resumen de lo dicho con «Deshacer» (panel_deshacer_subida): quita ese cliente y separa esos
// papeles, también si el programa ya los ha leído. Solo las huellas de esta subida viajan al servidor.
var ULTIMA_TANDA = null;                    // { archivos: [huellas], clientes: [...], juntos, hecho, texto, clase }
function quitarOpcionesSubida() {
  OPCIONES_SUBIDA.cliente = ''; OPCIONES_SUBIDA.otro = false; OPCIONES_SUBIDA.juntos = false; OPCIONES_SUBIDA.lote = ''; OPCIONES_SUBIDA.cuantos = 0; OPCIONES_SUBIDA.ultimo = 0;
  var sel = document.getElementById('clienteSubir'), otro = document.getElementById('clienteOtro'), juntos = document.getElementById('juntosSubir');
  if (sel) sel.value = ''; if (otro) { otro.value = ''; otro.hidden = true; } if (juntos) juntos.checked = false;
  pintarOpcionesSubida();
}
function pintarResumenSubida() {
  var caja = document.getElementById('resumenSubida'); if (!caja) return;
  var t = ULTIMA_TANDA; caja.textContent = ''; caja.hidden = !t;
  if (!t) return;
  var n = t.archivos.length;
  var dicho = [n + (n === 1 ? ' documento subido' : ' documentos subidos')];
  if (t.clientes.length) dicho.push('Cliente: ' + t.clientes.join(', '));
  if (t.juntos) dicho.push('Van juntos');
  var cerrar = h('button', { type: 'button', class: 'aviso-cerrar', 'aria-label': 'Cerrar el resumen de la subida', title: 'Cerrar', onclick: function () { ULTIMA_TANDA = null; pintarResumenSubida(); } }, '×');
  if (t.hecho) {
    caja.appendChild(h('p', { class: 'resumen-texto ' + (t.clase || '') }, t.texto));
    caja.appendChild(cerrar);
    return;
  }
  var boton = h('button', { type: 'button', class: 'boton', 'data-foco': 'deshacer-subida', onclick: function () { deshacerTanda(boton); } }, 'Deshacer');
  caja.appendChild(h('div', { class: 'resumen-texto' }, [h('b', {}, dicho.join(' · ')),
    h('span', { class: 'sub' }, '¿Te has equivocado? «Deshacer» quita ese cliente y separa estos papeles. Los documentos se quedan subidos.')]));
  caja.appendChild(boton);
  caja.appendChild(cerrar);
}
function deshacerTanda(boton) {
  var t = ULTIMA_TANDA; if (!t || t.hecho) return;
  boton.disabled = true; boton.textContent = 'Deshaciendo…';
  rpc('panel_deshacer_subida', { p_huellas: t.archivos }).then(function (r) {
    r = r || {};
    var partes = ['Deshecho. Los documentos siguen subidos; el cliente lo decidirá el programa (o ponlo en la ficha).'];
    if (r.clientes_quitados) partes.push('Cliente quitado en ' + r.clientes_quitados + (r.clientes_quitados === 1 ? ' albarán.' : ' albaranes.'));
    if (r.separados) partes.push((r.separados === 1 ? '1 papel sacado' : r.separados + ' papeles sacados') + ' del paquete.');
    if (r.sin_tocar) partes.push(r.sin_tocar + (r.sin_tocar === 1 ? ' albarán ya tenía' : ' albaranes ya tenían') + ' otro cliente o lo cambió una persona: no se ha tocado; cámbialo en su ficha.');
    t.hecho = true; t.clase = 'exito'; t.texto = partes.join(' ');
    quitarOpcionesSubida();
    pintarResumenSubida(); anunciar(t.texto);
    var f = document.getElementById('clienteSubir'); if (f) f.focus();
    if (r.clientes_quitados || r.separados) { S.firmaDatos = null; cargar(false); }
  }, function (e) {
    boton.disabled = false; boton.textContent = 'Deshacer';
    var m = /Could not find the function/i.test(String(e && e.message || '')) ? 'Todavía no se puede deshacer desde aquí (falta poner al día la base de datos). Cámbialo en la ficha de cada albarán.' : 'No se ha podido deshacer: ' + mensajeError(e);
    avisar(m);
  });
}
function loteNuevo() {
  var a = new Uint8Array(8); crypto.getRandomValues(a);
  return 'p' + Date.now().toString(36) + '-' + Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}
// El paquete en el que entra lo que se sube AHORA ('' si no van juntos)
function loteDeAhora() {
  if (!OPCIONES_SUBIDA.juntos) return '';
  if (!OPCIONES_SUBIDA.lote || (OPCIONES_SUBIDA.ultimo && Date.now() - OPCIONES_SUBIDA.ultimo > MINUTOS_PAQUETE * 60000)) { OPCIONES_SUBIDA.lote = loteNuevo(); OPCIONES_SUBIDA.cuantos = 0; }
  return OPCIONES_SUBIDA.lote;
}
function pedirClientesSubida() {
  if (CLIENTES_SUBIDA) return Promise.resolve(CLIENTES_SUBIDA);
  return rpc('panel_clientes_subida').then(function (l) { CLIENTES_SUBIDA = Array.isArray(l) ? l.map(function (c) { return texto(c).trim(); }).filter(Boolean) : []; return CLIENTES_SUBIDA; },
    function () { return []; });            // sin la función (SQL sin pegar): solo «Otro…»
}
function pintarOpcionesSubida() {
  var e = document.getElementById('estadoPaquete'); if (!e) return;
  e.textContent = !OPCIONES_SUBIDA.juntos ? '' : OPCIONES_SUBIDA.cuantos
    ? 'Paquete abierto: ' + OPCIONES_SUBIDA.cuantos + (OPCIONES_SUBIDA.cuantos === 1 ? ' documento' : ' documentos') + '. Cuando acabes, desmarca la casilla.'
    : 'Lo que subas ahora irá en el mismo paquete. Cuando acabes, desmarca la casilla.';
}
function cajaOpcionesSubida() {
  var sel = h('select', { id: 'clienteSubir', 'data-foco': 'sub-cliente' });
  var otro = h('input', { type: 'text', id: 'clienteOtro', maxlength: '60', placeholder: 'Nombre del cliente', 'aria-label': 'Nombre del cliente', 'data-foco': 'sub-cliente-otro' });
  var juntos = h('input', { type: 'checkbox', id: 'juntosSubir', 'data-foco': 'sub-juntos' });
  function poner(lista) {
    sel.textContent = '';
    sel.appendChild(h('option', { value: '' }, 'Lo decide el programa'));
    lista.forEach(function (c) { sel.appendChild(h('option', { value: c }, c)); });
    sel.appendChild(h('option', { value: '__otro' }, 'Otro…'));
    var esta = lista.some(function (c) { return c === OPCIONES_SUBIDA.cliente; });
    sel.value = OPCIONES_SUBIDA.otro || (OPCIONES_SUBIDA.cliente && !esta) ? '__otro' : OPCIONES_SUBIDA.cliente;
    otro.hidden = sel.value !== '__otro'; otro.value = sel.value === '__otro' ? OPCIONES_SUBIDA.cliente : '';
  }
  poner(CLIENTES_SUBIDA || []);
  if (!CLIENTES_SUBIDA) pedirClientesSubida().then(function (lista) { if (document.body.contains(sel) && document.activeElement !== sel && document.activeElement !== otro) poner(lista); });
  sel.addEventListener('change', function () {
    OPCIONES_SUBIDA.otro = sel.value === '__otro'; OPCIONES_SUBIDA.cliente = OPCIONES_SUBIDA.otro ? otro.value.trim() : sel.value;
    otro.hidden = !OPCIONES_SUBIDA.otro; if (OPCIONES_SUBIDA.otro) otro.focus();
  });
  otro.addEventListener('input', function () { OPCIONES_SUBIDA.cliente = otro.value.replace(/\s+/g, ' ').trim(); });
  juntos.checked = OPCIONES_SUBIDA.juntos;
  juntos.addEventListener('change', function () {
    OPCIONES_SUBIDA.juntos = juntos.checked; OPCIONES_SUBIDA.lote = ''; OPCIONES_SUBIDA.cuantos = 0; OPCIONES_SUBIDA.ultimo = 0; pintarOpcionesSubida();
  });
  var caja = h('div', { class: 'opciones-subir' }, [
    h('label', { class: 'campo-corto' }, ['¿De qué cliente son?', sel]), otro,
    h('label', { class: 'casilla' }, [juntos, ' Van juntos (papeles del mismo porte)']),
    h('span', { class: 'estado-paquete', id: 'estadoPaquete', role: 'status' })]);
  setTimeout(pintarOpcionesSubida, 0);
  return caja;
}
var TIPOS_SUBIDA = '.pdf,.jpg,.jpeg,.png,.webp,.gif,.bmp,.tif,.tiff,.heic,.heif,.doc,.docx,.odt,.rtf,.xls,.xlsx,.ods,.csv,.txt,.xml,.xsig,.zip';
function puedeSubir() { return S.rol === 'Revisor' || S.rol === 'Administrador'; }
async function subirArchivos(ficheros) {
    if (!puedeSubir()) return;               // (19-nov-2026) un Lector o alguien sin sesión no sube nada; la base de datos también lo impide
    var tanda = { archivos: [], clientes: [], juntos: false };      // (9-dic-2026) lo dicho al subir, para poder deshacerlo
    for (var f of ficheros) {
      // La base de datos solo admite nombres sin caracteres de control ni de cambio de sentido y de 200 letras como
      // mucho (panel.sql, entrada_subir): se cambian por _ y un nombre larguísimo se acorta sin perder la extensión
      var nombre = f.name.replace(/[\\/:*?"<>|#%\u0000-\u001f\u007f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '_').replace(/^\.+/, '') || 'foto.jpg';
      var letras = Array.from(nombre);
      if (letras.length > 150) { var ext = (/\.[A-Za-z0-9]{1,5}$/.exec(nombre) || [''])[0]; nombre = letras.slice(0, 150 - ext.length).join('') + ext; }
      var s = { nombre: f.name, texto: 'Comprobando…', clase: '' }; SUBIDAS.push(s); pintarSubidas();
      if (f.size > 15 * 1024 * 1024) { s.clase = 'fallo'; s.texto = 'No se sube: pesa más de 15 MB'; pintarSubidas(); continue; }
      if (!/\.(pdf|jpe?g|png|webp|gif|bmp|tiff?|heic|heif|docx?|odt|rtf|xlsx?|ods|csv|txt|xml|xsig|zip)$/i.test(nombre)) { s.clase = 'fallo'; s.texto = 'No se sube: tipo de archivo no admitido'; pintarSubidas(); continue; }
      try {
        s.huella = await huellaArchivo(f);
        var ya = await buscarRegistro(s.huella);
        if (ya) { s.registro = ya; s.clase = 'aviso'; s.texto = ya.repetido ? 'REPETIDO: ya se subió antes y ya estaba registrado' + (ya.original ? ' como ' + ya.original + ' de ' + ya.empresa : '') + '. No se vuelve a subir.'
          : 'REPETIDO: ya estaba registrado: ' + textoRegistro(ya) + '. No se vuelve a subir.'; pintarSubidas(); avisoBreve('Ojo: ' + s.nombre + ' ya estaba subido'); continue; }
        // (27-nov-2026) Lo que se ha dicho de estos documentos (cliente, van juntos) se apunta ANTES de subirlos
        var loteSubida = loteDeAhora(), clienteSubida = OPCIONES_SUBIDA.cliente;
        if (loteSubida || clienteSubida) {
          try {
            await rpc('panel_registrar_subida', { p_huella: s.huella, p_lote: loteSubida || null, p_cliente: clienteSubida || null });
            s.dicho = { cliente: clienteSubida || '', juntos: !!loteSubida };
            if (loteSubida) { OPCIONES_SUBIDA.cuantos++; OPCIONES_SUBIDA.ultimo = Date.now(); pintarOpcionesSubida(); }
            if (clienteSubida && CLIENTES_SUBIDA && !CLIENTES_SUBIDA.some(function (c) { return c.toLowerCase() === clienteSubida.toLowerCase(); })) CLIENTES_SUBIDA.push(clienteSubida);
          } catch (e) {
            // Si la base de datos aún no tiene esta función, se sube igual (sin apuntar nada). Cualquier otro motivo (un
            // nombre de cliente que no vale, el paquete lleno...) se dice y el archivo NO se sube, para que se corrija.
            if (!/Could not find the function/i.test(String(e && e.message || ''))) { s.clase = 'fallo'; s.texto = 'No se ha subido: ' + mensajeError(e); pintarSubidas(); continue; }
          }
        }
        s.texto = 'Subiendo…'; pintarSubidas();
        var r = await sb.storage.from('entrada').upload(Date.now() + '_' + nombre, f, { contentType: f.type || 'application/octet-stream', upsert: false });
        if (r.error) throw r.error;
        if (s.dicho) {
          tanda.archivos.push(s.huella);
          if (s.dicho.cliente && tanda.clientes.indexOf(s.dicho.cliente) < 0) tanda.clientes.push(s.dicho.cliente);
          if (s.dicho.juntos) tanda.juntos = true;
        }
        if (/\.zip$/i.test(nombre)) { s.clase = 'exito'; s.texto = 'ZIP enviado: sus documentos aparecerán en Últimos documentos en un par de minutos.'; pintarSubidas(); continue; }
        s.texto = 'Subido. Esperando a que el servicio lo recoja…'; pintarSubidas();
        seguirSubida(s);
      } catch (e) {
        // (26-nov-2026) El servidor admite como mucho 500 archivos esperando a que el ordenador los recoja; al pasarse contesta con su
        // frase de «política de filas», que no dice nada a una persona
        s.clase = 'fallo'; s.texto = 'No se ha subido: ' + (/row-level security/i.test(String(e && e.message || ''))
          ? 'hay demasiados archivos esperando a que el ordenador los recoja (o tu usuario no puede subir). Espera unos minutos y vuelve a intentarlo.' : mensajeError(e));
        pintarSubidas();
      }
    }
    if (tanda.archivos.length) { ULTIMA_TANDA = tanda; pintarResumenSubida(); }
}
// Subir desde cualquier sección: botón "Subir" del menú y arrastrar archivos encima de la página
function prepararSubidaGlobal() {
  // Campo escondido: no se llega a él con el tabulador (era una parada invisible, también sin sesión o con rol Lector)
  var entrada = h('input', { type: 'file', multiple: 'multiple', class: 'oculto', id: 'subidaGlobal', accept: TIPOS_SUBIDA, tabindex: '-1', 'aria-hidden': 'true' });
  document.body.appendChild(entrada);
  entrada.addEventListener('change', function () { if (entrada.files.length) { var fs = Array.from(entrada.files); entrada.value = ''; if (puedeSubir()) verSubidas(fs); } });
  var capa = h('div', { class: 'capa-soltar', hidden: 'hidden' }, [h('div', {}, [iconoPanel('subir'), h('b', {}, 'Suelta aquí los documentos'),
    h('span', {}, 'Facturas, albaranes, tickets o tablas de precios: se separan solos')])]);
  document.body.appendChild(capa);
  var contador = 0;
  function conArchivos(e) { return puedeSubir() && e.dataTransfer && Array.from(e.dataTransfer.types || []).indexOf('Files') >= 0; }
  document.addEventListener('dragenter', function (e) { if (!conArchivos(e)) return; e.preventDefault(); contador++; capa.hidden = false; });
  document.addEventListener('dragover', function (e) { if (!conArchivos(e)) return; e.preventDefault(); });
  document.addEventListener('dragleave', function (e) { if (!conArchivos(e)) return; contador = Math.max(0, contador - 1); if (!contador) capa.hidden = true; });
  document.addEventListener('drop', function (e) {
    if (!conArchivos(e)) return; e.preventDefault(); contador = 0; capa.hidden = true;
    if (e.dataTransfer.files.length) verSubidas(Array.from(e.dataTransfer.files));
  });
}
// Sube y lleva a una pantalla donde se ve cómo va cada documento (Inicio o Tickets)
function verSubidas(ficheros) {
  subirArchivos(ficheros);
  if (S.vista !== 'inicio' && S.vista !== 'tickets') irA('inicio');
  else setTimeout(pintarSubidas, 0);
  // Se lleva la pantalla hasta la lista de subidas (en el móvil quedaba fuera de la vista y parecía que no subía nada)
  var intentos = 0;
  (function mostrarLista() {
    var lista = document.getElementById('listaSubidas');
    if (lista && lista.firstChild) { if (lista.scrollIntoView) lista.scrollIntoView({ block: 'center' }); return; }
    if (++intentos < 30) setTimeout(mostrarLista, 100);
  })();
}

function tarjetaSubir() {
  var archivo = h('input', { type: 'file', multiple: 'multiple', class: 'oculto', id: 'archivoSubir', accept: TIPOS_SUBIDA });
  var camara = h('input', { type: 'file', accept: 'image/*', capture: 'environment', class: 'oculto', id: 'camaraSubir' });
  var estado = h('span', { class: 'mensaje-ficha', role: 'status' });
  var lista = h('ul', { class: 'lista-subidas', id: 'listaSubidas', hidden: 'hidden' });      // (23-nov-2026, accesibilidad) sin aria-live: ver pintarSubidas
  var botones = h('div', { class: 'tickets-subir' }, [
    h('label', { class: 'boton-grande principal', for: 'camaraSubir' }, [iconoPanel('camara'), h('b', {}, 'Hacer foto')]),
    h('label', { class: 'boton-grande', for: 'archivoSubir' }, [iconoPanel('subir'), h('b', {}, 'Elegir archivos')])]);
  [archivo, camara].forEach(function (inp) { inp.addEventListener('change', function () { if (inp.files.length) { var fs = Array.from(inp.files); inp.value = ''; subirArchivos(fs); } }); });
  var procesar = h('button', { type: 'button', class: 'boton', onclick: function () {
    rpc('panel_procesar_ahora').then(function (r) { estado.className = 'mensaje-ficha exito'; estado.textContent = r && r.repetida ? 'Ya había una orden pendiente; el servicio la atenderá.' : 'Orden enviada: el servicio revisará el correo ahora.'; })
      .catch(function (e) { estado.className = 'mensaje-ficha fallo'; estado.textContent = mensajeError(e); });
  } }, 'Revisar el correo ahora');
  var tarjeta = h('section', { class: 'banda-subir', 'aria-labelledby': 'tituloSubir' }, [
    h('div', { class: 'fila-subir' }, [h('div', {}, [h('h2', { id: 'tituloSubir' }, 'Subir documentos'),
      h('p', { class: 'sub' }, 'Facturas, albaranes, tickets o tablas de precios. Arrástralos a la página o elige cómo; cada uno va solo a su sección.')]), botones]),
    cajaOpcionesSubida(), archivo, camara, lista,
    h('div', { class: 'resumen-subida', id: 'resumenSubida', role: 'group', 'aria-label': 'Lo dicho en la última subida', hidden: 'hidden' }),
    h('div', { class: 'pie-subir' }, [h('span', {}, 'PDF, fotos, Word, Excel, XML o ZIP, hasta 15 MB. Fotos de frente, con luz y el papel entero.'), procesar, estado])]);
  setTimeout(pintarSubidas, 0);
  setTimeout(pintarResumenSubida, 0);
  return tarjeta;
}

// ---------------------------------------------------------------------
// FACTURAS y ALBARANES: una sola barra con todo a la vista
// ---------------------------------------------------------------------
function barraFiltros(v, d, opcionesEstado) {
  // (23-nov-2026, accesibilidad) data-foco: cada control de la barra tiene una clave para devolverle el foco al repintar (ver pintar)
  var empresas = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Empresa' }, [null].concat(S.vista === 'facturas' ? EMPRESAS : empresasPropias()).map(function (e) {
    var activo = e === null ? S.todasEmpresas : !S.todasEmpresas && S.empresa === e;
    return h('button', { type: 'button', class: activo ? 'activo' : '', 'aria-pressed': activo ? 'true' : 'false', 'data-foco': 'seg-empresa-' + (e || 'todas'), onclick: function () {
      if (activo) return;
      clearTimeout(temporizadorBusqueda); S.todasEmpresas = e === null; if (e !== null) S.empresa = e; S.pagina = 1; cargar(true);
    } }, e || 'Todas');
  }));
  var buscar = h('input', { id: 'busquedaTabla', type: 'search', maxlength: '100', 'aria-label': 'Buscar', 'aria-describedby': 'comoSeBusca', 'data-foco': 'buscar',
    placeholder: S.vista === 'albaranes' ? 'Número, referencia del viaje, cliente, fecha (15/11), importe (150,50)…' : 'Número, nombre, NIF, fecha (15/11), importe (150,50)…' });
  buscar.value = S.buscar;
  buscar.addEventListener('input', function () { S.buscar = buscar.value; S.pagina = 1; ++secuenciaCarga; clearTimeout(temporizadorBusqueda); temporizadorBusqueda = setTimeout(function () { cargar(true, true); }, 350); });
  var estado = h('select', { 'aria-label': 'Estado', 'data-foco': 'sel-estado' }, opcionesEstado.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  estado.value = S.filtro;
  estado.addEventListener('change', function () { clearTimeout(temporizadorBusqueda); S.filtro = estado.value; S.pagina = 1; cargar(true, true); });
  var periodo = h('select', { 'aria-label': 'Fecha', 'data-foco': 'sel-fecha' }, PERIODOS.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  periodo.value = S.periodo;
  periodo.addEventListener('change', function () { clearTimeout(temporizadorBusqueda); S.periodo = periodo.value; S.pagina = 1; cargar(true, true); });
  // (30-nov-2026, petición de la persona) Albaranes: filtro por el cliente que encarga el porte. La lista de clientes es la
  // misma que se ofrece al subir (los de la configuración y los ya usados); llega enseguida y se añade al desplegable.
  var cliente = null;
  if (S.vista === 'albaranes') {
    var selCliente = h('select', { 'aria-label': 'Cliente que encarga el porte', 'data-foco': 'sel-cliente' },
      [h('option', { value: '' }, 'Todos'), h('option', { value: SIN_CLIENTE }, 'Sin cliente')]);
    var ponerClientes = function (lista) {
      lista.forEach(function (c) { if (![].some.call(selCliente.options, function (o) { return o.value === c; })) selCliente.insertBefore(h('option', { value: c }, c), selCliente.lastChild); });
      selCliente.value = S.cliente || '';
    };
    ponerClientes(S.cliente && S.cliente !== SIN_CLIENTE ? [S.cliente] : []);
    pedirClientesSubida().then(ponerClientes);
    selCliente.addEventListener('change', function () { clearTimeout(temporizadorBusqueda); S.cliente = selCliente.value; S.pagina = 1; cargar(true, true); });
    cliente = h('label', { class: 'campo-corto' }, ['Cliente', selCliente]);
  }
  var limpiar = h('button', { type: 'button', class: 'boton enlace suelto', hidden: !(S.buscar || S.periodo || S.cliente || S.filtro !== 'Activos') ? 'hidden' : null, onclick: function () {
    S.buscar = ''; S.periodo = ''; S.cliente = ''; S.filtro = 'Activos'; S.pagina = 1; S.focoPendiente = 'buscar'; cargar(true);    // (23-nov-2026, accesibilidad) el botón desaparece: el foco va a la búsqueda
  } }, 'Quitar filtros');
  var tablaVista = S.vista, cuentas = d.cuentas || {};
  var sentidos = h('div', { class: 'segmentos sentidos', role: 'group', 'aria-label': 'Emitidas o recibidas' }, SENTIDOS.map(function (o) {
    var activo = (S.sentido || '') === o[0];
    return h('button', { type: 'button', class: activo ? 'activo' : '', 'aria-pressed': activo ? 'true' : 'false', 'data-foco': 'seg-sentido-' + (o[0] || 'todas'), onclick: function () {
      if (activo) return;
      clearTimeout(temporizadorBusqueda); S.sentido = o[0]; S.pagina = 1; cargar(true, true);
    } }, nombreSentido(tablaVista, o[0]) + (cuentas[o[0]] === undefined ? '' : ' (' + cuentas[o[0]] + ')'));
  }));
  v.appendChild(h('div', { class: 'herramientas' }, [
    h('div', { class: 'fila-herramientas' }, [sentidos, h('span', { class: 'sub consejos' },
      (MINIATURAS ? 'Deja el ratón sobre una miniatura para verla en grande · barra espaciadora: vista rápida · ' : '') + 'Ctrl+K: buscar en todo')]),
    h('div', { class: 'fila-herramientas' }, [empresas, controlesVista(), botonExcelLista(d)]),
    h('div', { class: 'fila-herramientas' }, [buscar, h('label', { class: 'campo-corto' }, ['Estado', estado]), h('label', { class: 'campo-corto' }, ['Fecha', periodo]), cliente, limpiar,
      h('span', { class: 'contador', id: 'contador' })])]));
  // (9-dic-2026) Lo que se ha entendido de la búsqueda («Busca: el 15/11/2026 y «vertex»»): así se sabe por qué sale lo que sale
  v.appendChild(h('p', { class: 'sub como-se-busca', id: 'comoSeBusca', hidden: limpiarBusqueda(S.buscar || '') ? null : 'hidden' }, explicarBusqueda(S.buscar || '')));
  var sinTipo = (cuentas[''] || 0) - (cuentas.recibidos || 0) - (cuentas.emitidos || 0);
  if (sinTipo > 0) v.appendChild(h('p', { class: 'sub' }, sinTipo + (tablaVista === 'facturas' ? ' factura(s)' : ' albarán(es)') +
    (tablaVista === 'facturas' ? ' sin indicar si son emitidas o recibidas' : ' sin indicar si son emitidos o recibidos') + ': solo salen en "' + nombreSentido(tablaVista, '') + '".'));
  v.appendChild(h('div', { id: 'cuerpo' }));
}
function paginacion(c, d) {
  if (d.total <= d.tamano) return;
  // (23-nov-2026, accesibilidad) data-foco: tras cambiar de página el foco sigue en la flecha (o en la otra, si esta se desactiva)
  // (25-nov-2026) En el ordenador «Anterior» y «Siguiente» salen también encima de la tabla, sin tener que bajar
  function barra(donde) {
    var anterior = h('button', { class: 'boton', 'data-foco': 'pag-ant' + donde, onclick: function () { S.pagina = d.pagina - 1; cargar(true, true); window.scrollTo(0, 0); } }, '← Anterior');
    var siguiente = h('button', { class: 'boton', 'data-foco': 'pag-sig' + donde, onclick: function () { S.pagina = d.pagina + 1; cargar(true, true); window.scrollTo(0, 0); } }, 'Siguiente →');
    anterior.disabled = d.pagina <= 1; siguiente.disabled = d.pagina * d.tamano >= d.total;
    return h('div', { class: 'paginacion' + (donde ? ' paginacion-arriba' : ''), role: 'group', 'aria-label': donde ? 'Páginas (arriba)' : 'Páginas' }, [anterior,
      h('span', { 'data-foco': 'pag-texto' + donde, tabindex: '-1' }, 'Página ' + d.pagina + ' de ' + Math.ceil(d.total / d.tamano)), siguiente]);
  }
  c.insertBefore(barra('-arriba'), c.firstChild); c.appendChild(barra(''));
}
function contadorTabla(d, tipo) { return !d.total ? '0 ' + tipo : d.total <= d.tamano ? d.total + ' ' + tipo : ((d.pagina - 1) * d.tamano + 1) + '–' + Math.min(d.pagina * d.tamano, d.total) + ' de ' + d.total + ' ' + tipo; }
// ---------------------------------------------------------------------
// TODO POR DÍAS (27-nov-2026, petición de la persona): todos los documentos que han entrado, sin separarlos por tipo,
// divididos solo por días. Se puede mirar por el día en que se SUBIERON o por la FECHA QUE PONE el documento.
// ---------------------------------------------------------------------
var MAXIMO_TODO = 400;                      // documentos de cada tipo como mucho (si hay más, se avisa y se acorta el periodo)
var DIAS_TODO = [[7, 'Últimos 7 días'], [30, 'Últimos 30 días'], [90, 'Últimos 90 días']];
function cargarTodo(s) {
  var porDocumento = s.todoPor === 'documento', dias = Number(s.todoDias) || 7;
  var desde = new Date(); desde.setHours(0, 0, 0, 0); desde.setDate(desde.getDate() - (dias - 1));
  var iso = fechaLocalIso(desde);
  function rango(q, columnaFecha) {
    return porDocumento ? q.gte(columnaFecha, iso).order(columnaFecha, { ascending: false }).limit(MAXIMO_TODO)
      : q.gte('creado_en', inicioDiaLocal(iso)).order('creado_en', { ascending: false }).limit(MAXIMO_TODO);
  }
  return Promise.all([
    consulta(rango(sb.from('facturas').select('id_doc,empresa,tipo_factura,num_factura,fecha,nombre,total,estado,creado_en,matricula'), 'fecha')),
    consulta(rango(sb.from('albaranes').select(COLUMNAS_NOMBRE_ALBARAN + ',empresa,va_con,creado_en,referencia_facturacion,matricula'), 'fecha')),
    consulta(rango(sb.from('tickets').select('*'), 'fecha')),
    consulta(rango(sb.from('revision').select('*'), 'fecha_alta'))
  ]).then(function (rs) {
    var hojas = ['facturas', 'albaranes', 'tickets', 'revision'], filas = [], recortado = false;
    rs.forEach(function (r, i) {
      var lista = r.data || []; if (lista.length >= MAXIMO_TODO) recortado = true;
      lista.forEach(function (f) {
        var documento = texto(hojas[i] === 'revision' ? f.fecha_alta : f.fecha).slice(0, 10), subido = texto(f.creado_en);
        var diaSubida = /^\d{4}-\d{2}-\d{2}/.test(subido) ? fechaLocalIso(new Date(subido)) : '';
        filas.push({ hoja: hojas[i], f: f, documento: documento, subido: subido, dia: porDocumento ? documento : diaSubida });
      });
    });
    // Lo más nuevo arriba: por el día y, dentro del día, por la hora en que se subió
    filas.sort(function (a, b) { return a.dia === b.dia ? (a.subido < b.subido ? 1 : a.subido > b.subido ? -1 : 0) : (a.dia < b.dia ? 1 : -1); });
    return { filas: filas, por: porDocumento ? 'documento' : 'subida', dias: dias, recortado: recortado };
  });
}
function vTodo(v, d) {
  var porDocumento = d.por === 'documento';
  function boton(valor, textoBoton) {
    return h('button', { type: 'button', class: 'boton' + (d.por === valor ? ' principal' : ''), 'aria-pressed': String(d.por === valor), 'data-foco': 'todo-' + valor,
      onclick: function () { if (S.todoPor === valor) return; S.todoPor = valor; S.focoPendiente = 'todo-' + valor; cargar(true); } }, textoBoton);
  }
  var periodo = h('select', { 'aria-label': 'Cuántos días', 'data-foco': 'todo-dias' }, DIAS_TODO.map(function (o) { return h('option', { value: String(o[0]) }, o[1]); }));
  periodo.value = String(d.dias);
  periodo.addEventListener('change', function () { S.todoDias = Number(periodo.value) || 7; S.focoPendiente = 'todo-dias'; cargar(true); });
  var dias = new Set(d.filas.map(function (x) { return x.dia; })).size;
  v.appendChild(h('div', { class: 'tarjeta herramientas' }, [h('div', { class: 'fila-herramientas' }, [
    h('div', { class: 'grupo-botones', role: 'group', 'aria-label': 'Ordenar por' }, [boton('subida', 'Por el día en que se subió'), boton('documento', 'Por la fecha que pone el documento')]),
    h('label', { class: 'campo-corto' }, ['Periodo', periodo]),
    h('span', { class: 'contador', id: 'contador', role: 'status' }, d.filas.length + (d.filas.length === 1 ? ' documento' : ' documentos') + (dias ? ' en ' + dias + (dias === 1 ? ' día' : ' días') : ''))]),
    h('div', { class: 'fila-herramientas' }, [controlesVista()])]));
  if (d.recortado) v.appendChild(h('p', { class: 'sub', role: 'note' }, 'Hay más documentos de los que caben aquí: elige un periodo más corto para verlos todos.'));
  if (porDocumento) v.appendChild(h('p', { class: 'sub', role: 'note' }, 'Los documentos sin fecha no salen aquí: míralos «por el día en que se subió».'));
  var titulos = { facturas: 'Factura', albaranes: 'Albarán', tickets: 'Ticket', revision: 'Por clasificar' };
  var caja = h('div', { class: 'tabla' }); v.appendChild(caja);
  var cuadricula = enMiniaturas();
  tabla(caja, [{ t: tituloPrimeraColumna('Documento'), largo: 1 }, 'Tipo', 'Fecha del documento', 'Subido', 'Estado'], d.filas.map(function (x) {
    var f = x.f, tipo = x.hoja === 'albaranes' ? (esOrdenDeCarga(f) ? 'Orden de carga' : f.estado === 'Anexo' ? 'Albarán (en un pack)' : 'Albarán') : titulos[x.hoja];
    return { clave: x.hoja + '|' + f.id_doc, mini: { hoja: x.hoja, id: f.id_doc, huella: f.hash_sha256 }, dia: x.dia, porRevisar: porMirar(f),
      tituloFicha: tipo.toLowerCase(), abrir: function () { abrirDesdeHistorial({ hoja: x.hoja, id_doc: f.id_doc, empresa: f.empresa }); },
      celdas: [celdaComo(x.hoja, f, f.id_doc, etiquetaDocumento(x.hoja, f, f.id_doc, true), cuadricula), tipo, fecha(x.documento) || '—', x.subido ? fechaHora(x.subido) : '—',
        pillEstado(f.estado || (x.hoja === 'revision' ? 'Por clasificar' : ''))] };
  }), 'documento', 'Todos los documentos por días', { cuadricula: cuadricula });
}
function vFacturas(v, d) {
  barraFiltros(v, d, [['Activos', 'Todas las válidas'], ['Revisar', 'A revisar'], ['Procesado', 'Procesadas'], ['Descartado', 'Descartadas'], ['Duplicado', 'Duplicadas'], ['', 'Todo el historial']]);
  document.getElementById('contador').textContent = contadorTabla(d, S.sentido ? 'facturas ' + nombreSentido('facturas', S.sentido).toLowerCase() : 'facturas');
  var c = document.getElementById('cuerpo'), conTipo = !S.sentido;
  var quien = S.sentido === 'emitidos' ? 'Cliente' : S.sentido === 'recibidos' ? 'Proveedor' : 'Cliente / proveedor';
  var cuadricula = enMiniaturas();
  tabla(c, [tituloPrimeraColumna('Nº factura'), 'Fecha', { t: quien, largo: 1 }, 'Empresa'].concat(conTipo ? ['Tipo'] : [], [{ t: 'Total', num: 1 }, 'Vence', 'Estado']), d.filas.map(function (f) {
    return { clave: f.empresa + '|' + f.id_doc, mini: { hoja: 'facturas', id: f.id_doc }, porRevisar: porMirar(f), dia: texto(f.fecha).slice(0, 10), abrir: function () { ficha('Factura', f, { empresa: f.empresa, hoja: 'facturas' }); },
      celdas: [celdaComo('facturas', f, f.id_doc, numeroOSinNumero(f.num_factura, f.id_doc), cuadricula), fecha(f.fecha), f.nombre, f.empresa].concat(conTipo ? [f.tipo_factura || 'Sin indicar'] : [],
        [{ t: euros(f.total), num: 1 }, vence(f.fecha_vencimiento), pillEstado(f.estado)]) };
  }), 'Factura', null, { cuadricula: cuadricula });
  paginacion(c, d);
}
// Número del albarán y, si es el principal de un pack, cuántos papeles lleva dentro ("+ 3 papeles")
// Sin número ya no se enseña el ID a secas: "sin número" y el ID en pequeño
function numeroOSinNumero(numero, id) {
  return numero ? numero : h('span', { class: 'nombre-doc' }, ['sin número', h('small', { class: 'id-doc' }, id)]);
}
// desplegable (30-nov-2026, petición de la persona): en la lista de albaranes la etiqueta «+ 2 papeles» se puede pulsar y
// enseña debajo de la fila los papeles del viaje, uno a uno (desplegarPack). En las demás listas es solo una etiqueta.
function numeroConPack(f, anexos, desplegable, etiqueta) {
  var numero = etiqueta || numeroOSinNumero(f.num_albaran, f.id_doc);      // etiqueta (9-dic-2026): el dato elegido en «Nombre»
  if (esOrdenDeCarga(f)) return h('span', { class: 'numero-pack' }, [numero, ' ', h('span', { class: 'pill', title: 'No es un albarán: no espera factura' }, 'Orden de carga')]);
  if (!anexos || !anexos.length) return numero;
  var cuantos = anexos.length + (anexos.length === 1 ? ' papel' : ' papeles');
  var pill = h('span', { class: 'pill marca' + (desplegable ? ' desplegar-pack' : ''), title: (desplegable ? 'Pulsa para ver aquí debajo los papeles de este viaje. ' : '') +
    'Papeles que van con este albarán: ' + anexos.map(function (a) { return a.num_albaran || a.id_doc; }).join(', ') }, '+ ' + cuantos);
  if (desplegable) {
    pill._pack = { f: f, anexos: anexos, cuantos: cuantos };
    pill.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); desplegarPack(pill); });   // no abre la ficha
  }
  return h('span', { class: 'numero-pack' }, [numero, ' ', pill]);
}
// ---------------------------------------------------------------------
// PACK DESPLEGABLE Y ARRASTRAR A UN PACK (30-nov-2026, petición de la persona: «tenerlos juntos pero como una pestaña que si
// le das ves los papeles separados», «poder arrastrarlo dentro de packs»)
//   - La fila del viaje se despliega (pulsando «+ 2 papeles», o con la flecha → del teclado en esa fila; ← la recoge) y
//     enseña el albarán que se factura y cada papel que va con él. Es una fila AÑADIDA al pulsar, sin la clase «abrible»:
//     las flechas ‹ › de las fichas y los recuentos no la cuentan. Lo desplegado se recuerda al repintarse la lista.
//   - Arrastrar: cada fila lleva un agarre (⠿) delante; se suelta sobre otro albarán y, tras confirmarlo, va con él.
//     Usa la misma función del servidor que el botón de la ficha (panel_juntar_albaran), que comprueba el rol y lo apunta
//     en el historial. Con el teclado se hace desde la ficha, como siempre. Al servidor solo va el ID, nunca el nombre.
// ---------------------------------------------------------------------
var PACKS_ABIERTOS = {};                    // empresa|id del principal -> true (para volver a abrirlos al repintar)
var ARRASTRADO = null;                      // la fila (el albarán) que se está arrastrando
function desplegarPack(pill, abrir) {
  var tr = pill.closest('tr'), p = pill._pack; if (!tr || !p) return;
  var clave = p.f.empresa + '|' + p.f.id_doc, boton = tr.querySelector('.abrir-fila');
  var abierta = tr.nextElementSibling && tr.nextElementSibling.classList.contains('papeles-pack') ? tr.nextElementSibling : null;
  if (abrir === undefined) abrir = !abierta;
  if (boton) boton.setAttribute('aria-expanded', abrir ? 'true' : 'false');
  pill.textContent = (abrir ? '− ' : '+ ') + p.cuantos;
  if (!abrir) { if (abierta) abierta.remove(); delete PACKS_ABIERTOS[clave]; return; }
  PACKS_ABIERTOS[clave] = true;
  if (abierta) return;
  function linea(a, que) {
    var cosas = [h('span', { class: 'sub' }, que), enlaceDocumento(a.id_doc, 'albaranes', a)];
    if (porMirar(a)) cosas.push(h('span', { class: 'pill aviso' }, 'Por revisar'));
    if (a !== p.f && puedeSubir()) cosas.push(h('button', { type: 'button', class: 'boton enlace', title: 'Vuelve a ser un albarán aparte', onclick: function (e) {
      e.stopPropagation();
      moverEnPack(p.f.empresa, a.id_doc, '', p.f.id_doc);
    } }, 'Sacar del pack'));
    return h('li', {}, cosas);
  }
  var lista = h('ul', { class: 'lista-pack papeles-del-pack', 'aria-label': 'Papeles de este viaje' },
    [linea(p.f, 'El que se factura:')].concat(p.anexos.map(function (a) { return linea(a, 'Va con él:'); })));
  var fila = h('tr', { class: 'papeles-pack', role: 'row' }, h('td', { colspan: String(tr.cells.length), role: 'cell' },
    [lista, referenciaDelPack(p.f.empresa, [p.f].concat(p.anexos)), botonPdfDelViaje(p.f.empresa, [p.f].concat(p.anexos))]));
  tr.parentNode.insertBefore(fila, tr.nextSibling); ponerMiniaturas(fila);
}
// ---------------------------------------------------------------------
// LA REFERENCIA DEL VIAJE ENTERO (30-nov-2026, petición de la persona: ponerla desde la lista «y que se pueda cambiar también»)
// En el pack desplegado se pone, se cambia o se quita la referencia de facturación de TODOS sus papeles de una vez, sin abrir
// fichas. No hay función nueva en el servidor: cada papel se guarda con panel_guardar_ficha, la misma de su ficha, que
// comprueba el rol (Revisor o más), que nadie lo haya cambiado mientras tanto, y lo apunta papel a papel en el historial.
// El aviso lleva «Deshacer», que devuelve a cada papel la referencia que tenía.
// ---------------------------------------------------------------------
var REFERENCIA_ESCRITA = /^[A-Za-z0-9][A-Za-z0-9 ._\/-]{0,23}$/;      // 24 letras o cifras como mucho (lo que cabe en el PDF del viaje)
function referenciaDe(a) { return texto(a.referencia_facturacion).replace(/\s+/g, ' ').trim(); }
// Guarda en cada papel la referencia que le toca (valores[i]; '' = quitarla). Devuelve en cuántos ha cambiado.
async function guardarReferencias(empresa, papeles, valores) {
  var cambiados = 0;
  for (var i = 0; i < papeles.length; i++) {
    var a = papeles[i];
    if (referenciaDe(a) === valores[i]) continue;
    try {
      var r = await rpc('panel_guardar_ficha', { p_empresa: empresa, p_hoja: 'albaranes', p_id: a.id_doc, p_cambios: { referencia_facturacion: valores[i] },
        p_esperados: { referencia_facturacion: a.referencia_facturacion === undefined ? null : a.referencia_facturacion }, p_revisar: false });
      if (!r || r.ok !== true) throw new Error('no se ha podido confirmar el guardado');
    } catch (e) {
      throw new Error((cambiados ? 'La referencia se ha guardado en ' + cambiados + ' de ' + papeles.length + ' papeles. ' : '') +
        'El albarán ' + a.id_doc + ' no se ha guardado: ' + mensajeError(e));
    }
    a.referencia_facturacion = valores[i] || null; cambiados++;
  }
  return cambiados;
}
function cambiarReferenciaDelViaje(empresa, papeles, valores, esDeshacer) {
  var antes = papeles.map(referenciaDe), nueva = valores[0];
  return guardarReferencias(empresa, papeles, valores).then(function (n) {
    var cuantos = n === 1 ? '1 papel' : n + ' papeles';
    var dicho = esDeshacer ? 'Deshecho: cada papel del viaje vuelve a tener la referencia que tenía'
      : !n ? 'La referencia ya era esa: no se ha cambiado nada'
      : nueva ? 'Referencia ' + nueva + ' puesta en ' + cuantos + ' del viaje' : 'Referencia quitada de ' + cuantos + ' del viaje';
    avisoBreve(dicho, null, esDeshacer || !n ? null : { texto: 'Deshacer', hacer: function () { cambiarReferenciaDelViaje(empresa, papeles, antes, true).catch(function () {}); } });
    cargar(false, true, true);
  }, function (err) { avisoBreve(mensajeError(err), 'aviso'); cargar(false, true, true); throw err; });
}
// La línea «Referencia de facturación del viaje: 722457  Cambiar» del pack desplegado (o «Poner la referencia» si no tiene)
function referenciaDelPack(empresa, papeles) {
  var actual = referenciaDelViaje(papeles), otras = papeles.map(referenciaDe).filter(function (r) { return r && r !== actual; });
  var caja = h('p', { class: 'referencia-del-viaje' }), abrir = null;
  function ver(conFoco) {
    caja.textContent = '';
    caja.appendChild(h('span', { class: 'sub' }, actual ? 'Referencia de facturación del viaje:' : 'Este viaje no tiene referencia de facturación.'));
    if (actual) caja.appendChild(h('b', { class: 'referencia-valor' }, actual));
    if (otras.length) caja.appendChild(h('span', { class: 'pill aviso', title: 'Si la cambias aquí, se pone la misma en todos los papeles del viaje' }, 'No todos los papeles llevan la misma'));
    abrir = null;
    if (puedeSubir()) {
      abrir = h('button', { type: 'button', class: 'boton enlace cambiar-referencia', title: 'Se guarda en todos los papeles de este viaje a la vez',
        onclick: function (e) { e.stopPropagation(); editar(); } }, actual ? 'Cambiar' : 'Poner la referencia');
      caja.appendChild(abrir); if (conFoco) abrir.focus();
    }
  }
  function editar() {
    var id = 'refViaje-' + papeles[0].id_doc, estado = h('span', { class: 'sub', role: 'status', id: id + '-estado' });
    var entrada = h('input', { type: 'text', id: id, maxlength: '24', size: '14', autocomplete: 'off', 'aria-describedby': id + '-estado' }); entrada.value = actual;
    var guardar = h('button', { type: 'button', class: 'boton principal', onclick: function (e) { e.stopPropagation(); hacer(); } }, 'Guardar');
    var cancelar = h('button', { type: 'button', class: 'boton', onclick: function (e) { e.stopPropagation(); ver(true); } }, 'Cancelar');
    function hacer() {
      var nueva = entrada.value.replace(/\s+/g, ' ').trim();
      if (nueva && !REFERENCIA_ESCRITA.test(nueva)) {
        estado.textContent = 'La referencia son letras o cifras, 24 como mucho (por ejemplo 722457).'; entrada.setAttribute('aria-invalid', 'true'); entrada.focus(); return;
      }
      if (nueva === actual && !otras.length) { ver(true); return; }
      guardar.disabled = cancelar.disabled = entrada.disabled = true; estado.textContent = 'Guardando…';
      cambiarReferenciaDelViaje(empresa, papeles, papeles.map(function () { return nueva; })).catch(function () { /* el aviso ya lo dice y la lista se repinta */ });
    }
    entrada.addEventListener('click', function (e) { e.stopPropagation(); });
    entrada.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); hacer(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); ver(true); }
    });
    caja.textContent = '';
    [h('label', { class: 'sub', for: id }, 'Referencia de facturación del viaje:'), entrada, guardar, cancelar, estado].forEach(function (x) { caja.appendChild(x); });
    entrada.focus(); entrada.select();
  }
  ver(false);
  return caja;
}
// Mete un albarán en un pack (principal = el ID del que se factura) o lo saca (principal = ''). Sin pregunta previa: el aviso
// lleva «Deshacer», que lo devuelve a donde estaba (antes = el principal que tenía, o '' si iba suelto). Las dos cosas usan las
// funciones del servidor de siempre (panel_juntar_albaran / panel_soltar_albaran), que comprueban el rol y lo apuntan todo.
function moverEnPack(empresa, id, principal, antes, esDeshacer) {
  var hecho = principal ? rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: id, p_principal: principal }) : rpc('panel_soltar_albaran', { p_empresa: empresa, p_id: id });
  return hecho.then(function () {
    if (principal) PACKS_ABIERTOS[empresa + '|' + principal] = true;
    var dicho = (esDeshacer ? 'Deshecho: ' : '') + 'Albarán ' + id + (principal ? ' va ahora con ' + principal : ' suelto del pack');
    avisoBreve(dicho, null, esDeshacer ? null : { texto: 'Deshacer', hacer: function () { moverEnPack(empresa, id, antes, principal, true); } });
    cargar(false, true, true);
  }).catch(function (err) { avisoBreve(mensajeError(err), 'aviso'); });
}
// Tras pintar la lista de albaranes: vuelve a abrir lo que estaba desplegado, teclas → ← y agarres para arrastrar
function prepararPacksDeLaLista(contenedor, filas) {
  var porClave = {}; filas.forEach(function (f) { porClave['albaranes|' + f.id_doc] = f; });
  [].forEach.call(contenedor.querySelectorAll('.desplegar-pack'), function (pill) {
    var tr = pill.closest('tr'), boton = tr && tr.querySelector('.abrir-fila');
    if (boton) {
      boton.setAttribute('aria-expanded', 'false');
      boton.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); desplegarPack(pill, true); }
        else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); desplegarPack(pill, false); }
      });
    }
    if (PACKS_ABIERTOS[pill._pack.f.empresa + '|' + pill._pack.f.id_doc]) desplegarPack(pill, true);
  });
  if (!puedeSubir()) return;                                     // un Lector no junta nada: sin agarres
  [].forEach.call(contenedor.querySelectorAll('tr.abrible'), function (tr) {
    var f = porClave[tr._claveDoc]; if (!f || !tr.cells[0] || !VIVO(f)) return;
    var agarre = h('span', { class: 'agarre', draggable: 'true', 'aria-hidden': 'true', title: 'Arrastra este albarán y suéltalo sobre otro para que vayan juntos (con el teclado: abre su ficha y usa «Pack»)' });   // (el dibujo lo pone la hoja de estilos)
    agarre.addEventListener('click', function (e) { e.stopPropagation(); });
    agarre.addEventListener('dragstart', function (e) {
      ARRASTRADO = f; tr.classList.add('arrastrando'); esconderMiniGrande();
      try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', f.id_doc); } catch (err) { /* navegadores antiguos */ }
    });
    agarre.addEventListener('dragend', function () {
      ARRASTRADO = null; [].forEach.call(document.querySelectorAll('tr.arrastrando, tr.soltar-aqui'), function (x) { x.classList.remove('arrastrando', 'soltar-aqui'); });
    });
    tr.cells[0].insertBefore(agarre, tr.cells[0].firstChild);
    function admite() { return ARRASTRADO && ARRASTRADO !== f && ARRASTRADO.empresa === f.empresa && !esOrdenDeCarga(f); }
    tr.addEventListener('dragover', function (e) { if (!admite()) return; e.preventDefault(); tr.classList.add('soltar-aqui'); });
    tr.addEventListener('dragleave', function (e) { if (!tr.contains(e.relatedTarget)) tr.classList.remove('soltar-aqui'); });
    tr.addEventListener('drop', function (e) {
      if (!admite()) return;
      e.preventDefault(); tr.classList.remove('soltar-aqui');
      var origen = ARRASTRADO, destino = f.estado === 'Anexo' && f.va_con ? f.va_con : f.id_doc;
      moverEnPack(f.empresa, origen.id_doc, destino, origen.estado === 'Anexo' ? origen.va_con || '' : '');
    });
  });
}
function vAlbaranes(v, d) {
  barraFiltros(v, d, [['Activos', 'Todos los válidos'], ['PENDIENTE DE FACTURA', 'Esperando factura'], ['Facturado', 'Facturados'], ['Anexo', 'Anexos de un pack'], ['Orden', 'Órdenes de carga'], ['Descartado', 'Descartados'], ['Duplicado', 'Duplicados'], ['', 'Todo el historial']]);
  document.getElementById('contador').textContent = contadorTabla(d, S.sentido ? 'albaranes ' + nombreSentido('albaranes', S.sentido).toLowerCase() : 'albaranes');
  var c = document.getElementById('cuerpo'), conTipo = !S.sentido;
  var quien = S.sentido === 'emitidos' ? 'Cliente' : S.sentido === 'recibidos' ? 'Proveedor' : 'Cliente / proveedor';
  // Un anexo dice con quién va por su número ("Va con nº 67890"), no por el ID del principal
  var vanCon = [];
  function pillVaCon(f) {
    if (!f.va_con || !/^Va con /.test(texto(f.estado_factura))) return pillEstado(f.estado_factura);
    var pill = pildoraEnlace('marca', f.estado_factura, 'Abrir el albarán con el que va', function () { abrirDocumento(f.va_con, 'albaranes', f.empresa); });
    vanCon.push([pill, f.va_con]);
    return pill;
  }
  // La factura vinculada: se abre al pulsar su número
  function pillFactura(f) {
    return h('span', {}, numerosCitados(f.factura_vinculada).map(function (numero) {
      return pildoraEnlace('ok', numero, 'Abrir la factura ' + numero, function () {
        facturaPorNumero(numero, f.nif, f.empresa).then(function (fac) {
          if (fac) abrirDocumento(fac.id_doc, 'facturas', fac.empresa); else avisoBreve('No se encuentra la factura ' + numero);
        }).catch(function (e) { avisoBreve(mensajeError(e)); });
      });
    }));
  }
  var cuadricula = enMiniaturas();
  tabla(c, [tituloPrimeraColumna('Nº albarán'), 'Fecha', { t: quien, largo: 1 }, 'Empresa'].concat(conTipo ? ['Tipo'] : [], ['Ruta', { t: 'Importe', num: 1 }, 'Factura']), d.filas.map(function (f) {
    return { clave: f.empresa + '|' + f.id_doc, mini: { hoja: 'albaranes', id: f.id_doc }, porRevisar: porMirar(f), dia: texto(f.fecha).slice(0, 10), abrir: function () { ficha('Albarán', f, { empresa: f.empresa, hoja: 'albaranes' }); },
      // (30-nov-2026) Primero quién encarga el porte (casilla Cliente) y, en pequeño, la empresa que figura en el papel
      celdas: [numeroConPack(f, (d.anexos || {})[f.empresa + '|' + f.id_doc], true, cuadricula || modoActual() !== 'nombre' ? celdaComo('albaranes', f, f.id_doc, null, cuadricula) : null), fecha(f.fecha),
        texto(f.cliente).trim() ? h('span', { title: 'Cliente que encarga el porte y, en pequeño, la empresa que figura en el papel' },
          [h('b', {}, texto(f.cliente).trim()), f.nombre ? h('span', { class: 'id-doc' }, texto(f.nombre)) : null]) : f.nombre, f.empresa].concat(conTipo ? [f.tipo_albaran || 'Sin indicar'] : [],
        [[f.origen, f.destino].filter(Boolean).join(' → '), { t: euros(f.importe), num: 1 },
        f.factura_vinculada ? pillFactura(f) : f.estado_factura === 'PENDIENTE DE FACTURA' ? pillEsperaFactura(f) : pillVaCon(f)]) };
  }), 'Albarán', null, { cuadricula: cuadricula });
  prepararPacksDeLaLista(c, d.filas);            // (30-nov-2026) packs desplegables y arrastrar un albarán a otro
  if (vanCon.length) buscarDocumentos(vanCon.map(function (x) { return x[1]; }), ['albaranes']).then(function (vistos) {
    vanCon.forEach(function (x) {
      var p = vistos[x[1]]; if (!p) return;
      x[0].textContent = 'Va con ' + (p.fila.num_albaran ? 'nº ' + p.fila.num_albaran : 'otro albarán');
      x[0].title = 'Abrir: ' + nombreDocumento('albaranes', p.fila) + ' (' + x[1] + ')';
    });
  });
  paginacion(c, d);
}

// ---------------------------------------------------------------------
// COMBUSTIBLE: precio del día frente a lo que cobra la gasolinera
// ---------------------------------------------------------------------
function cargarCombustible(s) {
  var rango = rangoPeriodo(s.periodoComb);
  function q() {
    var x = sb.from('repostajes').select('*').order('fecha', { ascending: false, nullsFirst: false }).order('id_doc').order('id');
    if (!s.todasEmpresas) x = x.eq('empresa', s.empresa);
    if (rango) x = x.gte('fecha', rango[0]).lt('fecha', rango[1]);
    return x;
  }
  // Precios: los del periodo y, de las tablas "hasta nuevo aviso", también las anteriores que siguen vigentes
  function qp() {
    var x = sb.from('precios_combustible').select('fecha,combustible,precio_litro,precio_con_iva,iva_incluido,proveedor,estacion,poblacion,provincia,empresa,hasta_nuevo_aviso')
      .order('fecha', { ascending: false }).order('estacion').order('id');
    return rango ? x.lt('fecha', rango[1]) : x;
  }
  function qt() {
    var x = sb.from('tickets').select('*').eq('categoria', 'Combustible').neq('estado', 'Descartado').order('fecha', { ascending: false, nullsFirst: true }).order('id_doc');
    return rango ? x.gte('fecha', rango[0]).lt('fecha', rango[1]) : x;
  }
  return Promise.all([consultaTodo(q), consultaTodo(qp), consultaTodo(qt)]).then(function (r) {
    var tks = (r[2].data || []).filter(function (t) { return s.todasEmpresas || !t.empresa || t.empresa === s.empresa; });   // el fondo común se ve siempre
    return { repostajes: r[0].data || [], precios: r[1].data || [], tickets: tks };
  });
}
function eurosLitro(v) { return v === null || v === undefined || v === '' ? '—' : Number(v).toLocaleString('es-ES', { minimumFractionDigits: 3, maximumFractionDigits: 4 }) + ' €/l'; }
function litros(v) { return v === null || v === undefined ? '—' : Number(v).toLocaleString('es-ES', { maximumFractionDigits: 2 }) + ' l'; }

function vCombustible(v, d) {
  var empresas = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Empresa' }, [null].concat(empresasPropias()).map(function (e) {
    var activo = e === null ? S.todasEmpresas : !S.todasEmpresas && S.empresa === e;
    return h('button', { type: 'button', class: activo ? 'activo' : '', 'aria-pressed': activo ? 'true' : 'false', 'data-foco': 'seg-empresa-' + (e || 'todas'), onclick: function () {
      if (activo) return; S.todasEmpresas = e === null; if (e !== null) S.empresa = e; cargar(true);
    } }, e || 'Todas');
  }));
  var periodo = h('select', { 'aria-label': 'Fecha', 'data-foco': 'sel-fecha' }, PERIODOS.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  periodo.value = S.periodoComb;
  periodo.addEventListener('change', function () { S.periodoComb = periodo.value; cargar(true); });
  var estadoX = h('span', { class: 'estado-excel', role: 'status' });
  var excel = h('button', { type: 'button', class: 'boton descarga', onclick: async function () {
    botonOcupado(excel, true); estadoX.textContent = 'Preparando…';
    try {
      var X = await prepararExcel(), libro = new X.Workbook(); libro.creator = 'MCD';
      var hr = libro.addWorksheet('Repostajes', { views: [{ state: 'frozen', ySplit: 1 }] });
      var colsR = [['fecha', 'Fecha', FECHA], ['empresa', 'Empresa'], ['gasolinera', 'Gasolinera'], ['estacion', 'Estación (factura)'], ['estacion_tabla', 'Estación (tabla)'],
        ['matricula', 'Matrícula'], ['combustible', 'Combustible'],
        ['litros', 'Litros'], ['precio_litro', 'Precio facturado (€/l)', 'l4'], ['precio_tabla', 'Precio tabla (€/l)', 'l4'], ['diferencia_litro', 'Diferencia (€/l)', 'l4'],
        ['sobrecoste', 'De más (€)', EUR], ['importe', 'Importe (€)', EUR], ['estado', 'Resultado'], ['nota', 'Nota'], ['id_doc', 'Factura (ID)'],
        ['comprobante', 'Albarán o ticket']];
      hr.columns = colsR.map(function (c) { return { header: c[1], key: c[0], width: /gasolinera|nota|estacion/.test(c[0]) ? 34 : 16,
        style: c[2] === EUR ? { numFmt: '#,##0.00 "€"' } : c[2] === 'l4' ? { numFmt: '0.0000' } : c[2] === FECHA ? { numFmt: 'dd/mm/yyyy' } : {} }; });
      d.repostajes.forEach(function (x) {
        var fila = {}; colsR.forEach(function (c) { var val = x[c[0]];
          if (c[2] === FECHA && val) val = new Date(String(val).slice(0, 10) + 'T00:00:00Z');
          else if ((c[2] === EUR || c[2] === 'l4' || c[0] === 'litros') && val !== null && val !== undefined) val = numeroExcel(val);
          val = textoSeguroExcel(val);
          fila[c[0]] = val === undefined ? null : val; });
        hr.addRow(fila);
      });
      hr.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hr.getRow(1).eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; });
      if (d.repostajes.length) hr.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: colsR.length } };
      var hp = libro.addWorksheet('Precios', { views: [{ state: 'frozen', ySplit: 1 }] });
      hp.columns = [{ header: 'Fecha (desde)', key: 'fecha', width: 13, style: { numFmt: 'dd/mm/yyyy' } }, { header: 'Vigencia', key: 'vig', width: 18 },
        { header: 'Estación', key: 'estacion', width: 34 }, { header: 'Población', key: 'poblacion', width: 22 }, { header: 'Provincia', key: 'provincia', width: 14 },
        { header: 'Combustible', key: 'combustible', width: 14 }, { header: 'Precio (€/l)', key: 'precio_litro', width: 13, style: { numFmt: '0.0000' } },
        { header: 'Precio con IVA (€/l)', key: 'precio_con_iva', width: 16, style: { numFmt: '0.0000' } }, { header: 'IVA incluido', key: 'iva', width: 12 },
        { header: 'Para', key: 'empresa', width: 12 }, { header: 'Proveedor', key: 'proveedor', width: 20 }];
      d.precios.forEach(function (p) { var fila = { fecha: new Date(String(p.fecha).slice(0, 10) + 'T00:00:00Z'), vig: p.hasta_nuevo_aviso ? 'Hasta nuevo aviso' : 'Solo ese día',
        estacion: p.estacion || 'General', poblacion: p.poblacion || '', provincia: p.provincia || '', combustible: p.combustible, precio_litro: numeroExcel(p.precio_litro),
        precio_con_iva: p.precio_con_iva === null || p.precio_con_iva === undefined ? null : numeroExcel(p.precio_con_iva),
        iva: p.precio_con_iva ? 'No (sin IVA)' : p.iva_incluido === true ? 'Sí' : p.iva_incluido === false ? 'No' : 'No consta', empresa: p.empresa || 'Todas', proveedor: p.proveedor || '' };
        Object.keys(fila).forEach(function (k) { fila[k] = textoSeguroExcel(fila[k]); });
        hp.addRow(fila); });
      hp.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hp.getRow(1).eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; });
      await guardarLibro(libro, ['MCD', 'Combustible', S.todasEmpresas ? 'todas' : S.empresa, nombrePeriodo(S.periodoComb), new Date().toISOString().slice(0, 10)].join('_'));
      estadoX.textContent = 'Descargado';
    } catch (e) { estadoX.textContent = 'No se ha descargado: ' + mensajeError(e); }
    finally { botonOcupado(excel, false); }
  } }, [iconoPanel('excel'), 'Descargar Excel']);
  v.appendChild(h('div', { class: 'herramientas' }, [h('div', { class: 'fila-herramientas' }, [empresas,
    h('label', { class: 'campo-corto' }, ['Fecha', periodo]), h('div', { class: 'descarga-directa' }, [excel, estadoX])])]));

  var otrasReps = d.repostajes.filter(function (x) { return x.estado === 'Otra gasolinera'; });
  var reps = d.repostajes.filter(function (x) { return x.estado !== 'Otra gasolinera'; }), caros = reps.filter(function (x) { return x.estado === 'Más caro'; });
  var sinPrecio = reps.filter(function (x) { return x.estado === 'Sin precio'; });
  var demas = caros.reduce(function (t, x) { return t + (Number(x.sobrecoste) || 0); }, 0);
  var totLitros = reps.reduce(function (t, x) { return t + (Number(x.litros) || 0); }, 0);
  var litrosOtras = otrasReps.reduce(function (t, x) { return t + (Number(x.litros) || 0); }, 0);
  function metrica(icono, color, valor, nombre, ayuda) {
    return h('div', { class: 'metrica ' + color, style: 'cursor:default' }, [h('span', { class: 'icono-redondo ' + color }, iconoPanel(icono)),
      h('span', { class: 'metrica-texto' }, [h('strong', {}, valor), h('span', { class: 'metrica-nombre' }, nombre), h('span', { class: 'metrica-ayuda' }, ayuda)])]);
  }
  v.appendChild(h('div', { class: 'metricas' }, [
    metrica('revision', caros.length ? 'naranja' : 'verde', euros(demas), 'Pagado de más', caros.length ? caros.length + ' repostaje(s) por encima de la tabla' : 'Todo coincide con la tabla'),
    metrica('combustible', 'azul', Math.round(totLitros).toLocaleString('es-ES') + ' l', 'Repostajes en ' + NOMBRE_GASOLINERA_TABLA,
      reps.length + ' repostaje(s)' + (otrasReps.length ? ' · otras gasolineras: ' + otrasReps.length + ' (' + Math.round(litrosOtras).toLocaleString('es-ES') + ' l)' : '')),
    metrica('documentos', sinPrecio.length ? 'naranja' : 'cian', String(sinPrecio.length), 'Sin comparar', sinPrecio.length ? 'Sin precio de ese día o estación (ver la nota)' : 'Todos tienen precio')]));

  v.appendChild(h('p', { class: 'sub' }, 'Solo se comparan con la tabla de precios los repostajes de ' + NOMBRE_GASOLINERA_TABLA +
    '. Los de otras gasolineras van aparte y no se comparan.'));
  // (23-nov-2026, accesibilidad) los apartados de la sección son h2 (antes se saltaba de h1 a h3); se ven igual (clase subtitulo)
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Repostajes más caros que la tabla (' + NOMBRE_GASOLINERA_TABLA + ')'));
  if (!caros.length) v.appendChild(h('div', { class: 'tarjeta vacio' }, reps.length ? 'Ningún repostaje supera el precio del día.' : 'Todavía no hay repostajes de ' + NOMBRE_GASOLINERA_TABLA + ' en este periodo.'));
  else tabla(v, ['Fecha', { t: 'Estación', largo: 1 }, 'Empresa', 'Matrícula', 'Combustible', { t: 'Litros', num: 1 }, { t: 'Facturado', num: 1 }, { t: 'Tabla', num: 1 },
    { t: 'Diferencia', num: 1 }, { t: 'De más', num: 1 }], caros.map(function (x) {
      return { clave: 'caro-' + x.id, abrir: function () { abrirFichaPorId('Factura', x.empresa, 'facturas', x.id_doc); },
        celdas: [fecha(x.fecha), x.estacion_tabla || x.estacion || x.gasolinera || '—', x.empresa, x.matricula || '—', x.combustible, { t: litros(x.litros), num: 1 }, { t: eurosLitro(x.precio_litro), num: 1 },
          { t: eurosLitro(x.precio_tabla), num: 1 }, { t: '+' + eurosLitro(x.diferencia_litro), num: 1 }, { t: euros(x.sobrecoste), num: 1 }] };
    }), 'Factura');

  v.appendChild(h('h2', { class: 'subtitulo' }, 'Repostajes en ' + NOMBRE_GASOLINERA_TABLA));
  if (!reps.length) v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay repostajes de ' + NOMBRE_GASOLINERA_TABLA + ' en este periodo.'));
  else tabla(v, ['Fecha', { t: 'Estación', largo: 1 }, 'Empresa', 'Combustible', { t: 'Litros', num: 1 }, { t: 'Facturado', num: 1 }, { t: 'Tabla', num: 1 }, 'Resultado'],
    reps.slice(0, 300).map(function (x) {
      // (23-nov-2026, accesibilidad) la nota (por qué no se compara) se ve escrita debajo: antes solo salía al pasar el ratón
      var pildora = h('span', { class: 'pill ' + ({ 'Correcto': 'ok', 'Más barato': 'ok', 'Más caro': 'error', 'Sin precio': 'aviso' }[x.estado] || '') },
        x.estado === 'Sin precio' ? 'Sin comparar' : x.estado);
      return { clave: 'rep-' + x.id, abrir: function () { abrirFichaPorId('Factura', x.empresa, 'facturas', x.id_doc); },
        celdas: [fecha(x.fecha), x.estacion_tabla || x.estacion || x.gasolinera || '—', x.empresa, x.combustible || '—', { t: litros(x.litros), num: 1 }, { t: eurosLitro(x.precio_litro), num: 1 },
          { t: eurosLitro(x.precio_tabla), num: 1 }, x.nota ? h('span', { class: 'con-nota' }, [pildora, h('small', { class: 'nota-celda' }, x.nota)]) : pildora] };
    }), 'Factura');

  v.appendChild(h('h2', { class: 'subtitulo' }, 'Repostajes en otras gasolineras'));
  if (!otrasReps.length) v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay repostajes en otras gasolineras en este periodo.'));
  else tabla(v, ['Fecha', { t: 'Gasolinera', largo: 1 }, 'Empresa', 'Matrícula', 'Combustible', { t: 'Litros', num: 1 }, { t: 'Precio', num: 1 }, { t: 'Importe', num: 1 }],
    otrasReps.slice(0, 300).map(function (x) {
      return { clave: 'otra-' + x.id, abrir: function () { abrirFichaPorId('Factura', x.empresa, 'facturas', x.id_doc); },
        celdas: [fecha(x.fecha), x.estacion || x.gasolinera || '—', x.empresa, x.matricula || '—', x.combustible || '—', { t: litros(x.litros), num: 1 },
          { t: eurosLitro(x.precio_litro), num: 1 }, { t: x.importe === null || x.importe === undefined ? '—' : euros(x.importe), num: 1 }] };
    }), 'Factura');

  // Tickets de gasolina: el fondo común (sin empresa, esperando la factura) y los ya enlazados
  var todosTks = d.tickets || [];
  var tks = todosTks.filter(function (t) { return esNieves(t.comercio, t.estacion); });
  var tksOtras = todosTks.filter(function (t) { return !esNieves(t.comercio, t.estacion); });
  var comun = tks.filter(function (t) { return !t.empresa; }), conFactura = tks.filter(function (t) { return t.empresa; });
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Tickets de gasolina (' + NOMBRE_GASOLINERA_TABLA + ')'));
  v.appendChild(h('p', { class: 'sub' }, 'Hasta que llega la factura de la gasolinera, el ticket está en el fondo común (sin empresa). Cuando llega y coincide ' +
    '(mismo día y mismos litros), pasa solo a la empresa de la factura, y su estación sirve para comparar el precio.'));
  if (!tks.length) v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay tickets de ' + NOMBRE_GASOLINERA_TABLA + ' en este periodo. Se suben con el botón "Subir documentos" o "Hacer foto".'));
  else tabla(v, ['Fecha', 'Ticket', { t: 'Estación', largo: 1 }, 'Matrícula', { t: 'Litros', num: 1 }, { t: 'Total', num: 1 }, 'Empresa', 'Estado'],
    comun.concat(conFactura).map(function (t) {
      return { clave: 'tck-' + t.id_doc, abrir: function () { fichaTicket(t); },
        celdas: [t.fecha ? fecha(t.fecha) : '—', t.id_doc, t.estacion || t.comercio || '—', t.matricula || '—', { t: litros(t.litros), num: 1 },
          { t: t.total === null || t.total === undefined ? '—' : euros(t.total), num: 1 },
          t.empresa && t.factura_id_doc ? pildoraEnlace('ok', t.empresa + ' · ' + t.factura_id_doc, 'Abrir la factura con la que está enlazado', function () { abrirDocumento(t.factura_id_doc, 'facturas', t.empresa); })
            : t.empresa ? h('span', { class: 'pill ok' }, t.empresa)
                    : h('span', { class: 'pill', title: 'Esperando la factura de la gasolinera' }, 'Fondo común'),
          pillEstado(t.estado)] };
    }), 'Ticket');
  if (comun.length) v.appendChild(h('p', { class: 'sub' }, 'Fondo común: ' + comun.length + ' ticket(s) · ' +
    euros(comun.reduce(function (s, t) { return s + (Number(t.total) || 0); }, 0)) + ' esperando su factura.'));
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Tickets de otras gasolineras'));
  if (!tksOtras.length) v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay tickets de otras gasolineras en este periodo.'));
  else tabla(v, ['Fecha', 'Ticket', { t: 'Gasolinera', largo: 1 }, 'Matrícula', { t: 'Litros', num: 1 }, { t: 'Total', num: 1 }, 'Estado'],
    tksOtras.map(function (t) {
      return { clave: 'tck-' + t.id_doc, abrir: function () { fichaTicket(t); },
        celdas: [t.fecha ? fecha(t.fecha) : '—', t.id_doc, t.comercio || t.estacion || '—', t.matricula || '—', { t: litros(t.litros), num: 1 },
          { t: t.total === null || t.total === undefined ? '—' : euros(t.total), num: 1 }, pillEstado(t.estado)] };
    }), 'Ticket');

  // Tablas de precios por ESTACIÓN: una pestaña por cada tabla recibida (no se borra ninguna: las facturas
  // llegan tarde y cada repostaje se compara con la tabla que estaba en vigor el día que se repostó)
  var porEstacion = d.precios.filter(function (p) { return p.estacion; });
  var tablas = {};
  porEstacion.forEach(function (p) {
    var k = String(p.fecha).slice(0, 10) + '|' + (p.empresa || '');
    (tablas[k] = tablas[k] || []).push(p);
  });
  var claves = Object.keys(tablas).sort().reverse();          // la más reciente primero
  if (claves.length) {
    var ultimaDe = {};                                          // empresa -> fecha de su tabla más nueva
    claves.forEach(function (k) { var e = k.split('|')[1]; if (!ultimaDe[e]) ultimaDe[e] = k.split('|')[0]; });
    function siguiente(k) {                                     // fecha de la tabla que la sustituyó (misma empresa)
      var f = k.split('|')[0], e = k.split('|')[1];
      return claves.filter(function (x) { return x.split('|')[1] === e && x.split('|')[0] > f; }).map(function (x) { return x.split('|')[0]; }).sort()[0];
    }
    if (claves.indexOf(S.tablaComb) < 0) S.tablaComb = claves[0];
    var mostrar = claves.slice(0, 40);
    if (mostrar.indexOf(S.tablaComb) < 0) mostrar.push(S.tablaComb);
    v.appendChild(h('h2', { class: 'subtitulo' }, 'Tablas de precios recibidas'));
    v.appendChild(h('p', { class: 'sub' }, 'Cada tabla que llega se guarda con su fecha y no sustituye a las anteriores. Cada repostaje se compara con la tabla que ' +
      'estaba en vigor el día que se repostó, aunque la factura llegue mucho después.'));
    // (23-nov-2026, accesibilidad) antes se anunciaban como pestañas sin comportarse como tales: ahora son botones que se
    // pulsan (aria-pressed), igual que los de Empresa, y el foco se queda en el botón pulsado (data-foco)
    v.appendChild(h('div', { class: 'segmentos pestanas-precios', role: 'group', 'aria-label': 'Tablas de precios' }, mostrar.map(function (k) {
      var f = k.split('|')[0], e = k.split('|')[1], activo = k === S.tablaComb;
      return h('button', { type: 'button', 'aria-pressed': activo ? 'true' : 'false', class: activo ? 'activo' : '', 'data-foco': 'tabla-' + k,
        onclick: function () { S.tablaComb = k; pintar(); } }, fecha(f) + (e ? ' · ' + e : '') + (ultimaDe[e] === f ? ' (en vigor)' : ''));
    })));
    var k = S.tablaComb, filas = tablas[k], fTabla = k.split('|')[0], eTabla = k.split('|')[1], sig = siguiente(k);
    var vigencia = filas[0] && filas[0].hasta_nuevo_aviso
      ? (sig ? 'Vigente del ' + fecha(fTabla) + ' al ' + fecha(sig) + ' (ese día llegó la siguiente)' : 'En vigor desde el ' + fecha(fTabla) + ' hasta que llegue otra')
      : 'Solo para el día ' + fecha(fTabla);
    v.appendChild(h('p', { class: 'sub' }, [h('b', {}, vigencia), ' · ' + (eTabla ? 'para ' + eTabla : 'para todas las empresas') +
      (filas[0] && filas[0].proveedor ? ' · ' + filas[0].proveedor : '') + ' · ' + filas.length + ' precio(s)']));
    tabla(v, [{ t: 'Estación', largo: 1 }, 'Población', 'Provincia', 'Combustible', { t: 'Sin IVA', num: 1 }, { t: 'Con IVA', num: 1 }], filas.map(function (p) {
      return { celdas: [p.estacion, p.poblacion || '—', p.provincia || '—', p.combustible, { t: eurosLitro(p.precio_litro), num: 1 },
        { t: p.precio_con_iva ? eurosLitro(p.precio_con_iva) : '—', num: 1 }] };
    }));
    if (claves.length > mostrar.length) v.appendChild(h('p', { class: 'sub' }, 'Se ven las 40 tablas más recientes; el Excel las incluye todas.'));
  }

  // Precios por DÍA (tablas sin estaciones): una fila por día y una columna por combustible
  var generales = d.precios.filter(function (p) { return !p.estacion; });
  var tipos = Array.from(new Set(generales.map(function (p) { return p.combustible; }))).sort();
  var dias = Array.from(new Set(generales.map(function (p) { return String(p.fecha).slice(0, 10); }))).sort().reverse().slice(0, 62);
  var mapa = {}; generales.forEach(function (p) { mapa[String(p.fecha).slice(0, 10) + '|' + p.combustible] = p; });
  if (!dias.length && !porEstacion.length) {
    v.appendChild(h('h2', { class: 'subtitulo' }, 'Precios del proveedor'));
    v.appendChild(h('div', { class: 'tarjeta vacio' }, 'Aún no ha llegado ninguna tabla de precios para estas fechas. Cuando llegue por correo aparecerá aquí.'));
  }
  if (dias.length) {
    v.appendChild(h('h2', { class: 'subtitulo' }, 'Precios por día (tabla del proveedor)'));
    tabla(v, ['Día'].concat(tipos.map(function (t) { return { t: t, num: 1 }; })), dias.map(function (dia) {
      return { celdas: [fecha(dia)].concat(tipos.map(function (t) { var p = mapa[dia + '|' + t]; return { t: p ? eurosLitro(p.precio_litro) : '—', num: 1 }; })) };
    }));
    var conIva = generales.filter(function (p) { return p.iva_incluido === true; }).length, sinIva = generales.filter(function (p) { return p.iva_incluido === false; }).length;
    v.appendChild(h('p', { class: 'sub' }, conIva && !sinIva ? 'Los precios de la tabla incluyen IVA.' : sinIva && !conIva ? 'Los precios de la tabla son sin IVA.' :
      'La tabla no dice si el precio lleva IVA; se compara en la misma base que la factura.'));
  }
}

// ---------------------------------------------------------------------
// TICKETS: gastos generales (gasolina, comidas, aparcamientos...) subidos en foto
// ---------------------------------------------------------------------
var CATEGORIAS_TICKET = ['Combustible', 'Comida', 'Aparcamiento', 'Peaje', 'Alojamiento', 'Transporte', 'Otros'];
function cargarTickets(s) {
  var rango = rangoPeriodo(s.periodoTck);
  function q() {
    var x = sb.from('tickets').select('*').order('fecha', { ascending: false, nullsFirst: true }).order('id_doc', { ascending: false });
    if (rango) x = x.gte('fecha', rango[0]).lt('fecha', rango[1]);
    if (s.estadoTck === 'Descartado') x = x.eq('estado', 'Descartado'); else x = x.neq('estado', 'Descartado');
    if (s.estadoTck === 'Revisar') x = x.eq('estado', 'Revisar');
    return x;
  }
  return consultaTodo(q).then(function (r) { return { tickets: r.data || [] }; });
}
// Pestañas de Tickets: comidas, peajes, gasolina y el resto juntos
var GRUPOS_TICKET = [['comidas', 'Comidas', ['Comida']], ['peajes', 'Peajes', ['Peaje']], ['gasolina', 'Gasolina', ['Combustible']],
  ['otros', 'Otros gastos', ['Aparcamiento', 'Alojamiento', 'Transporte', 'Otros']]];
var MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
function grupoTicket(t) { var g = GRUPOS_TICKET.filter(function (x) { return x[2].indexOf(t.categoria) >= 0; })[0]; return g ? g[0] : 'otros'; }
function sumaTotal(lista) { return lista.reduce(function (s, t) { return s + (Number(t.total) || 0); }, 0); }
function sumaCampo(lista, campo) { return lista.reduce(function (s, t) { var n = Number(t[campo]); return s + (isFinite(n) ? n : 0); }, 0); }
function vTickets(v, d) {
  if (puedeSubir()) v.appendChild(tarjetaSubir());   // la misma subida que en Inicio: el sistema separa tickets y facturas

  // Pestañas (con número y total de cada una); si la elegida está vacía, la primera que tenga tickets
  var porGrupo = {}; GRUPOS_TICKET.forEach(function (g) { porGrupo[g[0]] = []; });
  d.tickets.forEach(function (t) { porGrupo[grupoTicket(t)].push(t); });
  if (!porGrupo[S.catTck]) S.catTck = (GRUPOS_TICKET.filter(function (g) { return porGrupo[g[0]].length; })[0] || GRUPOS_TICKET[0])[0];
  var grupo = GRUPOS_TICKET.filter(function (g) { return g[0] === S.catTck; })[0];
  var lista = porGrupo[S.catTck];
  var selectorGas = null;
  if (grupo[0] === 'gasolina') {          // Petronieves y el resto de gasolineras, por separado
    var deNieves = lista.filter(function (t) { return esNieves(t.comercio, t.estacion); });
    var deOtras = lista.filter(function (t) { return !esNieves(t.comercio, t.estacion); });
    selectorGas = h('div', { class: 'segmentos', role: 'group', 'aria-label': 'Gasolinera' }, [['nieves', NOMBRE_GASOLINERA_TABLA, deNieves], ['otras', 'Otras gasolineras', deOtras]].map(function (o) {
      var activo = S.gasTck === o[0];
      return h('button', { type: 'button', class: activo ? 'activo' : '', 'aria-pressed': activo ? 'true' : 'false', 'data-foco': 'seg-gasolinera-' + o[0], onclick: function () { S.gasTck = o[0]; pintar(); } },
        o[1] + ' (' + o[2].length + ')');
    }));
    lista = S.gasTck === 'otras' ? deOtras : deNieves;
  }
  // (23-nov-2026, accesibilidad) antes se anunciaban como pestañas («pestaña 1 de 4») sin comportarse como tales: ahora son
  // botones que se pulsan (aria-pressed), como los de Empresa, y el foco se queda en el pulsado al repintar (data-foco)
  var pestanas = h('div', { class: 'pestanas-tickets', role: 'group', 'aria-label': 'Tipo de ticket' }, GRUPOS_TICKET.map(function (g) {
    var activo = g[0] === S.catTck;
    return h('button', { type: 'button', 'aria-pressed': activo ? 'true' : 'false', class: 'pestana-ticket' + (activo ? ' activo' : ''), 'data-foco': 'tab-' + g[0],
      onclick: function () { S.catTck = g[0]; pintar(); } },
      [h('span', { class: 'pestana-nombre' }, g[1]), h('span', { class: 'pestana-dato' }, porGrupo[g[0]].length + ' · ' + euros(sumaTotal(porGrupo[g[0]])))]);
  }));

  // Filtros
  var periodo = h('select', { 'aria-label': 'Fecha', 'data-foco': 'sel-fecha' }, PERIODOS.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  periodo.value = S.periodoTck;
  periodo.addEventListener('change', function () { S.periodoTck = periodo.value; cargar(true); });
  var estado = h('select', { 'aria-label': 'Estado', 'data-foco': 'sel-estado' }, [['', 'Todos los válidos'], ['Revisar', 'A revisar'], ['Descartado', 'Descartados']].map(function (o) { return h('option', { value: o[0] }, o[1]); }));
  estado.value = S.estadoTck;
  estado.addEventListener('change', function () { S.estadoTck = estado.value; cargar(true); });

  // Año y mes de cada ticket ("Sin fecha" si no se leyó)
  function claveMes(t) { var m = /^(\d{4})-(\d{2})/.exec(String(t.fecha || '')); return m ? m[1] + '-' + m[2] : ''; }
  function nombreMes(k) { return k ? MESES[Number(k.slice(5, 7)) - 1] + ' ' + k.slice(0, 4) : 'Sin fecha'; }

  // Excel: la pestaña elegida (con año y mes) y un resumen por mes de todas las pestañas
  var estadoX = h('span', { class: 'estado-excel', role: 'status' });
  var excel = h('button', { type: 'button', class: 'boton descarga', onclick: async function () {
    botonOcupado(excel, true); estadoX.textContent = 'Preparando…';
    try {
      var X = await prepararExcel(), libro = new X.Workbook(); libro.creator = 'MCD';
      var cols = [['anio', 'Año'], ['mes', 'Mes'], ['fecha', 'Fecha', FECHA], ['comercio', 'Comercio'], ['nif', 'NIF'], ['categoria', 'Categoría'], ['concepto', 'Concepto'],
        ['base_imponible', 'Base (€)', EUR], ['iva_porcentaje', 'IVA (%)', PCT], ['cuota_iva', 'IVA (€)', EUR], ['total', 'Total (€)', EUR],
        ['forma_pago', 'Forma de pago'], ['matricula', 'Matrícula'], ['litros', 'Litros'], ['estacion', 'Estación'], ['empresa', 'Empresa'],
        ['hora', 'Hora'], ['numero', 'Nº del ticket'], ['estado', 'Estado'], ['observaciones', 'Observaciones'], ['id_doc', 'Número']];
      var hj = libro.addWorksheet(grupo[1], { views: [{ state: 'frozen', ySplit: 1 }] });
      hj.columns = cols.map(function (c) { return { header: c[1], key: c[0], width: /comercio|concepto|observ|estacion/.test(c[0]) ? 32 : c[0] === 'anio' ? 8 : 14,
        style: c[2] === EUR ? { numFmt: '#,##0.00 "€"' } : c[2] === FECHA ? { numFmt: 'dd/mm/yyyy' } : {} }; });
      var colTotal = String.fromCharCode(65 + cols.map(function (c) { return c[0]; }).indexOf('total'));
      lista.forEach(function (t) { var k = claveMes(t), fila = {}; cols.forEach(function (c) { var val = t[c[0]];
        if (c[0] === 'anio') val = k ? Number(k.slice(0, 4)) : null;
        else if (c[0] === 'mes') val = k ? MESES[Number(k.slice(5, 7)) - 1] : 'Sin fecha';
        else if (c[0] === 'empresa' && grupo[0] === 'gasolina') val = t.empresa || 'Fondo común';
        else if (c[2] === FECHA && val) val = new Date(String(val).slice(0, 10) + 'T00:00:00Z');
        else if ((c[2] === EUR || c[2] === PCT || c[0] === 'litros') && val !== null && val !== undefined) val = numeroExcel(val);
        val = textoSeguroExcel(val);
        fila[c[0]] = val === undefined ? null : val; }); hj.addRow(fila); });
      hj.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hj.getRow(1).eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; });
      if (lista.length) {
        hj.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: cols.length } };
        var filaTotal = { comercio: 'TOTAL (' + lista.length + ')' };
        filaTotal.total = { formula: 'SUBTOTAL(9,' + colTotal + '2:' + colTotal + (lista.length + 1) + ')' };
        hj.addRow(filaTotal).font = { bold: true };
      }
      var rs = libro.addWorksheet('Resumen por mes', { views: [{ state: 'frozen', ySplit: 1 }] });
      rs.columns = [{ header: 'Año', key: 'a', width: 8 }, { header: 'Mes', key: 'm', width: 12 }].concat(GRUPOS_TICKET.map(function (g) {
        return { header: g[1] + ' (€)', key: g[0], width: 15, style: { numFmt: '#,##0.00 "€"' } }; }), [{ header: 'Total (€)', key: 't', width: 15, style: { numFmt: '#,##0.00 "€"' } }]);
      var meses = Array.from(new Set(d.tickets.map(claveMes))).sort().reverse();
      meses.forEach(function (k) {
        var del = d.tickets.filter(function (t) { return claveMes(t) === k; }), fila = { a: k ? Number(k.slice(0, 4)) : null, m: k ? MESES[Number(k.slice(5, 7)) - 1] : 'Sin fecha' };
        GRUPOS_TICKET.forEach(function (g) { fila[g[0]] = Math.round(sumaTotal(del.filter(function (t) { return grupoTicket(t) === g[0]; })) * 100) / 100; });
        fila.t = Math.round(sumaTotal(del) * 100) / 100; rs.addRow(fila);
      });
      rs.getRow(1).font = { bold: true };
      await guardarLibro(libro, ['MCD', 'Tickets', grupo[1] + (grupo[0] === 'gasolina' ? (S.gasTck === 'otras' ? ' otras' : ' ' + NOMBRE_GASOLINERA_TABLA) : ''),
        nombrePeriodo(S.periodoTck), new Date().toISOString().slice(0, 10)].join('_'));
      estadoX.textContent = lista.length + ' tickets descargados';
    } catch (e) { estadoX.textContent = 'No se ha descargado: ' + mensajeError(e); }
    finally { botonOcupado(excel, false); }
  } }, [iconoPanel('excel'), 'Descargar Excel']);

  v.appendChild(h('div', { class: 'herramientas' }, [pestanas,
    h('div', { class: 'fila-herramientas' }, [h('div', {}, [h('div', { class: 'sub' }, 'Total de ' + grupo[1].toLowerCase()),
      h('div', { class: 'total-grande' }, euros(sumaTotal(lista)) + ' · ' + lista.length + ' ticket' + (lista.length === 1 ? '' : 's'))]), h('div', { class: 'descarga-directa' }, [excel, estadoX])]),
    h('div', { class: 'fila-herramientas' }, [selectorGas, h('label', { class: 'campo-corto' }, ['Fecha', periodo]), h('label', { class: 'campo-corto' }, ['Estado', estado])]),
    h('div', { class: 'fila-herramientas' }, [controlesVista()])]));
  if (grupo[0] === 'gasolina') v.appendChild(h('p', { class: 'sub' }, [S.gasTck === 'otras' ? 'Gasolineras que no son ' + NOMBRE_GASOLINERA_TABLA + ': no se comparan con la tabla de precios. ' : '',
    'Sin empresa = fondo común: cada ticket pasa solo a su empresa cuando llega la factura de la gasolinera. También se ven en ',
    h('button', { type: 'button', class: 'boton enlace', 'data-foco': 'ir-combustible', onclick: function () { irA('combustible'); } }, 'Combustible'), ', comparados con la tabla de precios.']));
  // IVA que no se puede deducir (21-nov-2026): tickets sin el NIF de la empresa (nota de tickets.py)
  var sinNif = lista.filter(function (t) { return t.estado !== 'Descartado' && /^IVA no deducible con este ticket/m.test(texto(t.observaciones).split(/;\s*/).join('\n')); });
  if (sinNif.length) v.appendChild(h('p', { class: 'sub aviso-iva', role: 'note' }, 'IVA que no se puede deducir: ' + sinNif.length + ' ticket' + (sinNif.length === 1 ? '' : 's') +
    ' sin el NIF de la empresa' + (sumaCampo(sinNif, 'cuota_iva') ? ' (' + euros(sumaCampo(sinNif, 'cuota_iva')) + ' de IVA)' : '') + '. Pide factura con el NIF para poder deducirlo.'));
  if (!lista.length) { v.appendChild(h('div', { class: 'tarjeta vacio' }, d.tickets.length ? 'No hay tickets de ' + (grupo[0] === 'gasolina' ? (S.gasTck === 'otras' ? 'otras gasolineras' : NOMBRE_GASOLINERA_TABLA) : grupo[1].toLowerCase()) + ' en este periodo.' : 'Todavía no hay tickets en este periodo. Haz una foto para subir el primero.')); return; }

  // Por AÑO y, dentro, por MES (lo más reciente primero; el último mes, abierto)
  var columnas = grupo[0] === 'gasolina'
    ? [tituloPrimeraColumna('Fecha'), { t: 'Estación', largo: 1 }, 'Matrícula', { t: 'Litros', num: 1 }, { t: 'Total', num: 1 }, 'Empresa', 'Estado']
    : [tituloPrimeraColumna('Fecha'), { t: 'Comercio', largo: 1 }].concat(grupo[0] === 'otros' ? ['Tipo'] : [], [{ t: 'Total', num: 1 }, { t: 'IVA', num: 1 }, 'Pago', 'Estado']);
  function fila(t) {
    var comunes = [celdaComo('tickets', t, t.id_doc, t.fecha ? fecha(t.fecha) : '—', enMiniaturas())];
    var mini = { hoja: 'tickets', id: t.id_doc, huella: t.hash_sha256 };
    if (grupo[0] === 'gasolina') return { clave: 'tck-' + t.id_doc, mini: mini, porRevisar: porMirar(t), abrir: function () { fichaTicket(t); }, celdas: comunes.concat([
      (S.gasTck === 'otras' ? [t.comercio, t.estacion].filter(Boolean).join(' · ') : t.estacion || t.comercio) || '—', t.matricula || '—', { t: litros(t.litros), num: 1 },
      { t: t.total === null || t.total === undefined ? '—' : euros(t.total), num: 1 },
      t.empresa ? h('span', { class: 'pill ok' }, t.empresa) : h('span', { class: 'pill', title: 'Esperando la factura de la gasolinera' }, 'Fondo común'), pillEstado(t.estado)]) };
    return { clave: 'tck-' + t.id_doc, mini: mini, porRevisar: porMirar(t), abrir: function () { fichaTicket(t); }, celdas: comunes.concat([t.comercio || '—'], grupo[0] === 'otros' ? [t.categoria] : [],
      [{ t: t.total === null || t.total === undefined ? '—' : euros(t.total), num: 1 }, { t: t.cuota_iva === null || t.cuota_iva === undefined ? '—' : euros(t.cuota_iva), num: 1 },
       t.forma_pago || '—', pillEstado(t.estado)]) };
  }
  var meses = Array.from(new Set(lista.map(claveMes))).sort().reverse();       // '' (sin fecha) queda al final
  var anios = Array.from(new Set(meses.map(function (k) { return k ? k.slice(0, 4) : ''; })));
  anios.forEach(function (a, ia) {
    var delAnio = lista.filter(function (t) { return (claveMes(t).slice(0, 4)) === a; });
    // (23-nov-2026, accesibilidad) el año es un h2 (antes h3 justo debajo del h1); se ve igual (clase subtitulo)
    var bloque = h('section', { class: 'anio-tickets' }, [h('h2', { class: 'subtitulo cab-anio' }, [a || 'Sin fecha', h('span', { class: 'sub' }, ' · ' + delAnio.length + ' ticket' + (delAnio.length === 1 ? '' : 's') + ' · ' + euros(sumaTotal(delAnio)))])]);
    meses.filter(function (k) { return (k ? k.slice(0, 4) : '') === a; }).forEach(function (k, im) {
      var delMes = lista.filter(function (t) { return claveMes(t) === k; });
      var caja = h('details', { class: 'mes-tickets' }, [h('summary', {}, [h('span', { class: 'mes-nombre' }, nombreMes(k)),
        h('span', { class: 'mes-dato' }, delMes.length + ' ticket' + (delMes.length === 1 ? '' : 's') + ' · ' + euros(sumaTotal(delMes)))])]);
      if (ia === 0 && im === 0) caja.open = true;
      tabla(caja, columnas, delMes.map(function (t) { var f = fila(t); f.dia = texto(t.fecha).slice(0, 10); return f; }), 'Ticket', 'Tickets de ' + nombreMes(k), { cuadricula: enMiniaturas() });
      bloque.appendChild(caja);
    });
    v.appendChild(bloque);
  });
}

// (9-dic-2026, petición de la persona) PEDIR LA FACTURA DE UN TICKET DE COMIDA AL RESTAURANTE (pedir_factura.py,
// supabase/pedir_factura.sql). Un Revisor elige la empresa y pulsa «Buscar su correo»; el servicio lo busca en la web y
// prepara el mensaje; la persona VE el correo, de qué página salió y el texto, y solo entonces pulsa «Enviar» (nada sale
// sin ese paso). Sale del buzón del programa con la foto original del ticket. La factura que contesten se cuelga del
// TICKET (no va a ninguna empresa) y se ve aquí mismo. Todo lo que viene de la web o del documento se pinta como texto.
var CATEGORIAS_PEDIR_FACTURA = ['Comida'];
var EMPRESAS_FACTURA = null;      // se piden una vez por sesión
var ESPERA_PEDIR_FACTURA = 3000, VUELTAS_PEDIR_FACTURA = 60;
function bloquePedirFactura(t, editable, verFactura) {
  if (t.factura_archivo_id) {
    return h('fieldset', { class: 'seccion-ficha pedir-factura' }, [h('legend', {}, 'Factura del restaurante'),
      h('p', { class: 'ayuda-campo' }, 'Recibida' + (t.factura_numero ? ': nº ' + texto(t.factura_numero) : '') + (t.factura_fecha ? ' del ' + fecha(t.factura_fecha) : '') +
        '. Va con este ticket; no está en ninguna empresa.'),
      h('button', { type: 'button', class: 'boton secundario ver-factura-ticket', onclick: function (e) { verFactura(e.currentTarget); } }, 'Ver la factura')]);
  }
  if (CATEGORIAS_PEDIR_FACTURA.indexOf(t.categoria) < 0 || t.estado === 'Descartado') return null;
  var numero = null, vueltas = 0;      // la ficha se abre (y cambia secuenciaFicha) justo después de hacer este bloque
  var zona = h('div', { class: 'pedir-factura-zona', role: 'status', 'aria-live': 'polite' }, h('p', { class: 'vacio' }, 'Mirando si ya se ha pedido…'));
  var caja = h('fieldset', { class: 'seccion-ficha pedir-factura' }, [h('legend', {}, 'Factura del restaurante'), zona]);
  function vivo() { return numero === secuenciaFicha; }
  function poner(nodos) { zona.textContent = ''; [].concat(nodos).forEach(function (n) { if (n) zona.appendChild(n); }); }
  function fallo(e) { if (vivo()) poner([h('p', { class: 'mensaje-ficha fallo' }, mensajeError(e)), h('button', { type: 'button', class: 'boton secundario', onclick: mirar }, 'Volver a intentarlo')]); }
  function mirar() { return rpc('panel_peticion_factura', { p_id: t.id_doc }).then(function (p) { if (vivo()) pintar(p); }).catch(fallo); }
  function esperar() {
    if (!vivo()) return;
    if (++vueltas > VUELTAS_PEDIR_FACTURA) { poner([h('p', { class: 'ayuda-campo' }, 'El programa del ordenador no contesta. ¿Está encendido? Vuelve a abrir el ticket más tarde.'), h('button', { type: 'button', class: 'boton secundario', onclick: function () { vueltas = 0; mirar(); } }, 'Mirar otra vez')]); return; }
    setTimeout(function () { if (vivo()) mirar(); }, ESPERA_PEDIR_FACTURA);
  }
  function empezar() {
    var eleccion = h('select', { id: 'pf-empresa' }), boton = h('button', { type: 'button', class: 'boton principal' }, 'Buscar su correo');
    var nota = h('p', { class: 'ayuda-campo' }, 'Busca en internet el correo del restaurante y prepara un mensaje pidiendo la factura. No se envía nada hasta que lo veas y pulses «Enviar».');
    poner([nota, h('p', { class: 'vacio' }, 'Cargando empresas…')]);
    (EMPRESAS_FACTURA ? Promise.resolve(EMPRESAS_FACTURA) : rpc('panel_empresas_factura')).then(function (l) {
      if (!vivo()) return;
      EMPRESAS_FACTURA = Array.isArray(l) ? l.map(texto).filter(Boolean) : [];
      if (!EMPRESAS_FACTURA.length) { poner([h('p', { class: 'ayuda-campo' }, 'Para pedir facturas falta poner el domicilio fiscal de las empresas en la configuración del programa (configuracion.py). Pídeselo a quien lleva el programa.')]); return; }
      EMPRESAS_FACTURA.forEach(function (x) { eleccion.appendChild(h('option', { value: x }, x)); });
      boton.addEventListener('click', function () {
        boton.disabled = true;
        rpc('panel_pedir_factura_buscar', { p_id: t.id_doc, p_empresa: eleccion.value }).then(function () { vueltas = 0; if (vivo()) { poner(h('p', { class: 'vacio' }, 'Buscando el correo del restaurante…')); esperar(); } })
          .catch(function (e) { boton.disabled = false; fallo(e); });
      });
      poner([nota, h('div', { class: 'campo-ficha' }, [h('label', { for: 'pf-empresa' }, 'Factura a nombre de'), eleccion]), boton]);
    }).catch(fallo);
  }
  function cancelar(p, texto2) {
    return h('button', { type: 'button', class: 'boton secundario', onclick: async function () {
      if (!await confirmar(texto2 || '¿Dejar de pedir esta factura?', { si: 'Sí, dejarlo' })) return;
      rpc('panel_pedir_factura_cancelar', { p_peticion: p.id }).then(mirar).catch(fallo);
    } }, 'Cancelar');
  }
  function pintar(p) {
    if (!p || p.estado === 'Cancelada' || p.estado === 'Recibida') { if (editable) empezar(); else poner(h('p', { class: 'ayuda-campo' }, 'No se ha pedido la factura.')); return; }
    if (p.estado === 'Buscar') { poner(h('p', { class: 'vacio' }, 'Buscando el correo del restaurante…')); esperar(); return; }
    if (p.estado === 'Enviar' || p.estado === 'Enviando') { poner(h('p', { class: 'vacio' }, 'Enviando el correo…')); esperar(); return; }
    if (p.estado === 'Enviado') {
      poner([h('p', { class: 'ayuda-campo' }, 'Pedida el ' + fecha(p.enviado_en) + ' a ' + texto(p.correo) + ' (a nombre de ' + texto(p.empresa) + '). Cuando contesten con la factura, aparecerá aquí.'),
        editable ? h('button', { type: 'button', class: 'boton secundario', onclick: empezar }, 'Pedirla otra vez') : null,
        editable ? cancelar(p, '¿Dejar de esperar esta factura?\n\nSi luego llega, entrará como una factura normal de la empresa.') : null]);
      return;
    }
    // Encontrado, Sin correo o Error: la persona ve el correo, la página y el mensaje, y decide
    var nodos = [];
    if (p.error) nodos.push(h('p', { class: 'mensaje-ficha fallo' }, texto(p.error)));
    if (p.estado === 'Sin correo') nodos.push(h('p', { class: 'ayuda-campo' }, 'No se ha encontrado su correo. Si lo conoces, escríbelo abajo.'));
    if (p.nota) nodos.push(h('p', { class: 'ayuda-campo' }, texto(p.nota)));
    var fuente = texto(p.fuente);
    if (fuente) nodos.push(h('p', { class: 'ayuda-campo' }, ['Sacado de: ', /^https:\/\//.test(fuente) ? h('a', { href: fuente, target: '_blank', rel: 'noopener noreferrer' }, fuente) : fuente]));
    if (!editable) { nodos.push(h('p', { class: 'ayuda-campo' }, 'Correo: ' + (texto(p.correo) || '—'))); poner(nodos); return; }
    var correo = h('input', { id: 'pf-correo', type: 'email', autocomplete: 'off' }); correo.value = texto(p.correo);
    nodos.push(h('div', { class: 'campo-ficha campo-ancho' }, [h('label', { for: 'pf-correo' }, 'Correo del restaurante'), correo]));
    if (p.mensaje) {
      var pre = h('pre', { class: 'pf-mensaje' }, texto(p.mensaje)); pre.style.whiteSpace = 'pre-wrap'; pre.style.maxHeight = '16em'; pre.style.overflow = 'auto';
      nodos.push(h('details', {}, [h('summary', {}, 'Ver el mensaje que se enviará (con la foto del ticket)'), pre]));
    }
    var enviar = h('button', { type: 'button', class: 'boton principal', onclick: async function () {
      var c = correo.value.trim().toLowerCase();
      if (!/^[a-z0-9._%+-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,24}$/.test(c)) { correo.focus(); poner(nodos.concat([h('p', { class: 'mensaje-ficha fallo' }, 'Escribe un correo válido.')])); return; }
      if (!await confirmar('¿Enviar la petición de factura a ' + c + '?\n\nSale del buzón del programa con la foto del ticket y los datos de ' + texto(p.empresa) + '.', { si: 'Enviar' })) return;
      enviar.disabled = true;
      rpc('panel_pedir_factura_enviar', { p_peticion: p.id, p_correo: c }).then(function () { vueltas = 0; if (vivo()) { poner(h('p', { class: 'vacio' }, 'Enviando el correo…')); esperar(); } })
        .catch(function (e) { enviar.disabled = false; fallo(e); });
    } }, 'Enviar');
    nodos.push(h('div', { class: 'acciones-revision' }, [cancelar(p), h('button', { type: 'button', class: 'boton secundario', onclick: empezar }, 'Buscar otra vez'), enviar]));
    poner(nodos);
  }
  setTimeout(function () { numero = secuenciaFicha; mirar(); }, 0);
  return caja;
}
function fichaTicket(t) {
  var editable = S.rol === 'Revisor' || S.rol === 'Administrador';
  var campos = [['fecha', 'Fecha', 'date'], ['comercio', 'Comercio'], ['nif', 'NIF del comercio'], ['categoria', 'Categoría', 'cat'], ['concepto', 'Concepto'],
    ['base_imponible', 'Base (€)'], ['iva_porcentaje', 'IVA (%)'], ['cuota_iva', 'IVA (€)'], ['total', 'Total (€)'], ['forma_pago', 'Forma de pago'], ['matricula', 'Matrícula'], ['litros', 'Litros'], ['hora', 'Hora'], ['numero', 'Número del ticket']];
  var entradas = {}, rejilla = h('div', { class: 'campos-ficha' });
  campos.forEach(function (c) {
    var valor = t[c[0]] === null || t[c[0]] === undefined ? '' : String(t[c[0]]).slice(0, c[2] === 'date' ? 10 : 300);
    if (!editable) { rejilla.appendChild(h('div', { class: 'campo-ficha' }, [h('span', { class: 'etiqueta-ficha' }, c[1]), h('div', { class: 'valor-ficha' }, c[2] === 'date' ? fecha(valor) || '—' : valor || '—')])); return; }
    var e = c[2] === 'cat' ? h('select', { id: 'tck-' + c[0] }, CATEGORIAS_TICKET.map(function (x) { return h('option', { value: x }, x); })) : h('input', { id: 'tck-' + c[0], type: c[2] === 'date' ? 'date' : 'text' });
    if (/base|iva|total|litros/.test(c[0])) e.setAttribute('inputmode', 'decimal');
    e.value = valor; entradas[c[0]] = e;
    rejilla.appendChild(h('div', { class: 'campo-ficha' + (c[0] === 'concepto' || c[0] === 'comercio' ? ' campo-ancho' : '') }, [h('label', { for: 'tck-' + c[0] }, c[1]), e]));
  });
  var mensaje = h('div', { class: 'mensaje-ficha', id: 'mensajeFicha', role: 'status' });
  var visor = h('div', { class: 'visor-documento' }, h('p', { class: 'vacio' }, 'Buscando la foto…'));
  var cuerpo = h('div', { class: 'contenido-revision' }, [h('div', { class: 'zona-revision' }, [
    h('section', { class: 'vista-documento' }, [h('div', { class: 'cab-documento' }, [h('h3', {}, 'Foto del ticket')]), visor]),
    h('section', { class: 'editor-documento' }, [h('div', { class: 'resumen-ficha' }, [h('span', { class: 'pill marca' }, t.categoria), pillEstado(t.estado)]),
      t.observaciones ? h('p', { class: 'ayuda-campo' }, t.observaciones) : null,
      bloqueTicketRepetido(t, editable),            // (23-nov-2026) «Comparar con TCK-…», como en los albaranes
      bloquePedirFactura(t, editable, verFacturaDelTicket),   // (9-dic-2026) pedir la factura al restaurante
      t.categoria === 'Combustible' ? h('p', { class: 'ayuda-campo' }, [(t.estacion ? 'Estación: ' + t.estacion + ' · ' : '') +
        (t.empresa ? 'Empresa: ' + t.empresa : 'Fondo común: esperando la factura de la gasolinera'),
        t.empresa && t.factura_id_doc ? ' · Su factura: ' : null, t.empresa && t.factura_id_doc ? enlaceDocumento(t.factura_id_doc, 'facturas') : null]) : null,
      h('fieldset', { class: 'seccion-ficha' }, [h('legend', {}, 'Datos del ticket'), rejilla]), historialDocumento('', t.id_doc)])])]);
  function cambios() { var c = {}; Object.keys(entradas).forEach(function (k) { var antes = t[k] === null || t[k] === undefined ? '' : String(t[k]).slice(0, k === 'fecha' ? 10 : 300); if (entradas[k].value !== antes) c[k] = entradas[k].value; }); return c; }
  // (4-dic-2026) Como en la ficha de facturas y albaranes: mientras guarda no hace nada otra vez, y justo después de pasar
  // al siguiente un clic repetido (doble clic) no lo da por revisado sin haberlo mirado (recienAbierta). Antes podía.
  var guardandoTicket = false;
  function guardar(revisado) {
    if (guardandoTicket || (revisado && recienAbierta())) return;
    var c = cambios(); if (!Object.keys(c).length && !revisado) { mensaje.className = 'mensaje-ficha'; mensaje.textContent = 'No hay cambios.'; return; }
    var enviar = Object.assign({}, c), campoMal = null;
    try { Object.keys(enviar).forEach(function (k) { campoMal = k; if (CAMPOS_IMPORTE.indexOf(k) >= 0) enviar[k] = importeEscrito(enviar[k], k === 'base_imponible' ? 'Base (€)' : k === 'cuota_iva' ? 'IVA (€)' : k === 'total' ? 'Total (€)' : 'IVA (%)'); }); }
    // (23-nov-2026, accesibilidad) el importe mal escrito queda marcado, unido al mensaje y con el foco
    catch (e) { mensaje.className = 'mensaje-ficha fallo'; mensaje.textContent = e.message; campoConError(entradas[campoMal], 'mensajeFicha'); return; }
    mensaje.className = 'mensaje-ficha'; mensaje.textContent = 'Guardando…'; guardandoTicket = true;
    rpc('panel_guardar_ticket', { p_id: t.id_doc, p_cambios: enviar, p_revisado: !!revisado }).then(function () {
      guardandoTicket = false;
      if (revisado) { fichaSucia = null; trasRevisar('Ticket ' + t.id_doc + ' revisado'); }
      else {
        // Lo guardado pasa a ser el punto de partida: así un segundo «Guardar» dice "No hay cambios" y, si se
        // vuelve a escribir algo, al cerrar se sigue preguntando (antes se dejaba de avisar)
        Object.keys(c).forEach(function (k) { t[k] = c[k]; });
        mensaje.className = 'mensaje-ficha exito'; mensaje.textContent = 'Cambios guardados.';
      }
      cargar(false);
    }).catch(function (e) { guardandoTicket = false; mensaje.className = 'mensaje-ficha fallo'; mensaje.textContent = mensajeError(e); });
  }
  var pie = h('div', { class: 'pie-revision' }, [h('span', { class: 'cambios-ficha' }, editable ? 'Corrige lo que haga falta y guarda.' : 'Consulta de solo lectura'), mensaje]);
  if (editable) pie.appendChild(h('div', { class: 'acciones-revision' }, [
    h('button', { type: 'button', class: 'boton peligro', onclick: async function () {
      if (!await confirmar('¿Descartar este ticket?\n\nDeja de contar. Queda apuntado en el historial y se puede recuperar.', { si: 'Descartar', peligro: true })) return;
      rpc('panel_descartar_ticket', { p_id: t.id_doc }).then(function () { fichaSucia = null; trasRevisar('Ticket ' + t.id_doc + ' descartado'); cargar(false); })
        .catch(function (e) { mensaje.className = 'mensaje-ficha fallo'; mensaje.textContent = mensajeError(e); });
    } }, 'Descartar'),
    h('button', { type: 'button', class: 'boton principal', onclick: function () { guardar(false); } }, 'Guardar cambios'),
    h('button', { type: 'button', class: 'boton revisar', onclick: function () { guardar(true); } }, siguientePorRevisar() ? 'Marcar revisado y siguiente' : 'Marcar revisado')]));
  cuerpo.appendChild(pie);
  abrirModal(tituloFicha('Ticket', 'tickets', t), cuerpo);
  document.getElementById('caja').classList.add('revision-amplia');
  fichaSucia = function () { return editable && Object.keys(cambios()).length > 0; };
  // Foto: originales/AAAA-MM/<id>_<archivo> (el mes en que se leyó), con fotoDelTicket (la usa también «Comparar»)
  var numero = secuenciaFicha;
  async function verFoto(foto) {
    await rpc('panel_registrar_acceso_archivo', { p_id: t.id_doc, p_tipo: 'original', p_accion: 'Ver documento' });
    var url = await urlFirmada(foto.ruta);
    if (numero !== secuenciaFicha) return;
    crearVisor(visor, url, foto.nombre);
  }
  // (9-dic-2026) El visor enseña la foto del ticket o la factura que mandó el restaurante (se llama <ID>-FAC_…)
  var viendoFactura = false;
  function verFacturaDelTicket(boton) {
    viendoFactura = !viendoFactura;
    boton.textContent = viendoFactura ? 'Ver el ticket' : 'Ver la factura';
    var cab = visor.parentNode && visor.parentNode.querySelector('.cab-documento h3'); if (cab) cab.textContent = viendoFactura ? 'Factura del restaurante' : 'Foto del ticket';
    visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'Buscando…'));
    cargarFoto(viendoFactura ? { id_doc: t.factura_archivo_id, creado_en: t.factura_recibida_en } : t);
  }
  function cargarFoto(cual) { (async function () {
    var foto = await fotoDelTicket(cual);
    if (numero !== secuenciaFicha) return;
    if (foto.enWeb) return verFoto(foto);
    // Ya no está en la web: se puede traer del ordenador
    avisoEnElOrdenador(visor, foto.pedido, foto.buscar, function (traida) {
      if (numero === secuenciaFicha) verFoto(traida).catch(function () {});
    });
  })().catch(function () { if (numero === secuenciaFicha) { visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'La foto no está disponible ahora mismo.')); } }); }
  cargarFoto(t);
}

// ---------------------------------------------------------------------
// REVISIÓN
// ---------------------------------------------------------------------
// (27-nov-2026, plan de autonomía, fase 1; la persona: «tiene aún muchas revisiones») POR REVISAR EN LOTE.
// Mirado el panel real ese día: casi todo lo parado se repite (primera factura de cada proveedor, papeles que no son factura
// ni albarán, propuestas de pack de dos en dos) y había que abrir los documentos uno a uno. Ahora se pueden marcar varios y
// decidir de una vez. NO cambia ningún control: cada documento se guarda con la MISMA función del servidor que su botón de
// la ficha (queda en el historial uno a uno) y lo que mueve dinero o puede ser un engaño (cuenta bancaria, repetidos,
// importes que no cuadran) no se puede dar por bueno en lote: hay que abrirlo.
// Grupos de motivo para el filtro: [texto del aviso (sin tildes, en minúsculas), nombre que se enseña]
var MOTIVOS_REVISION = [
  [/proveedor nuevo/, 'Proveedor nuevo'], [/a quien no se le ha facturado antes/, 'Cliente nuevo'],
  [/no es ni factura ni albaran|dice que no es una factura/, 'No es factura ni albarán'],
  [/sin numero de documento|no tiene numero/, 'Sin número'], [/lectura dudosa/, 'Lectura dudosa'],
  [/fecha no legible|fecha futura|no tiene fecha|fecha de hace \d+ dias/, 'Fecha'],
  [/no cuadra|no coincide con el total|falta la base o el total|no se lee el total/, 'Importes'],
  [/sin nif|nif del cliente\/proveedor no valido|falta el nif|el nif no es valido|falta quien emite o recibe/, 'NIF o nombre'],
  [/datos bancarios|cuenta bancaria|pagar por transferencia/, 'Cuenta bancaria'],
  [/mismo numero que|mismo nif y numero|posible repetido/, 'Repetido'],
  [/lectura ocr poco fiable/, 'Foto que no se lee'], [/paginas \(maximo/, 'Demasiadas páginas'], [/tabla de precios/, 'Tabla de precios'],
  [/no aparece el cif ni el nombre/, 'No es de ninguna empresa'], [/orden de carga/, 'Orden de carga'],
  [/referencia de facturacion por comprobar/, 'Referencia del viaje'],
  [/no se pudo leer tras|error interno del programa/, 'El programa no pudo leerlo']
];
function motivosDe(x) {
  if (x.tipo === 'Pack por confirmar') {
    var pp = PROPUESTA_PACK_RE.exec(texto(x.motivo));
    return pp ? ['Pack: ' + NOMBRE_FUERZA[fuerzaPack(pp[2] || '')][0].toLowerCase()] : [];
  }
  if (x.tipo === 'Albarán sin factura') return [];
  var t = sinTildes(x.motivo);
  return MOTIVOS_REVISION.filter(function (r) { return r[0].test(t); }).map(function (r) { return r[1]; });
}
// Avisos que NUNCA se dan por buenos en lote (hay que abrir el documento): dinero y posibles engaños
var NO_EN_LOTE = /datos bancarios|cuenta bancaria|pagar por transferencia|mismo numero que|mismo nif y numero|posible repetido|no cuadra|no coincide con el total|falta la base o el total/;
// «Empresa nueva»: la primera factura de un proveedor (o la primera que se hace a un cliente) se para a propósito, para que
// nadie cuele una factura falsa. Una factura se puede soltar desde la pantalla «Empresas nuevas» SOLO si ese es su único
// aviso: el resto de lo que lleve tienen que ser notas de esta lista. Cualquier otra cosa (también un texto que no se
// conozca) la deja en Por revisar. Si cambia el texto de una nota en leer_documentos.py, cambia aquí también.
var AVISO_EMPRESA_NUEVA = /^proveedor nuevo|a quien no se le ha facturado antes/;
var NOTAS_SIN_RIESGO = /^(vencimiento: |plazo de pago de \d+ dias|sin linea aparte de revision por gasoleo|subida de precio|nif de la otra parte leido en el ordenador|empresa identificada por el nombre(?!: la factura no muestra)|su cif aparece en el documento|detalles poco legibles que no cambian|entre empresas del grupo|proveedor confirmado por una persona)/;
function avisosDe(motivo) {
  return texto(motivo).replace(/Líneas: [^()]*\(base, IVA y total sí cuadran\)/g, '').split(/;\s*/).map(function (p) { return p.trim(); }).filter(Boolean);
}
function empresaNueva(x) {                    // null si no es de una empresa nueva; si lo es, { otros: avisos que la dejan parada }
  if (x.tipo !== 'Factura a revisar') return null;
  var avisos = avisosDe(x.motivo);
  if (!avisos.some(function (p) { return AVISO_EMPRESA_NUEVA.test(sinTildes(p)); })) return null;
  return { otros: avisos.filter(function (p) { var t = sinTildes(p); return !AVISO_EMPRESA_NUEVA.test(t) && !NOTAS_SIN_RIESGO.test(t); }) };
}
// Hace lo mismo con cada elemento, uno detrás de otro (no a la vez: el historial queda en orden y un fallo no para los demás)
function enCadena(lista, hacer, alAvanzar) {
  var bien = [], mal = [];
  return lista.reduce(function (cadena, e, i) {
    return cadena.then(function () {
      if (alAvanzar) alAvanzar(i + 1, lista.length);
      return hacer(e).then(function () { bien.push(e); }, function (err) { mal.push([e, mensajeError(err)]); });
    });
  }, Promise.resolve()).then(function () { return { bien: bien, mal: mal }; });
}
function claveRevision(x) { return x.hoja + '|' + x.empresa + '|' + x.id + '|' + x.tipo; }
// Propuestas de pack: «¿Va con VTX-0069 · motivo?». Fuerza de cada una, por lo que dice el motivo (packs.py):
// fuerte = el mismo número; media = la misma referencia o un número citado; floja = solo el destino o un número parecido;
// copia = parece el mismo papel repetido (eso se decide en la ficha, con «Es el mismo papel repetido»).
var PROPUESTA_PACK_RE = /^¿Va con (\S+)(?: · ([\s\S]*?))?\?$/;
function fuerzaPack(motivo) {
  var t = sinTildes(motivo);
  if (/casi igual/.test(t)) return 'floja';
  if (/parece una copia/.test(t)) return 'copia';
  if (/mismo numero/.test(t)) return 'fuerte';
  if (/misma referencia|trae dentro este numero/.test(t)) return 'media';
  return 'floja';
}
var NOMBRE_FUERZA = { fuerte: ['Mismo número', 'ok'], media: ['Misma referencia', 'marca'], floja: ['Indicio flojo', 'aviso'], copia: ['Posible copia', 'aviso'] };
function propuestasDePack(lista) {            // 'empresa|id' -> { x, id, empresa, a (con quién iría), motivo, fuerza }
  var p = {};
  lista.forEach(function (x) {
    var m = x.tipo === 'Pack por confirmar' && PROPUESTA_PACK_RE.exec(texto(x.motivo));
    if (m) p[x.empresa + '|' + x.id] = { x: x, id: x.id, empresa: x.empresa, a: m[1], motivo: m[2] || '', fuerza: fuerzaPack(m[2] || '') };
  });
  return p;
}
// Las propuestas van de dos en dos (cada papel dice con cuál iría). Aquí se juntan en grupos: todos los papeles que, de
// uno en otro, acaban en el mismo albarán (la raíz). Un grupo sin raíz (A iría con B y B con A) no sale: se queda en la tabla.
function gruposDePacks(propuestas) {
  var grupos = {};
  Object.keys(propuestas).forEach(function (k) {
    var p = propuestas[k], raiz = p.a, pasos = 0;
    while (propuestas[p.empresa + '|' + raiz] && pasos++ < 60) raiz = propuestas[p.empresa + '|' + raiz].a;
    if (pasos >= 60 || raiz === p.id) return;
    var g = grupos[p.empresa + '|' + raiz] = grupos[p.empresa + '|' + raiz] || { empresa: p.empresa, raiz: raiz, papeles: [] };
    g.papeles.push(p);
  });
  return Object.keys(grupos).map(function (k) { return grupos[k]; }).sort(function (a, b) { return b.papeles.length - a.papeles.length || (a.raiz < b.raiz ? -1 : 1); });
}
// Junta varios papeles. Si el albarán con el que iría uno TAMBIÉN se está juntando, los dos acaban en el de más arriba
// (un anexo no puede tener anexos).
function juntarPapeles(papeles, propuestas, alAvanzar) {
  var juntando = {};
  papeles.forEach(function (p) { juntando[p.empresa + '|' + p.id] = true; });
  return enCadena(papeles, function (p) {
    var destino = p.a, pasos = 0;
    while (juntando[p.empresa + '|' + destino] && propuestas[p.empresa + '|' + destino] && pasos++ < 60) destino = propuestas[p.empresa + '|' + destino].a;
    if (pasos >= 60 || destino === p.id) return Promise.reject(new Error('Las propuestas se cruzan: ábrelo y decide a mano'));
    return rpc('panel_juntar_albaran', { p_empresa: p.empresa, p_id: p.id, p_principal: destino });
  }, alAvanzar);
}
// (2-dic-2026) «Deshacer» después de «Van juntos»: suelta lo recién juntado con la misma función que «Sacar del pack».
// Ojo: soltar apunta que no van juntos, así que el programa no los volverá a proponer (se dice en el aviso).
function deshacerJuntar(papeles) {
  if (!papeles || !papeles.length) return null;
  return { texto: 'Deshacer', hacer: function () {
    enCadena(papeles, function (p) { return rpc('panel_soltar_albaran', { p_empresa: p.empresa, p_id: p.id }); }).then(function (r) {
      avisoBreve('Deshecho: ' + (r.bien.length === 1 ? '1 papel vuelve a estar suelto' : r.bien.length + ' papeles vuelven a estar sueltos') +
        '. El programa ya no los propondrá: si alguno iba, júntalo arrastrándolo en Albaranes.' + (r.mal.length ? ' ' + r.mal.length + ' no se han podido soltar.' : ''), r.mal.length ? 'aviso' : null);
      cargar(false);
    });
  } };
}
// (2-dic-2026, auditoría) De qué empresa son los marcados, dicho ANTES de aplicar nada: «Vertex» o «3 empresas (JR 2, ...)».
// La revisión manual no es de ninguna empresa todavía.
function alcanceLote(cosas) {
  var n = {}, orden = [];
  (cosas || []).forEach(function (x) {
    var e = x.empresa && x.empresa !== '_revision' ? texto(x.empresa) : 'revisión manual (sin empresa)';
    if (!n[e]) { n[e] = 0; orden.push(e); } n[e]++;
  });
  if (!orden.length) return 'ninguna empresa';
  if (orden.length === 1) return orden[0];
  return orden.length + ' empresas (' + orden.sort().map(function (e) { return e + ' ' + n[e]; }).join(', ') + ')';
}
// Tras una acción en lote: se dice cuántos se han hecho, se vuelve a pedir la lista y, si alguno ha fallado, se explica
function finDelLote(r, hecho, deshacer) {
  S.marcados = {};
  S.focoPendiente = 'lote-marcar-todos-0'; S.focoAlternativo = 'chip-todo';      // (2-dic-2026, accesibilidad) el foco no vuelve al principio
  avisoBreve(r.bien.length + ' ' + hecho, null, r.bien.length ? deshacer : null);
  cargar(false);
  if (r.mal.length) return avisar((r.mal.length === 1 ? 'Uno no se ha podido hacer' : r.mal.length + ' no se han podido hacer') + '\n\n' +
    r.mal.map(function (e) { return e[0].id + ': ' + e[1]; }).join(' · '));
}

// «Clientes nuevos»: las facturas EMITIDAS paradas por ser a un cliente al que no se había facturado, juntas por empresa. Se
// marcan las que se conocen y sus facturas se dan por revisadas a la vez. Solo las que no llevan ningún otro aviso.
// (2-dic-2026) Los PROVEEDORES nuevos ya no van aquí (aquí se juntaba por nombre): van a «Proveedores por confirmar», por NIF.
function tarjetaEmpresasNuevas(v, lista) {
  var empresas = {}, orden = [];
  lista.forEach(function (x) {
    var e = empresaNueva(x); if (!e) return;
    if (!/a quien no se le ha facturado antes/.test(sinTildes(x.motivo))) return;       // solo clientes nuevos
    var k = sinTildes(x.nombre).replace(/[^a-z0-9]/g, '') || 'sin-nombre-' + x.id;
    if (!empresas[k]) { empresas[k] = { nombre: texto(x.nombre) || 'Sin nombre', facturas: [] }; orden.push(k); }
    empresas[k].facturas.push({ x: x, otros: e.otros });
  });
  if (!orden.length) return;
  var total = orden.reduce(function (n, k) { return n + empresas[k].facturas.length; }, 0);
  var hechas = {};                 // facturas ya dadas por revisadas desde esta ventana (al volver de una ficha no salen otra vez)
  function abrir() {
    orden.forEach(function (k) { empresas[k].facturas = empresas[k].facturas.filter(function (f) { return !hechas[f.x.empresa + '|' + f.x.id]; }); });
    var casillas = [];
    var listaEmpresas = h('ul', { class: 'lista-lote' }, orden.map(function (k, i) {
      var e = empresas[k], sueltas = e.facturas.filter(function (f) { return !f.otros.length; });
      var casilla = h('input', { type: 'checkbox', id: 'empresaNueva' + i, disabled: sueltas.length ? null : 'disabled', 'aria-describedby': sueltas.length ? null : 'porQueNo' + i });
      var item = h('li', {});
      casillas.push([casilla, sueltas, item]);
      return item;
    }));
    orden.forEach(function (k, i) {
      var e = empresas[k], casilla = casillas[i][0], item = casillas[i][2];
      [
        h('label', { class: 'empresa-nueva', for: 'empresaNueva' + i }, [casilla, h('b', {}, e.nombre), ' · ' + (e.facturas.length === 1 ? '1 factura' : e.facturas.length + ' facturas')]),
        // (9-dic-2026, la persona no entendía por qué no se podía marcar) se dice por qué la casilla está apagada
        casillas[i][1].length ? null : h('p', { class: 'nota-lote no-marcable', id: 'porQueNo' + i },
          'No se puede marcar aquí: ' + (e.facturas.length === 1 ? 'su factura lleva' : 'todas sus facturas llevan') +
          ' otro aviso. Ábrela, corrige o comprueba ese aviso y dale a «Marcar revisado».'),
        h('ul', {}, e.facturas.map(function (f) {
          var x = f.x;
          return h('li', {}, [
            documentoDeGrupo('facturas', { num_factura: x.numero, fecha: x.fecha, total: x.total, nombre: x.nombre, empresa: x.empresa }, x.id, x.empresa), ' · ' + x.empresa + ' ',
            f.otros.length ? h('span', { class: 'pill aviso' }, 'Se queda por revisar') : h('span', { class: 'pill ok' }, 'Se da por revisada'),
            f.otros.length ? h('span', { class: 'nota-lote' }, ' Lleva además: ' + f.otros.join('; ')) : null]);
        }))].forEach(function (hijo) { if (hijo) item.appendChild(hijo); });
    });
    var estado = h('span', { class: 'lote-estado', role: 'status' });
    var hacer = h('button', { type: 'button', class: 'boton revisar', id: 'aceptarEmpresasNuevas', onclick: async function () {
      var facturas = [];
      casillas.forEach(function (c) { if (c[0].checked) facturas = facturas.concat(c[1]); });
      if (!facturas.length) { estado.textContent = 'Marca primero las empresas que conoces.'; return; }
      if (!await confirmar('¿Dar por revisadas ' + (facturas.length === 1 ? 'la factura' : 'las ' + facturas.length + ' facturas') + ' de las empresas marcadas?\n\nA partir de ahora el programa ya no parará las facturas de esas empresas por ser nuevas. Marca solo empresas que conoces.',
        { si: 'Sí, las conozco', focoEnNo: true })) return;
      var marcadas = casillas.filter(function (c) { return c[0].checked; });
      hacer.disabled = true; casillas.forEach(function (c) { c[0].disabled = true; });
      enCadena(facturas, function (f) {
        return rpc('panel_guardar_ficha', { p_empresa: f.x.empresa, p_hoja: 'facturas', p_id: f.x.id, p_cambios: {}, p_esperados: { estado: 'Revisar' }, p_revisar: true });
      }, function (i, n) { estado.textContent = 'Guardando ' + i + ' de ' + n + '…'; }).then(function (r) {
        // (9-dic-2026, petición de la persona) La ventana YA NO SE CIERRA: los clientes hechos quedan marcados «Hecho» y se
        // puede seguir con los demás. La lista de detrás se pone al día sola.
        r.bien.forEach(function (f) { hechas[f.x.empresa + '|' + f.x.id] = true; });
        marcadas.forEach(function (c) {
          var todas = c[1].every(function (f) { return r.bien.indexOf(f) >= 0; });
          c[0].checked = false;
          if (todas) { c[2].classList.add('hecho'); c[1] = []; var l = c[2].querySelector('label'); if (l) l.appendChild(h('span', { class: 'pill ok' }, 'Hecho')); }
          else c[1] = c[1].filter(function (f) { return r.bien.indexOf(f) < 0; });
        });
        casillas.forEach(function (c) { c[0].disabled = c[1].length ? false : true; });
        var quedan = casillas.some(function (c) { return c[1].length; });
        hacer.disabled = !quedan;
        estado.textContent = r.bien.length + (r.bien.length === 1 ? ' factura dada por revisada.' : ' facturas dadas por revisadas.') +
          (r.mal.length ? ' ' + (r.mal.length === 1 ? 'Una no se ha podido hacer' : r.mal.length + ' no se han podido hacer') + ': ' + r.mal.map(function (e) { return e[0].x.id + ': ' + e[1]; }).join(' · ') : '') +
          (quedan ? ' Puedes seguir con los demás.' : ' Ya no queda ninguno. Puedes cerrar esta ventana.');
        avisoBreve(r.bien.length + (r.bien.length === 1 ? ' factura dada por revisada' : ' facturas dadas por revisadas'), r.mal.length ? 'aviso' : null);
        S.firmaDatos = null; cargar(false);
        var siguiente = casillas.filter(function (c) { return !c[0].disabled; })[0];
        (siguiente ? siguiente[0] : document.querySelector('#caja .cerrar-modal') || estado).focus();
      });
    } }, 'Conozco las marcadas: dar por revisadas sus facturas');
    abrirModal('Clientes nuevos', h('div', { class: 'empresas-nuevas-lista' }, [
      h('p', {}, 'El programa para la primera factura emitida a cada cliente nuevo. Marca SOLO los clientes que conoces: sus facturas se dan por revisadas y las siguientes ya no se pararán por este motivo.'),
      h('p', { class: 'sub' }, 'Las facturas que llevan además otro aviso (cuenta bancaria, importes, NIF…) no se tocan: siguen en Por revisar.'),
      listaEmpresas, h('div', { class: 'barra' }, [hacer, estado])]));
    fichaActual = { titulo: 'Clientes nuevos', id: 'Clientes nuevos', abrir: abrir };
    ponerMiniaturas(listaEmpresas);
  }
  v.appendChild(h('section', { class: 'tarjeta empresas-nuevas' }, [
    h('h2', { class: 'subtitulo' }, orden.length === 1 ? '1 cliente nuevo' : orden.length + ' clientes nuevos'),
    h('p', { class: 'sub' }, (total === 1 ? 'Hay 1 factura emitida parada' : 'Hay ' + total + ' facturas emitidas paradas') + ' por ser a un cliente al que el programa no había facturado. Si los conoces, puedes darlas por buenas todas a la vez.'),
    h('button', { type: 'button', class: 'boton principal', id: 'verEmpresasNuevas', 'data-foco': 'empresas-nuevas', onclick: abrir }, 'Ver los clientes nuevos')]));
}
// (2-dic-2026, petición de la persona) PROVEEDORES POR CONFIRMAR. Las facturas paradas por «Proveedor nuevo» se agrupan por
// NIF válido (nunca por nombre: dos empresas pueden llamarse casi igual y una sola se escribe de varias formas). Se confirma
// el proveedor UNA vez (panel_confirmar_proveedor) y el programa del ordenador vuelve a mirar CADA factura por separado
// (confirmar_proveedor.py): quita solo ese aviso y conserva los demás; solo pasa a procesada la que no lleve nada más que notas.
// Aquí se enseña lo PREVISTO con las mismas listas (NOTAS_SIN_RIESGO); lo que manda es lo que decida el programa.
// La cuenta bancaria nunca se ve: el servidor solo dice si cada factura trae cuenta y si es la de confianza.
var AVISO_PROVEEDOR_NUEVO = 'Proveedor nuevo para esta empresa: revisar antes de tramitar';
function previstoFactura(f, g) {
  var bloqueos = [], notas = [];
  avisosDe(f.motivo).forEach(function (p) {
    if (p === AVISO_PROVEEDOR_NUEVO) return;
    (NOTAS_SIN_RIESGO.test(sinTildes(p)) ? notas : bloqueos).push(p);
  });
  if (f.cuenta === 'sin_confianza') {
    if (g.cuentas_de_confianza || g.facturas_aceptadas) bloqueos.push('trae una cuenta bancaria que no es la de confianza de este proveedor');
    else if (g.cuentas_distintas > 1) bloqueos.push('sus facturas traen cuentas bancarias distintas: hay que confirmar cuál es la buena');
    else bloqueos.push('trae una cuenta bancaria nueva: compruébala y da la factura por buena desde su ficha');   // confirmar al proveedor no da por buena ninguna cuenta
  }
  return { bloqueos: bloqueos, notas: notas };
}
function frasesCuenta(g) {
  var conCuenta = g.facturas.filter(function (f) { return f.cuenta !== 'ninguna'; }).length;
  var otra = g.facturas.filter(function (f) { return f.cuenta === 'sin_confianza'; }).length;
  if (!conCuenta) return ['Sus facturas no traen cuenta bancaria.', ''];
  if (g.cuentas_de_confianza) return otra ? [otra + (otra === 1 ? ' factura trae' : ' facturas traen') + ' una cuenta distinta de la de confianza: seguirá' + (otra === 1 ? '' : 'n') + ' parada' + (otra === 1 ? '' : 's') + ' por la cuenta.', 'aviso']
                                          : ['Sus facturas traen la cuenta de confianza de este proveedor.', ''];
  if (g.facturas_aceptadas) return ['Tiene facturas aceptadas sin cuenta y ahora trae una: las que la traen seguirán paradas por la cuenta.', 'aviso'];
  if (g.cuentas_distintas > 1) return ['Sus facturas traen ' + g.cuentas_distintas + ' cuentas bancarias distintas: las que traen cuenta seguirán paradas hasta que alguien confirme cuál es la buena.', 'aviso'];
  return ['Sus facturas traen una cuenta bancaria nueva. Confirmar al proveedor no la da por buena: las que la traen seguirán en Por revisar hasta que compruebes la cuenta (por teléfono, por ejemplo) y aceptes la factura desde su ficha.', 'aviso'];
}
function tarjetaProveedoresPorConfirmar(v) {
  var caja = h('section', { class: 'tarjeta proveedores-confirmar', 'aria-label': 'Proveedores por confirmar', hidden: 'hidden' });
  v.appendChild(caja);
  var empresa = S.empresaRev;
  function pedir() {
    return rpc('panel_proveedores_por_confirmar').then(function (grupos) {
      return (grupos || []).filter(function (g) { return !empresa || g.facturas.some(function (f) { return f.empresa === empresa; }); });
    });
  }
  pedir().then(function (grupos) {
    if (!grupos.length) { caja.remove(); return; }
    var pendientes = grupos.filter(function (g) { return !g.confirmado; });
    var total = pendientes.reduce(function (n, g) { return n + g.facturas.length; }, 0);
    caja.textContent = ''; caja.hidden = false;
    if (!pendientes.length) {      // todos confirmados: el programa del ordenador aún no ha pasado por sus facturas
      caja.appendChild(h('h2', { class: 'subtitulo' }, 'Proveedores confirmados'));
      caja.appendChild(h('p', { class: 'sub' }, 'El programa está revisando sus facturas una a una; las que lleven otros avisos seguirán en Por revisar.'));
    } else {
      caja.appendChild(h('h2', { class: 'subtitulo' }, pendientes.length === 1 ? '1 proveedor por confirmar' : pendientes.length + ' proveedores por confirmar'));
      caja.appendChild(h('p', { class: 'sub' }, (total === 1 ? '1 factura está parada' : total + ' facturas están paradas') +
        ' porque su proveedor es nuevo. Están juntas por NIF: confirma cada proveedor una vez y el programa volverá a revisar sus facturas una a una.' +
        (empresa ? ' Se ven los proveedores con facturas de ' + empresa + ', con todas sus facturas del grupo.' : '')));
    }
    caja.appendChild(h('button', { type: 'button', class: 'boton principal', id: 'verProveedoresConfirmar', 'data-foco': 'proveedores-confirmar', onclick: function (ev) {
      // Siempre la lista de AHORA: se confirma sobre lo que hay, no sobre lo que había al cargar la página
      var boton = ev.currentTarget; boton.disabled = true;
      pedir().then(function (actuales) { boton.disabled = false; abrir(actuales); },
                   function (e) { boton.disabled = false; avisar('No se han podido cargar los proveedores por confirmar: ' + mensajeError(e)); });
    } }, 'Ver los proveedores'));
  }).catch(function (e) {
    if (/Could not find the function/i.test(String(e && e.message || ''))) { caja.remove(); return; }       // la base de datos aún no lo tiene
    caja.textContent = ''; caja.hidden = false; caja.appendChild(h('p', { class: 'sub' }, 'No se han podido cargar los proveedores por confirmar: ' + mensajeError(e)));
  });
  function abrir(grupos) {
    var lista = h('ul', { class: 'lista-lote lista-proveedores' }, grupos.map(function (g, i) {
      var nombres = (g.nombres || []).map(texto), cuenta = frasesCuenta(g);
      var previstos = g.facturas.map(function (f) { return previstoFactura(f, g); });
      var pasan = previstos.filter(function (p) { return !p.bloqueos.length; }).length;
      var estado = h('span', { class: 'lote-estado', role: 'status' });
      var boton = g.confirmado ? null : h('button', { type: 'button', class: 'boton revisar', 'data-nif': g.nif, onclick: async function () {
        var quien = (nombres[0] || 'sin nombre') + ' (NIF ' + g.nif + ')';
        if (!await confirmar('¿Confirmas que ' + quien + ' es un proveedor real de la empresa?\n\n' +
            'El programa volverá a revisar sus ' + g.facturas.length + (g.facturas.length === 1 ? ' factura' : ' facturas') + ' una a una: ' +
            (pasan === 1 ? '1 pasará' : pasan + ' pasarán') + ' a procesadas y ' + (g.facturas.length - pasan) + ' seguirán en Por revisar por otros avisos (cuenta bancaria, importes, repetidas…).' +
            '\n\nConfirmar al proveedor no aprueba ningún pago ni da por buena ninguna cuenta bancaria: las facturas con una cuenta que no es de confianza siguen en Por revisar.' + (nombres.length > 1 ? '\n\nOjo: aparece con ' + nombres.length + ' nombres distintos.' : ''),
            { si: 'Sí, lo conozco: confirmar', focoEnNo: true })) return;
        boton.disabled = true; estado.textContent = 'Confirmando…';
        rpc('panel_confirmar_proveedor', { p_nif: g.nif, p_facturas: g.facturas.map(function (f) { return f.empresa + '|' + f.id; }) }).then(function (r) {
          // (9-dic-2026, petición de la persona) La ventana YA NO SE CIERRA: este proveedor queda marcado como confirmado y
          // se sigue con el siguiente. La lista de detrás se pone al día sola.
          g.confirmado = true;
          var hecho = (r && r.ya_estaba ? 'Ya estaba confirmado' : 'Confirmado') + ': el programa revisará sus facturas en uno o dos minutos.';
          boton.replaceWith(h('span', { class: 'pill ok' }, 'Confirmado'));
          estado.textContent = hecho; item.classList.add('hecho');
          avisoBreve((r && r.ya_estaba ? 'Ese proveedor ya estaba confirmado' : 'Proveedor confirmado') + '. El programa revisará sus facturas en uno o dos minutos; las que lleven otros avisos seguirán en Por revisar.');
          contarQuedan();
          S.firmaDatos = null;          // la lista de Por revisar no cambia todavía, pero la tarjeta sí: se repinta (detrás)
          cargar(false);
          // el foco pasa al siguiente proveedor por confirmar; si no queda ninguno, a «Cerrar»
          var siguiente = lista.querySelector('.grupo-proveedor:not(.hecho) button[data-nif]');
          (siguiente || document.querySelector('#caja .cerrar-modal') || estado).focus();
        }, function (e) { boton.disabled = false; estado.textContent = 'No se ha confirmado: ' + mensajeError(e); });
      } }, 'Confirmar proveedor');
      var item = h('li', { class: 'grupo-proveedor' + (g.confirmado ? ' hecho' : '') }, [
        h('div', { class: 'cabecera-proveedor' }, [h('b', {}, nombres.join(' / ') || 'Sin nombre'), ' · NIF ', h('span', { class: 'nif' }, g.nif),
          ' · ' + (g.facturas.length === 1 ? '1 factura' : g.facturas.length + ' facturas'),
          nombres.length > 1 ? h('span', { class: 'pill aviso' }, 'Aparece con ' + nombres.length + ' nombres') : null,
          g.confirmado ? h('span', { class: 'pill ok' }, 'Confirmado: el programa está revisando sus facturas') : null]),
        h('p', { class: 'nota-lote' + (cuenta[1] ? ' aviso-cuenta' : '') }, cuenta[0]),
        h('ul', {}, g.facturas.map(function (f, j) {
          var p = previstos[j];
          return h('li', {}, [documentoDeGrupo('facturas', { num_factura: f.numero, fecha: f.fecha, total: f.total, nombre: f.nombre, empresa: f.empresa }, f.id, f.empresa), ' · ' + f.empresa + ' ',
            p.bloqueos.length ? h('span', { class: 'pill aviso' }, 'Seguirá en Por revisar') : h('span', { class: 'pill ok' }, 'Pasará a procesada'),
            p.bloqueos.length ? h('span', { class: 'nota-lote' }, ' Motivo: ' + p.bloqueos.join('; ')) : null,
            p.notas.length ? h('span', { class: 'nota-lote' }, ' Notas (no paran): ' + p.notas.join('; ')) : null]);
        })),
        boton ? h('div', { class: 'barra' }, [boton, estado]) : null]);
      return item;
    }));
    var quedan = h('p', { class: 'lote-estado quedan-proveedores', role: 'status' });
    function contarQuedan() {
      var n = grupos.filter(function (g) { return !g.confirmado; }).length;
      quedan.textContent = n ? (n === 1 ? 'Queda 1 proveedor por confirmar.' : 'Quedan ' + n + ' proveedores por confirmar.') : 'Ya no queda ningún proveedor por confirmar. Puedes cerrar esta ventana.';
    }
    contarQuedan();
    abrirModal('Proveedores por confirmar', h('div', { class: 'empresas-nuevas-lista' }, [
      h('p', {}, 'El programa para la primera factura de cada proveedor para que nadie cuele una factura falsa. Confirma SOLO los proveedores que conoces o has comprobado.'),
      h('p', { class: 'sub' }, 'Al confirmar, cada factura se vuelve a revisar por separado: se quita el aviso de proveedor nuevo y se conservan todos los demás. Lo previsto se calcula aquí; lo decide el programa del ordenador. La ventana se queda abierta para seguir con el siguiente. Pulsa una factura para verla; desde ella, «← Volver» trae aquí.'),
      quedan, lista]));
    // abrir una factura desde aquí y volver: se vuelve a pedir la lista de ahora
    fichaActual = { titulo: 'Proveedores por confirmar', id: 'Proveedores por confirmar', abrir: function () {
      pedir().then(abrir, function (e) { avisar('No se han podido cargar los proveedores por confirmar: ' + mensajeError(e)); });
    } };
    ponerMiniaturas(lista);
  }
}
// «Pack por confirmar», por grupos: cada tarjeta es un albarán con todos los papeles que el programa cree que van con él.
function tarjetasDePacks(v, propuestas) {
  var grupos = gruposDePacks(propuestas); if (!grupos.length) return;
  var fuertes = Object.keys(propuestas).map(function (k) { return propuestas[k]; }).filter(function (p) { return p.fuerza === 'fuerte'; });
  var caja = h('section', { class: 'grupos-pack' }), ids = [], estados = {};
  // (2-dic-2026, petición de la persona) Descartar un papel como COPIA desde aquí, sin abrir su ficha: la misma función
  // del servidor que «Es el mismo papel repetido» de la ficha (panel_descartar). Se descarta el papel de la fila y se
  // queda el albarán con el que iría. «Deshacer» solo cuando es exacto: el papel estaba en Procesado y no llevaba anexos.
  async function descartarCopia(p, boton) {
    if (!await confirmar('¿Descartar ' + p.id + ' porque es el mismo papel que ' + p.a + '?\n\nSe queda ' + p.a + '. El descartado no se borra: queda como Descartado y se ve en Albaranes, en «Descartados».',
      { si: 'Descartar la copia', peligro: true })) return;
    boton.disabled = true;
    rpc('panel_descartar', { p_empresa: p.empresa, p_hoja: 'albaranes', p_id: p.id }).then(function (r) {
      var sueltos = r && r.anexos_sueltos ? ' Se han soltado los papeles que iban con él (' + r.anexos_sueltos + ').' : '';
      var exacto = estados[p.id] === 'Procesado' && !(r && r.anexos_sueltos);
      avisoBreve('Descartado ' + p.id + ': era el mismo papel que ' + p.a + '.' + sueltos, null, exacto ? { texto: 'Deshacer', hacer: function () {
        rpc('panel_guardar_ficha', { p_empresa: p.empresa, p_hoja: 'albaranes', p_id: p.id, p_cambios: {}, p_esperados: { estado: 'Descartado' }, p_revisar: true })
          .then(function () { avisoBreve('Deshecho: ' + p.id + ' vuelve a estar como antes.'); cargar(false); })
          .catch(function (err) { avisoBreve(mensajeError(err), 'aviso'); });
      } } : null);
      cargar(false);
    }).catch(function (err) { boton.disabled = false; avisoBreve(mensajeError(err), 'aviso'); });
  }
  function enlace(id, empresa) {
    ids.push(id);
    // (9-dic-2026) con su miniatura y su nombre (antes solo el ID); el nombre llega en cuanto se sabe
    var nombre = h('span', { class: 'nombre-papel' }, etiquetaDocumento('albaranes', null, id));      // el nombre llega abajo (buscarDocumentos)
    return h('button', { type: 'button', class: 'boton enlace enlace-doc', 'data-doc': id, title: 'Abrir ese albarán', onclick: function () { abrirDocumento(id, 'albaranes', empresa); } },
      [cajaMiniatura('albaranes', id), nombre]);
  }
  caja.appendChild(h('h2', { class: 'subtitulo' }, 'Por grupos'));
  caja.appendChild(h('p', { class: 'sub' }, 'Cada tarjeta reúne los papeles que el programa cree que van con un mismo albarán. Vienen marcados los que comparten número o referencia; los de indicio flojo (solo el mismo destino, o un número parecido) vienen sin marcar. Mira los nombres, cambia las marcas si hace falta y pulsa «Van juntos».'));
  if (fuertes.length > 1) caja.appendChild(h('div', { class: 'barra' }, h('button', { type: 'button', class: 'boton principal', id: 'juntarMismoNumero', onclick: async function (e) {
    if (!await confirmar('¿Juntar de una vez los ' + fuertes.length + ' papeles que tienen el mismo número que su albarán?\n\nCada uno queda como anexo de ese albarán (otra hoja o una copia del mismo). Se puede deshacer justo después con «Deshacer», o más tarde en la ficha con «Soltar del pack».', { si: 'Juntarlos' })) return;
    e.target.disabled = true;
    juntarPapeles(fuertes, propuestas).then(function (r) { return finDelLote(r, r.bien.length === 1 ? 'papel juntado con su albarán' : 'papeles juntados con su albarán', deshacerJuntar(r.bien)); });
  } }, 'Juntar de una vez los ' + fuertes.length + ' que tienen el mismo número')));
  grupos.forEach(function (g) {
    var casillas = [];
    var papeles = h('ul', { class: 'lista-lote' }, g.papeles.map(function (p) {
      var casilla = h('input', { type: 'checkbox', 'aria-label': 'Juntar ' + p.id });
      casilla.checked = p.fuerza === 'fuerte' || p.fuerza === 'media';
      casillas.push([casilla, p]);
      var razon = p.motivo.split(p.a).join('ese albarán');
      return h('li', {}, [casilla, ' ', enlace(p.id, p.empresa), ' ', h('span', { class: 'pill ' + NOMBRE_FUERZA[p.fuerza][1] }, NOMBRE_FUERZA[p.fuerza][0]),
        h('span', { class: 'nota-lote' }, ' ' + razon + (p.a === g.raiz ? '' : ' (iría con ' + p.a + ')')), ' ',
        h('button', { type: 'button', class: 'boton enlace suelto es-copia', 'data-copia': p.id, 'aria-label': 'Es una copia: descartar ' + p.id,
          title: 'Este papel es la misma hoja que ' + p.a + ' (repetida): se descarta este y se queda aquel', onclick: function (e) { descartarCopia(p, e.currentTarget); } },
          'Es una copia: descartarla')]);
    }));
    function marcados() { return casillas.filter(function (c) { return c[0].checked; }).map(function (c) { return c[1]; }); }
    var estado = h('span', { class: 'lote-estado', role: 'status' });
    function ocupar(b) { b.disabled = true; casillas.forEach(function (c) { c[0].disabled = true; }); }
    caja.appendChild(h('section', { class: 'tarjeta grupo-pack' }, [
      h('h3', {}, [(g.papeles.length === 1 ? '1 papel que iría con ' : g.papeles.length + ' papeles que irían con '), enlace(g.raiz, g.empresa)]),
      papeles,
      h('div', { class: 'barra' }, [
        h('button', { type: 'button', class: 'boton principal juntar-grupo', onclick: function (e) {
          var m = marcados(); if (!m.length) { estado.textContent = 'Marca primero los papeles que van juntos.'; return; }
          ocupar(e.target);
          juntarPapeles(m, propuestas, function (i, n) { estado.textContent = 'Juntando ' + i + ' de ' + n + '…'; })
            .then(function (r) { return finDelLote(r, r.bien.length === 1 ? 'papel juntado con su albarán' : 'papeles juntados con su albarán', deshacerJuntar(r.bien)); });
        } }, 'Van juntos'),
        h('button', { type: 'button', class: 'boton rechazar-grupo', onclick: async function (e) {
          var m = marcados(); if (!m.length) { estado.textContent = 'Marca primero los papeles que no tienen que ver.'; return; }
          if (!await confirmar('¿Anotar que ' + (m.length === 1 ? 'el papel marcado no va' : 'los ' + m.length + ' papeles marcados no van') + ' con ese albarán?\n\nEl programa no lo volverá a proponer.', { si: 'No tienen que ver' })) return;
          ocupar(e.target);
          enCadena(m, function (p) { return rpc('panel_rechazar_pack', { p_empresa: p.empresa, p_id: p.id }); })
            .then(function (r) { return finDelLote(r, r.bien.length === 1 ? 'propuesta rechazada' : 'propuestas rechazadas'); });
        } }, 'No tienen que ver'), estado])]));
  });
  v.appendChild(caja);
  // Los papeles se nombran como en el resto del panel (quién · número · fecha · destino), con el ID al lado
  buscarDocumentos(ids, ['albaranes']).then(function (vistos) {
    [].forEach.call(caja.querySelectorAll('[data-doc]'), function (e) {
      var d = vistos[e.getAttribute('data-doc')]; if (!d) return;
      estados[d.fila.id_doc] = d.fila.estado;
      var hueco = e.querySelector('.nombre-papel') || e;            // (9-dic-2026) solo el nombre: la miniatura se queda
      hueco.textContent = ''; hueco.appendChild(etiquetaDocumento('albaranes', d.fila, d.fila.id_doc));
    });
  });
  ponerMiniaturas(caja);
}

function vRevision(v, lista) {
  var tipos = ['', 'Factura a revisar', 'Albarán a revisar', 'Albarán sin factura', 'Pack por confirmar', 'Ticket a revisar', 'Revisión manual'];
  if (S.filtro && !lista.some(function (x) { return x.tipo === S.filtro; })) S.filtro = '';   // se vació ese grupo: volver a "Todo"
  var puede = puedeSubir(), propuestas = propuestasDePack(lista);
  S.marcados = S.marcados || {};
  // Un albarán con avisos Y con una propuesta de pack salía dos veces en «Todo». Ahora sale una, con la propuesta detrás
  // del motivo (en «Pack por confirmar» sigue saliendo: allí se decide el pack).
  var conAviso = {};
  lista.forEach(function (x) { if (x.tipo === 'Albarán a revisar') conAviso[x.empresa + '|' + x.id] = true; });
  function repetida(x) { return x.tipo === 'Pack por confirmar' && !!conAviso[x.empresa + '|' + x.id]; }
  // (23-nov-2026, accesibilidad) los chips dicen cuál está elegido (aria-pressed; antes solo se veía por el color) y el
  // foco se queda en el pulsado al repintar (data-foco)
  v.appendChild(h('div', { class: 'barra' }, h('div', { class: 'chips', role: 'group', 'aria-label': 'Qué tipo de pendiente' }, tipos.map(function (t) {
    var n = lista.filter(function (x) { return t ? x.tipo === t : !repetida(x); }).length;
    return t && !n ? null : h('button', { type: 'button', class: S.filtro === t ? 'activo' : '', 'aria-pressed': S.filtro === t ? 'true' : 'false', 'data-foco': 'chip-' + (t || 'todo'),
      onclick: function () { S.filtro = t; S.motivo = ''; pintar(); } }, (t || 'Todo') + ' (' + n + ')');
  }))));
  var enviados = SUBIDAS.filter(function (s) { return /^tachado_/.test(s.nombre); });
  if (enviados.length) {
    v.appendChild(h('section', { class: 'tarjeta enviados-tachado' }, [h('h2', { class: 'subtitulo' }, 'Enviados a la IA'),     // (23-nov-2026, accesibilidad) h2: va justo debajo del h1
      h('p', { class: 'sub' }, 'El servicio los lee en un minuto. Cuando estén leídos, pulsa "Abrir" para revisar y corregir sus datos.'),
      h('ul', { id: 'listaSubidas', class: 'lista-subidas' })]));
    setTimeout(pintarSubidas, 0);
  }
  var delTipo = lista.filter(function (x) { return S.filtro ? x.tipo === S.filtro : !repetida(x); });
  // (2-dic-2026, maqueta «Por revisar») cuántos documentos necesitan una comprobación y un botón para empezar por el primero
  // (al guardar o descartar, la ficha pasa sola al siguiente: trasRevisar)
  var cab = v.querySelector('.cab-vista'), totalRevisar = lista.filter(function (x) { return !repetida(x); }).length;
  if (cab && totalRevisar) {
    var resumen = cab.querySelector('.sub');
    if (resumen) resumen.textContent = totalRevisar + (totalRevisar === 1 ? ' documento necesita' : ' documentos necesitan') + ' una comprobación. Ábrelos, corrige lo que haga falta y márcalos como revisados.';
    cab.appendChild(h('button', { type: 'button', class: 'boton principal empezar-revisar', 'data-foco': 'empezar-revisar', onclick: function () {
      var primera = v.querySelector('.tabla tbody tr.abrible .abrir-fila'); if (primera) primera.click();
    } }, 'Revisar pendientes'));          // (3-dic-2026) la misma acción dominante que en Inicio
  }
  // (2-dic-2026) Filtro por empresa: en Inicio, «N por revisar» de una empresa llevaba a la lista de todas
  var porEmpresa = {};
  delTipo.forEach(function (x) { if (x.empresa && x.empresa !== '_revision') porEmpresa[x.empresa] = (porEmpresa[x.empresa] || 0) + 1; });
  if (S.empresaRev && !porEmpresa[S.empresaRev]) S.empresaRev = '';
  if (S.empresaRev) delTipo = delTipo.filter(function (x) { return x.empresa === S.empresaRev; });
  // Filtro por motivo (27-nov-2026): los grupos salen de lo que hay en la lista, con cuántos tiene cada uno
  var cuantos = {};
  delTipo.forEach(function (x) { motivosDe(x).forEach(function (m) { cuantos[m] = (cuantos[m] || 0) + 1; }); });
  if (S.motivo && !cuantos[S.motivo]) S.motivo = '';
  var filas = delTipo.filter(function (x) { return !S.motivo || motivosDe(x).indexOf(S.motivo) >= 0; });
  // (3-dic-2026, prototipo de diseño) La explicación, plegada: se lee cuando hace falta y no empuja la lista hacia abajo
  v.appendChild(h('details', { class: 'ayuda-plegable' }, [h('summary', {}, '¿Por qué está aquí cada documento?'),
    h('p', { class: 'sub' }, 'Un albarán solo aparece aquí si lleva más de ' + DIAS_AVISO_ALBARAN + ' días sin su factura: es normal que el albarán llegue antes. ' +
    'Para quitar un documento de esta lista pulsa "Marcar revisado y siguiente" o "Descartar".')]));
  if (!filas.length) { v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay nada pendiente de revisar.')); return; }
  var nombresMotivo = Object.keys(cuantos).sort(function (a, b) { return cuantos[b] - cuantos[a] || (a < b ? -1 : 1); });
  var filtros = [];
  var nombresEmpresa = Object.keys(porEmpresa).sort();
  if (nombresEmpresa.length > 1 || S.empresaRev) {
    var selEmpresa = h('select', { id: 'empresaRevision', 'data-foco': 'sel-empresa' }, [h('option', { value: '' }, 'Todas las empresas')].concat(
      nombresEmpresa.map(function (m) { return h('option', { value: m }, m + ' (' + porEmpresa[m] + ')'); })));
    selEmpresa.value = S.empresaRev || '';
    selEmpresa.addEventListener('change', function () { S.empresaRev = selEmpresa.value; S.motivo = ''; S.focoPendiente = 'sel-empresa'; pintar(); });
    filtros.push(h('label', { class: 'campo-lote' }, ['Empresa: ', selEmpresa]));
  }
  if (nombresMotivo.length > 1) {
    var selMotivo = h('select', { id: 'motivoRevision', 'data-foco': 'sel-motivo' }, [h('option', { value: '' }, 'Todos los motivos')].concat(
      nombresMotivo.map(function (m) { return h('option', { value: m }, m + ' (' + cuantos[m] + ')'); })));
    selMotivo.value = S.motivo || '';
    selMotivo.addEventListener('change', function () { S.motivo = selMotivo.value; S.focoPendiente = 'sel-motivo'; pintar(); });
    filtros.push(h('label', { class: 'campo-lote' }, ['Ver solo los de un motivo: ', selMotivo]));
  }
  if (filtros.length) v.appendChild(h('div', { class: 'barra' }, filtros));
  // (2-dic-2026, auditoría) Con una empresa elegida, las tarjetas tampoco enseñan (ni dejan aplicar) nada de las demás
  function deLaEmpresa(x) { return !S.empresaRev || x.empresa === S.empresaRev; }
  if (puede && !S.motivo && (!S.filtro || S.filtro === 'Factura a revisar')) { tarjetaProveedoresPorConfirmar(v); tarjetaEmpresasNuevas(v, lista.filter(deLaEmpresa)); }
  if (puede && S.filtro === 'Pack por confirmar') {
    var propuestasVistas = {};
    Object.keys(propuestas).forEach(function (k) { if (deLaEmpresa(propuestas[k])) propuestasVistas[k] = propuestas[k]; });
    tarjetasDePacks(v, propuestasVistas);
  }

  // ---- Marcar varios y decidir de una vez ----
  function marcable(x) { return puede && !(ENVIADOS_TACHADO[x.id] && x.tipo === 'Revisión manual'); }
  var marcables = filas.filter(marcable), ocupado = false, barras = [];
  function elegidos() { return marcables.filter(function (x) { return S.marcados[claveRevision(x)]; }); }
  function pintarBarras() {
    var e = elegidos(), n = e.length;
    var revisables = e.filter(function (x) { return x.tipo === 'Factura a revisar' || x.tipo === 'Albarán a revisar' || x.tipo === 'Ticket a revisar'; });
    // (2-dic-2026) los tickets también, con la misma función que su ficha; un ticket del que no se lee el total es un aviso de importes
    var seguros = revisables.filter(function (x) { var m = sinTildes(x.motivo); return !NO_EN_LOTE.test(m) && !(x.hoja === 'tickets' && /no se lee el total/.test(m)); });
    var descartables = e.filter(function (x) { return x.tipo !== 'Pack por confirmar' && x.tipo !== 'Albarán sin factura'; });
    var sinFactura = e.filter(function (x) { return x.tipo === 'Albarán sin factura'; });
    var packsMarcados = e.filter(function (x) { return x.tipo === 'Pack por confirmar' && propuestas[x.empresa + '|' + x.id]; });
    var numeroBarra = 0;
    function boton(textoBoton, clase, hacer) { return h('button', { type: 'button', class: 'boton ' + clase, 'data-foco': 'lote-' + clase.split(' ').pop() + '-' + numeroBarra, disabled: ocupado ? 'disabled' : null, onclick: hacer }, textoBoton); }
    function lanzar(nombre, cosas, hacer, hecho) {
      ocupado = true; pintarBarras();
      return enCadena(cosas, hacer, function (i, total) { barras.forEach(function (b) { var s = b.querySelector('.lote-estado'); if (s) s.textContent = nombre + ' ' + i + ' de ' + total + '…'; }); })
        .then(function (r) { return finDelLote(r, hecho); });
    }
    barras.forEach(function (b, nb) {
      numeroBarra = nb;
      b.textContent = '';
      b.appendChild(boton(n === marcables.length && n ? 'Quitar las marcas' : 'Marcar todos (' + marcables.length + ')', 'marcar-todos', function () {
        var quitar = n === marcables.length;
        marcables.forEach(function (x) { if (quitar) delete S.marcados[claveRevision(x)]; else S.marcados[claveRevision(x)] = true; });
        v.querySelectorAll('input.marca-fila').forEach(function (c) { c.checked = !quitar; });
        pintarBarras();
        // (2-dic-2026, accesibilidad) el botón se vuelve a pintar: el foco se queda en él y el lector dice cuántos hay marcados
        var otra = barras[nb] && barras[nb].querySelector('.marcar-todos'); if (otra) otra.focus();
        anunciar(quitar ? 'Ninguno marcado' : marcables.length + ' marcados');
      }));
      if (!n) { b.appendChild(h('span', { class: 'lote-estado' }, 'Marca varios documentos para decidir sobre todos a la vez.')); return; }
      b.appendChild(h('span', { class: 'lote-estado', role: 'status' }, (n === 1 ? '1 marcado' : n + ' marcados') + ' · ' + alcanceLote(e) + ':'));
      if (revisables.length) b.appendChild(boton('Dar por revisados (' + seguros.length + ')', 'revisar lote-revisar', async function () {
        var fuera = revisables.length - seguros.length;
        if (!seguros.length) { await avisar('Estos documentos hay que abrirlos uno a uno\n\nLlevan un aviso de cuenta bancaria, de documento repetido o de importes que no cuadran: eso no se da por bueno sin mirarlo.'); return; }
        if (!await confirmar('¿Dar por revisados ' + (seguros.length === 1 ? 'este documento' : 'estos ' + seguros.length + ' documentos') + ' sin abrirlos?\n\nAfecta a: ' + alcanceLote(seguros) + '. Quedan como Procesado, con los datos que tienen ahora.' +
          (fuera ? ' ' + fuera + ' no se toca' + (fuera === 1 ? '' : 'n') + ': lleva' + (fuera === 1 ? '' : 'n') + ' un aviso de cuenta bancaria, de repetido o de importes y hay que abrirlo' + (fuera === 1 ? '' : 's') + '.' : ''),
          { si: 'Dar por revisados', focoEnNo: true })) return;
        lanzar('Guardando', seguros, function (x) {
          if (x.hoja === 'tickets') return rpc('panel_guardar_ticket', { p_id: x.id, p_cambios: {}, p_revisado: true });
          return rpc('panel_guardar_ficha', { p_empresa: x.empresa, p_hoja: x.hoja, p_id: x.id, p_cambios: {}, p_esperados: { estado: 'Revisar' }, p_revisar: true });
        }, seguros.length === 1 ? 'documento dado por revisado' : 'documentos dados por revisados');
      }));
      if (sinFactura.length) b.appendChild(boton('Seguir esperando la factura (' + sinFactura.length + ')', 'lote-esperar', async function () {
        if (!await confirmar('¿Seguir esperando la factura de ' + (sinFactura.length === 1 ? 'este albarán' : 'estos ' + sinFactura.length + ' albaranes') + '?\n\nAfecta a: ' + alcanceLote(sinFactura) + '. Salen de esta lista y el programa volverá a avisar más adelante si la factura sigue sin llegar. No cambia nada más.', { si: 'Seguir esperando' })) return;
        lanzar('Anotando', sinFactura, function (x) { return rpc('panel_posponer_aviso_albaran', { p_empresa: x.empresa, p_id: x.id }); },
          sinFactura.length === 1 ? 'albarán sigue esperando su factura' : 'albaranes siguen esperando su factura');
      }));
      if (descartables.length) b.appendChild(boton('Descartar (' + descartables.length + ')', 'peligro lote-descartar', async function () {
        if (!await confirmar('¿Descartar ' + (descartables.length === 1 ? 'este documento' : 'estos ' + descartables.length + ' documentos') + '?\n\nAfecta a: ' + alcanceLote(descartables) + '. No se borran: quedan como Descartado y se pueden volver a ver en Facturas, Albaranes o Tickets, con el filtro «Descartados».',
          { si: 'Descartar', peligro: true })) return;
        lanzar('Descartando', descartables, function (x) {
          return x.hoja === 'tickets' ? rpc('panel_descartar_ticket', { p_id: x.id }) : rpc('panel_descartar', { p_empresa: x.empresa, p_hoja: x.hoja, p_id: x.id });
        }, descartables.length === 1 ? 'documento descartado' : 'documentos descartados');
      }));
      // «Volver a leer» varios de revisión manual (27-nov-2026: una tarde con la clave de la IA mal dejó 21 sin leer).
      // Una tabla de precios sin remitente comprobado no entra aquí: darla por buena se decide una a una, en su ficha.
      var releibles = e.filter(function (x) { return x.tipo === 'Revisión manual' && !/^Tabla de precios (en un correo|de un remitente)/.test(texto(x.motivo)); });
      if (releibles.length) b.appendChild(boton('Volver a leer (' + releibles.length + ')', 'lote-releer', async function () {
        if (!await confirmar('¿Volver a leer ' + (releibles.length === 1 ? 'este documento' : 'estos ' + releibles.length + ' documentos') + '?\n\nAfecta a: ' + alcanceLote(releibles) + '. El programa los lee otra vez tal como llegaron, con el mismo tachado automático. Tarda uno o dos minutos y cada lectura cuesta unos céntimos de IA.',
          { si: 'Volver a leer' })) return;
        lanzar('Pidiendo', releibles, function (x) { return rpc('panel_reintentar_revision', { p_rev: x.id }); },
          releibles.length === 1 ? 'documento se volverá a leer en uno o dos minutos' : 'documentos se volverán a leer en uno o dos minutos');
      }));
      if (packsMarcados.length) {
        var papeles = packsMarcados.map(function (x) { return propuestas[x.empresa + '|' + x.id]; });
        b.appendChild(boton('Van juntos (' + papeles.length + ')', 'principal lote-juntar', async function () {
          if (!await confirmar('¿Juntar ' + (papeles.length === 1 ? 'este papel' : 'estos ' + papeles.length + ' papeles') + ' con el albarán que propone el programa?\n\nAfecta a: ' + alcanceLote(packsMarcados) + '. Cada uno queda como anexo del albarán que dice su fila. Se puede deshacer justo después con «Deshacer», o más tarde en la ficha con «Soltar del pack».',
            { si: 'Van juntos' })) return;
          ocupado = true; pintarBarras();
          juntarPapeles(papeles, propuestas).then(function (r) { return finDelLote(r, r.bien.length === 1 ? 'papel juntado con su albarán' : 'papeles juntados con su albarán', deshacerJuntar(r.bien)); });
        }));
        b.appendChild(boton('Son copias: descartar (' + papeles.length + ')', 'peligro lote-copias', async function () {
          if (!await confirmar('¿Descartar ' + (papeles.length === 1 ? 'este papel' : 'estos ' + papeles.length + ' papeles') + ' porque ' + (papeles.length === 1 ? 'es una copia' : 'son copias') + ' del albarán propuesto?\n\nAfecta a: ' + alcanceLote(packsMarcados) + '. Se descarta el papel de cada fila, NO el albarán con el que iría. No se borran: quedan como Descartado y se ven en Albaranes, en «Descartados».',
            { si: 'Descartar las copias', peligro: true })) return;
          lanzar('Descartando', papeles, function (q) { return rpc('panel_descartar', { p_empresa: q.empresa, p_hoja: 'albaranes', p_id: q.id }); },
            papeles.length === 1 ? 'copia descartada' : 'copias descartadas');
        }));
        b.appendChild(boton('No van juntos (' + papeles.length + ')', 'lote-rechazar', async function () {
          if (!await confirmar('¿Anotar que ' + (papeles.length === 1 ? 'este papel no va' : 'estos ' + papeles.length + ' papeles no van') + ' con el albarán propuesto?\n\nAfecta a: ' + alcanceLote(packsMarcados) + '. El programa no lo volverá a proponer.', { si: 'No van juntos' })) return;
          lanzar('Anotando', papeles, function (p) { return rpc('panel_rechazar_pack', { p_empresa: p.empresa, p_id: p.id }); }, papeles.length === 1 ? 'propuesta rechazada' : 'propuestas rechazadas');
        }));
      }
    });
  }
  function barraLote() { var b = h('div', { class: 'barra lote', role: 'group', 'aria-label': 'Acciones sobre los documentos marcados' }); barras.push(b); return b; }
  if (marcables.length) v.appendChild(barraLote());

  // (2-dic-2026, auditoría y maqueta «Por revisar») Una fila se reconoce de un vistazo: QUÉ documento (quién y su número;
  // debajo, la fecha y el importe), de qué EMPRESA y QUÉ REVISAR. Antes eran siete columnas y el motivo quedaba al final,
  // fuera de la pantalla en un portátil. Los datos son los mismos; solo cambia dónde van.
  function celdaDocumento(x) {
    var que = x.hoja === 'tickets' ? 'Ticket' : x.hoja === 'revision' ? (x.numero || 'Sin leer') : (x.numero || 'sin número');
    var quien = texto(x.nombre).trim(), detalle = [fecha(x.fecha), x.total === null || x.total === undefined || x.total === '' ? '' : euros(x.total)].filter(Boolean).join(' · ');
    return h('span', { class: 'nombre-doc doc-revision' }, [quien ? h('b', { class: 'quien' }, quien) : null, quien ? ' · ' : null, que, h('small', { class: 'id-doc' }, x.id),
      detalle ? h('span', { class: 'detalle-doc' }, detalle) : null]);
  }
  // Los avisos que nunca se dan por buenos sin mirarlos (cuenta bancaria, repetido, importes: NO_EN_LOTE) van en amarillo,
  // el color de las incidencias
  function celdaQueRevisar(x) {
    var enviado = ENVIADOS_TACHADO[x.id] && x.tipo === 'Revisión manual';
    // (3-dic-2026, prototipo de diseño) Primero el motivo (lo que hay que hacer); detrás, en pequeño y sin color, qué
    // clase de pendiente es. Antes la etiqueta («Factura a revisar») iba delante y repetía lo que ya dice el documento.
    var CORTO = { 'Factura a revisar': 'Factura', 'Albarán a revisar': 'Albarán', 'Albarán sin factura': 'Sin factura', 'Pack por confirmar': 'Pack', 'Ticket a revisar': 'Ticket', 'Revisión manual': 'Revisión manual' };
    var pill = enviado ? h('span', { class: 'pill ok' }, 'Enviado a la IA') : h('span', { class: 'pill tipo-pendiente', title: x.tipo }, CORTO[x.tipo] || x.tipo);
    var motivo = enviado ? 'Copia tachada enviada: se está leyendo (tarda un minuto)' : celdaMotivo(x);
    var grave = !enviado && NO_EN_LOTE.test(sinTildes(texto(x.motivo)));
    return h('span', { class: 'que-revisar' }, [h('span', { class: 'motivo-revision' + (grave ? ' incidencia' : '') }, motivo), ' ', pill]);
  }
  // "Pack por confirmar": el programa escribe "¿Va con VTX-0069 · motivo?". Se enseña con el nombre de ese albarán.
  var packs = [];
  function celdaMotivo(x) {
    var m = x.tipo === 'Pack por confirmar' && PROPUESTA_PACK_RE.exec(texto(x.motivo));
    if (!m) {
      // En «Todo», el albarán con avisos que además tiene una propuesta de pack la lleva detrás (ya no sale dos veces)
      var suya = !S.filtro && x.tipo === 'Albarán a revisar' && propuestas[x.empresa + '|' + x.id];
      return suya ? h('span', {}, [texto(x.motivo), h('br'), h('span', { class: 'ademas-pack' }, ['Además: ', celdaMotivo(suya.x)])]) : x.motivo;
    }
    var hueco = h('span', {}, x.motivo); packs.push([hueco, m[1], m[2] || '', x.empresa]);
    return hueco;
  }
  tabla(v, ['Documento', 'Empresa', { t: 'Qué revisar', largo: 1 }, { t: 'Abrir', abrir: 1 }], filas.map(function (x) {
    return { clave: x.hoja + '|' + x.empresa + '|' + x.id + '|' + x.tipo, mini: { hoja: x.hoja, id: x.id }, abrir: function () { if (x.hoja === 'tickets') { abrirDesdeHistorial({ hoja: 'tickets', id_doc: x.id }); return; }
        abrirFichaPorId(x.hoja === 'facturas' ? 'Factura' : x.hoja === 'albaranes' ? 'Albarán' : 'Revisión manual', x.empresa, x.hoja, x.id); },
      celdas: [celdaDocumento(x), x.empresa === '_revision' || !x.empresa ? '—' : x.empresa, celdaQueRevisar(x),
        h('span', { class: 'abrir-flecha', 'aria-hidden': 'true' }, 'Abrir →')] };       // solo se ve: la fila entera ya es el botón «Abrir»
  }), 'Revisión');
  // Casilla para marcar, delante del nombre de cada fila (no es una fila ni una columna nueva: las flechas y los recuentos
  // siguen igual). Pulsar la casilla no abre la ficha.
  if (marcables.length) {
    [].forEach.call(v.querySelectorAll('.tabla tbody tr'), function (tr, i) {
      var x = filas[i]; if (!x || !marcable(x) || !tr.cells[0]) return;
      var clave = claveRevision(x);
      var casilla = h('input', { type: 'checkbox', class: 'marca-fila', 'aria-label': 'Marcar ' + x.id + ' (' + x.tipo + ')', 'data-foco': 'marca-' + clave });
      casilla.checked = !!S.marcados[clave];
      casilla.addEventListener('click', function (e) { e.stopPropagation(); });
      casilla.addEventListener('change', function () { if (casilla.checked) S.marcados[clave] = true; else delete S.marcados[clave]; pintarBarras();
        var cuantosHay = elegidos().length; anunciar(cuantosHay === 1 ? '1 marcado' : cuantosHay + ' marcados'); });
      tr.cells[0].insertBefore(casilla, tr.cells[0].firstChild);
    });
    if (filas.length > 12) v.appendChild(barraLote());         // en una lista larga, los botones también al final
    pintarBarras();
  }
  if (packs.length) buscarDocumentos(packs.map(function (x) { return x[1]; }), ['albaranes']).then(function (vistos) {
    packs.forEach(function (x) {
      var p = vistos[x[1]]; if (!p) return;
      var razon = x[2].split(x[1]).join('ese albarán');
      x[0].textContent = '¿Va con ';
      x[0].appendChild(h('button', { type: 'button', class: 'boton enlace', title: 'Abrir ese albarán', onclick: function (e) { e.stopPropagation(); abrirDocumento(x[1], 'albaranes', x[3]); } },
        [nombreDocumento('albaranes', p.fila), h('small', { class: 'id-doc' }, x[1])]));
      x[0].appendChild(document.createTextNode('?' + (razon ? ' Motivo: ' + razon + '.' : '')));
    });
  });
}
function abrirFichaPorId(titulo, empresa, hoja, id) {
  if (!abridorFicha) abridorFicha = function () { abrirFichaPorId(titulo, empresa, hoja, id); };     // (2-dic-2026) para «Adelante»
  abrirModal(titulo + ' · ' + id, h('div', { class: 'cargando', role: 'status' }, 'Cargando documento…'));
  var numero = secuenciaFicha;
  var q = sb.from(hoja).select('*').eq('id_doc', id); if (hoja !== 'revision') q = q.eq('empresa', empresa);
  consulta(q.maybeSingle()).then(function (r) {
    if (numero !== secuenciaFicha) return;
    if (!r.data) throw new Error('No se encuentra el documento. Actualiza el panel.');
    ficha(titulo, r.data, { empresa: empresa, hoja: hoja });
  }).catch(function (e) { if (numero === secuenciaFicha) abrirModal('No se ha podido abrir el documento', h('p', {}, mensajeError(e))); });
}

// ---------------------------------------------------------------------
// DOCUMENTOS (archivos guardados en Supabase)
// ---------------------------------------------------------------------
function cargarCarpeta(prefijo) {
  return sb.storage.from('documentos').list(prefijo || '', { limit: 500, sortBy: { column: 'name', order: 'asc' } }).then(function (r) {
    if (r.error) throw new Error(r.error.message);
    var elementos = (r.data || []).filter(function (x) { return x.name !== '.emptyFolderPlaceholder' && !(!prefijo && x.name === 'miniaturas'); }).map(function (x) {
      var esCarpeta = x.id === null || x.id === undefined;
      return { tipo: esCarpeta ? 'carpeta' : 'archivo', nombre: x.name, ruta: (prefijo ? prefijo + '/' : '') + x.name,
        fecha: x.updated_at || x.created_at || '', tamano: x.metadata && x.metadata.size };
    }).sort(function (a, b) { return a.tipo !== b.tipo ? (a.tipo === 'carpeta' ? -1 : 1) : a.tipo === 'carpeta' ? a.nombre.localeCompare(b.nombre) : String(b.fecha).localeCompare(String(a.fecha)); });
    return { camino: prefijo ? prefijo.split('/') : [], elementos: elementos };
  });
}
function vDocumentos(v, d) {
  if (S.rol === 'Administrador') exportarOriginales(v);
  // (23-nov-2026, accesibilidad) la miga de pan es una navegación con nombre; la carpeta actual lleva aria-current
  var miga = h('div', { class: 'miga', role: 'navigation', 'aria-label': 'Carpeta actual' }, h('button', { class: 'abrir-fila', type: 'button', 'data-foco': 'miga-', onclick: function () { S.carpeta = ''; S.focoPendiente = 'miga-'; cargar(true); } }, 'Documentos'));
  d.camino.forEach(function (c, i) {
    miga.appendChild(h('span', { 'aria-hidden': 'true' }, '›'));
    var ruta = d.camino.slice(0, i + 1).join('/');
    miga.appendChild(i < d.camino.length - 1 ? h('button', { class: 'abrir-fila', type: 'button', 'data-foco': 'miga-' + ruta, onclick: function () { S.carpeta = ruta; S.focoPendiente = 'miga-' + ruta; cargar(true); } }, c) : h('b', { 'aria-current': 'location' }, c));
  });
  v.appendChild(miga);
  v.appendChild(h('p', { class: 'sub' }, 'Aquí están los originales de los últimos ' + DIAS_EN_LA_WEB + ' días. Los anteriores siguen guardados en el ordenador: ábrelos desde su factura, albarán o ticket con "Traer del ordenador".'));
  if (!d.elementos.length) { v.appendChild(h('div', { class: 'tarjeta vacio' }, 'Carpeta vacía. Los archivos aparecen aquí cuando el servicio termina de procesarlos.')); return; }
  tabla(v, [{ t: 'Nombre', largo: 1 }, 'Modificado', { t: 'Tamaño', num: 1 }], d.elementos.map(function (x) {
    var esCarpeta = x.tipo === 'carpeta';
    // (23-nov-2026, accesibilidad) el dibujo (📁 📄) no se lee en voz alta (aria-hidden) y el botón dice «Abrir carpeta: …» o «Abrir archivo: …»
    // (al abrir una carpeta, el foco va a la primera fila de la carpeta nueva: la fila pulsada ya no existe)
    return { clave: x.ruta, tituloFicha: esCarpeta ? 'carpeta' : 'archivo', abrir: esCarpeta ? function () { S.carpeta = x.ruta; S.focoPendiente = 'miga-'; cargar(true); } : function () { vistaPreviaRuta(x.nombre, x.ruta); },
      celdas: [h('span', {}, [h('span', { 'aria-hidden': 'true' }, esCarpeta ? '📁 ' : '📄 '), x.nombre]), x.fecha ? fecha(String(x.fecha).slice(0, 10)) + ' ' + hora(x.fecha) : '', { t: esCarpeta ? '' : tamano(x.tamano), num: 1 }] };
  }));
}
// ---------------------------------------------------------------------
// ARCHIVOS QUE SOLO ESTÁN EN EL ORDENADOR (supabase/archivos_en_el_ordenador.sql, archivos_web.py)
// En la web solo se quedan los originales de los últimos días; todos siguen en el ordenador.
// ---------------------------------------------------------------------
var DIAS_EN_LA_WEB = Number(CFG.DIAS_ARCHIVOS_EN_LA_WEB) || 15;
var SEGUNDOS_MAX_TRAER = 120;
function nombreSeguro(n) { return String(n || '').replace(/[\\\/:*?"<>|#%\[\]{}]/g, '_').replace(/^[. ]+|[. ]+$/g, '') || 'archivo'; }
// Pide al ordenador el archivo y espera a que aparezca en la web. buscar() -> Promise(archivo o null)
function traerDelOrdenador(pedido, buscar, aviso) {
  return buscar().then(function (ya) {          // puede que alguien lo haya traído hace poco
    if (ya) return ya;
    aviso('Pidiendo el archivo al ordenador… suele tardar menos de un minuto.');
    return pedirYEsperar(pedido, buscar);
  });
}
function pedirYEsperar(pedido, buscar) {
  return rpc('panel_pedir_archivo', { p_tipo: pedido.tipo, p_id_doc: pedido.id_doc, p_mes: pedido.mes || '', p_huella: pedido.huella || '' }).then(function (r) {
    var inicio = Date.now();
    return new Promise(function (ok, mal) {
      (function mirar() {
        buscar().then(function (archivo) {
          if (archivo) { ok(archivo); return; }
          return rpc('panel_archivo_pedido', { p_id: r && r.id }).then(function (e) {
            if (e && e.atendido && e.resultado !== 'Subido') { mal(new Error(e.resultado === 'No está en el ordenador' ? 'Este archivo no está en el ordenador.' : (e.resultado || 'No se ha podido traer'))); return; }
            if (Date.now() - inicio > SEGUNDOS_MAX_TRAER * 1000) { mal(new Error('El ordenador no ha respondido. ¿Está encendido y con el programa en marcha? Vuelve a intentarlo en un rato.')); return; }
            setTimeout(mirar, 3000);
          });
        }).catch(mal);
      })();
    });
  });
}
// Caja que se pinta en el visor cuando el archivo ya no está en la web
function avisoEnElOrdenador(visor, pedido, buscar, alTraerlo) {
  var estado = h('p', { class: 'sub', role: 'status' }, '');
  var boton = h('button', { type: 'button', class: 'boton principal', onclick: function () {
    boton.disabled = true;
    traerDelOrdenador(pedido, buscar, function (t) { estado.textContent = t; }).then(alTraerlo, function (e) {
      estado.textContent = mensajeError(e); boton.disabled = false;
    });
  } }, 'Traer del ordenador');
  visor.textContent = '';
  visor.appendChild(h('div', { class: 'vacio en-el-ordenador' }, [
    h('p', {}, 'Este archivo está guardado en el ordenador. En la web solo se quedan los de los últimos ' + DIAS_EN_LA_WEB + ' días.'),
    boton, estado]));
}
function urlFirmada(ruta) {
  return sb.storage.from('documentos').createSignedUrl(ruta, 600).then(function (r) { if (r.error) throw new Error(r.error.message); return r.data.signedUrl; });
}
// ---------------------------------------------------------------------
// ENLACES ENTRE DOCUMENTOS (18-nov-2026): donde un documento nombra a otro (su factura, sus albaranes, el
// principal de su pack, un repetido...), al pulsarlo se abre ese otro directamente.
// ---------------------------------------------------------------------
var VIVO = function (x) { return ['Descartado', 'Duplicado'].indexOf(x.estado || '') < 0; };
async function abrirDocumento(id, hoja, empresa) {
  if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en esta ficha. ¿Abrir el otro documento sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
  fichaSucia = null;
  function abrir(queHoja, queEmpresa) {
    if (queHoja === 'tickets') { abrirDesdeHistorial({ hoja: 'tickets', id_doc: id }); return; }
    abrirFichaPorId(queHoja === 'facturas' ? 'Factura' : queHoja === 'albaranes' ? 'Albarán' : 'Revisión manual', queHoja === 'revision' ? '_revision' : queEmpresa, queHoja, id);
  }
  if (hoja && (empresa || hoja === 'tickets' || hoja === 'revision')) { abrir(hoja, empresa); return; }
  buscarDocumentos([id]).then(function (vistos) {
    var v = vistos[id];
    if (!v) { avisoBreve('No se encuentra el documento ' + id + ' (puede que ya no exista)'); return; }
    abrir(v.hoja, v.fila.empresa);
  });
}
// Un enlace a otro documento: su miniatura, su nombre y su ID en pequeño. Si solo se sabe el ID, el nombre llega enseguida.
function enlaceDocumento(id, hoja, fila) {
  var nombre = h('span', {}, etiquetaDocumento(hoja, fila, id));
  var boton = h('button', { type: 'button', class: 'boton enlace enlace-doc', onclick: function (e) { e.stopPropagation(); abrirDocumento(id, hoja, fila && fila.empresa); } },
    [cajaMiniatura(hoja || (/^REV-/.test(id) ? 'revision' : /^TCK-/.test(id) ? 'tickets' : 'documentos'), id), nombre]);
  if (!fila) buscarDocumentos([id]).then(function (vistos) {
    var v = vistos[id]; if (!v) return;
    hoja = v.hoja; fila = v.fila; nombre.textContent = ''; nombre.appendChild(etiquetaDocumento(v.hoja, v.fila, id));
  });
  return boton;
}
// (9-dic-2026, petición de la persona: «no deja ver ni en miniatura ni abriendo… solo te pone el nombre») Un documento
// dentro de una ventana de grupo (proveedores, clientes nuevos): su miniatura y su nombre, y al pulsarlo se abre su ficha
// con «← Volver a …» para regresar a la ventana del grupo (fichaActual de esa ventana).
function documentoDeGrupo(hoja, fila, id, empresa) {
  return h('button', { type: 'button', class: 'boton enlace enlace-doc doc-de-grupo', 'data-doc': id, title: 'Abrir este documento',
    onclick: function (e) { e.stopPropagation(); irAOtraFicha(hoja === 'facturas' ? 'Factura' : 'Albarán', empresa, hoja, id); } },
    [cajaMiniatura(hoja, id), etiquetaDocumento(hoja, fila, id)]);
}
// La factura que tiene ese número (la del mismo NIF si hay varias; si no, la de la misma empresa)
function facturaPorNumero(numero, nif, empresa) {
  return consulta(sb.from('facturas').select('id_doc,empresa,tipo_factura,num_factura,fecha,nombre,nif,total,estado').eq('num_factura', numero)).then(function (r) {
    var c = (r.data || []).filter(VIVO);
    // (19-nov-2026) Ya no vale «la primera que haya»: números como "100" se repiten entre proveedores y se abría la de otro
    return c.filter(function (f) { return f.nif && f.nif === nif; })[0] || c.filter(function (f) { return f.empresa === empresa; })[0] || null;
  });
}
function numerosCitados(v) { return texto(v).split(/[;,]/).map(function (x) { return x.trim(); }).filter(Boolean); }
// Píldora que se puede pulsar (dentro de una fila que ya se abre al pulsarla: no se abren las dos cosas)
function pildoraEnlace(clase, textoPildora, titulo, accion) {
  return h('button', { type: 'button', class: 'pill ' + clase + ' pill-enlace', title: titulo, onclick: function (e) { e.stopPropagation(); accion(); } }, textoPildora);
}
// En la ficha: los otros documentos con los que este tiene que ver, para ir a ellos con un clic
function seccionRelacionados(empresa, hoja, fila) {
  var lista = h('ul', { class: 'lista-relacionados' }), puestos = {};          // (clase propia: «lista-pack» es solo de los packs)
  var caja = h('fieldset', { class: 'seccion-ficha seccion-relacionados', hidden: 'hidden' }, [h('legend', {}, 'Documentos relacionados'),
    h('p', { class: 'ayuda-campo' }, 'Pulsa uno para abrirlo.'), lista]);
  function poner(que, id, suHoja, suFila, extra) {
    if (!id || id === fila.id_doc || puestos[id]) return;
    puestos[id] = true; caja.hidden = false;
    lista.appendChild(h('li', {}, [h('span', { class: 'sub' }, que), enlaceDocumento(id, suHoja, suFila), extra ? ' ' : null, extra || null])); ponerMiniaturas(lista);
  }
  // (2-dic-2026) Dos facturas que el programa relaciona (mismo número, posible repetida): verlas una al lado de la otra.
  // «Es repetido» descarta la que sobra con la misma función que el botón «Descartar» de su ficha. Solo si son de la misma empresa.
  function compararFactura(otraId) {
    return h('button', { type: 'button', class: 'boton comparar-boton comparar-factura', 'aria-label': 'Comparar con ' + otraId, title: 'Ver las dos facturas una al lado de la otra', onclick: function (e) {
      abrirComparacion({ hoja: 'facturas', campos: CAMPOS_COMPARAR_FACTURA, empresa: empresa, foco: e.currentTarget,
        este: { id: fila.id_doc, fila: fila }, otro: { id: otraId, fila: null },
        // (revisión del 2-dic-2026) Desde una factura Descartada o Duplicada solo se compara. Y antes de descartar una se
        // mira, en ese momento, que la que se queda cuenta: si no, las dos acabarían sin contar y el aviso diría lo contrario.
        respuesta: !puedeSubir() || !VIVO(fila) ? null : { pregunta: '¿Es la misma factura dos veces?', motivo: '', cierra: true,
          repetido: function (queda, sobra) {
            return consulta(sb.from('facturas').select('estado').eq('empresa', empresa).eq('id_doc', queda).maybeSingle()).then(function (x) {
              if (!x.data || !VIVO(x.data)) throw new Error('La factura ' + queda + ' está descartada o es un duplicado: no se ha descartado nada. Ábrela y pulsa «Recuperar» antes, o quédate con la otra.');
              return rpc('panel_descartar', { p_empresa: empresa, p_hoja: 'facturas', p_id: sobra });
            }).then(function () {
              fichaSucia = null; cerrarModal(); avisoBreve('Factura ' + sobra + ' descartada: era la misma que ' + queda + '.'); cargar(false);
            });
          },
          distintos: { texto: 'Son facturas distintas', ayuda: 'No se cambia nada: se decide en la ficha', hacer: null } } });
    } }, 'Comparar');
  }
  if (hoja === 'albaranes') numerosCitados(fila.factura_vinculada).forEach(function (numero) {
    facturaPorNumero(numero, fila.nif, empresa).then(function (f) { if (f) poner('Su factura:', f.id_doc, 'facturas', f); }).catch(function () {});
  });
  if (hoja === 'facturas' && fila.num_factura) {
    consulta(sb.from('albaranes').select(COLUMNAS_NOMBRE_ALBARAN + ',empresa,nif,factura_vinculada').ilike('factura_vinculada', '%' + fila.num_factura + '%').order('id_doc')).then(function (r) {
      (r.data || []).filter(function (a) {
        return VIVO(a) && numerosCitados(a.factura_vinculada).indexOf(fila.num_factura) >= 0 && (!a.nif || !fila.nif || a.nif === fila.nif || a.empresa === empresa);
      }).forEach(function (a) { poner(a.estado === 'Anexo' ? 'Papel de un pack de esta factura:' : 'Albarán de esta factura:', a.id_doc, 'albaranes', a); });
    }).catch(function () {});
  }
  // Otros documentos nombrados en las notas ("Mismo número que VTX-0012", "ahora es VTX-0050"...)
  var citados = (texto(fila.observaciones) + ' ' + texto(fila.motivo)).match(/\b[A-Z]{2,5}-[A-Z]?\d{2,5}\b/g) || [];
  citados = citados.filter(function (x, i) { return citados.indexOf(x) === i && x !== fila.id_doc && x !== fila.va_con; });
  if (citados.length) buscarDocumentos(citados).then(function (vistos) {
    citados.forEach(function (x) {
      if (!vistos[x]) return;
      var comparable = hoja === 'facturas' && vistos[x].hoja === 'facturas' && vistos[x].fila.empresa === empresa;
      poner('Nombrado en las notas:', x, vistos[x].hoja, vistos[x].fila, comparable ? compararFactura(x) : null);
    });
  });
  return caja;
}

// ---------------------------------------------------------------------
// MINIATURAS (18-nov-2026): una imagen pequeña de cada documento para reconocerlo en las listas. Las hace el
// servicio a partir de la COPIA TACHADA (miniaturas.py), nunca del original, y son tan pequeñas que el texto no
// se lee. El panel solo las pide si el servicio dice que las hace. Para no pedir de más (el panel se repinta
// solo cada 30 segundos): una consulta de huellas y una sola firma por pantalla, y se recuerda lo ya pedido.
// ---------------------------------------------------------------------
var MINIATURAS = false;                     // lo dice el servicio (panel_inicio.servicio.miniaturas)
var HUELLAS_VISTAS = {};                    // id del documento -> su huella ('' = no tiene)
var MINIS = {};                             // huella -> { url, hasta } o { no: true, hasta }
var SIGLAS_MINI = { facturas: 'FAC', albaranes: 'ALB', tickets: 'TCK', revision: 'REV', documentos: 'DOC' };
var HUELLA_MINI = /^[A-Za-z0-9]{1,64}$/;    // va dentro de una ruta: nunca con barras ni puntos
// El hueco de la miniatura (con las siglas del tipo mientras no hay imagen, o si el documento no tiene)
function cajaMiniatura(hoja, id, huella) {
  if (!MINIATURAS || !id) return null;
  var caja = h('span', { class: 'mini', 'aria-hidden': 'true', 'data-hoja': hoja, 'data-id': id, 'data-siglas': SIGLAS_MINI[hoja] || '' });
  if (huella) caja.setAttribute('data-huella', huella);
  return caja;
}
function ponerMiniaturas(raiz) {
  if (!MINIATURAS || !raiz) return;
  var cajas = [].slice.call(raiz.querySelectorAll('.mini:not(.pedida)'));
  if (!cajas.length) return;
  cajas.forEach(function (c) { c.classList.add('pedida'); var propia = c.getAttribute('data-huella'); if (propia) HUELLAS_VISTAS[c.getAttribute('data-id')] = propia; });
  function sinHuella(hojas) {
    var ids = [];
    cajas.forEach(function (c) { var id = c.getAttribute('data-id'); if (hojas.indexOf(c.getAttribute('data-hoja')) >= 0 && HUELLAS_VISTAS[id] === undefined && ids.indexOf(id) < 0) ids.push(id); });
    return ids;
  }
  function leer(tabla, ids) {
    if (!ids.length) return Promise.resolve();
    return consulta(sb.from(tabla).select('id_doc,hash_sha256').in('id_doc', ids)).then(function (r) {
      ids.forEach(function (id) { HUELLAS_VISTAS[id] = ''; });
      (r.data || []).forEach(function (f) { if (f.hash_sha256) HUELLAS_VISTAS[f.id_doc] = f.hash_sha256; });
    });
  }
  Promise.all([leer('documentos', sinHuella(['facturas', 'albaranes', 'documentos'])), leer('revision', sinHuella(['revision'])), leer('tickets', sinHuella(['tickets']))]).then(function () {
    var ahora = Date.now(), pedir = [];
    cajas.forEach(function (c) {
      var huella = HUELLAS_VISTAS[c.getAttribute('data-id')];
      if (huella && HUELLA_MINI.test(huella) && !(MINIS[huella] && MINIS[huella].hasta > ahora) && pedir.indexOf(huella) < 0) pedir.push(huella);
    });
    if (!pedir.length) return;
    return sb.storage.from('documentos').createSignedUrls(pedir.map(function (x) { return 'miniaturas/' + x + '.webp'; }), 3600).then(function (r) {
      if (r.error) throw new Error(r.error.message);
      pedir.forEach(function (x) { MINIS[x] = { no: true, hasta: ahora + 5 * 60000 }; });          // las que no existan no se vuelven a pedir en 5 minutos
      (r.data || []).forEach(function (x) {
        var m = /^miniaturas\/([A-Za-z0-9]+)\.webp$/.exec(x.path || '');
        if (m && x.signedUrl && !x.error) MINIS[m[1]] = { url: x.signedUrl, hasta: ahora + 50 * 60000 };
      });
    });
  }).then(function () {
    cajas.forEach(function (c) {
      var m = MINIS[HUELLAS_VISTAS[c.getAttribute('data-id')]];
      if (!m || !m.url || c.firstChild) return;
      var img = h('img', { src: m.url, alt: '', loading: 'lazy', draggable: 'false' });
      img.addEventListener('error', function () { img.remove(); });          // se queda el hueco con las siglas
      c.appendChild(img);
    });
  }).catch(function () { /* sin miniaturas el panel funciona igual */ });
}
// Al pasar el ratón por una miniatura se ve a su tamaño (160 puntos como mucho)
var miniGrande = null;
var anclaVista = null;                      // sobre qué documento está el ratón: { el, id, hoja, mini }
var ratonVista = { x: 0, y: 0 };            // dónde está el ratón (la vista previa pedida desde un nombre sale a su lado)
// (23-nov-2026) Antes solo se escondía al sacar el ratón de la miniatura. Al pulsar la fila se abre la ficha encima, la
// miniatura desaparece sin que el navegador avise de que el ratón ha salido y la imagen grande se quedaba flotando.
// Ahora se esconde también al pasar por cualquier otra cosa, al pulsar, con el teclado, al desplazar y al abrir una ficha.
function esconderMiniGrande() { anclaVista = null; if (miniGrande) { miniGrande.hidden = true; miniGrande._caja = null; miniGrande.classList.remove('vista'); miniGrande.style.width = ''; } }
['mousedown', 'keydown', 'scroll', 'wheel', 'blur'].forEach(function (ev) { window.addEventListener(ev, esconderMiniGrande, true); });
document.addEventListener('mousemove', function (e) { ratonVista.x = e.clientX; ratonVista.y = e.clientY; }, true);
function cajaGrande() { if (!miniGrande) { miniGrande = h('img', { id: 'miniGrande', alt: '', 'aria-hidden': 'true' }); document.body.appendChild(miniGrande); } return miniGrande; }
// (30-nov-2026, petición de la persona: «que se pueda visualizar en el nombre de cada uno siempre») La vista previa ya no
// sale solo desde la miniatura: también desde el NOMBRE del documento, en todas partes. En las listas vale la primera
// celda de la fila (miniatura y número) y la del nombre; en los enlaces a otro documento, el enlace entero; y cualquier
// nombre suelto (etiquetaDocumento). No vale sobre una etiqueta que se pulsa, el agarre de arrastrar ni una casilla.
var CELDAS_CON_VISTA = /^(Documento|Cliente|Proveedor|Cliente \/ proveedor|Comercio|Estación|Gasolinera|Ticket|Nombre)$/;
function anclaDeVistaPrevia(objetivo) {
  if (!MINIATURAS || !objetivo || !objetivo.closest) return null;
  var mini = objetivo.closest('.mini');
  if (!mini && objetivo.closest('.pill, .agarre, input, select, textarea, .comparar-nombre')) return null;
  var tr = objetivo.closest('tr.abrible'), td = tr && objetivo.closest('td');
  if (tr && td && td.parentNode === tr) {
    var suya = tr.querySelector('.abrir-fila .mini');
    if (suya && (td === tr.cells[0] || CELDAS_CON_VISTA.test(td.getAttribute('data-etiqueta') || '')))
      return { el: tr, id: suya.getAttribute('data-id'), hoja: suya.getAttribute('data-hoja'), mini: suya };
    if (!mini) return null;
  }
  var enlace = objetivo.closest('button, label.casilla'), delEnlace = enlace && enlace.querySelector('.mini');   // un enlace a otro documento, entero
  if (delEnlace) return { el: enlace, id: delEnlace.getAttribute('data-id'), hoja: delEnlace.getAttribute('data-hoja'), mini: delEnlace };
  if (mini) return { el: mini, id: mini.getAttribute('data-id'), hoja: mini.getAttribute('data-hoja'), mini: mini };
  var nombre = objetivo.closest('.nombre-doc[data-id-doc]');
  if (nombre) return { el: nombre, id: nombre.getAttribute('data-id-doc'), hoja: nombre.getAttribute('data-hoja-doc') || '', mini: null };
  return null;
}
document.addEventListener('mouseover', function (e) {
  var a = anclaDeVistaPrevia(e.target);
  if (!a || !a.id || !a.el.isConnected) { esconderMiniGrande(); return; }
  if (anclaVista && anclaVista.el === a.el) return;              // sigue sobre el mismo documento: no se vuelve a empezar
  esconderMiniGrande(); anclaVista = a;
  // Sobre la miniatura misma, al momento se ve a su tamaño (como siempre); la mediana llega después
  var img = a.mini && a.mini.contains(e.target) ? a.mini.querySelector('img') : null;
  if (img) {
    var g = cajaGrande(), r = a.mini.getBoundingClientRect();
    g._caja = a.mini; g.classList.remove('vista'); g.style.width = '';
    g.src = img.src; g.hidden = false;
    g.style.left = Math.max(8, Math.min(window.innerWidth - 176, r.right + 8)) + 'px';
    g.style.top = Math.max(8, Math.min(window.innerHeight - 176, r.top - 56)) + 'px';
  }
  vistaPreviaMediana(a);
});
// La huella de un documento del que solo se sabe el ID (un nombre sin miniatura al lado). Se recuerda.
function huellaDelDocumento(hoja, id) {
  if (HUELLAS_VISTAS[id] !== undefined) return Promise.resolve(HUELLAS_VISTAS[id]);
  var tabla = hoja === 'revision' || /^REV-/.test(id) ? 'revision' : hoja === 'tickets' || /^TCK-/.test(id) ? 'tickets' : 'documentos';
  return consulta(sb.from(tabla).select('id_doc,hash_sha256').eq('id_doc', id).limit(1)).then(function (r) {
    var f = (r.data || [])[0]; HUELLAS_VISTAS[id] = f && f.hash_sha256 || ''; return HUELLAS_VISTAS[id];
  }).catch(function () { return ''; });
}
// (30-nov-2026, sí expreso de la persona, «la A») VISTA PREVIA MEDIANA: si el ratón se queda un momento sobre la miniatura
// o sobre el nombre, se pide la imagen mediana de la COPIA TACHADA (vistas/<huella>.webp, la hace el servicio: miniaturas.py)
// y se enseña al lado, grande pero sin tapar la lista (como mucho el 72 % del alto y el 46 % del ancho; no recibe el ratón).
// Si no existe (apagadas, caducada o aún sin hacer) se queda la miniatura de siempre. No es el original: no se apunta como
// «Ver documento».
var VISTAS_PREVIAS = {};                            // huella -> { url, hasta } o { no: true, hasta }
var ESPERA_VISTA = 220;                     // milisegundos quieto antes de pedirla (no se pide al pasar de largo)
function vistaPreviaMediana(a) {
  function sigue() { return anclaVista === a && a.el.isConnected; }
  function poner(url, huella, pequena) {
    var grande = new Image();
    grande.onload = function () {
      if (!sigue()) return;
      var alto = pequena ? 160 : Math.min(window.innerHeight * 0.72, 760), ancho = pequena ? 160 : Math.min(window.innerWidth * 0.46, 640);
      var escala = Math.min(alto / grande.naturalHeight, ancho / grande.naturalWidth, 1), w = grande.naturalWidth * escala, alt = grande.naturalHeight * escala;
      var g = cajaGrande(), izquierda, arriba;
      if (a.mini && a.mini.matches(':hover')) {               // el ratón está en la miniatura: al lado de ella
        var r = a.mini.getBoundingClientRect(); izquierda = r.right + 12; arriba = r.top - alt / 3;
        if (izquierda + w > window.innerWidth - 8) izquierda = Math.max(8, r.left - 12 - w);       // si no cabe a la derecha, a la izquierda
      } else {                                                // está en el nombre: al lado del ratón, sin tapar lo que señala
        izquierda = ratonVista.x + 28; arriba = ratonVista.y - alt / 3;
        if (izquierda + w > window.innerWidth - 8) izquierda = Math.max(8, ratonVista.x - 28 - w);
      }
      g._caja = a.mini || a.el; g.classList.toggle('vista', !pequena); g.src = url; g.hidden = false;
      g.style.width = pequena ? '' : Math.round(w) + 'px';
      g.style.left = Math.round(izquierda) + 'px';
      g.style.top = Math.round(Math.max(8, Math.min(window.innerHeight - alt - 8, arriba))) + 'px';
    };
    grande.onerror = function () { if (!pequena) VISTAS_PREVIAS[huella] = { no: true, hasta: Date.now() + 5 * 60000 }; };
    grande.src = url;
  }
  setTimeout(function () {
    if (!sigue()) return;
    huellaDelDocumento(a.hoja, a.id).then(function (huella) {
      if (!sigue() || !huella || !HUELLA_MINI.test(huella)) return;
      return urlVistaPrevia(huella).then(function (url) {
        if (!sigue()) return;
        if (url) { poner(url, huella, false); return; }
        // Sin vista previa mediana: desde el nombre se enseña al menos la miniatura (sobre la miniatura ya se está viendo)
        var m = MINIS[huella];
        if (m && m.url && (!miniGrande || miniGrande.hidden)) poner(m.url, huella, true);
      });
    });
  }, ESPERA_VISTA);
}
document.addEventListener('mouseout', function (e) {
  if (!anclaVista) return;
  var el = anclaVista.el;
  if (el.contains(e.target) && !(e.relatedTarget && el.contains(e.relatedTarget))) esconderMiniGrande();
});

// ---------------------------------------------------------------------
// VISOR CON ZOOM (18-nov-2026)
// Antes la foto se encajaba entera en su caja y, al acercar con el zoom del navegador, la caja menguaba y el
// documento con ella: no había forma de leerlo. Ahora el documento tiene tamaño propio (el ancho del visor × el
// zoom elegido) dentro de una zona con desplazamiento: botones − y +, Ctrl + rueda, pellizco en el móvil y
// arrastrar con el ratón para moverse. Los PDF se pintan con pdf.js (la misma librería del tachado), página a
// página y solo las que se ven. El documento se pinta en este navegador: no sale a ningún otro sitio.
// ---------------------------------------------------------------------
var ZOOM_MINIMO = 0.5, ZOOM_MAXIMO = 6, ZOOM_PASO = 1.25, PIXELES_MAXIMOS_HOJA = 12e6;
var visorAbierto = null;                    // para soltar la memoria del anterior al abrir otro o al cerrar la ficha
function cerrarVisor() { if (visorAbierto) { var v = visorAbierto; visorAbierto = null; v.cerrar(); } }
// SEGURIDAD (19-nov-2026): los archivos que no son PDF ni foto YA NO se abren en un marco (iframe) del navegador.
// Un XML, HTML o SVG que manda un desconocido podía llevar su propio código y pintar dentro de la ficha un
// formulario falso ("vuelve a poner tu contraseña"). Ahora los de texto (XML, TXT, CSV...) se enseñan como TEXTO
// (textContent: nunca se interpreta nada) y el resto dice que no tiene vista previa.
var TIPOS_TEXTO_VISOR = /\.(xml|xsig|txt|csv|json|html?|svg|eml)$/i;
var MAXIMO_TEXTO_VISOR = 2e6;               // 2 MB de texto como mucho (más no se lee en pantalla)
function vistaComoTexto(visor, url, nombre) {
  var caja = h('pre', { class: 'visor-texto', tabindex: '0', 'aria-label': 'Contenido de ' + nombre }, 'Abriendo…');
  visor.appendChild(caja);
  fetch(url).then(function (r) { if (!r.ok) throw new Error('No se pudo descargar el documento'); return r.text(); }).then(function (t) {
    if (!caja.isConnected) return;
    caja.textContent = t.length > MAXIMO_TEXTO_VISOR ? t.slice(0, MAXIMO_TEXTO_VISOR) + '\n\n[… el archivo sigue; aquí solo se enseña el principio]' : t;
  }).catch(function () { if (caja.isConnected) caja.textContent = 'La vista previa no está disponible. Puedes continuar revisando los datos.'; });
}
function sinVistaPrevia(visor) {
  visor.appendChild(h('p', { class: 'vacio' }, 'Este tipo de archivo no tiene vista previa en el panel. Puedes continuar revisando los datos'
    + (S.rol === 'Administrador' ? ' o pulsar «Descargar» para abrirlo en el ordenador.' : '.')));
}
// aparte (23-nov-2026): para «Comparar» hacen falta dos visores a la vez. Uno «aparte» no cierra el de la ficha ni lo
// cierra el de la ficha: lo cierra quien lo pidió con el objeto que se devuelve (su .cerrar()).
// SEGURIDAD (26-nov-2026): el giro de cada documento se recuerda en el navegador con una clave que NO lleva el nombre
// del archivo (un nombre puede traer el de una persona o un DNI, y se quedaba ahí tras «Salir»): va un resumen del
// nombre, del que no se puede volver al nombre. Las claves antiguas, con el nombre a la vista, se borran al cargar.
function claveDelGiro(nombre) {
  var a = 0xdeadbeef, b = 0x41c6ce57, t = String(nombre || '');
  for (var i = 0; i < t.length; i++) { var c = t.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 'mcd-giro:h' + ('00000000' + (b >>> 0).toString(16)).slice(-8) + ('00000000' + (a >>> 0).toString(16)).slice(-8);
}
(function borrarGirosAntiguos() {
  try {
    var viejas = [];
    for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (k && k.indexOf('mcd-giro:') === 0 && !/^mcd-giro:h[0-9a-f]{16}$/.test(k)) viejas.push(k); }
    viejas.forEach(function (k) { localStorage.removeItem(k); });
  } catch (e) { /* sin almacenamiento: nada que borrar */ }
})();
// Lo que ocupa una barra de desplazamiento en este navegador (0 si flotan encima, como en el móvil). Se mide una vez.
function anchoBarraDesplazamiento() {
  if (anchoBarraDesplazamiento.valor === undefined) {
    var caja = h('div', { 'aria-hidden': 'true' }), s = caja.style;       // (los estilos se ponen uno a uno: la página no admite estilos escritos en la etiqueta)
    s.position = 'absolute'; s.top = s.left = '-999px'; s.width = s.height = '80px'; s.overflow = 'scroll'; s.visibility = 'hidden';
    document.body.appendChild(caja); anchoBarraDesplazamiento.valor = Math.max(0, caja.offsetWidth - caja.clientWidth); caja.remove();
  }
  return anchoBarraDesplazamiento.valor;
}
function crearVisor(visor, url, nombre, aparte) {
  if (!aparte) cerrarVisor();
  var esImagen = /\.(jpe?g|png|webp|gif|bmp)$/i.test(nombre), esPdf = /\.pdf$/i.test(nombre);
  visor.textContent = '';
  if (!esImagen && !esPdf) { if (TIPOS_TEXTO_VISOR.test(nombre)) vistaComoTexto(visor, url, nombre); else sinVistaPrevia(visor); return null; }
  var zoom = 1, vivo = true, hojas = [], pdf = null, turno = 0, temporizador = null, arrastre = null, pellizco = null;
  var claveGiro = claveDelGiro(nombre), giro = 0;
  try { giro = (Number(localStorage.getItem(claveGiro)) || 0) % 360; } catch (e) { giro = 0; }      // sin almacenamiento: derecho
  var etiqueta = h('span', { class: 'visor-zoom', role: 'status', 'aria-live': 'polite' }, '100 %');
  function boton(letra, titulo, accion) { return h('button', { type: 'button', class: 'boton', title: titulo, 'aria-label': titulo, onclick: accion }, letra); }
  var ayuda = h('span', { class: 'visor-ayuda' }, 'Ctrl + rueda para acercar · arrastra para moverte');
  var barra = h('div', { class: 'visor-barra', role: 'toolbar', 'aria-label': 'Tamaño del documento' }, [
    boton('−', 'Alejar', function () { cambiarZoom(zoom / ZOOM_PASO); }), etiqueta, boton('+', 'Acercar', function () { cambiarZoom(zoom * ZOOM_PASO); }),
    boton('Ajustar', 'Ajustar al ancho', function () { cambiarZoom(1); }),
    boton('↺', 'Girar a la izquierda', function () { girar(-90); }), boton('↻', 'Girar a la derecha', function () { girar(90); }), ayuda]);
  // (2-dic-2026, auditoría) Alternativa al dibujo para quien usa lector de pantalla: el TEXTO del PDF, página a página, a
  // petición. Solo en este visor, que enseña un archivo que la persona ya tiene permiso para ver (queda apuntado como «Ver
  // documento») y cuyo texto es el mismo que se ve. NUNCA en la pantalla de tachar a mano: allí el texto de debajo de un
  // recuadro es justo lo que se quiere ocultar (ver tachadoManual: pinta imágenes y no lee el texto del original).
  var botonTexto = h('button', { type: 'button', class: 'boton', hidden: 'hidden', 'aria-expanded': 'false', title: 'Ver el texto del documento (para lector de pantalla o para copiarlo)',
    onclick: function () { verTexto(); } }, 'Texto');
  barra.insertBefore(botonTexto, ayuda);
  var cajaTexto = h('div', { class: 'visor-texto', role: 'region', 'aria-label': 'Texto del documento', tabindex: '-1', hidden: 'hidden' });
  var lista = h('div', { class: 'visor-hojas' }, h('p', { class: 'vacio', role: 'status' }, 'Abriendo…'));
  // (23-nov-2026, accesibilidad) la ayuda de la zona del documento dice también las teclas (antes solo el ratón)
  var idTeclas = 'teclasVisor' + (++crearVisor.cuenta);
  var teclas = h('span', { class: 'solo-lector', id: idTeclas }, 'Teclas: más y menos para el tamaño, 0 para ajustarlo al ancho, flechas para moverte.');
  var zona = h('div', { class: 'visor-zona', tabindex: '0', role: 'group', 'aria-label': 'Vista previa de ' + nombre, 'aria-describedby': idTeclas }, lista);
  visor.appendChild(h('div', { class: 'visor-caja' }, [barra, teclas, zona, cajaTexto]));
  function noDisponible() { lista.textContent = ''; lista.appendChild(h('p', { class: 'vacio' }, 'La vista previa no está disponible. Puedes continuar revisando los datos.')); }
  // Tamaño en pantalla de cada hoja: el ancho del visor × el zoom (100 % = ajustado al ancho)
  // (30-nov-2026, aviso de la persona: «los documentos de lado se buggean moviéndose todo el rato») El ancho útil se
  // calcula SIEMPRE descontando la barra de desplazamiento, esté o no a la vista. Antes se usaba el ancho del momento: con
  // un documento apaisado que casi llenaba el alto, al ajustarlo aparecía la barra, el documento se estrechaba, dejaba de
  // hacer falta la barra, se ensanchaba, volvía a aparecer… y bailaba sin parar. (La hoja de estilos además le reserva el
  // sitio: scrollbar-gutter.)
  function colocar() {
    var util = Math.min(zona.clientWidth, zona.offsetWidth - anchoBarraDesplazamiento());
    var ancho = Math.round(Math.max(160, util - 24) * zoom);
    hojas.forEach(function (p) { p.el.style.width = ancho + 'px'; if (p.proporcion && p.el.tagName === 'CANVAS') p.el.style.height = Math.round(ancho * p.proporcion) + 'px'; });
    etiqueta.textContent = Math.round(zoom * 100) + ' %';
  }
  // (px, py): el punto del visor que no debe moverse al cambiar el tamaño (el cursor o el centro)
  function cambiarZoom(nuevo, px, py) {
    nuevo = Math.min(ZOOM_MAXIMO, Math.max(ZOOM_MINIMO, nuevo));
    if (nuevo === zoom || !hojas.length) return;
    if (px === undefined) { px = zona.clientWidth / 2; py = zona.clientHeight / 2; }
    var fx = (zona.scrollLeft + px) / Math.max(1, zona.scrollWidth), fy = (zona.scrollTop + py) / Math.max(1, zona.scrollHeight);
    zoom = nuevo; colocar();
    zona.scrollLeft = fx * zona.scrollWidth - px; zona.scrollTop = fy * zona.scrollHeight - py;
    pintarLuego();
    if (este.alCambiarZoom) este.alCambiarZoom(zoom);
  }
  // Girar: solo cambia cómo se ve aquí (el archivo guardado no se toca) y se recuerda en este navegador
  function girar(grados) {
    if (!hojas.length) return;
    giro = ((giro + grados) % 360 + 360) % 360;
    try { if (giro) localStorage.setItem(claveGiro, String(giro)); else localStorage.removeItem(claveGiro); } catch (e) { /* sin almacenamiento: no se recuerda */ }
    if (pdf) { hojas.forEach(function (p) { p.proporcion = 1 / p.proporcion; p.ancho = 0; }); colocar(); pintar(); }
    else ponerFoto();
  }
  // Foto: derecha se ve tal cual; girada, se pinta en un lienzo girado (mismo tamaño en pantalla que el resto)
  var foto = null;
  function ponerFoto() {
    if (!foto || !foto.naturalWidth) return;
    var el = foto;
    if (giro) {
      var lado = giro % 180 !== 0, w = foto.naturalWidth, alto = foto.naturalHeight;
      var reduce = Math.min(1, Math.sqrt(PIXELES_MAXIMOS_HOJA / (w * alto)));
      el = lienzo(Math.round((lado ? alto : w) * reduce), Math.round((lado ? w : alto) * reduce));
      el.className = 'visor-hoja'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Vista previa de ' + nombre + ' (girada)');
      var cx = el.getContext('2d');
      cx.translate(el.width / 2, el.height / 2); cx.rotate(giro * Math.PI / 180); cx.scale(reduce, reduce);
      cx.drawImage(foto, -w / 2, -alto / 2);
    }
    lista.textContent = ''; lista.appendChild(el); hojas = [{ el: el }]; colocar();
  }
  // PDF: se pintan las páginas que se ven (y las de alrededor) a la resolución del tamaño actual
  function seVe(p, pantallas) {
    var arriba = p.el.offsetTop, margen = zona.clientHeight * (pantallas || 1);
    return arriba + p.el.offsetHeight > zona.scrollTop - margen && arriba < zona.scrollTop + zona.clientHeight + margen;
  }
  // (2-dic-2026, auditoría) Una página que no se deja abrir o pintar lo dice en su sitio, con «Reintentar esta página»;
  // las demás se siguen viendo. Antes el fallo de una cortaba el pintado de todas las de detrás, sin aviso.
  function marcarFallo(p, n) {
    if (p.fallo) return;
    p.el.setAttribute('aria-label', 'Página ' + n + ' de ' + hojas.length + ': no se ha podido pintar');
    p.fallo = h('p', { class: 'visor-fallo-pagina', role: 'status' }, ['No se ha podido pintar la página ' + n + '. ',
      h('button', { type: 'button', class: 'boton secundario', onclick: function () {
        if (p.fallo) p.fallo.remove(); p.fallo = null; p.ancho = 0; p.sinPagina = false;
        p.el.setAttribute('aria-label', 'Página ' + n + ' de ' + hojas.length + ' de ' + nombre); pintar();
      } }, 'Reintentar esta página')]);
    if (p.el.parentNode) p.el.parentNode.insertBefore(p.fallo, p.el.nextSibling);
  }
  // Memoria: una página pintada ocupa unos 6 MB. Las que quedan a más de PANTALLAS_PARA_SOLTAR pantallas se sueltan (se
  // vuelven a pintar al volver a ellas); antes solo se soltaban si además había cambiado el tamaño, y al recorrer un PDF
  // largo se quedaban todas en memoria.
  var PANTALLAS_PARA_SOLTAR = 3;
  function liberar(p) { p.el.width = p.el.height = 1; p.ancho = 0; }
  function pintarLuego() { if (!pdf || !vivo) return; clearTimeout(temporizador); temporizador = setTimeout(pintar, 120); }
  async function pintar() {
    var mio = ++turno;
    try {
      if (!zona.isConnected) { este.cerrar(); return; }
      for (var i = 0; i < hojas.length; i++) {
        var p = hojas[i], ancho = p.el.clientWidth;
        if (!vivo || mio !== turno || !pdf) return;
        if (!ancho) continue;
        if (!seVe(p)) { if (p.ancho && (p.ancho !== ancho || !seVe(p, PANTALLAS_PARA_SOLTAR))) liberar(p); continue; }   // lejos: se suelta su memoria
        if (p.ancho === ancho || p.fallo) continue;
        try {
          var pagina = await pdf.getPage(i + 1);
          if (!vivo || mio !== turno) return;
          var rotacion = ((pagina.rotate || 0) + giro) % 360, v1 = pagina.getViewport({ scale: 1, rotation: rotacion });
          var escala = Math.min(ancho * (window.devicePixelRatio || 1) / v1.width, Math.sqrt(PIXELES_MAXIMOS_HOJA / (v1.width * v1.height)));
          var vp = pagina.getViewport({ scale: escala, rotation: rotacion }), borrador = lienzo(vp.width, vp.height), cx = borrador.getContext('2d');
          cx.fillStyle = '#fff'; cx.fillRect(0, 0, borrador.width, borrador.height);
          await pagina.render({ canvasContext: cx, viewport: vp }).promise;
          if (!vivo || mio !== turno) return;
          p.el.width = borrador.width; p.el.height = borrador.height; p.el.getContext('2d').drawImage(borrador, 0, 0); p.ancho = ancho;
          borrador.width = borrador.height = 1;                    // el borrador también se suelta en seguida
        } catch (e) {
          if (!vivo || mio !== turno || !pdf) return;
          marcarFallo(p, i + 1);                                    // esta página lo dice; se sigue con las demás
        }
      }
    } catch (e) { /* un fallo inesperado no rompe el resto del panel */ }
  }
  var MAXIMO_PAGINAS_TEXTO = 60, turnoTexto = 0;
  async function verTexto() {
    if (!pdf) return;
    var mio = ++turnoTexto;
    if (!cajaTexto.hidden) { cajaTexto.hidden = true; botonTexto.setAttribute('aria-expanded', 'false'); botonTexto.textContent = 'Texto'; return; }
    cajaTexto.hidden = false; botonTexto.setAttribute('aria-expanded', 'true'); botonTexto.textContent = 'Ocultar texto';
    cajaTexto.textContent = ''; var aviso = h('p', { class: 'sub', role: 'status' }, 'Leyendo el texto…'); cajaTexto.appendChild(aviso);
    var hasta = Math.min(pdf.numPages, MAXIMO_PAGINAS_TEXTO), vacias = 0;
    for (var n = 1; n <= hasta; n++) {
      var texto = null;
      try {
        var pag = await pdf.getPage(n), contenido = await pag.getTextContent();
        texto = contenido.items.map(function (x) { return (x.str || '') + (x.hasEOL ? '\n' : ' '); }).join('').replace(/[ \t]+\n/g, '\n').trim();
      } catch (e) { texto = null; }
      if (!vivo || cajaTexto.hidden || mio !== turnoTexto) return;
      if (texto === '') vacias++;
      cajaTexto.appendChild(h('h3', {}, 'Página ' + n));
      // siempre como texto (textContent), nunca como HTML: viene del documento
      cajaTexto.appendChild(h('p', { class: 'visor-texto-pagina' }, texto === null ? 'No se ha podido leer el texto de esta página.'
        : texto || 'Esta página no tiene texto escrito (es una imagen escaneada). Sus datos están en la ficha.'));
    }
    aviso.textContent = (hasta < pdf.numPages ? 'Texto de las primeras ' + hasta + ' de ' + pdf.numPages + ' páginas.' : 'Texto del documento.')
      + (vacias === hasta ? ' Ninguna página tiene texto escrito: es un escaneo.' : '');
    cajaTexto.focus();
  }
  var observador = window.ResizeObserver ? new ResizeObserver(function () { if (vivo && hojas.length) { colocar(); pintarLuego(); } }) : null;
  var este = { cerrar: function () {
    vivo = false; clearTimeout(temporizador); if (observador) observador.disconnect();
    if (pdf) { cerrarPdf(pdf); pdf = null; }
  },
    // (30-nov-2026) para «Comparar»: la zona que se desplaza, el tamaño actual y cómo ponerle otro desde fuera
    zona: zona, zoom: function () { return zoom; }, ponerZoom: function (z) { cambiarZoom(z); }, alCambiarZoom: null };
  if (!aparte) visorAbierto = este;
  if (observador) observador.observe(zona);
  zona.addEventListener('scroll', pintarLuego);
  // Ctrl + rueda (o el gesto de pellizco del panel táctil del portátil): acerca y aleja donde está el cursor
  zona.addEventListener('wheel', function (e) {
    if (!e.ctrlKey && !e.metaKey) return;                         // la rueda sola desplaza, como siempre
    e.preventDefault();
    var r = zona.getBoundingClientRect();
    cambiarZoom(zoom * Math.min(ZOOM_PASO, Math.max(1 / ZOOM_PASO, Math.exp(-e.deltaY * 0.0025))), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  // Arrastrar con el ratón para moverse por el documento (en el móvil se desplaza con el dedo, como siempre)
  zona.addEventListener('pointerdown', function (e) {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.target.closest && e.target.closest('button, a, input')) return;      // (2-dic-2026) un botón dentro del documento («Reintentar esta página») se pulsa, no se arrastra
    if (e.target === zona && (e.offsetX >= zona.clientWidth || e.offsetY >= zona.clientHeight)) return;      // es la barra de desplazamiento
    arrastre = { x: e.clientX, y: e.clientY, izquierda: zona.scrollLeft, arriba: zona.scrollTop };
    try { zona.setPointerCapture(e.pointerId); } catch (err) { /* sin captura también funciona */ }
    zona.classList.add('arrastrando');
  });
  zona.addEventListener('pointermove', function (e) {
    if (!arrastre) return;
    zona.scrollLeft = arrastre.izquierda - (e.clientX - arrastre.x); zona.scrollTop = arrastre.arriba - (e.clientY - arrastre.y);
  });
  function soltar() { arrastre = null; zona.classList.remove('arrastrando'); }
  zona.addEventListener('pointerup', soltar); zona.addEventListener('pointercancel', soltar);
  // Pellizco con dos dedos (móvil y tableta)
  function separacion(t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); }
  zona.addEventListener('touchstart', function (e) { if (e.touches.length === 2) pellizco = { d: separacion(e.touches), zoom: zoom }; }, { passive: true });
  zona.addEventListener('touchmove', function (e) {
    if (!pellizco || e.touches.length !== 2) return;
    e.preventDefault();
    var r = zona.getBoundingClientRect();
    cambiarZoom(pellizco.zoom * separacion(e.touches) / Math.max(1, pellizco.d),
      (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top);
  }, { passive: false });
  zona.addEventListener('touchend', function (e) { if (e.touches.length < 2) pellizco = null; });
  zona.addEventListener('touchcancel', function () { pellizco = null; });
  // Con el foco en el documento: + y − cambian el tamaño, 0 lo ajusta al ancho (las flechas desplazan, como siempre)
  zona.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') { e.preventDefault(); cambiarZoom(zoom * ZOOM_PASO); }
    else if (e.key === '-') { e.preventDefault(); cambiarZoom(zoom / ZOOM_PASO); }
    else if (e.key === '0') { e.preventDefault(); cambiarZoom(1); }
  });
  (async function () {
    try {
      if (esImagen) {
        foto = h('img', { class: 'visor-hoja', src: url, alt: 'Vista previa de ' + nombre, draggable: 'false' });
        foto.addEventListener('error', function () { if (vivo && zona.isConnected) { hojas = []; noDisponible(); } });
        foto.addEventListener('load', function () { if (vivo && giro) ponerFoto(); });
        lista.textContent = ''; lista.appendChild(foto); hojas = [{ el: foto }]; colocar();
        return;
      }
      var datos = await fetch(url).then(function (r) { if (!r.ok) throw new Error('No se pudo descargar el documento'); return r.arrayBuffer(); });
      var pdfjs = await prepararPdf();
      if (!vivo) return;
      var abierto = await pdfjs.getDocument(opcionesPdf(new Uint8Array(datos))).promise;
      if (!vivo) { cerrarPdf(abierto); return; }
      pdf = abierto;
      var nuevas = [];
      for (var i = 1; i <= pdf.numPages; i++) {
        var proporcion = Math.SQRT2, sinPagina = false;            // si la página no se deja abrir: el tamaño de un A4
        try { var pag = await pdf.getPage(i), medida = pag.getViewport({ scale: 1, rotation: ((pag.rotate || 0) + giro) % 360 }); proporcion = medida.height / medida.width; }
        catch (e) { sinPagina = true; }
        if (!vivo) return;
        var hoja = h('canvas', { class: 'visor-hoja', role: 'img', 'aria-label': 'Página ' + i + ' de ' + pdf.numPages + ' de ' + nombre });
        hoja.width = hoja.height = 1;
        nuevas.push({ el: hoja, proporcion: proporcion, ancho: 0, sinPagina: sinPagina });
      }
      lista.textContent = ''; nuevas.forEach(function (p) { lista.appendChild(p.el); });
      hojas = nuevas;
      hojas.forEach(function (p, k) { if (p.sinPagina) marcarFallo(p, k + 1); });
      botonTexto.hidden = false;
      if (pdf.numPages > 1) ayuda.textContent = pdf.numPages + ' páginas · Ctrl + rueda para acercar';
      colocar(); pintar();
    } catch (e) {
      if (!vivo || !zona.isConnected) return;
      // Sin el lector de PDF (no se pudo bajar la librería) o con un PDF que no se deja abrir: se dice que no hay
      // vista previa. (Antes se abría en un marco del navegador; ya no se usan marcos: ver crearVisor.)
      este.cerrar(); if (visorAbierto === este) visorAbierto = null;
      noDisponible();
    }
  })();
  return este;
}
crearVisor.cuenta = 0;
// Ruta de un archivo tal como se apunta en el Historial: sin caracteres de control ni de cambio de sentido del
// texto y de 160 letras como mucho (la base de datos no admite otra cosa, 19-nov-2026)
function rutaHistorial(ruta) { return String(ruta || '').replace(/[\u0000-\u001f\u007f\u061c\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, '_').slice(0, 160); }
function vistaPreviaRuta(nombre, ruta) {
  abrirModal(nombre, h('div', { class: 'cargando' }, 'Preparando la vista previa…'), null, 'Vista previa de un archivo');
  var numero = secuenciaFicha;
  rpc('panel_registrar_acceso_archivo', { p_id: rutaHistorial(ruta), p_tipo: 'archivo', p_accion: 'Ver documento' }).then(function () { return urlFirmada(ruta); }).then(function (url) {
    if (numero !== secuenciaFicha) return;
    var caja = document.getElementById('caja'); var visor = h('div', { class: 'visor-documento', style: 'height:72vh' });
    caja.replaceChild(visor, caja.lastChild); crearVisor(visor, url, nombre);
    if (S.rol === 'Administrador') caja.querySelector('.cab').insertBefore(h('button', { class: 'boton', onclick: function () { descargar(ruta, nombre); } }, 'Descargar'), caja.querySelector('.cab .boton'));
  }).catch(function (e) { if (numero === secuenciaFicha) abrirModal('No se puede mostrar', h('p', { role: 'alert' }, mensajeError(e))); });
}
function descargar(ruta, nombre) {
  rpc('panel_registrar_acceso_archivo', { p_id: rutaHistorial(ruta), p_tipo: 'archivo', p_accion: 'Descargar documento' })
    .then(function () { return sb.storage.from('documentos').download(ruta); })
    .then(function (r) {
      if (r.error) throw new Error(r.error.message);
      var url = URL.createObjectURL(r.data), a = h('a', { href: url, download: nombre }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    }).catch(function (e) { avisar(mensajeError(e)); });
}

// ---------------------------------------------------------------------
// NEGOCIO
// ---------------------------------------------------------------------
// ---------------------------------------------------------------------
// CAMIONES (3-dic-2026, encargo de la persona): una ficha por matrícula con los recambios comprados.
// Las filas las pone el programa (camiones.py); aquí solo se ven y, con rol Revisor o más, se pone la matrícula de una
// pieza o se dice si un albarán y una factura son la misma compra (panel_recambio_matricula / panel_recambio_enlace).
// Importes: sin IVA por defecto; el selector enseña los mismos con IVA. Solo se suma lo fiable: lo que no se puede
// repartir sin inventarlo se dice, no se reparte.
// ---------------------------------------------------------------------
function puedeCambiarCamiones() { return S.rol === 'Revisor' || S.rol === 'Administrador'; }
function nombreEmpresaCamion(clave, mapa) {
  if (!clave) return 'Sin saber todavía';
  var e = mapa && mapa[clave];
  return (e && e.nombre || clave) + (e && e.historica ? ' (histórica)' : '');
}
function selectorIva(alCambiar, foco) {
  var sel = h('select', { 'aria-label': 'Importes', 'data-foco': foco }, [h('option', { value: 'no' }, 'Sin IVA'), h('option', { value: 'si' }, 'Con IVA')]);
  sel.value = S.conIva ? 'si' : 'no';
  sel.addEventListener('change', function () { S.conIva = sel.value === 'si'; alCambiar(); });
  return h('label', { class: 'campo-corto' }, ['Importes', sel]);
}
function importeRecambio(r) {
  var v = S.conIva ? r.total : r.base;
  if (r.importe_en === 'linea' && v !== null && v !== undefined) return euros(v) + (r.cuenta ? '' : ' (no se suma)');
  if (r.importe_en === 'linea' && S.conIva && r.base !== null && r.base !== undefined) return 'IVA no conocido';
  if (r.importe_en === 'documento') return 'En la factura entera';
  if (r.importe_en === 'sin_repartir') return 'Sin repartir (varios camiones)';
  if (r.importe_leido !== null && r.importe_leido !== undefined) return euros(r.importe_leido) + ' leído, sin comprobar';
  return '—';
}
function vCamiones(v, d) {
  var buscar = h('input', { type: 'search', placeholder: '1234 BCD', maxlength: '14', 'data-foco': 'cam-buscar', autocomplete: 'off' });
  buscar.value = S.buscarCam || '';
  function buscarYa() { S.buscarCam = buscar.value.trim(); cargar(true); }
  buscar.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); buscarYa(); } });
  v.appendChild(h('div', { class: 'barra' }, [h('label', { class: 'campo-corto' }, ['Matrícula', buscar]),
    h('button', { type: 'button', class: 'boton', 'data-foco': 'cam-buscar-boton', onclick: buscarYa }, 'Buscar'),
    S.buscarCam ? h('button', { type: 'button', class: 'boton secundario', 'data-foco': 'cam-quitar', onclick: function () { S.buscarCam = ''; cargar(true); } }, 'Ver todos') : null,
    selectorIva(pintar, 'cam-iva')]));
  var avisos = [];
  if (d.por_asignar) avisos.push(h('li', {}, [h('button', { type: 'button', class: 'boton enlace', 'data-foco': 'cam-por-asignar', onclick: function () { abrirCamion(''); } },
    d.por_asignar + (d.por_asignar === 1 ? ' pieza espera' : ' piezas esperan') + ' su matrícula'), ' (no salen en ningún camión hasta que se ponga).']));
  if ((d.dudosas || []).length) avisos.push(h('li', {}, [h('button', { type: 'button', class: 'boton enlace', 'data-foco': 'cam-dudosas', onclick: function () { abrirDudosas(); } },
    d.dudosas.length + (d.dudosas.length === 1 ? ' albarán puede' : ' albaranes pueden') + ' ir en una factura: confírmalo'), ' (mientras, no se suman).']));
  if (d.sin_repartir) avisos.push(h('li', {}, d.sin_repartir + (d.sin_repartir === 1 ? ' factura es' : ' facturas son') + ' de varios camiones y con descuento o sin detalle: su importe no se reparte (sale en la ficha de cada camión).'));
  if (avisos.length) v.appendChild(h('div', { class: 'tarjeta' }, [h('h2', { class: 'subtitulo' }, 'Para mirar'), h('ul', {}, avisos)]));
  var lista = d.camiones || [];
  v.appendChild(h('p', { class: 'contador sub' }, lista.length + (lista.length === 1 ? ' camión' : ' camiones') + (S.buscarCam ? ' con «' + S.buscarCam + '»' : '')));
  tabla(v, ['Matrícula', { t: 'Piezas', num: 1 }, { t: 'Justificantes', num: 1 }, { t: S.conIva ? 'Gasto con IVA' : 'Gasto sin IVA', num: 1 }, 'Sin importe comprobado', 'Última compra', 'Empresa'],
    lista.map(function (c) {
      var gasto = S.conIva ? c.total : c.base;
      return { clave: 'camion-' + c.matricula, tituloFicha: 'camión', abrir: function () { abrirCamion(c.matricula); },
        celdas: [c.matricula, { t: String(c.piezas || 0), num: 1 }, { t: String(c.documentos || 0), num: 1 },
          { t: gasto === null || gasto === undefined ? '—' : euros(gasto) + (S.conIva && c.sin_total ? ' (+' + c.sin_total + ' sin IVA conocido)' : ''), num: 1 },
          c.sin_importe ? c.sin_importe + (c.sin_importe === 1 ? ' pieza' : ' piezas') : '—',
          fecha(c.ultima) || '—', (c.empresas || []).map(function (e) { return nombreEmpresaCamion(e, d.empresas); }).join(', ') || '—'] };
    }), 'camión', 'Camiones');
}
function abrirCamion(m) {
  if (!abridorFicha) abridorFicha = function () { abrirCamion(m); };      // para «Adelante»
  var titulo = m ? 'Camión ' + m : 'Piezas sin matrícula';
  abrirModal(titulo, h('div', { class: 'cargando', role: 'status' }, 'Cargando…'), null, titulo);
  fichaActual = { titulo: titulo, id: titulo, abrir: function () { abrirCamion(m); } };
  var numero = secuenciaFicha;
  rpc('panel_camion', { p_matricula: m || '' }).then(function (d) {
    if (numero !== secuenciaFicha) return;
    pintarCamion(d, m, titulo);
  }).catch(function (e) { if (numero === secuenciaFicha) abrirModal('No se ha podido abrir el camión', h('p', {}, mensajeError(e))); });
}
function refrescarCamion(m) { abriendoDesdeFicha = true; var antes = historialFichas.slice(); abrirCamion(m); historialFichas = antes; }
function irAJustificante(origen, empresa, id) {
  irAOtraFicha(origen === 'factura' ? 'Factura' : 'Albarán', empresa, origen === 'factura' ? 'facturas' : 'albaranes', id);
}
function botonJustificante(origen, empresa, id, numero) {
  return h('button', { type: 'button', class: 'boton enlace', 'aria-label': (origen === 'factura' ? 'Abrir la factura ' : 'Abrir el albarán ') + id, onclick: function () { irAJustificante(origen, empresa, id); } },
    [(origen === 'factura' ? 'Factura ' : 'Albarán ') + (numero || id), numero ? h('small', { class: 'id-doc' }, ' ' + id) : null]);
}
function pintarCamion(d, m, titulo) {
  var caja = h('div', { class: 'ficha-camion' });
  var filas = d.filas || [];
  var suman = filas.filter(function (r) { return r.cuenta && r.importe_en === 'linea'; });
  var base = suman.reduce(function (t, r) { return t + (Number(r.base) || 0); }, 0);
  var conTotal = suman.filter(function (r) { return r.total !== null && r.total !== undefined; });
  var total = conTotal.reduce(function (t, r) { return t + (Number(r.total) || 0); }, 0);
  var piezas = filas.filter(function (r) { return r.cuenta && r.es_pieza; });
  var sinImporte = piezas.filter(function (r) { return !r.importe_en; }).length;
  var sinSumar = filas.filter(function (r) { return !r.cuenta; }).length;
  var cabecera = [h('p', {}, [h('b', {}, (S.conIva ? 'Gasto con IVA: ' : 'Gasto sin IVA: ') + euros(S.conIva ? total : base)),
    ' · ' + piezas.length + (piezas.length === 1 ? ' pieza' : ' piezas')]),
    S.conIva && conTotal.length < suman.length ? h('p', { class: 'sub' }, (suman.length - conTotal.length) + ' importe(s) sin IVA conocido no entran en el total con IVA.') : null,
    sinImporte ? h('p', { class: 'sub' }, sinImporte + (sinImporte === 1 ? ' pieza no tiene' : ' piezas no tienen') + ' importe comprobado (albarán sin factura todavía): no se suman.') : null,
    sinSumar ? h('p', { class: 'sub' }, sinSumar + (sinSumar === 1 ? ' fila no se suma' : ' filas no se suman') + ' (va en otra factura, está por revisar o falta confirmarla): mira la columna «Nota».') : null];
  if (!m) cabecera = [h('p', {}, 'Piezas de facturas y albaranes del taller que no dicen de qué camión son. ' + (puedeCambiarCamiones() ? 'Pon la matrícula en cada una (o en todas las de un documento).' : 'Una persona con rol Revisor puede ponerles la matrícula.'))];
  caja.appendChild(h('div', { class: 'barra' }, [selectorIva(function () { refrescarCamion(m); }, 'cam-ficha-iva')]));
  cabecera.forEach(function (x) { if (x) caja.appendChild(x); });
  var columnas = ['Fecha', 'Referencia', 'Pieza', { t: 'Cantidad', num: 1 }, { t: S.conIva ? 'Con IVA' : 'Sin IVA', num: 1 }, 'Proveedor', 'Empresa', 'Justificante', 'Nota'];
  if (puedeCambiarCamiones()) columnas.push('Matrícula');
  caja.appendChild(h('h3', {}, m ? 'Recambios' : 'Piezas sin matrícula'));
  tabla(caja, columnas, filas.map(function (r) {
    var justificante = h('span', {}, [botonJustificante(r.origen, r.empresa, r.id_doc, r.numero),
      r.enlace_id && (r.enlace === 'cita' || r.enlace === 'persona') ? h('span', {}, [' → ', botonJustificante('factura', r.enlace_empresa, r.enlace_id, r.enlace_numero)]) : null]);
    var celdas = [fecha(r.fecha) || '—', r.referencia || '—', r.es_pieza ? (r.descripcion || '—') : h('i', {}, r.descripcion || 'Factura entera'),
      { t: r.cantidad === null || r.cantidad === undefined ? '—' : Number(r.cantidad).toLocaleString('es-ES'), num: 1 }, { t: importeRecambio(r), num: 1 },
      r.proveedor || '—', nombreEmpresaCamion(r.receptora, d.empresas), justificante, notaRecambio(r, m)];
    if (puedeCambiarCamiones()) celdas.push(r.es_pieza ? celdaMatricula(r, m) : '');
    return { clave: 'rec-' + r.clave, celdas: celdas };
  }), null, m ? 'Recambios del camión ' + m : 'Piezas sin matrícula');
  if ((d.sin_repartir || []).length) {
    caja.appendChild(h('h3', {}, 'Facturas de varios camiones (no se reparten)'));
    caja.appendChild(h('p', { class: 'sub' }, 'Llevan un descuento o un cargo de toda la factura, así que no se sabe cuánto es de cada camión: se enseña el importe entero y no se suma en ninguno.'));
    tabla(caja, ['Fecha', 'Justificante', 'Proveedor', { t: S.conIva ? 'Con IVA' : 'Sin IVA', num: 1 }], d.sin_repartir.map(function (r) {
      var v = S.conIva ? r.total : r.base;
      return { clave: 'rep-' + r.clave, celdas: [fecha(r.fecha) || '—', botonJustificante(r.origen, r.empresa, r.id_doc, r.numero), r.proveedor || '—', { t: v === null || v === undefined ? '—' : euros(v), num: 1 }] };
    }), null, 'Facturas de varios camiones');
  }
  if ((d.dudosas || []).length) pintarDudosas(caja, d.dudosas, function () { refrescarCamion(m); });
  var cab = document.getElementById('caja').querySelector('.cab');
  var vieja = document.getElementById('caja'); vieja.textContent = ''; vieja.classList.add('camion-ancha');
  vieja.appendChild(cab); vieja.appendChild(caja);
}
// La nota de la fila; si una persona ya dijo si el albarán y la factura son la misma compra, se puede volver a preguntar
function notaRecambio(r, m) {
  var texto = r.por_que || r.nota_importes || '';
  if (!(r.origen === 'albaran' && r.decision && puedeCambiarCamiones())) return texto;
  var msg = h('span', { class: 'mensaje', role: 'status' });
  var boton = h('button', { type: 'button', class: 'boton pequeno secundario', 'aria-label': 'Volver a preguntar si el albarán ' + r.id_doc + ' va en la factura ' + (r.enlace_id || ''), onclick: function () {
    boton.disabled = true;
    rpc('panel_recambio_enlace', { p_empresa: r.empresa, p_id_doc: r.id_doc, p_decision: '' }).then(function () {
      avisoBreve('Otra vez por confirmar: mientras, el albarán no se suma'); refrescarCamion(m);
    }).catch(function (e) { boton.disabled = false; mensajeEn(msg, mensajeError(e), 'error'); });
  } }, 'Volver a preguntar');
  return h('span', {}, [texto ? texto + ' ' : '', boton, msg]);
}
function celdaMatricula(r, m) {
  var celda = h('span', {});
  function normal() {
    celda.textContent = '';
    celda.appendChild(h('span', {}, [r.matricula || 'Sin matrícula', r.matricula_persona ? h('small', {}, ' (puesta a mano)') : null, ' ']));
    celda.appendChild(h('button', { type: 'button', class: 'boton pequeno secundario', 'data-foco': 'cam-mat-' + r.clave, 'aria-label': 'Cambiar la matrícula de ' + (r.descripcion || 'esta pieza'),
      onclick: editar }, r.matricula ? 'Cambiar' : 'Poner'));
  }
  function editar() {
    celda.textContent = '';
    var entrada = h('input', { type: 'text', maxlength: '14', placeholder: '1234 BCD', 'aria-label': 'Matrícula de ' + (r.descripcion || 'esta pieza') });
    entrada.value = r.matricula_persona || '';
    var todas = h('input', { type: 'checkbox' });
    var msg = h('div', { class: 'mensaje', role: 'status' });
    fichaSucia = function () { return entrada.value.trim() !== (r.matricula_persona || ''); };
    var guardar = h('button', { type: 'button', class: 'boton pequeno', onclick: function () {
      guardar.disabled = true;
      rpc('panel_recambio_matricula', { p_clave: r.clave, p_matricula: entrada.value.trim(), p_documento: todas.checked }).then(function (res) {
        fichaSucia = null; avisoBreve(res && res.piezas > 1 ? 'Matrícula puesta en ' + res.piezas + ' piezas' : 'Matrícula guardada');
        refrescarCamion(m);
      }).catch(function (e) { guardar.disabled = false; mensajeEn(msg, mensajeError(e), 'error'); entrada.focus(); });
    } }, 'Guardar');
    var cancelar = h('button', { type: 'button', class: 'boton pequeno secundario', onclick: function () { fichaSucia = null; normal(); } }, 'Cancelar');
    celda.appendChild(h('label', {}, ['Matrícula (vacío = la del documento)', entrada]));
    if (!r.matricula_leida) celda.appendChild(h('label', { class: 'en-linea' }, [todas, ' También las demás piezas sin matrícula de este documento']));
    celda.appendChild(h('span', {}, [guardar, ' ', cancelar])); celda.appendChild(msg);
    entrada.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); guardar.click(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelar.click(); } });
    entrada.focus();
  }
  normal();
  return celda;
}
function pintarDudosas(contenedor, dudosas, alTerminar) {
  contenedor.appendChild(h('h3', {}, 'Albaranes que pueden ir en una factura'));
  contenedor.appendChild(h('p', { class: 'sub' }, 'Mismo taller, pocos días de diferencia y la misma matrícula, importe o pieza, pero ninguno cita al otro. Mientras no se confirme, el albarán no se suma (así nada cuenta dos veces).'));
  dudosas.forEach(function (x) {
    var msg = h('div', { class: 'mensaje', role: 'status' });
    function decidir(dec, boton) {
      boton.disabled = true;
      rpc('panel_recambio_enlace', { p_empresa: x.empresa, p_id_doc: x.id_doc, p_decision: dec }).then(function () {
        avisoBreve(dec === 'misma' ? 'Hecho: el albarán va en la factura y no se suma dos veces' : 'Hecho: se suman los dos');
        alTerminar();
      }).catch(function (e) { boton.disabled = false; mensajeEn(msg, mensajeError(e), 'error'); });
    }
    var botones = puedeCambiarCamiones() ? [h('button', { type: 'button', class: 'boton pequeno', onclick: function (e) { decidir('misma', e.currentTarget); } }, 'Es la misma compra'), ' ',
      h('button', { type: 'button', class: 'boton pequeno secundario', onclick: function (e) { decidir('distinta', e.currentTarget); } }, 'Son compras distintas')] : [];
    contenedor.appendChild(h('div', { class: 'tarjeta' }, [
      h('p', {}, [botonJustificante('albaran', x.empresa, x.id_doc, x.numero), ' del ' + (fecha(x.fecha) || '—') + (x.importe_leido !== null && x.importe_leido !== undefined ? ' (' + euros(x.importe_leido) + ' leído)' : '') +
        ((x.matriculas || []).length ? ' · ' + x.matriculas.join(', ') : '') + ' puede ir en la ', botonJustificante('factura', x.enlace_empresa, x.enlace_id, x.enlace_numero), ' del ' + (fecha(x.enlace_fecha) || '—') + '.']),
      h('p', {}, botones), msg]));
  });
}
function abrirDudosas() {
  if (!abridorFicha) abridorFicha = function () { abrirDudosas(); };
  var titulo = 'Albarán o factura: ¿la misma compra?';
  abrirModal(titulo, h('div', { class: 'cargando', role: 'status' }, 'Cargando…'), null, 'Coincidencias por confirmar');
  fichaActual = { titulo: titulo, id: 'las coincidencias', abrir: abrirDudosas };
  var numero = secuenciaFicha;
  rpc('panel_camiones', { p_buscar: '' }).then(function (d) {
    if (numero !== secuenciaFicha) return;
    var caja = h('div', {});
    if (!(d.dudosas || []).length) caja.appendChild(h('p', {}, 'No queda ninguna por confirmar.'));
    else pintarDudosas(caja, d.dudosas, function () { abriendoDesdeFicha = true; var antes = historialFichas.slice(); abrirDudosas(); historialFichas = antes; });
    var cab = document.getElementById('caja').querySelector('.cab');
    var vieja = document.getElementById('caja'); vieja.textContent = ''; vieja.appendChild(cab); vieja.appendChild(caja);
  }).catch(function (e) { if (numero === secuenciaFicha) abrirModal('No se han podido cargar', h('p', {}, mensajeError(e))); });
}
function vNegocio(v, d) {
  var empresa = h('select', { 'aria-label': 'Empresa', 'data-foco': 'neg-empresa' }, empresasPropias().map(function (e) { return h('option', { value: e }, e); })); empresa.value = S.empresa;
  var mes = h('input', { type: 'month', 'aria-label': 'Mes', 'data-foco': 'neg-mes', placeholder: 'AAAA-MM', pattern: '\\d{4}-\\d{2}' }); mes.value = S.mes;
  // (23-nov-2026, accesibilidad) la empresa y el mes llevan su nombre escrito encima (antes solo lo sabía el lector de pantalla)
  v.appendChild(h('div', { class: 'barra' }, [h('label', { class: 'campo-corto' }, ['Empresa', empresa]), h('label', { class: 'campo-corto' }, ['Mes (AAAA-MM)', mes]),
    h('button', { class: 'boton', 'data-foco': 'neg-consultar', onclick: function () { S.empresa = empresa.value; S.mes = mes.value || mesActual(); cargar(true); } }, 'Consultar')]));
  // (23-nov-2026, accesibilidad) los apartados son h2 (antes se saltaba de h1 a h3); se ven igual (clase subtitulo)
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Avisos de vencimientos y facturas periódicas'));
  tabla(v, ['Tipo', 'Documento', 'Aviso', 'Fecha'], d.avisos.map(function (a) {
    return { clave: 'venc-' + a.tipo + '-' + a.id, celdas: [a.tipo, a.id || '—', a.texto, fecha(a.fecha)],      // (25-nov-2026) se pulsa y abre la factura (las periódicas que faltan no tienen documento)
      abrir: a.id ? function () { abrirFichaPorId('Factura', S.empresa, 'facturas', a.id); } : null };
  }), 'Factura');
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Coste sin IVA por camión'));
  v.appendChild(h('p', { class: 'sub' }, 'Solo se asigna el coste cuando las líneas cuadran con la base. Los importes sin matrícula quedan "Sin asignar".'));
  tabla(v, ['Matrícula', { t: 'Base', num: 1 }], d.costes.map(function (c) { return { celdas: [c.matricula, { t: euros(c.base), num: 1 }] }; }));
  v.appendChild(h('h2', { class: 'subtitulo' }, 'Cobros y pagos del mes'));
  tabla(v, ['ID', 'Factura', 'Tipo', 'Estado', { t: 'Total', num: 1 }, { t: 'Abonado', num: 1 }, 'Vence'], d.pagos.map(function (p) {
    return { clave: 'pago-' + p.id, abrir: function () { abrirFichaPorId('Factura', S.empresa, 'facturas', p.id); },
      celdas: [p.id, p.numero, p.tipo, p.estado, { t: euros(p.total), num: 1 }, { t: euros(p.abonado), num: 1 }, vence(p.vence)] };
  }), 'Factura');
  pintarCaducidades(v, d.caducidades, empresa);
  if (S.rol === 'Administrador') {
    v.appendChild(h('h2', { class: 'subtitulo' }, 'Reglas de facturas periódicas'));
    tabla(v, ['NIF', 'Categoría', 'Desde', 'Cada meses', 'Día límite', 'Activa'], (d.reglas || []).map(function (r) { return { celdas: [r.nif, r.categoria, r.mes_inicio, r.periodo_meses, r.dia_limite, r.activa ? 'Sí' : 'No'] }; }));
    // (23-nov-2026, accesibilidad) el NIF es obligatorio (se dice en la etiqueta y con required); un error señala su campo
    var nif = h('input', { placeholder: 'NIF proveedor', maxlength: '9', required: 'required' }), categoria = h('select', {}, ['Gasoleo', 'Telepeaje', 'Seguros', 'Otros'].map(function (c) { return h('option', { value: c }, c); }));
    var inicio = h('input', { type: 'month', placeholder: 'AAAA-MM', pattern: '\\d{4}-\\d{2}' }); inicio.value = S.mes;
    var periodo = h('input', { type: 'number', min: '1', max: '24', value: '1' }), dia = h('input', { type: 'number', min: '1', max: '28', value: '15' });
    var activa = h('input', { type: 'checkbox' }); activa.checked = true; var msg = h('div', { class: 'mensaje', id: 'msgRegla', role: 'status' });
    v.appendChild(h('div', { class: 'tarjeta' }, [h('h3', {}, 'Factura periódica esperada'), h('p', { class: 'sub' }, 'Una regla por empresa, proveedor y categoría. Usa la misma combinación para cambiarla o desactivarla.'),
      h('div', { class: 'formulario' }, [h('label', {}, ['NIF del proveedor (obligatorio)', nif]), h('label', {}, ['Categoría', categoria]), h('label', {}, ['Mes inicial (AAAA-MM)', inicio]),
        h('label', {}, ['Cada cuántos meses', periodo]), h('label', {}, ['Día límite del mes (1 a 28)', dia]), h('label', { class: 'en-linea' }, [activa, ' Activa']),
        h('button', { class: 'boton principal', 'data-foco': 'regla-guardar', onclick: function () {
          // La regla va a la empresa que se VE elegida arriba (antes iba a la última consultada, aunque se hubiera cambiado el desplegable)
          var suEmpresa = empresa.value;
          if (!nif.value.trim()) { mensajeEn(msg, 'Escribe el NIF del proveedor.', 'error'); campoConError(nif, 'msgRegla'); return; }
          rpc('panel_guardar_periodica', { p_empresa: suEmpresa, p_nif: nif.value, p_categoria: categoria.value, p_inicio: inicio.value, p_periodo: Number(periodo.value), p_dia: Number(dia.value), p_activa: activa.checked })
            .then(function () { S.empresa = suEmpresa; S.mes = mes.value || S.mes; cargar(true); avisoBreve('Regla guardada en ' + suEmpresa); })
            .catch(function (e) { mensajeEn(msg, mensajeError(e), 'error'); });
        } }, 'Guardar regla')]), msg]));
  }
}

// Caducidades (21-nov-2026): ITV, seguros, tarjeta de transporte, CAP... de la empresa elegida arriba.
// Se apuntan a mano (no se leen de ningún documento). Para personas, iniciales o un apodo: nunca el DNI (lo rechaza el servidor).
var TIPOS_CADUCIDAD = ['ITV', 'Seguro', 'Tarjeta de transporte', 'Tacógrafo', 'ATP', 'Extintores', 'CAP', 'Carné de conducir', 'ADR', 'Reconocimiento médico', 'Otro'];
var DIAS_AVISO_CADUCIDAD = 30;            // igual que avisos.py (resumen diario)
function estadoCaducidad(dias) {
  if (dias < 0) return h('span', { class: 'pill error' }, 'Caducado hace ' + (-dias) + (dias === -1 ? ' día' : ' días'));
  if (dias === 0) return h('span', { class: 'pill error' }, 'Caduca hoy');
  if (dias <= DIAS_AVISO_CADUCIDAD) return h('span', { class: 'pill aviso' }, 'Caduca en ' + dias + (dias === 1 ? ' día' : ' días'));
  return h('span', { class: 'pill ok' }, 'Al día');
}
function pintarCaducidades(v, lista, selectorEmpresa) {
  v.appendChild(h('h2', { id: 'caducidades', class: 'subtitulo' }, 'Caducidades: ITV, seguros, tarjeta de transporte, CAP...'));   // (23-nov-2026, accesibilidad) h2
  v.appendChild(h('p', { class: 'sub' }, 'El resumen diario avisa de lo caducado y de lo que caduca en ' + DIAS_AVISO_CADUCIDAD + ' días. Para una persona escribe unas iniciales o un apodo, nunca el DNI.'));
  if (lista === null || lista === undefined) { v.appendChild(h('div', { class: 'tarjeta vacio' }, 'No se han podido leer las caducidades (¿falta poner al día la base de datos?).')); return; }
  var puede = puedeSubir();
  var tipo = h('select', { id: 'cad-tipo', 'aria-label': 'Tipo de documento' }, TIPOS_CADUCIDAD.map(function (x) { return h('option', { value: x }, x); }));
  // (23-nov-2026, accesibilidad) «a qué se refiere» y la fecha son obligatorios: se dice en la etiqueta (y con required) y un
  // error señala su campo, que recibe el foco
  var ref = h('input', { id: 'cad-ref', type: 'text', maxlength: '40', placeholder: 'Matrícula o iniciales', required: 'required' });
  var vence = h('input', { id: 'cad-vence', type: 'date', required: 'required' });
  var nota = h('input', { id: 'cad-nota', type: 'text', maxlength: '200', placeholder: 'Opcional' });
  var msg = h('div', { class: 'mensaje', id: 'msgCaducidad', role: 'status' }), editando = { id: null };
  var titulo = h('h3', {}, 'Apuntar una caducidad');
  var cancelar = h('button', { class: 'boton', type: 'button', hidden: 'hidden', onclick: function () { limpiar(); } }, 'Cancelar');
  function limpiar() { editando.id = null; ref.value = ''; vence.value = ''; nota.value = ''; tipo.value = TIPOS_CADUCIDAD[0]; titulo.textContent = 'Apuntar una caducidad'; cancelar.hidden = true; msg.textContent = ''; campoSinError(ref); campoSinError(vence); }
  tabla(v, ['Tipo', 'A qué se refiere', 'Caduca', 'Estado', { t: 'Nota', largo: 1 }, ''], lista.map(function (c) {
    var acciones = !puede ? '' : h('div', { class: 'en-linea' }, [
      h('button', { class: 'boton', type: 'button', 'aria-label': 'Cambiar ' + c.tipo + ' ' + c.referencia, onclick: function () {
        editando.id = c.id; tipo.value = c.tipo; ref.value = c.referencia; vence.value = String(c.vence || '').slice(0, 10); nota.value = c.nota || '';
        titulo.textContent = 'Cambiar ' + c.tipo + ' · ' + c.referencia; cancelar.hidden = false; ref.focus();
      } }, 'Cambiar'),
      h('button', { class: 'boton', type: 'button', 'aria-label': 'Quitar ' + c.tipo + ' ' + c.referencia, onclick: async function () {
        if (!await confirmar('¿Quitar ' + c.tipo + ' · ' + c.referencia + '?\n\nDeja de avisarse. Queda apuntado en el historial.', { si: 'Quitar', peligro: true })) return;
        rpc('panel_quitar_caducidad', { p_id: c.id }).then(function () { cargar(true); avisoBreve('Quitada'); })
          .catch(function (e) { avisar(mensajeError(e)); });
      } }, 'Quitar')]);
    return { celdas: [c.tipo, c.referencia, fecha(c.vence), estadoCaducidad(Number(c.dias)), c.nota || '', acciones] };
  }));
  if (!puede) return;
  v.appendChild(h('div', { class: 'tarjeta' }, [titulo,
    h('div', { class: 'formulario' }, [h('label', {}, ['Tipo', tipo]), h('label', {}, ['A qué se refiere (matrícula o iniciales, obligatorio)', ref]),
      h('label', {}, ['Caduca el (obligatorio)', vence]), h('label', {}, ['Nota', nota]),
      h('div', { class: 'en-linea' }, [h('button', { id: 'cad-guardar', class: 'boton principal', type: 'button', 'data-foco': 'cad-guardar', onclick: function () {
        if (!ref.value.trim()) { mensajeEn(msg, 'Escribe la matrícula o unas iniciales.', 'error'); campoConError(ref, 'msgCaducidad'); return; }
        if (!vence.value) { mensajeEn(msg, 'Elige la fecha en que caduca.', 'error'); campoConError(vence, 'msgCaducidad'); return; }
        var suEmpresa = selectorEmpresa.value;
        rpc('panel_guardar_caducidad', { p_id: editando.id, p_empresa: suEmpresa, p_tipo: tipo.value, p_referencia: ref.value, p_vence: vence.value, p_nota: nota.value })
          .then(function () { S.empresa = suEmpresa; cargar(true); avisoBreve('Caducidad guardada en ' + suEmpresa); })
          .catch(function (e) { mensajeEn(msg, mensajeError(e), 'error'); });
      } }, 'Guardar'), cancelar])]), msg]));
}

// ---------------------------------------------------------------------
// USUARIOS (administrador) y exportación
// ---------------------------------------------------------------------
function vUsuarios(v, usuarios) {
  // (23-nov-2026, accesibilidad) el correo es obligatorio (etiqueta y required); los errores señalan su campo y se anuncian
  var email = h('input', { type: 'email', placeholder: 'correo@empresa.com', required: 'required' }), nombre = h('input', { type: 'text', placeholder: 'Nombre' });
  var rol = h('select', {}, ['Lector', 'Revisor', 'Administrador'].map(function (r) { return h('option', { value: r }, r); }));
  var activo = h('input', { type: 'checkbox' }); activo.checked = true; var msg = h('div', { class: 'mensaje', id: 'msgUsuario', role: 'status' });
  var usuarioElegido = null;                    // a quién se pulsó en la lista (para avisar si después se le cambia el correo)
  // Qué secciones ve (Inicio siempre; un administrador lo ve todo)
  var casillasSeccion = VISTAS.filter(function (x) { return x[0] !== 'inicio'; }).map(function (x) {
    var c = h('input', { type: 'checkbox', value: x[0], 'data-seccion': x[0] }); c.checked = true;
    return { id: x[0], c: c, el: h('label', { class: 'casilla' }, [c, x[1]]) };
  });
  var avisoSecciones = h('p', { class: 'ayuda-campo' });
  var cajaSecciones = h('fieldset', { class: 'secciones-usuario' }, [h('legend', {}, 'Secciones que ve')].concat(casillasSeccion.map(function (x) { return x.el; }), [avisoSecciones]));
  function ponerSecciones(lista) { casillasSeccion.forEach(function (x) { x.c.checked = !Array.isArray(lista) || lista.indexOf(x.id) >= 0; }); }
  function leerSecciones() {
    var marcadas = casillasSeccion.filter(function (x) { return x.c.checked; }).map(function (x) { return x.id; });
    return marcadas.length === casillasSeccion.length ? null : marcadas;          // todas = sin límite
  }
  function segunRol() {
    var admin = rol.value === 'Administrador';
    casillasSeccion.forEach(function (x) { x.c.disabled = admin; });
    avisoSecciones.textContent = admin ? 'Un administrador ve siempre todas las secciones.' : 'Inicio se ve siempre. Desmarca lo que esta persona no necesita ver.';
  }
  rol.addEventListener('change', segunRol); segunRol();
  function nombreSecciones(u) {
    if (u.rol === 'Administrador' || !Array.isArray(u.secciones)) return 'Todas';
    var nombres = VISTAS.filter(function (x) { return x[0] !== 'inicio' && u.secciones.indexOf(x[0]) >= 0; }).map(function (x) { return x[1]; });
    return nombres.length ? nombres.join(', ') : 'Solo Inicio';
  }
  var reenviar = h('button', { class: 'boton', type: 'button', 'data-foco': 'usu-reenviar', onclick: function () {
    if (!email.value.trim()) { mensajeEn(msg, 'Elige primero un usuario de la lista.', 'error'); campoConError(email, 'msgUsuario'); return; }
    rpc('panel_reenviar_invitacion', { p_email: email.value.trim() })
      .then(function () { cargar(false); avisoBreve('Invitación pendiente: se enviará en menos de un minuto.'); })   // (el mensaje de la tarjeta se borraba al repintar)
      .catch(function (e) { mensajeEn(msg, mensajeError(e), 'error'); });
  } }, 'Reenviar invitación');
  v.appendChild(h('div', { class: 'tarjeta' }, [h('h2', {}, 'Añadir o cambiar un usuario'),
    h('p', { class: 'sub' }, 'Al guardar un correo nuevo le llega en menos de un minuto un correo para elegir su contraseña. Si no le llega, que mire en el correo no deseado; mientras no haya entrado nunca, «Reenviar invitación» se lo manda otra vez. Para cambiar a alguien, pulsa su correo en la lista.'),
    h('ul', { class: 'roles' }, [h('li', {}, [h('b', {}, 'Lector: '), 've facturas, albaranes y archivos, y descarga Excel (por ejemplo, la gestoría).']),
      h('li', {}, [h('b', {}, 'Revisor: '), 'además corrige fichas, sube documentos y marca revisado.']),
      h('li', {}, [h('b', {}, 'Administrador: '), 'además gestiona usuarios y reglas.'])]),
    h('div', { class: 'formulario-usuario' }, [h('label', {}, ['Correo (obligatorio)', email]), h('label', {}, ['Nombre', nombre]), h('label', {}, ['Rol', rol]),
      h('label', { class: 'casilla' }, [activo, 'Puede entrar (desmarca para quitarle el acceso)']), cajaSecciones,
      h('div', { class: 'en-linea' }, [h('button', { class: 'boton principal', 'data-foco': 'usu-guardar', onclick: async function () {
        if (!email.value.trim()) { mensajeEn(msg, 'Escribe el correo de la persona.', 'error'); campoConError(email, 'msgUsuario'); return; }
        var suCorreo = email.value.trim(), susSecciones = rol.value === 'Administrador' ? null : leerSecciones();
        // SEGURIDAD (26-nov-2026): el correo no se cambia, se crea OTRO usuario. Antes, al corregir un correo mal escrito, el
        // equivocado se quedaba activo, con su rol y su invitación válida, sin que la pantalla dijera nada.
        var anterior = usuarioElegido;
        if (anterior && anterior.activo && suCorreo.toLowerCase() !== String(anterior.email).toLowerCase()) {
          var quitar = await confirmar('Has cambiado el correo: se va a crear OTRO usuario (' + suCorreo + ').' + '\n\n' +
            'El de antes (' + anterior.email + ') sigue existiendo y puede entrar. Si era un correo mal escrito, quítale el acceso ahora.',
            { si: 'Quitar el acceso al de antes', no: 'Dejar los dos', focoEnNo: true });
          if (quitar) {
            try { await rpc('panel_guardar_usuario', { p_email: anterior.email, p_nombre: anterior.nombre || '', p_rol: anterior.rol, p_activo: false }); }
            catch (e) { mensajeEn(msg, 'No se ha podido quitar el acceso a ' + anterior.email + ': ' + mensajeError(e), 'error'); return; }
          }
        }
        rpc('panel_guardar_usuario', { p_email: suCorreo, p_nombre: nombre.value.trim(), p_rol: rol.value, p_activo: activo.checked })
          .then(function () { return rpc('panel_secciones_usuario', { p_email: suCorreo, p_secciones: susSecciones }); })
          .then(function () { cargar(true); avisoBreve('Usuario guardado. Si no ha entrado nunca, le llegará la invitación en menos de un minuto.'); })
          .catch(function (e) { mensajeEn(msg, mensajeError(e), 'error'); });
      } }, 'Guardar e invitar'), reenviar])]), msg]));
  v.appendChild(h('p', { class: 'sub' }, ['Para ver cuándo ha entrado cada persona y los intentos con contraseña equivocada, abre ',
    h('button', { type: 'button', class: 'boton enlace', onclick: function () {
      guardarFotoNav();
      clearTimeout(temporizadorBusqueda); S.vista = 'historial'; S.buscar = ''; S.tipoHis = 'accesos'; S.periodoHis = 'mes'; S.usuarioHis = ''; S.empresaHis = ''; S.pagina = 1;
      S.enfocarTitulo = true; S.focoPendiente = null;        // (23-nov-2026, accesibilidad) el foco va al título de la sección nueva
      pintarMenu(); cargar(true); window.scrollTo(0, 0); apuntarNav(false);
    } }, 'Historial → Entradas al panel'), '.']));
  // El servicio anota "Ya tiene cuenta activa..." cuando la persona ya ha entrado alguna vez (no se le manda invitación)
  function yaTieneCuenta(u) { return String(u.invitacion_error || '').indexOf('Ya tiene cuenta') === 0; }
  function estadoInvitacion(u) {
    if (!u.activo) return 'Desactivado';
    if (yaTieneCuenta(u)) return 'Ya tiene cuenta';
    if (u.invitacion_error) return 'Error al invitar';
    return u.invitado_en ? 'Enviada ' + fecha(String(u.invitado_en).slice(0, 10)) : 'Pendiente de enviar';
  }
  tabla(v, ['Correo', 'Nombre', 'Rol', 'Ve', 'Activo', 'Invitación', 'Último acceso'], usuarios.map(function (u) {
    // (23-nov-2026, accesibilidad) el botón de la fila dice lo que hace: «Abrir usuario para editarlo: correo»
    return { clave: 'usu-' + u.email, tituloFicha: 'usuario para editarlo', celdas: [u.email, u.nombre, u.rol, nombreSecciones(u), u.activo ? 'Sí' : 'No', estadoInvitacion(u), u.ultimo_acceso ? fechaHora(u.ultimo_acceso) : 'Nunca'], abrir: function () { usuarioElegido = u; email.value = u.email; nombre.value = u.nombre || ''; rol.value = u.rol; activo.checked = !!u.activo; ponerSecciones(u.secciones); segunRol(); campoSinError(email); email.focus();
      // Al elegir a alguien se dice por qué no le llegó la invitación (si es el caso)
      var motivo = u.activo ? String(u.invitacion_error || '') : '';
      mensajeEn(msg, !motivo ? '' : (yaTieneCuenta(u) ? motivo : 'No se pudo enviar la invitación: ' + motivo), motivo && !yaTieneCuenta(u) ? 'error' : ''); } };
  }));
}
// ---------------------------------------------------------------------
// HISTORIAL (solo administrador): quién ha cambiado qué y cuándo
//  Lee la tabla "auditoria", que rellenan las funciones panel_* de la base de datos
//  en cada cambio. La base de datos solo deja leerla a los administradores y nadie
//  puede borrarla ni modificarla desde el panel.
// ---------------------------------------------------------------------
var ACCIONES = {
  'Guardar ficha': 'Cambió un dato', 'Descartar documento': 'Descartó un documento', 'Guardar ticket': 'Cambió un ticket',
  'Ticket revisado': 'Revisó un ticket', 'Descartar ticket': 'Descartó un ticket', 'Gestionar usuario': 'Cambió un usuario',
  'Reenviar invitacion': 'Reenvió una invitación', 'Regla periodica': 'Cambió una regla periódica', 'Procesar ahora': 'Pidió procesar ahora',
  'Ver documento': 'Abrió un documento', 'Descargar documento': 'Descargó documentos',
  'Entrada': 'Entró en el panel', 'Entrada fallida': 'Contraseña equivocada', 'Entrada sin permiso': 'Intentó entrar sin permiso',
  'Revisar albarán sin factura': 'Revisó un albarán sin factura', 'Tachado manual': 'Tachó a mano y envió a la IA', 'Alta automática': 'Añadido', 'Cambio automático': 'Cambiado', 'Borrado automático': 'Borrado', 'Limpieza del historial': 'Limpieza (más de 2 años)'
};
var ACCESOS_HISTORIAL = ['Entrada', 'Entrada fallida', 'Entrada sin permiso'];
var PROGRAMA_HISTORIAL = ['Alta automática', 'Cambio automático', 'Borrado automático', 'Limpieza del historial'];
// Quién lo hizo cuando no fue una persona desde el panel
var AUTORES_ESPECIALES = { 'Sistema': 'El programa', 'Supabase (a mano)': 'Supabase (a mano)' };
var CONSULTAS_HISTORIAL = ['Ver documento', 'Descargar documento'];
var TIPOS_HISTORIAL = [['cambios', 'Cambios de personas'], ['programa', 'Lo que hace el programa'], ['accesos', 'Entradas al panel'], ['consultas', 'Aperturas y descargas'], ['', 'Todo']];
var TAMANO_HISTORIAL = 100;
function nombreAccion(a) { return propia(ACCIONES, a, '') || a || '—'; }
function inicioDiaLocal(iso) { return new Date(iso + 'T00:00:00').toISOString(); }   // medianoche de España, no de Londres
function consultaHistorial(f) {
  var q = sb.from('auditoria').select('*', { count: 'exact' });
  var rango = rangoPeriodo(f.periodo);
  if (rango) q = q.gte('fecha', inicioDiaLocal(rango[0])).lt('fecha', inicioDiaLocal(rango[1]));
  if (f.tipo === 'cambios') q = q.not('accion', 'in', '("' + CONSULTAS_HISTORIAL.concat(ACCESOS_HISTORIAL, PROGRAMA_HISTORIAL).join('","') + '")');
  else if (f.tipo === 'programa') q = q.in('accion', PROGRAMA_HISTORIAL);
  else if (f.tipo === 'consultas') q = q.in('accion', CONSULTAS_HISTORIAL);
  else if (f.tipo === 'accesos') q = q.in('accion', ACCESOS_HISTORIAL);
  if (f.usuario) q = q.eq('usuario', f.usuario);
  if (f.empresa) q = q.eq('empresa', f.empresa);
  var b = limpiarBusqueda(f.buscar || '');
  if (b) q = q.or(['id_doc', 'campo', 'antes', 'despues', 'usuario'].map(function (c) { return c + '.ilike.%' + b + '%'; }).join(','));
  return q.order('fecha', { ascending: false }).order('id', { ascending: false });
}
function filtrosHistorial(s) { return { periodo: s.periodoHis, tipo: s.tipoHis, usuario: s.usuarioHis, empresa: s.empresaHis, buscar: s.buscar }; }
function cargarHistorial(s) {
  var f = filtrosHistorial(s), desde = (s.pagina - 1) * TAMANO_HISTORIAL;
  return Promise.all([consulta(consultaHistorial(f).range(desde, desde + TAMANO_HISTORIAL - 1)), consulta(sb.from('usuarios').select('email,nombre').order('email'))])
    .then(function (r) { return { filtros: f, pagina: s.pagina, tamano: TAMANO_HISTORIAL, total: r[0].count || 0, filas: r[0].data || [], usuarios: r[1].data || [] }; });
}
function nombresUsuarios(lista) {
  var m = Object.create(null); Object.keys(AUTORES_ESPECIALES).forEach(function (k) { m[k.toLowerCase()] = AUTORES_ESPECIALES[k]; });   // sin «constructor» ni «__proto__» heredados
  (lista || []).forEach(function (u) { m[String(u.email || '').toLowerCase()] = u.nombre || ''; }); return m;
}
// Columna "Cambio": antes → después; en altas solo lo nuevo y en borrados solo lo que había
function celdaCambio(x) {
  if (ACCESOS_HISTORIAL.indexOf(x.accion) >= 0) return h('span', { class: 'vacio-historial' }, texto(x.despues) || 'Aparato desconocido');
  if (CONSULTAS_HISTORIAL.indexOf(x.accion) >= 0) return h('span', { class: 'vacio-historial' }, 'Solo consulta');
  if (x.accion === 'Alta automática') return h('span', { class: 'cambio-historial' }, valorHistorial(x.despues));
  if (x.accion === 'Borrado automático') return h('span', { class: 'cambio-historial' }, ['Tenía: ', valorHistorial(x.antes)]);
  return h('span', { class: 'cambio-historial' }, [valorHistorial(x.antes), ' → ', valorHistorial(x.despues)]);
}
function fechaHora(iso) { var d = new Date(iso); return isNaN(d) ? texto(iso) : d.toLocaleDateString('es-ES') + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); }
function valorHistorial(v) {
  var t = texto(v).replace(/\| true$/, '| puede entrar').replace(/\| false$/, '| sin acceso');   // usuarios: activo sí/no
  if (t === '') return h('span', { class: 'vacio-historial' }, '(vacío)');
  // (23-nov-2026, accesibilidad) el resto de un texto largo se puede abrir («Ver entero»): antes solo estaba en el «title»
  // (al pasar el ratón), que no se puede leer con el teclado ni en el móvil. El clic no abre la fila.
  if (t.length <= 160) return t;
  function quieto(e) { e.stopPropagation(); }
  return h('span', { class: 'texto-largo', title: t }, [t.slice(0, 160) + '… ',
    h('details', { class: 'ver-entero', onclick: quieto, onkeydown: quieto }, [h('summary', {}, 'Ver entero'), h('span', {}, t.slice(160))])]);
}
function etiquetaCampo(x) {
  if (x.accion === 'Gestionar usuario' || x.accion === 'Reenviar invitacion') return 'Usuario ' + texto(x.campo);
  if (x.accion === 'Regla periodica') return 'NIF ' + texto(x.campo);
  if (ACCESOS_HISTORIAL.indexOf(x.accion) >= 0) return texto(x.campo) || '—';
  if (CONSULTAS_HISTORIAL.indexOf(x.accion) >= 0) return x.campo === 'tachado' ? 'Copia tachada' : x.campo === 'zip' ? 'ZIP de originales' : x.campo === 'original' ? 'Original' : texto(x.campo);
  return propia(ETIQUETAS, x.campo, '') || texto(x.campo) || '—';
}
function textoDocumento(x) {
  if (!x.id_doc) return '—';
  return (x.empresa && x.empresa !== '_revision' ? x.empresa + ' · ' : '') + x.id_doc;
}
function abrirDesdeHistorial(x) {
  var titulos = { facturas: 'Factura', albaranes: 'Albarán', revision: 'Revisión' };
  if (titulos[x.hoja] && x.id_doc) { abrirFichaPorId(titulos[x.hoja], x.empresa || '_revision', x.hoja, x.id_doc); return; }
  if (x.hoja === 'tickets' && x.id_doc) {
    abrirModal('Ticket ' + x.id_doc, h('div', { class: 'cargando', role: 'status' }, 'Cargando ticket…'));
    var numero = secuenciaFicha;
    consulta(sb.from('tickets').select('*').eq('id_doc', x.id_doc).maybeSingle()).then(function (r) {
      if (numero !== secuenciaFicha) return;
      if (!r.data) throw new Error('No se encuentra el ticket.');
      fichaTicket(r.data);
    }).catch(function (e) { if (numero === secuenciaFicha) abrirModal('No se ha podido abrir el ticket', h('p', {}, mensajeError(e))); });
  }
}
function sePuedeAbrir(x) { return !!x.id_doc && ['facturas', 'albaranes', 'revision', 'tickets'].indexOf(x.hoja) >= 0; }

function vHistorial(v, d) {
  var nombres = nombresUsuarios(d.usuarios);
  function selector(etiqueta, opciones, valor, cambiar) {
    var s = h('select', { 'aria-label': etiqueta, 'data-foco': 'sel-' + etiqueta }, opciones.map(function (o) { return h('option', { value: o[0] }, o[1]); }));
    s.value = valor; s.addEventListener('change', function () { clearTimeout(temporizadorBusqueda); cambiar(s.value); S.pagina = 1; cargar(true, true); });
    return h('label', { class: 'campo-corto' }, [etiqueta, s]);
  }
  var personas = [['', 'Todas'], ['Sistema', 'El programa (servicio del ordenador)'], ['Supabase (a mano)', 'Supabase (a mano)']]
    .concat(d.usuarios.map(function (u) { return [u.email, (u.nombre ? u.nombre + ' · ' : '') + u.email]; }));
  if (S.usuarioHis && !personas.some(function (o) { return o[0] === S.usuarioHis; })) personas.push([S.usuarioHis, S.usuarioHis]);
  var buscar = h('input', { id: 'busquedaTabla', type: 'search', maxlength: '100', 'aria-label': 'Buscar en el historial', 'data-foco': 'buscar', placeholder: 'Buscar ID de documento, dato o valor…' });
  buscar.value = S.buscar;
  buscar.addEventListener('input', function () { S.buscar = buscar.value; S.pagina = 1; ++secuenciaCarga; clearTimeout(temporizadorBusqueda); temporizadorBusqueda = setTimeout(function () { cargar(true, true); }, 350); });
  var hayFiltros = S.buscar || S.usuarioHis || S.empresaHis || S.tipoHis !== 'cambios' || S.periodoHis !== 'mes';
  var limpiar = h('button', { type: 'button', class: 'boton enlace suelto', hidden: hayFiltros ? null : 'hidden', onclick: function () {
    S.buscar = ''; S.usuarioHis = ''; S.empresaHis = ''; S.tipoHis = 'cambios'; S.periodoHis = 'mes'; S.pagina = 1; S.focoPendiente = 'buscar'; cargar(true);
  } }, 'Quitar filtros');

  // Excel: todo lo filtrado (se lee por páginas de 1000)
  var estadoX = h('span', { class: 'estado-excel', role: 'status' });
  var excel = h('button', { type: 'button', class: 'boton descarga', onclick: async function () {
    botonOcupado(excel, true); estadoX.textContent = 'Preparando…';
    try {
      var r = await consultaTodo(function () { return consultaHistorial(d.filtros); }), filas = r.data || [];
      var X = await prepararExcel(), libro = new X.Workbook(); libro.creator = 'MCD';
      var hoja = libro.addWorksheet('Historial', { views: [{ state: 'frozen', ySplit: 1 }] });
      hoja.columns = [{ header: 'Fecha y hora', key: 'fecha', width: 19, style: { numFmt: 'dd/mm/yyyy hh:mm:ss' } }, { header: 'Persona', key: 'persona', width: 26 },
        { header: 'Correo', key: 'usuario', width: 30 }, { header: 'Acción', key: 'accion', width: 24 }, { header: 'Empresa', key: 'empresa', width: 12 },
        { header: 'Sección', key: 'hoja', width: 12 }, { header: 'Documento (ID)', key: 'id_doc', width: 22 }, { header: 'Dato', key: 'campo', width: 26 },
        { header: 'Antes', key: 'antes', width: 40 }, { header: 'Después', key: 'despues', width: 40 }];
      filas.forEach(function (x) {
        var d0 = new Date(x.fecha);
        // Excel guarda la hora sin zona: se pasa la hora de España como si fuera UTC para que se vea igual que en el panel
        var local = isNaN(d0) ? null : new Date(d0.getTime() - d0.getTimezoneOffset() * 60000);
        var fila = { fecha: local, persona: nombres[String(x.usuario || '').toLowerCase()] || '', usuario: texto(x.usuario), accion: nombreAccion(x.accion),
          empresa: x.empresa === '_revision' ? '' : texto(x.empresa), hoja: texto(x.hoja), id_doc: texto(x.id_doc), campo: etiquetaCampo(x), antes: texto(x.antes), despues: texto(x.despues) };
        Object.keys(fila).forEach(function (k) { fila[k] = textoSeguroExcel(fila[k]); });
        hoja.addRow(fila);
      });
      hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      hoja.getRow(1).eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A4FC4' } }; });
      if (filas.length) hoja.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: 10 } };
      await guardarLibro(libro, ['MCD', 'Historial', nombrePeriodo(S.periodoHis), new Date().toISOString().slice(0, 10)].join('_'));
      estadoX.textContent = (r.count || 0) > filas.length ? 'Descargadas las ' + filas.length + ' más recientes de ' + r.count + '. Acota las fechas para el resto.' : 'Descargado';
    } catch (e) { estadoX.textContent = 'No se ha descargado: ' + mensajeError(e); }
    finally { botonOcupado(excel, false); }
  } }, [iconoPanel('excel'), 'Descargar Excel']);

  v.appendChild(h('div', { class: 'herramientas' }, [
    h('div', { class: 'fila-herramientas' }, [
      selector('Qué', TIPOS_HISTORIAL, S.tipoHis, function (x) { S.tipoHis = x; }),
      selector('Fecha', PERIODOS, S.periodoHis, function (x) { S.periodoHis = x; }),
      selector('Persona', personas, S.usuarioHis, function (x) { S.usuarioHis = x; }),
      selector('Empresa', [['', 'Todas']].concat(EMPRESAS.map(function (e) { return [e, e]; })), S.empresaHis, function (x) { S.empresaHis = x; })]),
    h('div', { class: 'fila-herramientas' }, [buscar, limpiar, h('span', { class: 'contador' }, contadorTabla(d, 'registros')), h('div', { class: 'descarga-directa' }, [excel, estadoX])])]));

  var cuerpo = h('div', { id: 'cuerpo' }); v.appendChild(cuerpo);
  if (!d.filas.length) {
    cuerpo.appendChild(h('div', { class: 'tarjeta vacio' }, hayFiltros ? 'No hay nada apuntado con estos filtros. Prueba con "Cualquier fecha" o "Todo".' : 'Todavía no hay cambios apuntados este mes.'));
    return;
  }
  tabla(cuerpo, ['Fecha y hora', 'Persona', 'Acción', 'Documento', 'Dato', { t: 'Cambio (antes → después)', largo: 1 }], d.filas.map(function (x) {
    var correo = texto(x.usuario), nombre = nombres[correo.toLowerCase()];
    return { clave: 'his-' + x.id,
      abrir: sePuedeAbrir(x) ? function () { abrirDesdeHistorial(x); } : null,
      celdas: [fechaHora(x.fecha), h('span', { title: correo }, nombre || correo || '—'),
        h('span', { class: 'pill ' + (/Descart|fallida|sin permiso|Borrado/.test(x.accion || '') ? 'error' : x.accion === 'Entrada' ? 'ok' : CONSULTAS_HISTORIAL.indexOf(x.accion) >= 0 || PROGRAMA_HISTORIAL.indexOf(x.accion) >= 0 ? '' : 'marca') }, nombreAccion(x.accion)),
        textoDocumento(x), etiquetaCampo(x), celdaCambio(x)]
    };
  }), 'documento');
  paginacion(cuerpo, d);
  cuerpo.appendChild(h('p', { class: 'sub' }, 'Pulsa una fila para abrir ese documento. Al guardar una ficha se apunta una línea por cada dato cambiado.'));
}

// Historial dentro de la ficha de un documento (solo administrador). Se carga al abrirlo.
function historialDocumento(empresa, id) {
  if (S.rol !== 'Administrador' || !id) return null;
  var lista = h('div', { class: 'historial-ficha' }, h('p', { class: 'vacio' }, 'Cargando…')), cargado = false;
  var caja = h('details', { class: 'datos-adicionales historial-documento' }, [h('summary', {}, 'Historial de este documento'), lista]);
  caja.addEventListener('toggle', function () {
    if (!caja.open || cargado) return; cargado = true;
    var empresas = [empresa || '', ''].filter(function (x, i, a) { return a.indexOf(x) === i; });
    Promise.all([consulta(sb.from('auditoria').select('*').eq('id_doc', id).in('empresa', empresas).order('fecha', { ascending: false }).limit(200)),
                 consulta(sb.from('usuarios').select('email,nombre'))]).then(function (r) {
      var filas = r[0].data || [], nombres = nombresUsuarios(r[1].data); lista.textContent = '';
      if (!filas.length) { lista.appendChild(h('p', { class: 'vacio' }, 'Nadie ha cambiado ni abierto este documento desde el panel.')); return; }
      lista.appendChild(h('ul', { class: 'lista-historial' }, filas.map(function (x) {
        var quien = nombres[texto(x.usuario).toLowerCase()] || texto(x.usuario) || '—', consultaDoc = CONSULTAS_HISTORIAL.indexOf(x.accion) >= 0;
        return h('li', {}, [h('span', { class: 'cuando' }, fechaHora(x.fecha)), ' · ', h('b', {}, quien), ' · ', nombreAccion(x.accion)].concat(
          consultaDoc ? [' (' + etiquetaCampo(x) + ')'] : [': ', h('i', {}, etiquetaCampo(x)), ' ', celdaCambio(x)]));
      })));
      lista.appendChild(h('button', { type: 'button', class: 'boton enlace suelto', onclick: function () {
        cerrarModal(); if (document.getElementById('modal').classList.contains('abierto')) return;
        clearTimeout(temporizadorBusqueda); guardarFotoNav();
        S.enfocarTitulo = true; S.focoPendiente = null;        // (23-nov-2026, accesibilidad) el foco va al título de la sección nueva
        S.vista = 'historial'; S.buscar = id; S.tipoHis = ''; S.periodoHis = ''; S.usuarioHis = ''; S.empresaHis = ''; S.pagina = 1; pintarMenu(); cargar(true); window.scrollTo(0, 0);
        apuntarNav(false);
      } }, 'Ver en la pantalla Historial'));
    }).catch(function (e) { cargado = false; lista.textContent = ''; lista.appendChild(h('p', { class: 'vacio' }, 'No se ha podido cargar: ' + mensajeError(e))); });
  });
  return caja;
}

function exportarOriginales(v) {
  // (23-nov-2026, accesibilidad) empresa y mes con su nombre escrito encima; el mes es obligatorio y un error lo señala;
  // el apartado es un h2 (va justo debajo del h1 de la sección)
  var empresaExportar = h('select', { 'aria-label': 'Empresa de los originales' }, EMPRESAS.map(function (e) { return h('option', { value: e }, e); }));
  var mesExportar = h('input', { type: 'month', 'aria-label': 'Mes de los originales (AAAA-MM)', placeholder: 'AAAA-MM', pattern: '\\d{4}-\\d{2}', required: 'required' }); mesExportar.value = S.mes;
  var estado = h('div', { class: 'mensaje', id: 'msgExportar', role: 'status' });
  v.appendChild(h('div', { class: 'tarjeta' }, [h('h2', { class: 'subtitulo' }, 'Exportar facturas para la gestoría'), h('p', { class: 'sub' }, 'Se descargan los archivos originales del mes elegido en un ZIP.'),
    h('div', { class: 'en-linea' }, [h('label', { class: 'campo-corto' }, ['Empresa', empresaExportar]), h('label', { class: 'campo-corto' }, ['Mes (obligatorio)', mesExportar]),
      h('button', { class: 'boton', 'data-foco': 'exportar-zip', onclick: function () { exportar(empresaExportar.value, mesExportar.value, estado, mesExportar); } }, 'Descargar originales ZIP')]), estado]));
}
// (2-dic-2026, auditoría) La exportación ya no se queda corta en silencio:
//  - las facturas se piden por páginas en un orden fijo (id_doc), aunque Supabase devuelva menos filas de las pedidas;
//  - los datos de los archivos se piden por tandas (una lista enorme de ID no cabe en una sola dirección);
//  - al final se cuadra: esperadas = exportadas + faltan, cada una que falta con su motivo, y el ZIP lleva FALTAN.txt;
//  - si mientras tanto cambian las facturas de ese mes, se avisa de que hay que volver a exportar;
//  - un archivo que está en la web y también en el ordenador entra UNA vez; un fallo al descargar se reintenta una vez.
var TANDA_EXPORTAR = 100;
function noEstaEnLaWeb(error) { return /not found|no encontrado|404/i.test((error && error.message) || ''); }
function exportar(empresa, mes, estado, campoMes) {
  if (!mesValido(mes)) { mensajeEn(estado, mes ? 'El mes «' + String(mes).slice(0, 20) + '» no es válido: escríbelo como AAAA-MM, con el mes del 01 al 12.' : 'Selecciona el mes (AAAA-MM).', 'error'); campoConError(campoMes, 'msgExportar'); return; }
  if (!empresa) { mensajeEn(estado, 'Elige la empresa.', 'error'); return; }
  estado.className = 'mensaje'; estado.textContent = 'Preparando la exportación de ' + empresa + ' · ' + nombrePeriodo(mes) + '…';
  if (!window.JSZip) { estado.className = 'mensaje error'; estado.textContent = 'No se ha podido cargar el programa que hace el ZIP. Comprueba la conexión a internet y recarga la página.'; return; }
  var zip = new JSZip(), total = 0, faltan = [], enElOrdenador = [], metidos = {}, facturas = [];
  function falta(id, motivo) { if (!metidos[id]) faltan.push({ id: id, motivo: motivo }); }
  function meter(f, d, blob) {
    if (metidos[f.id_doc]) return;                                   // ya estaba (en la web y en el ordenador): entra una vez
    total += blob.size; if (total > 40 * 1024 * 1024) throw new Error('La exportación supera 40 MB; hazla por meses más cortos o descarga los archivos uno a uno.');
    zip.file((f.id_doc + '_' + d.archivo_original).replace(/[\\/:*?"<>|]/g, '_'), blob); metidos[f.id_doc] = true;
  }
  function delMes() { return sb.from('facturas').select('id_doc,num_factura,fecha,estado').eq('empresa', empresa).gte('fecha', mes + '-01').lt('fecha', siguienteMes(mes)).neq('estado', 'Descartado').order('id_doc'); }
  function bajar(ruta, vez) {
    return Promise.resolve().then(function () { return sb.storage.from('documentos').download(ruta); })
      .catch(function (e) { return { error: { message: (e && e.message) || 'fallo de red' } }; })
      .then(function (rb) { return !rb.error || noEstaEnLaWeb(rb.error) || vez ? rb : bajar(ruta, 1); });     // un fallo pasajero: otra vez
  }
  consultaTodo(delMes).then(function (r) {
    facturas = r.data || [];
    if (!facturas.length) throw new Error('No hay facturas de ' + empresa + ' en ' + nombrePeriodo(mes) + '.');
    var ids = facturas.map(function (f) { return f.id_doc; }), tandas = [], docs = {};
    for (var i = 0; i < ids.length; i += TANDA_EXPORTAR) tandas.push(ids.slice(i, i + TANDA_EXPORTAR));
    return tandas.reduce(function (p, t) {
      return p.then(function () {
        return consulta(sb.from('documentos').select('id_doc,archivo_original,fecha_alta').eq('empresa', empresa).in('id_doc', t))
          .then(function (rd) { (rd.data || []).forEach(function (d) { docs[d.id_doc] = d; }); });
      });
    }, Promise.resolve()).then(function () {
      return facturas.reduce(function (p, f, n) {
        return p.then(function () {
          estado.textContent = 'Descargando ' + (n + 1) + ' de ' + facturas.length + '…';
          var d = docs[f.id_doc]; if (!d || !d.archivo_original) { falta(f.id_doc, 'no tiene archivo original registrado'); return; }
          var ruta = 'originales/' + String(d.fecha_alta || '').slice(0, 7) + '/' + f.id_doc + '_' + String(d.archivo_original).replace(/[\\\/:*?"<>|#%\[\]{}]/g, '_').replace(/^[. ]+|[. ]+$/g, '');
          return bajar(ruta).then(function (rb) {
            if (!rb.error) { meter(f, d, rb.data); return; }
            if (noEstaEnLaWeb(rb.error)) { enElOrdenador.push({ f: f, d: d, ruta: ruta }); return; }     // ya no está en la web: se trae
            falta(f.id_doc, 'no se pudo descargar (' + String(rb.error.message || 'error').slice(0, 60) + ')');
          });
        });
      }, Promise.resolve());
    }).then(function () {
      var delOrdenador = [];
      return traerParaExportar(enElOrdenador, meter, delOrdenador, estado).then(function () {
        delOrdenador.forEach(function (id) { falta(id, 'ya no está en la web y el ordenador no lo ha enviado'); });
      });
    });
  }).then(function () {
    var exportadas = Object.keys(metidos).length;
    faltan = faltan.filter(function (x, i, a) { return !metidos[x.id] && a.findIndex(function (y) { return y.id === x.id; }) === i; });
    if (!exportadas) throw new Error('No se ha encontrado ningún archivo original de las ' + facturas.length + ' facturas. ' + faltan.slice(0, 5).map(function (x) { return x.id + ': ' + x.motivo; }).join('; '));
    // ¿Han cambiado las facturas del mes mientras se preparaba? (otra persona, o el servicio, registró o descartó alguna)
    return consultaTodo(delMes).then(function (r2) {
      var antes = facturas.map(function (f) { return f.id_doc; }).sort().join(','), ahora = (r2.data || []).map(function (f) { return f.id_doc; }).sort().join(',');
      var cambiado = antes !== ahora;
      if (faltan.length || cambiado) {
        zip.file('FALTAN.txt', ['Exportación de ' + empresa + ' · ' + nombrePeriodo(mes), 'Facturas del mes: ' + facturas.length, 'En este ZIP: ' + exportadas, 'Faltan: ' + faltan.length, '']
          .concat(faltan.map(function (x) { return x.id + ': ' + x.motivo; }))
          .concat(cambiado ? ['', 'Mientras se preparaba, cambiaron las facturas de este mes: vuelve a exportar para tenerlas todas.'] : []).join('\r\n'));
      }
      return rpc('panel_registrar_acceso_archivo', { p_id: empresa + ' ' + mes, p_tipo: 'zip', p_accion: 'Descargar documento' }).then(function () { return zip.generateAsync({ type: 'blob' }); }).then(function (blob) {
        var url = URL.createObjectURL(blob), a = h('a', { href: url, download: 'Facturas_' + empresa + '_' + mes + '.zip' }); document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
        var partes = ['Exportadas ' + exportadas + ' de ' + facturas.length + ' facturas de ' + empresa + ' · ' + nombrePeriodo(mes) + '.'];
        if (faltan.length) partes.push('Sin archivo: ' + faltan.map(function (x) { return x.id + ' (' + x.motivo + ')'; }).join(', ') + '. El ZIP lleva FALTAN.txt con la lista.');
        if (cambiado) partes.push('Ojo: mientras se preparaba cambiaron las facturas de este mes. Vuelve a exportar para tenerlas todas.');
        estado.className = 'mensaje ' + (faltan.length || cambiado ? 'aviso' : 'ok'); estado.textContent = partes.join(' ');
      });
    });
  }).catch(function (e) { estado.className = 'mensaje error'; estado.textContent = 'No se ha exportado: ' + mensajeError(e); });
}
// Exportación: los originales que ya no están en la web se piden al ordenador y se espera a que lleguen
function traerParaExportar(lista, meter, faltan, estado) {
  if (!lista.length) return Promise.resolve();
  estado.textContent = lista.length + ' archivo(s) están solo en el ordenador. Pidiéndolos… (suele tardar menos de un minuto)';
  return Promise.all(lista.map(function (x) {
    return rpc('panel_pedir_archivo', { p_tipo: 'original', p_id_doc: x.f.id_doc, p_mes: x.ruta.split('/')[1], p_huella: '' }).then(function (r) { x.peticion = r && r.id; }, function () { x.fallo = true; });
  })).then(function () {
    var inicio = Date.now(), pendientes = lista.filter(function (x) { return !x.fallo; });
    lista.filter(function (x) { return x.fallo; }).forEach(function (x) { faltan.push(x.f.id_doc); });
    return new Promise(function (ok, mal) {
      (function mirar() {
        Promise.all(pendientes.map(function (x) {
          return sb.storage.from('documentos').download(x.ruta).then(function (rb) {
            if (!rb.error) { meter(x.f, x.d, rb.data); x.hecho = true; return; }
            return rpc('panel_archivo_pedido', { p_id: x.peticion }).then(function (e) { if (e && e.atendido && e.resultado !== 'Subido') { x.hecho = true; faltan.push(x.f.id_doc); } }, function () {});
          });
        })).then(function () {
          pendientes = pendientes.filter(function (x) { return !x.hecho; });
          if (!pendientes.length) return ok();
          if (Date.now() - inicio > SEGUNDOS_MAX_TRAER * 1000) { pendientes.forEach(function (x) { faltan.push(x.f.id_doc); }); return ok(); }
          estado.textContent = 'Esperando ' + pendientes.length + ' archivo(s) del ordenador…';
          setTimeout(mirar, 4000);
        }, function (e) {
          if (e && /40 MB/.test(e.message)) { mal(e); return; }
          pendientes.forEach(function (x) { faltan.push(x.f.id_doc); }); ok();
        });
      })();
    });
  });
}
function siguienteMes(m) { var a = Number(m.slice(0, 4)), n = Number(m.slice(5, 7)); return n === 12 ? (a + 1) + '-01-01' : a + '-' + String(n + 1).padStart(2, '0') + '-01'; }

// ---------------------------------------------------------------------
// Tabla genérica y ficha de detalle
// ---------------------------------------------------------------------
// (23-nov-2026, accesibilidad) Texto de un elemento sin lo que está escondido para el lector (aria-hidden: dibujos, miniaturas)
function textoVisible(el) {
  var copia = el.cloneNode(true);
  [].forEach.call(copia.querySelectorAll('[aria-hidden="true"]'), function (x) { x.remove(); });
  return copia.textContent.replace(/\s+/g, ' ').trim();
}
// nombre (opcional): cómo se llama la tabla para el lector de pantalla. Si no se da, se usa el título que va justo
// antes (h2/h3) o, si no hay, el nombre de la sección.
function porMirar(f) { return f.estado === 'Revisar' || f.estado === 'Duplicado'; }
// «viernes, 27 de noviembre» (con «Hoy» o «Ayer» delante si toca, y el año si no es este). Sin día: «Sin fecha».
function nombreDelDia(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto(iso));
  if (!m) return 'Sin fecha';
  var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])), hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  var dias = Math.round((hoy - d) / 86400000);
  var t = d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' }) + (d.getFullYear() !== hoy.getFullYear() ? ' de ' + d.getFullYear() : '');
  return (dias === 0 ? 'Hoy, ' : dias === 1 ? 'Ayer, ' : '') + t;
}
// opciones.cuadricula (9-dic-2026): los documentos en pequeño (miniatura y nombre), en vez de filas. Son las mismas filas de
// siempre con otro dibujo (clase en-miniaturas): las flechas ‹ ›, la vista rápida, el teclado y el lector de pantalla siguen igual.
function tabla(contenedor, columnas, filas, tituloFicha, nombre, opciones) {
  var cuadricula = !!(opciones && opciones.cuadricula);
  if (!filas.length) { contenedor.appendChild(h('div', { class: 'tarjeta vacio' }, 'No hay datos que mostrar.')); return; }
  function clases(c) { return [c.num ? 'num' : '', c.largo ? 'largo' : '', c.abrir ? 'col-abrir' : ''].join(' ').trim(); }
  // (23-nov-2026, accesibilidad) Roles escritos a mano (table, row, cell...): en pantallas de hasta 1100 px cada fila se
  // pinta como una tarjeta (display:block) y Safari/VoiceOver dejaba de ver la tabla; las cabeceras ya no se quitan
  // (antes display:none), solo se esconden a la vista.
  var cab = h('tr', { role: 'row' }, columnas.map(function (c) { return h('th', { class: clases(c), scope: 'col', role: 'columnheader' }, c.t !== undefined ? c.t : c); }));
  var diaAnterior = null;
  var cuerpo = h('tbody', { role: 'rowgroup' }, filas.map(function (f) {
    var tr = h('tr', { class: f.abrir ? 'abrible' : '', role: 'row' }, f.celdas.map(function (c, i) {
      var obj = c && c.t !== undefined && !(c instanceof Node);
      var col = columnas[i] || {};
      return h('td', { class: clases(col), role: 'cell', 'data-etiqueta': col.t !== undefined ? col.t : String(col) }, obj ? c.t : c);
    }));
    // (27-nov-2026, petición de la persona) Raya por días: la primera fila de cada día lleva una raya fina y el día encima.
    // No se añaden filas: va como una marca de esa fila (así las flechas, los recuentos y el lector de pantalla siguen igual).
    if (f.dia !== undefined) {
      if (f.dia !== diaAnterior && tr.cells[0]) { tr.classList.add('nuevo-dia'); tr.cells[0].setAttribute('data-dia', nombreDelDia(f.dia)); }
      diaAnterior = f.dia;
    }
    var mini = f.mini ? cajaMiniatura(f.mini.hoja, f.mini.id, f.mini.huella) : null;      // la miniatura va delante, en la primera celda
    // en miniaturas, sin imagen (o sin miniaturas en la web) va un hueco con las siglas del tipo de documento
    if (cuadricula && f.mini && !mini) mini = h('span', { class: 'mini pedida mini-vacia', 'aria-hidden': 'true', 'data-siglas': SIGLAS_MINI[f.mini.hoja] || '' });
    if (f.abrir) {
      // (2-dic-2026) abridorFicha: para que «Adelante» pueda volver a abrir esta ficha (solo en memoria)
      var abrirFila = function () {
        prepararCamino(tr);
        abridorFicha = function () { if (tr.isConnected) prepararCamino(tr); else camino = null; f.abrir(); };
        try { f.abrir(); } finally { abridorFicha = null; }
      };
      tr._abrirFila = f.abrir; tr._porRevisar = !!f.porRevisar; tr._claveDoc = f.mini ? f.mini.hoja + '|' + f.mini.id : f.clave; tr.addEventListener('click', abrirFila);
      var celda = tr.cells[0], contenido = textoVisible(celda), titulo = f.tituloFicha || tituloFicha || 'elemento';
      // (23-nov-2026, accesibilidad) data-foco: al repintar, el foco vuelve a esta misma fila (por su ID, no por su posición)
      var clave = f.clave || (f.mini ? f.mini.hoja + '|' + f.mini.id : contenido);
      var boton = h('button', { type: 'button', class: 'abrir-fila', 'data-foco': 'fila-' + clave, 'aria-label': 'Abrir ' + titulo + (contenido ? ': ' + contenido : ''), onclick: function (e) { e.stopPropagation(); abrirFila(); } });
      if (mini) boton.setAttribute('aria-keyshortcuts', 'V');      // (2-dic-2026, auditoría) la vista rápida, también para el lector de pantalla
      if (mini) boton.appendChild(mini);
      while (celda.firstChild) boton.appendChild(celda.firstChild);
      celda.appendChild(boton);
    } else if (mini) tr.cells[0].insertBefore(mini, tr.cells[0].firstChild);
    return tr;
  }));
  var tablaHtml = h('table', { role: 'table' }, [h('thead', { role: 'rowgroup' }, cab), cuerpo]);
  if (nombre) tablaHtml.setAttribute('aria-label', nombre);
  else {
    var previo = contenedor.lastElementChild, pasos = 0;
    while (previo && pasos < 3 && !/^H[2-4]$/.test(previo.tagName)) { previo = previo.previousElementSibling; pasos++; }
    if (previo && /^H[2-4]$/.test(previo.tagName)) {
      if (!previo.id) previo.id = 'titulo-tabla-' + (++tabla.cuenta);
      tablaHtml.setAttribute('aria-labelledby', previo.id);
    } else tablaHtml.setAttribute('aria-label', NOMBRES_VISTA[S.vista] || 'Tabla');
  }
  var envoltura = h('div', { class: 'tabla' + (cuadricula ? ' en-miniaturas' : '') }, tablaHtml);
  contenedor.appendChild(envoltura); ponerMiniaturas(envoltura);
}
tabla.cuenta = 0;

var CAMPOS_FICHA = {
  facturas: [['Datos de la factura', ['tipo_factura', 'num_factura', 'fecha', 'fecha_vencimiento', 'nif', 'nombre', 'matricula', 'concepto']],
             ['Importes', ['base_imponible', 'iva_porcentaje', 'cuota_iva', 'retencion_irpf', 'otros_importes', 'total']],
             ['Cobro o pago', ['estado_cobro_pago', 'importe_cobrado_pagado', 'fecha_cobro_pago']],
             ['Notas de revisión', ['observaciones']]],
  albaranes: [['Datos del albarán', ['tipo_albaran', 'num_albaran', 'fecha', 'nif', 'nombre', 'matricula']],
              ['Servicio y vinculación', ['origen', 'destino', 'concepto', 'importe', 'num_factura', 'cliente', 'codigo_conductor', 'referencia_facturacion']],
              ['Notas de revisión', ['observaciones']]],
  revision: [['Motivo de revisión', ['motivo']]]
};
var ETIQUETAS = { num_factura: 'Número de factura', num_albaran: 'Número de albarán', fecha: 'Fecha del documento', fecha_vencimiento: 'Vencimiento (vacío = No consta)',
  nif: 'NIF del cliente o proveedor', nombre: 'Cliente o proveedor', matricula: 'Matrícula', concepto: 'Concepto del servicio', base_imponible: 'Base imponible (€)',
  iva_porcentaje: 'IVA (%)', cuota_iva: 'Cuota de IVA (€)', retencion_irpf: 'Retención IRPF (€)', otros_importes: 'Otros importes (€)', total: 'Total (€)', importe: 'Importe (€)',
  estado_cobro_pago: 'Estado del cobro o pago', importe_cobrado_pagado: 'Importe cobrado o pagado (€)', fecha_cobro_pago: 'Fecha del movimiento', origen: 'Origen', destino: 'Destino',
  observaciones: 'Observaciones', motivo: 'Motivo de revisión', id_doc: 'ID', empresa: 'Empresa', tipo_factura: 'Tipo (emitida o recibida)', tipo_albaran: 'Tipo (emitido o recibido)', estado: 'Estado', albaranes: 'Albaranes citados',
  comprobacion_albaranes: 'Comprobación de albaranes', estado_factura: 'Estado de facturación', factura_vinculada: 'Factura vinculada', dias_sin_factura: 'Días sin factura',
  posible_factura: 'Posible factura', categoria_gasto: 'Categoría de gasto', creado_en: 'Registrado', actualizado_en: 'Última modificación', fecha_alta: 'Fecha de alta',
  clase: 'Clase (orden_carga = orden de carga)', va_con: 'Va con (pack)', referencias: 'Otras referencias (pedido, CMR…)', codigo_conductor: 'Código del conductor (3 cifras)', referencia_facturacion: 'Referencia de facturación del cliente', cliente: 'Cliente del porte (a quién se le hace)', propuesta_pack: 'Pack propuesto por el programa', pack_rechazado: 'Packs rechazados', archivo_original: 'Archivo original', hash_sha256: 'Huella del archivo', tokens_entrada: 'Tokens de entrada', tokens_salida: 'Tokens de salida', coste_eur: 'Coste IA (€)' };
var fichaSucia = null, guardandoFicha = false, focoAntesModal = null, secuenciaFicha = 0;

// Qué casillas hay que mirar (20-nov-2026): sale de los avisos que el programa escribe en Observaciones.
// [texto del aviso (sin tildes, en minúsculas), casillas de facturas, casillas de albaranes, explicación corta]
var NUMERO = { facturas: 'num_factura', albaranes: 'num_albaran' };
var AVISOS_CASILLA = [
  [/total no cuadra|no coincide con el total/, ['base_imponible', 'cuota_iva', 'retencion_irpf', 'otros_importes', 'total'], [], 'Las cuentas no cuadran'],
  [/falta la base o el total|no se lee el total/, ['base_imponible', 'total'], ['importe'], 'Falta el importe'],
  [/cuota de iva no cuadra/, ['iva_porcentaje', 'cuota_iva'], [], 'El IVA no cuadra con la base'],
  [/suma de lineas no coincide|lineas sin importe/, ['base_imponible'], [], 'Las líneas no suman la base'],
  [/fecha no legible|no se lee la fecha/, ['fecha'], ['fecha'], 'Fecha que no se lee'],
  [/fecha futura/, ['fecha'], ['fecha'], 'La fecha es futura'],
  [/fecha de hace \d+ dias/, ['fecha'], ['fecha'], 'La fecha es de hace mucho: comprueba el día, el mes y el año'],
  [/fecha corregida por el programa/, ['fecha'], ['fecha'], 'Fecha corregida: compruébala'],
  [/vencimiento anterior/, ['fecha_vencimiento'], [], 'Vence antes de la fecha de la factura'],
  [/plazo de pago de \d+ dias/, ['fecha_vencimiento'], [], 'Más de 60 días de plazo de pago (máximo legal)'],
  [/sin linea aparte de revision por gasoleo/, ['total'], [], 'Falta la línea aparte de gasóleo'],
  [/subida de precio/, ['base_imponible'], [], 'Más caro que otras veces con este proveedor'],
  [/sin nif|nif del cliente\/proveedor no valido/, ['nif'], ['nif'], 'NIF que falta o no es válido'],
  [/sin numero de documento/, ['#numero'], ['#numero'], 'Falta el número'],
  [/mismo numero que/, ['#numero'], ['#numero'], 'Número repetido'],
  [/proveedor nuevo/, ['nif', 'nombre'], [], 'Proveedor nuevo: compruébalo antes de pagar'],
  [/datos bancarios|cuenta bancaria|pagar por transferencia/, ['nombre'], [], 'Confirma la cuenta bancaria del proveedor'],
  [/falta quien emite o recibe/, [], ['nombre', 'nif'], 'Falta quién lo hace o a quién va'],
  // (4-dic-2026, referencia_adjunto.py) el adjunto del correo se llamaba como OTRA referencia que la leída en el papel
  [/referencia de facturacion por comprobar/, [], ['referencia_facturacion'], 'En el papel se lee una referencia y el adjunto se llamaba como otra'],
  [/no se le ha facturado antes|recibida, no emitida/, ['tipo_factura'], [], '¿Emitida o recibida?'],
  // Repaso de lo ya procesado (repaso.py): mismos datos, dichos de otra forma
  [/las cuentas no cuadran/, ['base_imponible', 'cuota_iva', 'retencion_irpf', 'otros_importes', 'total'], [], 'Las cuentas no cuadran'],
  [/el iva no cuadra/, ['iva_porcentaje', 'cuota_iva'], [], 'El IVA no cuadra con la base'],
  [/no tiene total/, ['total'], [], 'Falta el total'],
  [/falta el nif|el nif no es valido/, ['nif'], ['nif'], 'NIF que falta o no es válido'],
  [/no tiene numero/, ['#numero'], ['#numero'], 'Falta el número'],
  [/mismo nif y numero que/, ['#numero'], [], 'Número repetido'],
  [/no tiene fecha|la fecha es futura|la fecha es de hace mas/, ['fecha'], ['fecha'], 'Fecha que no cuadra'],
  [/vence antes de la fecha/, ['fecha_vencimiento'], [], 'Vence antes de la fecha de la factura'],
  [/emitida o recibida/, ['tipo_factura'], [], '¿Emitida o recibida?'],
  [/emitido o recibido/, [], ['tipo_albaran'], '¿Emitido o recibido?'],
  [/comprobante de un surtidor/, [], ['nombre', 'concepto'], 'Parece un ticket de surtidor, no un albarán'],
  // (27-nov-2026) clientes_portes.py: al subirlo se dijo un cliente y por los datos del albarán parece de otro
  [/cliente por comprobar/, [], ['cliente'], 'No coincide con lo que se dijo: mira de qué cliente es']
];
// "Lectura dudosa (fecha, importes)": cada dato dudoso con su casilla (nombres de duda.py)
var DUDOSO_CASILLA = { 'tipo de documento': ['#tipo'], 'numero': ['#numero'], 'fecha': ['fecha'], 'quien lo emite': ['nombre', 'nif'],
  'quien lo recibe': ['nombre', 'nif'], 'importes': ['base_imponible', 'cuota_iva', 'total', 'importe'], 'vencimiento': ['fecha_vencimiento'],
  'matricula': ['matricula'], 'origen o destino': ['origen', 'destino'] };
function sinTildes(t) { return texto(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); }
// SEGURIDAD (26-nov-2026): buscar en una tabla del programa con una palabra que viene de un documento o de la base de
// datos. Solo valen las entradas escritas en la tabla: \u00abconstructor\u00bb o \u00ab__proto__\u00bb no son ninguna.
function propia(tabla, clave, siNo) { return Object.prototype.hasOwnProperty.call(tabla, clave) ? tabla[clave] : siNo; }
// (25-nov-2026, petición de la persona) Documento sin fecha: se SUGIERE la de subida. No se pone sola (podría no ser la buena):
// se pulsa, se mira y se guarda.
function sugerirFecha(fila, entrada, alCambiar) {
  var subida = /^\d{4}-\d{2}-\d{2}/.test(texto(fila.creado_en)) ? fechaLocalIso(new Date(fila.creado_en)) : '';
  if (!subida || !entrada || entrada.value) return null;
  var b = h('button', { type: 'button', class: 'boton enlace sugerir-fecha', onclick: function () { entrada.value = subida; b.remove(); alCambiar(); entrada.focus(); } }, 'Sin fecha. Usar la de subida: ' + fecha(subida));
  return b;
}
function casillasARevisar(hoja, fila) {
  var marcas = {};
  if (!fila || ['facturas', 'albaranes'].indexOf(hoja) < 0 || ['Revisar', 'Duplicado'].indexOf(fila.estado) < 0) return marcas;
  function poner(c, porque) {
    c = c === '#numero' ? NUMERO[hoja] : c === '#tipo' ? (hoja === 'facturas' ? 'tipo_factura' : 'tipo_albaran') : c;
    if (!(marcas[c] = marcas[c] || []).some(function (x) { return x === porque; })) marcas[c].push(porque);
  }
  // (25-nov-2026) «Líneas: … (base, IVA y total sí cuadran)» es una nota: no hay nada que corregir y no se pinta en rojo
  texto(fila.observaciones).replace(/Líneas: [^()]*\(base, IVA y total sí cuadran\)/g, '').split(/;\s*/).forEach(function (aviso) {
    var t = sinTildes(aviso);
    AVISOS_CASILLA.forEach(function (r) { if (r[0].test(t)) (hoja === 'facturas' ? r[1] : r[2]).forEach(function (c) { poner(c, r[3]); }); });
    var dudosos = /^lectura dudosa \(([^)]*)\)/.exec(t);
    if (dudosos) dudosos[1].split(/,\s*/).forEach(function (n) { propia(DUDOSO_CASILLA, n.trim(), []).forEach(function (c) { poner(c, 'La IA no lo ve claro'); }); });
  });
  return marcas;
}
// SEGURIDAD (26-nov-2026): las casillas en rojo son una ayuda. Si un texto raro de un documento las hace fallar, la ficha
// se abre igual (sin rojo): antes un documento así no se podía ni abrir ni descartar desde el panel.
function casillasARevisarSeguro(hoja, fila) {
  try { return casillasARevisar(hoja, fila); } catch (e) { return {}; }
}

// ---------------------------------------------------------------------
// PACKS: un albarán principal (el que se factura) y sus anexos (papeles que lo acompañan:
// notas de entrega, CMR, PTR...). Un anexo no cuenta como albarán aparte ni espera factura.
// ---------------------------------------------------------------------
function seccionPack(empresa, id, fila, editable) {
  var caja = h('fieldset', { class: 'seccion-ficha seccion-pack' }, [h('legend', {}, 'Pack: papeles que van juntos')]);
  var aviso = h('div', { class: 'mensaje-ficha', role: 'status', 'aria-live': 'polite' });
  var propio = nombreDocumento('albaranes', fila);                 // el nombre de ESTE papel, para preguntas y avisos
  var conocidos = {};                                              // otros albaranes de los que ya se tienen los datos: id -> fila
  function conNombre(otro) { return idConNombre('albaranes', conocidos[otro], otro); }       // "VTX-0059 (Cliente Ejemplo · albarán 67890 · 16/11)"
  // Enlace a otro albarán: se ve su nombre ("Almacenes Ejemplo · albarán 12345 · 16/11 · → Zaragoza") y el ID en pequeño
  function abrir(otro, datos) {
    if (datos) conocidos[otro] = datos;
    var nombre = h('span', {}, etiquetaDocumento('albaranes', conocidos[otro], otro));
    var boton = h('button', { type: 'button', class: 'boton enlace', onclick: async function () {
      if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en esta ficha. ¿Abrir el otro albarán sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
      fichaSucia = null; irAOtraFicha('Albarán', empresa, 'albaranes', otro);
    } }, [cajaMiniatura('albaranes', otro), nombre]);
    if (!conocidos[otro]) buscarDocumentos([otro], ['albaranes']).then(function (vistos) {
      if (!vistos[otro]) return;
      conocidos[otro] = vistos[otro].fila; nombre.textContent = ''; nombre.appendChild(etiquetaDocumento('albaranes', conocidos[otro], otro));
    });
    setTimeout(function () { ponerMiniaturas(caja); }, 0);          // cuando el enlace ya está colocado en la ficha
    return boton;
  }
  function fallo(e) { aviso.className = 'mensaje-ficha fallo'; aviso.textContent = mensajeError(e); }
  function terminar(texto) { fichaSucia = null; guardandoFicha = false; cerrarModal(); avisoBreve(texto); cargar(false); }
  function conEnter(campo, boton) { campo.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); boton.click(); } }); }
  // «Comparar»: abre los dos documentos uno al lado del otro SIN cerrar esta ficha, y desde ahí se decide (25-nov-2026:
  // antes había que elegir entre varios botones en la ficha y otra vez en la comparación).
  function comparar(otro, respuesta, rotulo) {
    return h('button', { type: 'button', class: 'boton comparar-boton' + (rotulo ? ' principal' : ''), 'aria-label': (rotulo || 'Comparar') + ' con ' + otro, title: 'Ver los dos documentos uno al lado del otro', onclick: function (e) {
      abrirComparacion({ empresa: empresa, foco: e.currentTarget, respuesta: editable ? respuesta || null : null,
        este: { id: id, fila: fila }, otro: { id: otro, fila: conocidos[otro] } });
    } }, rotulo || 'Comparar');
  }
  var propuesta = String(fila.propuesta_pack || ''), principalPropuesto = propuesta.split(' · ')[0].trim();
  function sinInstruccion(m) { return m.replace(/: si es el mismo papel, pulsa «[^»]*»/, ''); }       // packs.py la escribe para la ficha de antes
  // (25-nov-2026) Qué albarán es el principal (el que se factura): se elige al juntar («al revés») y se puede cambiar después
  function cambiarPrincipal(nuevo, viejo) {
    return { texto: 'Cambiar el principal', ayuda: nuevo + ' pasa a ser el que se factura y ' + viejo + ' va con él', hacer: function () {
      return rpc('panel_cambiar_principal', { p_empresa: empresa, p_nuevo: nuevo }).then(function () { terminar('Ahora el principal es ' + nuevo + '; ' + viejo + ' va con él'); });
    } };
  }
  function alReves(anexo, principal) {
    return { texto: 'Van juntos, al revés', ayuda: anexo + ' acompaña a ' + principal, hacer: function () {
      return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: anexo, p_principal: principal }).then(function () { terminar('Albarán ' + anexo + ' va ahora con ' + principal); });
    } };
  }
  // «Es repetido»: se queda uno y el otro se descarta (queda en el historial). alSeguir: qué hacer si se queda ESTE
  function descartarUno(queda, sobra, alSeguir) {
    return rpc('panel_descartar', { p_empresa: empresa, p_hoja: 'albaranes', p_id: sobra }).then(function (r) {
      var sueltos = r && r.anexos_sueltos ? ' Se han soltado los papeles que iban con él (' + r.anexos_sueltos + ').' : '';
      var dicho = 'Descartado ' + sobra + ': era el mismo papel que ' + queda + '.' + sueltos;
      // Si el que se queda tenía propuesto ir con el descartado, esa propuesta ya no vale (si falla, el programa la quita en su vuelta)
      var limpiar = queda === id && principalPropuesto === sobra ? rpc('panel_rechazar_pack', { p_empresa: empresa, p_id: id }).catch(function () {}) : Promise.resolve();
      return limpiar.then(function () { if (alSeguir && sobra !== id) alSeguir(dicho); else terminar(dicho); });
    });
  }
  if (fila.estado === 'Anexo' && fila.va_con) {
    caja.appendChild(h('p', { class: 'ayuda-campo' }, ['Este papel va con el albarán ', abrir(fila.va_con), ', que es el que se factura. No cuenta como albarán aparte ni espera su propia factura.']));
    var soltarDelPack = function () {
      return rpc('panel_soltar_albaran', { p_empresa: empresa, p_id: id }).then(function () { terminar('Albarán ' + id + ' suelto del pack'); });
    };
    var botonesAnexo = [comparar(fila.va_con, { pregunta: 'Ahora van juntos. ¿Está bien?', cierra: true,
      juntos: { texto: 'Sí, van juntos', ayuda: 'No se cambia nada', hacer: null },
      reves: esOrdenDeCarga(fila) ? null : cambiarPrincipal(id, fila.va_con),
      distintos: { texto: 'No, separarlos', ayuda: id + ' vuelve a ser un albarán aparte', hacer: soltarDelPack }, repetido: descartarUno })];
    if (editable) {
      var soltar = h('button', { type: 'button', class: 'boton', onclick: async function () {
        if (!await confirmar('¿Soltar ' + id + (propio ? ' (' + propio + ')' : '') + ' del pack de ' + conNombre(fila.va_con) + '?\n\nVolverá a contar como un albarán aparte y a esperar su propia factura.', { si: 'Soltar' })) return;
        soltar.disabled = true; aviso.className = 'mensaje-ficha'; aviso.textContent = 'Soltando…';
        soltarDelPack().catch(function (e) { soltar.disabled = false; fallo(e); });
      } }, 'Soltar del pack');
      botonesAnexo.unshift(soltar);
    }
    caja.appendChild(h('div', { class: 'en-linea' }, botonesAnexo));
    caja.appendChild(aviso);
    return caja;
  }
  // Propuesta del programa (packs.py): un solo botón, se ven los dos y se decide mirándolos
  if (propuesta && principalPropuesto) {
    var motivo = sinInstruccion(propuesta.slice(principalPropuesto.length).replace(/^\s*·\s*/, '').split(principalPropuesto).join('ese albarán'));
    caja.appendChild(h('div', { class: 'propuesta-pack' }, [h('p', {}, [h('b', {}, 'Propuesta del programa: '), '¿este papel tiene que ver con el albarán ', abrir(principalPropuesto), '?',
      motivo ? h('span', { class: 'sub' }, ' Motivo: ' + motivo + '.') : null]),
      h('div', { class: 'en-linea' }, [comparar(principalPropuesto, { pregunta: '¿Qué son estos dos papeles?', motivo: motivo, cierra: true,
        juntos: { texto: 'Van juntos', ayuda: id + ' acompaña a ' + principalPropuesto, hacer: function () {
          var destino = conNombre(principalPropuesto);
          return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: id, p_principal: principalPropuesto }).then(function () { terminar('Albarán ' + id + ' va ahora con ' + destino); });
        } },
        distintos: { texto: 'No tienen que ver', ayuda: 'No se vuelve a proponer', hacer: function () {
          var rechazado = conNombre(principalPropuesto);
          return rpc('panel_rechazar_pack', { p_empresa: empresa, p_id: id }).then(function () { terminar('Anotado: ' + id + ' no va con ' + rechazado + ' (no se volverá a proponer)'); });
        } }, reves: alReves(principalPropuesto, id), repetido: descartarUno }, editable ? 'Comparar y decidir' : '')])]));
  }
  var lista = h('ul', { class: 'lista-pack', 'aria-label': 'Anexos de este albarán' }, h('li', { class: 'sub' }, 'Buscando sus anexos…'));
  var propuestos = h('div', { class: 'propuesta-pack', hidden: 'hidden' });
  // Contestado en la comparación: se vuelve a esta ficha con el pack al día
  function trasComparar(dicho) {
    soltarComparacion(); aviso.className = 'mensaje-ficha exito'; aviso.textContent = dicho;
    pintarAnexos(); pintarPropuestos(); cargar(false);
  }
  function pintarPropuestos() {
    return consulta(sb.from('albaranes').select(COLUMNAS_NOMBRE_ALBARAN + ',propuesta_pack').eq('empresa', empresa).ilike('propuesta_pack', id + ' ·%').order('id_doc')).then(function (r) {
      var filas = (r.data || []).filter(function (x) { return ['Descartado', 'Duplicado', 'Anexo'].indexOf(x.estado || '') < 0; });
      propuestos.textContent = ''; propuestos.hidden = !filas.length;
      if (!filas.length) return;
      propuestos.appendChild(h('p', {}, h('b', {}, 'El programa propone que vayan con este albarán:')));
      propuestos.appendChild(h('ul', { class: 'lista-pack' }, filas.map(function (x) {
        var porQue = sinInstruccion(String(x.propuesta_pack || '').split(' · ').slice(1).join(' · '));
        return h('li', {}, [abrir(x.id_doc, x), comparar(x.id_doc, { pregunta: '¿Qué son estos dos papeles?', motivo: porQue,
          juntos: { texto: 'Van juntos', ayuda: x.id_doc + ' acompaña a ' + id, hacer: function () { return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: x.id_doc, p_principal: id }).then(function () { trasComparar('Añadido al pack: ' + x.id_doc + '.'); }); } },
          reves: alReves(id, x.id_doc),
          distintos: { texto: 'No tienen que ver', ayuda: 'No se vuelve a proponer', hacer: function () { return rpc('panel_rechazar_pack', { p_empresa: empresa, p_id: x.id_doc }).then(function () { trasComparar('Anotado: ' + x.id_doc + ' no va con este albarán (no se volverá a proponer).'); }); } },
          repetido: function (queda, sobra) { return descartarUno(queda, sobra, trasComparar); } })]);
      })));
      if (!editable) return;
      var todos = h('button', { type: 'button', class: 'boton principal', onclick: function () {
        todos.disabled = true; aviso.className = 'mensaje-ficha'; aviso.textContent = 'Juntando…';
        var hechos = [];
        filas.reduce(function (cadena, x) {
          return cadena.then(function () { return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: x.id_doc, p_principal: id }).then(function () { hechos.push(x.id_doc); }); });
        }, Promise.resolve()).then(function () { aviso.className = 'mensaje-ficha exito'; aviso.textContent = 'Añadido al pack: ' + hechos.join(', ') + '.'; })
          .catch(function (e) { aviso.className = 'mensaje-ficha fallo'; aviso.textContent = (hechos.length ? 'Añadido: ' + hechos.join(', ') + '. ' : '') + mensajeError(e); })
          .then(function () { pintarAnexos(); pintarPropuestos(); cargar(false); });
      } }, 'Juntarlos todos');
      propuestos.appendChild(h('div', { class: 'en-linea' }, [todos, h('span', { class: 'sub' }, 'Si alguno no va, pulsa «Comparar» y elige «No tienen que ver».')]));
    }).catch(function () { propuestos.hidden = true; });
  }
  function pintarAnexos(antes) {            // antes: se espera a que también estén las propuestas, para que todo salga a la vez
    return Promise.all([consulta(sb.from('albaranes').select(COLUMNAS_NOMBRE_ALBARAN).eq('empresa', empresa).eq('va_con', id).order('id_doc')), antes]).then(function (rs) {
      var filas = rs[0].data || []; lista.textContent = '';
      if (!filas.length) lista.appendChild(h('li', { class: 'sub' }, 'Va solo: no tiene anexos.'));
      filas.forEach(function (x) {
        lista.appendChild(h('li', {}, [abrir(x.id_doc, x), comparar(x.id_doc, { pregunta: 'Ahora van juntos. ¿Está bien?',
          juntos: { texto: 'Sí, van juntos', ayuda: 'No se cambia nada', hacer: null }, reves: esOrdenDeCarga(x) ? null : cambiarPrincipal(x.id_doc, id),
          distintos: { texto: 'No, separarlos', ayuda: x.id_doc + ' vuelve a ser un albarán aparte', hacer: function () { return rpc('panel_soltar_albaran', { p_empresa: empresa, p_id: x.id_doc }).then(function () { trasComparar('Albarán ' + x.id_doc + ' suelto del pack.'); }); } },
          repetido: function (queda, sobra) { return descartarUno(queda, sobra, trasComparar); } })]));
      });
      return filas.length;
    }).catch(function () { lista.textContent = ''; lista.appendChild(h('li', { class: 'sub' }, 'No se han podido cargar los anexos.')); return 0; });
  }
  caja.appendChild(lista); caja.appendChild(propuestos); pintarAnexos(pintarPropuestos());
  if (editable && ['Descartado', 'Duplicado'].indexOf(fila.estado || '') < 0) {
    // Para juntar papeles ya no hay que saberse los ID: se buscan por número, nombre o destino y se marcan en una lista.
    // (Quien se sepa el ID puede seguir escribiéndolo: VTX-0040, VTX-0049.)
    var candidatos = [], cargados = false, pedido = null, marcados = {}, elegido = '';
    function pareceId(x) { return /^[A-Za-z]{2,}-[A-Za-z0-9]+$/.test(x); }
    function escritos(campo) { return campo.value.split(/[\s,;]+/).map(function (x) { return x.trim(); }).filter(Boolean); }
    function cargarCandidatos() {              // los demás albaranes sueltos de la empresa; primero los que llegaron más cerca de este
      if (!pedido) pedido = consulta(sb.from('albaranes').select(COLUMNAS_NOMBRE_ALBARAN + ',referencias,referencia_facturacion,codigo_conductor,nif,matricula').eq('empresa', empresa).order('id_doc', { ascending: false }).limit(400)).then(function (r) {
        candidatos = (r.data || []).filter(function (x) { return x.id_doc !== id && ['Descartado', 'Duplicado', 'Anexo'].indexOf(x.estado || '') < 0; })
          .sort(function (a, b) { return Math.abs(numeroId(a.id_doc) - numeroId(id)) - Math.abs(numeroId(b.id_doc) - numeroId(id)); });
        candidatos.forEach(function (x) { conocidos[x.id_doc] = x; });
        cargados = true;
      }).catch(function () { cargados = true; });
      return pedido;
    }
    function coincide(x, buscado) {
      return [x.id_doc, x.num_albaran, x.nombre, x.destino, x.origen, x.referencias, x.referencia_facturacion, x.codigo_conductor].some(function (v) { return texto(v).toLowerCase().indexOf(buscado) >= 0; });
    }
    // (23-nov-2026, accesibilidad) La lista que sale debajo del buscador se anuncia: el campo dice que abre una lista
    // (aria-expanded, aria-controls) y un aviso dice cuántos albaranes han salido y cómo marcarlos.
    function verLista(ul, campo, si) { ul.hidden = !si; campo.setAttribute('aria-expanded', String(!!si)); }
    function decirCuantos(campo, t) {
      var aviso = document.getElementById(campo.getAttribute('aria-describedby') || '');
      if (aviso && aviso.textContent !== t) aviso.textContent = t;
    }
    function pintarElegir(ul, campo, varios) {
      var buscado = campo.value.trim().toLowerCase(), todas = candidatos.filter(function (x) { return !buscado || coincide(x, buscado); }), filas = todas.slice(0, 8);
      ul.textContent = ''; verLista(ul, campo, true);
      if (!cargados) { ul.appendChild(h('li', { class: 'sub' }, 'Buscando albaranes…')); return; }
      if (!candidatos.length) { ul.appendChild(h('li', { class: 'sub' }, 'No hay otros albaranes sueltos en ' + empresa + '.')); decirCuantos(campo, 'No hay otros albaranes sueltos.'); return; }
      if (!filas.length) { ul.appendChild(h('li', { class: 'sub' }, 'Ninguno coincide con «' + campo.value.trim() + '». Prueba con su número, el nombre o el destino.')); decirCuantos(campo, 'Ninguno coincide.'); return; }
      decirCuantos(campo, todas.length + (todas.length === 1 ? ' albarán encontrado' : ' albaranes encontrados') + (todas.length > filas.length ? ' (se ven ' + filas.length + ')' : '') +
        (varios ? '; márcalos con la tecla Espacio.' : '; elige uno con la tecla Espacio.'));
      filas.forEach(function (x) {
        var entrada = h('input', { type: varios ? 'checkbox' : 'radio', name: varios ? null : 'elegirPrincipal', value: x.id_doc });
        entrada.checked = varios ? !!marcados[x.id_doc] : elegido === x.id_doc;
        entrada.addEventListener('change', function () {
          if (!varios) { elegido = x.id_doc; return; }
          if (entrada.checked) marcados[x.id_doc] = true; else delete marcados[x.id_doc];
        });
        ul.appendChild(h('li', { class: 'fila-elegir' }, [h('label', { class: 'casilla' }, [entrada, cajaMiniatura('albaranes', x.id_doc), etiquetaDocumento('albaranes', x, x.id_doc)]),
          comparar(x.id_doc, { pregunta: '¿Qué son estos dos papeles?', cierra: !varios,
            juntos: { texto: 'Van juntos', ayuda: (varios ? x.id_doc : id) + ' acompaña a ' + (varios ? id : x.id_doc), hacer: function () {
              return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: varios ? x.id_doc : id, p_principal: varios ? id : x.id_doc }).then(function () {
                if (!varios) { terminar('Albarán ' + id + ' va ahora con ' + conNombre(x.id_doc)); return; }
                delete marcados[x.id_doc]; pedido = null; cargados = false; verLista(ul, campo, false); trasComparar('Añadido al pack: ' + x.id_doc + '.');
              });
            } },
            reves: alReves(varios ? id : x.id_doc, varios ? x.id_doc : id),
            repetido: function (queda, sobra) { return descartarUno(queda, sobra, function (dicho) { pedido = null; cargados = false; verLista(ul, campo, false); trasComparar(dicho); }); } })]));
      });
      ponerMiniaturas(ul);
      if (todas.length > filas.length) ul.appendChild(h('li', { class: 'sub' }, 'Hay ' + (todas.length - filas.length) + ' más: escribe su número, el nombre o el destino para encontrarlo.'));
    }
    function conLista(campo, ul, varios) {
      function pintar() { pintarElegir(ul, campo, varios); cargarCandidatos().then(function () { pintarElegir(ul, campo, varios); }); }
      campo.addEventListener('focus', pintar); campo.addEventListener('input', pintar);
    }
    // 1) Añadir anexos a este albarán (se pueden marcar varios)
    var nuevos = h('input', { type: 'text', id: 'campoAnexos', autocomplete: 'off', spellcheck: 'false', placeholder: 'Busca por número, nombre o destino',
      'aria-controls': 'listaAnexos', 'aria-expanded': 'false', 'aria-describedby': 'cuantosAnexos' });
    var listaNuevos = h('ul', { class: 'elegir-pack', id: 'listaAnexos', hidden: 'hidden', 'aria-label': 'Albaranes que se pueden añadir a este pack' });
    var anadir = h('button', { type: 'button', class: 'boton', onclick: function () {
      var ids = Object.keys(marcados), tecleados = escritos(nuevos);
      if (!ids.length && tecleados.length && tecleados.every(pareceId)) ids = tecleados.map(function (x) { return x.toUpperCase(); });
      if (!ids.length) { fallo(new Error('Marca en la lista los papeles que van con este albarán. Si no salen, escribe su número, el nombre o el destino para buscarlos.')); nuevos.focus(); return; }
      anadir.disabled = true; aviso.className = 'mensaje-ficha'; aviso.textContent = 'Añadiendo…';
      var hechos = [];
      ids.reduce(function (cadena, otro) {
        return cadena.then(function () { return rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: otro, p_principal: id }).then(function () { hechos.push(otro); }); });
      }, Promise.resolve()).then(function () {
        aviso.className = 'mensaje-ficha exito'; aviso.textContent = 'Añadido al pack: ' + hechos.join(', ') + '.'; nuevos.value = '';
      }).catch(function (e) {
        aviso.className = 'mensaje-ficha fallo'; aviso.textContent = (hechos.length ? 'Añadido: ' + hechos.join(', ') + '. ' : '') + mensajeError(e);
      }).then(function () {
        anadir.disabled = false; marcados = {}; pedido = null; cargados = false; verLista(listaNuevos, nuevos, false); verLista(listaPrincipal, principal, false);   // la lista de sueltos ha cambiado
        pintarAnexos(); cargar(false);
      });
    } }, 'Añadir al pack');
    conEnter(nuevos, anadir); conLista(nuevos, listaNuevos, true);
    caja.appendChild(h('div', { class: 'campo-ficha fila-pack' }, [h('label', { for: 'campoAnexos' }, 'Añadir papeles que van con este albarán'), h('div', { class: 'en-linea' }, [nuevos, anadir]),
      h('span', { class: 'sub', id: 'cuantosAnexos', role: 'status' }), listaNuevos]));
    // 2) O al revés: este papel acompaña a otro albarán
    var principal = h('input', { type: 'text', id: 'campoPrincipal', autocomplete: 'off', spellcheck: 'false', placeholder: 'Busca por número, nombre o destino',
      'aria-controls': 'listaPrincipal', 'aria-expanded': 'false', 'aria-describedby': 'cuantosPrincipal' });
    var listaPrincipal = h('ul', { class: 'elegir-pack', id: 'listaPrincipal', hidden: 'hidden', 'aria-label': 'Albaranes con los que puede ir este papel' });
    var vaCon = h('button', { type: 'button', class: 'boton', onclick: function () {
      var tecleados = escritos(principal), otro = elegido || (tecleados.length === 1 && pareceId(tecleados[0]) ? tecleados[0].toUpperCase() : '');
      if (!otro) { fallo(new Error('Elige en la lista el albarán principal (el que se factura). Si no sale, escribe su número, el nombre o el destino para buscarlo.')); principal.focus(); return; }
      vaCon.disabled = true; aviso.className = 'mensaje-ficha'; aviso.textContent = 'Juntando…';
      rpc('panel_juntar_albaran', { p_empresa: empresa, p_id: id, p_principal: otro }).then(function (r) { var final = (r && r.principal) || otro; terminar('Albarán ' + id + ' va ahora con ' + conNombre(final)); })
        .catch(function (e) { vaCon.disabled = false; fallo(e); });
    } }, 'Va con ese albarán');
    conEnter(principal, vaCon); conLista(principal, listaPrincipal, false);
    caja.appendChild(h('div', { class: 'campo-ficha fila-pack' }, [h('label', { for: 'campoPrincipal' }, '¿Este papel acompaña a otro albarán? Elige el principal (el que se factura)'), h('div', { class: 'en-linea' }, [principal, vaCon]),
      h('span', { class: 'sub', id: 'cuantosPrincipal', role: 'status' }), listaPrincipal]));
  }
  caja.appendChild(aviso);
  return caja;
}

// ---------------------------------------------------------------------
// COMPARAR DOS ALBARANES (23-nov-2026)
// Desde la ficha de un albarán, «Comparar con VTX-0069» enseña los dos documentos uno al lado del otro (uno encima
// del otro en el móvil), cada uno con su visor (zoom, páginas y giro) y un resumen de sus datos. La ficha NO se cierra:
// se esconde mientras tanto y «Volver a la ficha» (o Escape) la deja como estaba, con lo que se hubiera escrito.
// Si es una propuesta del programa, se contesta desde aquí con las MISMAS funciones del servidor que en la ficha.
// Todo lo que viene de los documentos se pinta como texto (h() usa createTextNode), nunca como HTML.
// ---------------------------------------------------------------------
var comparacion = null;                     // la comparación abierta: { soltar(), foco }
var CAMPOS_COMPARAR = [['num_albaran', 'Número'], ['fecha', 'Fecha'], ['nombre', 'Cliente o proveedor'], ['nif', 'NIF'],
  ['origen', 'Origen'], ['destino', 'Destino'], ['matricula', 'Matrícula'], ['codigo_conductor', 'Código del conductor'],
  ['referencia_facturacion', 'Referencia de facturación'], ['referencias', 'Otras referencias']];
// Quita la comparación sin tocar la ficha (al abrir otra ventana, al cerrar la ficha o al contestar)
function soltarComparacion() { if (comparacion) { var c = comparacion; comparacion = null; c.soltar(); } }
// «Volver a la ficha»: quita la comparación y devuelve el foco al botón que la abrió
function volverDeLaComparacion() {
  var foco = comparacion && comparacion.foco; soltarComparacion();
  if (foco && foco.isConnected) foco.focus();
}
// (25-nov-2026, petición de la persona: más fácil) Una sola pregunta y botones que dicen qué hace cada uno; si es un
// repetido, se pulsa «Me quedo con este» sobre el bueno. De los datos solo se enseña lo que CAMBIA (lo demás, plegado).
// op: { empresa, foco, este: { id, fila }, otro: { id, fila }, respuesta o null }
//   respuesta: { pregunta, motivo, cierra (la ficha se cierra al contestar),
//                juntos / reves / distintos: { texto, ayuda, hacer() } (hacer null = no cambia nada: solo vuelve), repetido(queda, sobra) }
//   hoja ('albaranes' si no se dice, o 'tickets'), campos (por defecto CAMPOS_COMPARAR), volverTexto,
//   localizar(doc) -> promesa de { archivo, tipo } (dónde está el archivo de cada uno)
function abrirComparacion(op) {
  var caja = document.getElementById('caja'), fichaAbierta = caja && caja.querySelector('.contenido-revision');
  if (!fichaAbierta) return;
  soltarComparacion();
  var hoja = op.hoja || 'albaranes', campos = op.campos || CAMPOS_COMPARAR, r = op.respuesta;
  var visores = [], mia = { foco: op.foco };
  var aviso = h('div', { class: 'mensaje-ficha', role: 'status', 'aria-live': 'polite' });
  var volver = h('button', { type: 'button', class: 'boton comparar-volver', onclick: volverDeLaComparacion }, op.volverTexto || '← Volver a la ficha');
  var pregunta = h('h3', {}, r ? r.pregunta : 'Los dos, uno al lado del otro');
  var motivo = r && r.motivo ? h('p', { class: 'sub comparar-motivo' }, 'Motivo del programa: ' + r.motivo.replace(/\.$/, '') + '.') : null;
  var acciones = h('div', { class: 'comparar-acciones' });
  // Eligiendo con cuál se queda, «← Atrás» ocupa el sitio de «Volver»: un solo botón para dar marcha atrás
  var atras = h('button', { type: 'button', class: 'boton comparar-atras', onclick: function () { preguntar(); acciones.querySelector('button').focus(); } }, '← Atrás');
  function opcion(clase, textoBoton, ayuda, hacer) {
    return h('button', { type: 'button', class: 'boton comparar-opcion ' + clase, onclick: hacer }, [h('b', {}, textoBoton), h('small', {}, ayuda)]);
  }
  async function contestar(hacer, ocupado) {
    if (!hacer) { volverDeLaComparacion(); return; }
    // Lo escrito en la ficha y sin guardar se perdería al cerrarla
    if (r.cierra && fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en la ficha y se perderán. ¿Seguir sin ellos?', { si: 'Seguir sin guardar', peligro: true })) return;
    if (comparacion !== mia) return;
    var botones = vista.querySelectorAll('.comparar-opcion, .comparar-quedarse, .comparar-atras');
    botones.forEach(function (b) { b.disabled = true; }); aviso.className = 'mensaje-ficha'; aviso.textContent = ocupado;
    hacer().catch(function (e) {
      if (comparacion !== mia) return;
      botones.forEach(function (b) { b.disabled = false; }); aviso.className = 'mensaje-ficha fallo'; aviso.textContent = mensajeError(e);
    });
  }
  function preguntar() {                         // paso 1: qué son estos dos
    acciones.textContent = ''; vista.classList.remove('eligiendo'); pregunta.textContent = r.pregunta; if (motivo) motivo.hidden = false;
    if (r.juntos) acciones.appendChild(opcion('principal', r.juntos.texto, r.juntos.ayuda, function () { contestar(r.juntos.hacer, 'Juntando…'); }));
    if (r.reves) acciones.appendChild(opcion('', r.reves.texto, r.reves.ayuda, function () { contestar(r.reves.hacer, 'Guardando…'); }));
    if (r.repetido) acciones.appendChild(opcion(r.juntos ? '' : 'principal', 'Es repetido', 'Eliges cuál te quedas y el otro se descarta', elegir));
    if (r.distintos) acciones.appendChild(opcion('', r.distintos.texto, r.distintos.ayuda, function () { contestar(r.distintos.hacer, 'Guardando…'); }));
  }
  function elegir() {                            // paso 2, solo si es repetido: con cuál se queda
    acciones.textContent = ''; aviso.textContent = ''; pregunta.textContent = '¿Con cuál te quedas? El otro se descarta'; if (motivo) motivo.hidden = true;
    vista.classList.add('eligiendo');            // enseña «Me quedo con este» encima de cada documento
    vista.querySelector('.comparar-quedarse').focus();
  }
  function columna(doc, contrario, rotulo) {
    var titulo = h('span', { class: 'comparar-nombre' }, etiquetaDocumento(hoja, doc.fila, doc.id));
    var pista = h('span', { class: 'pill ok', hidden: 'hidden' }, 'Trae más datos');
    var visor = h('div', { class: 'visor-documento comparar-visor' }, h('p', { class: 'vacio' }, 'Buscando el archivo del documento…'));
    doc.visor = visor; doc.pista = pista;
    doc.titular = function () {
      titulo.textContent = ''; titulo.appendChild(doc.fila || !doc.cargado ? etiquetaDocumento(hoja, doc.fila, doc.id)
        : document.createTextNode(hoja === 'tickets' ? 'No se encuentra este ticket (puede que ya no exista).' : hoja === 'facturas' ? 'No se encuentra esta factura (puede que ya no exista).' : 'No se encuentra este albarán (puede que ya no exista).'));
    };
    return h('section', { class: 'comparar-doc', 'aria-label': rotulo + ' ' + doc.id }, [
      h('h4', {}, [h('span', { class: 'pill marca' }, rotulo), titulo, pista]),
      r && r.repetido ? h('button', { type: 'button', class: 'boton principal comparar-quedarse', 'aria-label': 'Me quedo con este, ' + doc.id, onclick: function () {
        contestar(function () { return r.repetido(doc.id, contrario.id); }, 'Descartando ' + contrario.id + '…');
      } }, 'Me quedo con este') : null, visor]);
  }
  // Lo que cambia entre los dos (y, plegado, lo que coincide). Nombres y lugares: igual si uno dice lo mismo y algo más
  function comoTexto(v) { return sinTildes(texto(v)).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function mismoDato(campo, v, w) {
    var a = comoTexto(v), b = comoTexto(w); if (a === b) return true;
    if (!a || !b || ['nombre', 'origen', 'destino', 'comercio'].indexOf(campo) < 0) return false;
    var pa = a.split(' '), pb = b.split(' '), corto = pa.length <= pb.length ? pa : pb, largo = corto === pa ? pb : pa;
    return corto.every(function (x) { return largo.indexOf(x) >= 0; });
  }
  function visto(c, v) {                         // c[2]: cómo se enseña (euros, litros); la comparación se hace con el dato tal cual
    v = texto(v).trim();
    if (c[0] === 'fecha_vencimiento') return vence(v);  // como en la ficha: día/mes/año, o «No consta»
    return !v ? '—' : c[0] === 'fecha' ? fecha(v) : c[2] === 'euros' && isFinite(Number(v)) ? euros(Number(v)) : c[2] === 'litros' && isFinite(Number(v)) ? litros(Number(v)) : v;
  }
  var datos = h('div', { class: 'comparar-datos' }, h('p', { class: 'sub' }, 'Cargando sus datos…'));
  function pintarDatos() {
    datos.textContent = ''; este.titular(); otro.titular();
    if (!este.fila || !otro.fila) return;
    var hay = campos.filter(function (c) { return texto(este.fila[c[0]]).trim() || texto(otro.fila[c[0]]).trim(); });
    var cambian = hay.filter(function (c) { return !mismoDato(c[0], este.fila[c[0]], otro.fila[c[0]]); });
    var iguales = hay.filter(function (c) { return cambian.indexOf(c) < 0; });
    function llenos(doc) { return hay.filter(function (c) { return texto(doc.fila[c[0]]).trim(); }).length; }
    este.pista.hidden = !(llenos(este) > llenos(otro)); otro.pista.hidden = !(llenos(otro) > llenos(este));
    function cuadro(lista, titulo, clase) {
      return h('table', { class: 'comparar-tabla ' + clase }, [h('caption', {}, titulo),
        h('thead', {}, h('tr', {}, [h('th', { scope: 'col' }, 'Dato'), h('th', { scope: 'col' }, 'Este'), h('th', { scope: 'col' }, 'El otro')])),
        h('tbody', {}, lista.map(function (c) { return h('tr', {}, [h('th', { scope: 'row' }, c[1]), h('td', {}, visto(c, este.fila[c[0]])), h('td', {}, visto(c, otro.fila[c[0]]))]); }))]);
    }
    // Una línea dice qué cambia y, al pulsarla, se ven los datos: así los dos papeles quedan arriba. Con uno o dos cambios ya sale abierta
    var resumen = cambian.length ? 'Cambia: ' + cambian.map(function (c) { return c[1].toLowerCase(); }).join(', ') : 'Todos los datos leídos son iguales';
    datos.appendChild(h('details', { open: cambian.length && cambian.length <= 2 ? 'open' : null }, [h('summary', { class: cambian.length ? '' : 'comparar-iguales' }, resumen),
      cambian.length ? cuadro(cambian, 'Lo que cambia', 'cambia') : null, iguales.length ? cuadro(iguales, 'Lo que coincide', 'igual') : null]));
  }
  function sinVista(visor, t) { if (comparacion !== mia) return; visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, t || 'La vista previa no está disponible.')); }
  // El archivo de cada uno: el original (o la copia tachada si no hay original), como en la ficha y apuntado en el historial
  var localizar = op.localizar || function (doc) {
    return localizarArchivos(op.empresa, hoja, doc.id).then(function (d) { return { tipo: d.original ? 'original' : 'tachado', archivo: d.original || d.tachado }; });
  };
  function verArchivo(doc) {
    localizar(doc).then(function (d) {
      if (comparacion !== mia) return;
      var tipo = d.tipo, archivo = d.archivo;
      if (!archivo) { sinVista(doc.visor, 'No hay archivo guardado para este documento.'); return; }
      (function mostrar(archivo) {
        if (!archivo.enWeb) { avisoEnElOrdenador(doc.visor, archivo.pedido, archivo.buscar, function (traido) { if (comparacion === mia) mostrar(traido); }); return; }
        sinVista(doc.visor, 'Abriendo…');
        rpc('panel_registrar_acceso_archivo', { p_id: doc.id, p_tipo: tipo, p_accion: 'Ver documento' }).then(function () { return urlFirmada(archivo.ruta); }).then(function (url) {
          if (comparacion !== mia) return;
          var v = crearVisor(doc.visor, url, archivo.nombre, true); if (v) { visores.push(v); enlazarVisores(); }
        }).catch(function () { sinVista(doc.visor); });
      })(archivo);
    }).catch(function () { sinVista(doc.visor); });
  }
  var este = Object.assign({}, op.este), otro = Object.assign({}, op.otro);
  // (30-nov-2026, petición de la persona: «poder comparar mejor») Los dos documentos se mueven y se amplían A LA VEZ: al
  // desplazar o cambiar el tamaño de uno, el otro va al mismo sitio (en proporción, por si no miden lo mismo). Se puede
  // quitar con la casilla y se recuerda en este navegador. No cambia nada del documento: es solo cómo se ve.
  var juntos = h('input', { type: 'checkbox', id: 'compararJuntos' });
  try { juntos.checked = localStorage.getItem('mcd-comparar-juntos') !== '0'; } catch (e) { juntos.checked = true; }
  juntos.addEventListener('change', function () { try { localStorage.setItem('mcd-comparar-juntos', juntos.checked ? '1' : '0'); } catch (e) { /* sin almacenamiento */ } });
  var cajaJuntos = h('label', { class: 'comparar-juntos', for: 'compararJuntos' }, [juntos, ' Mover y ampliar los dos documentos a la vez']);
  var enlazados = false;
  function enlazarVisores() {
    if (enlazados || visores.length < 2) return;
    enlazados = true;
    function par(x, y) {
      x.zona.addEventListener('scroll', function () {
        if (!juntos.checked || Date.now() - (x.zona._movidaPorLaOtra || 0) < 150) return;     // (no devolverle el movimiento a la que lo empezó)
        var fx = x.zona.scrollLeft / Math.max(1, x.zona.scrollWidth - x.zona.clientWidth), fy = x.zona.scrollTop / Math.max(1, x.zona.scrollHeight - x.zona.clientHeight);
        y.zona._movidaPorLaOtra = Date.now();
        y.zona.scrollLeft = fx * Math.max(0, y.zona.scrollWidth - y.zona.clientWidth); y.zona.scrollTop = fy * Math.max(0, y.zona.scrollHeight - y.zona.clientHeight);
      });
      x.alCambiarZoom = function (z) {
        if (!juntos.checked || Math.abs(y.zoom() - z) < 0.001) return;
        y.zona._movidaPorLaOtra = Date.now(); y.ponerZoom(z);
      };
    }
    par(visores[0], visores[1]); par(visores[1], visores[0]);
  }
  var vista = h('section', { class: 'comparar-docs', 'aria-label': 'Comparar ' + este.id + ' con ' + otro.id }, [
    h('div', { class: 'comparar-cab' }, [h('div', { class: 'comparar-titulo' }, [volver, atras, pregunta]), motivo, acciones, aviso]),
    datos, cajaJuntos, h('div', { class: 'comparar-columnas' }, [columna(este, otro, 'Este'), columna(otro, este, 'El otro')])]);
  if (r) preguntar();
  mia.soltar = function () {
    visores.forEach(function (v) { v.cerrar(); }); visores = [];
    vista.remove(); fichaAbierta.hidden = false; caja.classList.remove('comparando');
  };
  comparacion = mia;
  fichaAbierta.hidden = true; caja.classList.add('comparando'); caja.appendChild(vista); volver.focus();
  // Los datos completos del otro (de la ficha solo se sabe su nombre)
  // (los tickets no tienen empresa fija: se buscan solo por su ID). El archivo del otro se busca cuando ya se tienen
  // sus datos (el de un ticket depende del mes en que se leyó)
  este.cargado = true; este.titular();
  var q = sb.from(hoja).select('*').eq('id_doc', otro.id); if (hoja !== 'tickets') q = q.eq('empresa', op.empresa);
  consulta(q.maybeSingle()).then(function (x) {
    if (comparacion !== mia) return;
    otro.fila = x.data || null; otro.cargado = true; pintarDatos();
  }).catch(function () { if (comparacion === mia) { otro.fila = null; otro.cargado = true; pintarDatos(); } })
    .then(function () { if (comparacion === mia) verArchivo(otro); });
  verArchivo(este);
}

// (23-nov-2026) Comparar un ticket «Posible repetido de TCK-0001» con ese otro ticket: los datos que importan para
// saber si es el mismo gasto. c[2]: cómo se enseña el dato
var CAMPOS_COMPARAR_FACTURA = [['estado', 'Estado'], ['num_factura', 'Número'], ['fecha', 'Fecha'], ['tipo_factura', 'Tipo'], ['nombre', 'Cliente o proveedor'], ['nif', 'NIF'],
  ['base_imponible', 'Base', 'euros'], ['cuota_iva', 'IVA', 'euros'], ['total', 'Total', 'euros'], ['fecha_vencimiento', 'Vencimiento'], ['concepto', 'Concepto']];
var CAMPOS_COMPARAR_TICKET = [['fecha', 'Fecha'], ['hora', 'Hora'], ['comercio', 'Comercio'], ['nif', 'NIF del comercio'], ['total', 'Total', 'euros'],
  ['cuota_iva', 'IVA', 'euros'], ['litros', 'Litros', 'litros'], ['matricula', 'Matrícula'], ['numero', 'Número del ticket'], ['forma_pago', 'Forma de pago'], ['categoria', 'Categoría']];
// La foto de un ticket: originales/AAAA-MM/<id>_<archivo> (el mes en que se leyó o el anterior). Si ya no está en la
// web, se dice cómo pedirla al ordenador ({ enWeb: false, pedido, buscar })
function fotoDelTicket(t) {
  var d0 = new Date(t.creado_en || Date.now());
  var meses = [0, -1].map(function (k) { var x = new Date(d0.getFullYear(), d0.getMonth() + k, 1); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); });
  async function buscar() {
    for (var m of meses) {
      var l = await sb.storage.from('documentos').list('originales/' + m, { limit: 5, search: t.id_doc + '_' });
      var x = !l.error && (l.data || []).filter(function (o) { return o.id && o.name.indexOf(t.id_doc + '_') === 0; })[0];
      if (x) return { ruta: 'originales/' + m + '/' + x.name, nombre: x.name, enWeb: true };
    }
    return null;
  }
  return buscar().then(function (f) { return f || { enWeb: false, pedido: { tipo: 'original', id_doc: t.id_doc, mes: meses[0] }, buscar: buscar }; });
}
// El bloque de la ficha del ticket: «Posible repetido de TCK-0001», enlace al otro y «Comparar con TCK-0001».
// Revisor o Administrador contestan desde la comparación (con las mismas funciones del servidor que la ficha);
// un Lector solo compara.
function bloqueTicketRepetido(t, editable) {
  var m = /Posible repetido de (TCK-\d+)\s*(\([^)]*\))?/.exec(texto(t.observaciones));
  if (!m) return null;
  var otro = m[1], motivo = m[2] ? m[2].slice(1, -1) : '';
  var contesta = editable && t.estado === 'Revisar';
  // ¿Está en Revisar SOLO por parecer repetido? (las notas que no son un problema no cuentan)
  var soloPorRepetido = texto(t.observaciones).split(/;\s*/).every(function (x) { return !x || /^(Posible repetido|IVA no deducible|pide factura|Ticket de surtidor|Comprobante de surtidor)/.test(x); });
  function terminar(textoAviso) { fichaSucia = null; cerrarModal(); avisoBreve(textoAviso); cargar(false); }
  var boton = h('button', { type: 'button', class: 'boton comparar-boton' + (contesta ? ' principal' : ''), 'aria-label': 'Comparar con ' + otro, title: 'Ver los dos tickets uno al lado del otro', onclick: function (e) {
    abrirComparacion({ hoja: 'tickets', campos: CAMPOS_COMPARAR_TICKET, foco: e.currentTarget, volverTexto: '← Volver al ticket',
      localizar: function (doc) { return doc.fila ? fotoDelTicket(doc.fila).then(function (f) { return { tipo: 'original', archivo: f }; }) : Promise.resolve({ archivo: null }); },
      este: { id: t.id_doc, fila: t }, otro: { id: otro, fila: null },
      respuesta: !contesta ? null : { pregunta: '¿Es el mismo gasto?', motivo: motivo, cierra: true,
        repetido: function (queda, sobra) {
          var mirarMas = sobra !== t.id_doc && !soloPorRepetido;                // si este tiene algo más que mirar, sigue en Revisar
          return rpc('panel_descartar_ticket', { p_id: sobra }).then(function () {
            if (sobra !== t.id_doc && !mirarMas) return rpc('panel_guardar_ticket', { p_id: t.id_doc, p_cambios: {}, p_revisado: true });
          }).then(function () { terminar('Ticket ' + sobra + ' descartado: era el mismo que ' + queda + (mirarMas ? ' (' + queda + ' sigue por revisar)' : '')); });
        },
        distintos: { texto: 'Son dos gastos distintos', ayuda: 'Los dos se quedan', hacer: function () {
          return rpc('panel_guardar_ticket', { p_id: t.id_doc, p_cambios: {}, p_revisado: true }).then(function () { terminar('Ticket ' + t.id_doc + ' revisado: es un gasto distinto de ' + otro); });
        } } } });
  } }, contesta ? 'Comparar y decidir' : 'Comparar');
  return h('div', { class: 'propuesta-pack ticket-repetido' }, [
    h('p', {}, [h('b', {}, 'Posible repetido de ' + otro), motivo ? h('span', { class: 'sub' }, ' (' + motivo + ')') : null]),
    h('p', { class: 'ayuda-campo' }, ['El otro ticket: ', enlaceDocumento(otro, 'tickets')]),
    h('div', { class: 'en-linea comparar-lista' }, [boton])]);
}

// En la ficha de un albarán: decir si en realidad es una orden de carga (o al revés). Solo quien puede revisar.
function seccionClase(empresa, id, fila, editable) {
  var orden = esOrdenDeCarga(fila);
  if (!orden && (!editable || ['Descartado', 'Duplicado'].indexOf(fila.estado || '') >= 0)) return null;
  var aviso = h('div', { class: 'mensaje-ficha', role: 'status', 'aria-live': 'polite' });
  var caja = h('fieldset', { class: 'seccion-ficha seccion-clase' }, [h('legend', {}, orden ? 'Es una orden de carga' : '¿Es una orden de carga?'),
    h('p', { class: 'ayuda-campo' }, orden
      ? 'Este papel es una orden de carga (el encargo de hacer un porte), no un albarán: se guarda aparte, no cuenta como albarán y no espera factura. Puede ir en el pack de su albarán.'
      : 'Una orden de carga es el encargo de hacer un porte, no la prueba de la entrega. Si este papel lo es, márcalo: dejará de contar como albarán y de esperar factura.')]);
  if (editable) {
    var boton = h('button', { type: 'button', class: 'boton', onclick: async function () {
      if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en esta ficha. ¿Seguir sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
      boton.disabled = true; aviso.className = 'mensaje-ficha'; aviso.textContent = 'Guardando…';
      rpc('panel_clase_albaran', { p_empresa: empresa, p_id: id, p_orden: !orden }).then(function () {
        fichaSucia = null; guardandoFicha = false; cerrarModal();
        avisoBreve(id + (orden ? ' vuelve a ser un albarán: espera su factura' : ' guardado como orden de carga: ya no cuenta como albarán')); cargar(true);
      }).catch(function (e) { boton.disabled = false; aviso.className = 'mensaje-ficha fallo'; aviso.textContent = mensajeError(e); });
    } }, orden ? 'No, es un albarán' : 'Sí, es una orden de carga');
    caja.appendChild(h('div', { class: 'en-linea' }, [boton]));
  }
  caja.appendChild(aviso);
  return caja;
}

function ficha(titulo, fila, contexto) {
  var empresa = contexto.empresa, hoja = contexto.hoja, id = fila.id_doc || '';
  if (hoja === 'albaranes' && esOrdenDeCarga(fila)) titulo = 'Orden de carga';
  var base = Object.assign({}, fila), entradas = {}, pendientes = 0;
  var editable = !!(hoja && id && (S.rol === 'Revisor' || S.rol === 'Administrador'));
  var grupos = CAMPOS_FICHA[hoja] || [], conocidos = []; grupos.forEach(function (g) { conocidos = conocidos.concat(g[1]); });
  var formulario = h('form', { 'aria-label': 'Datos del documento' }), mensaje = h('div', { class: 'mensaje-ficha', id: 'mensajeFicha', role: 'status', 'aria-live': 'polite' });
  var estado = pillEstado(fila.estado || 'Sin estado'), indicador = h('span', { class: 'cambios-ficha' }, editable ? 'Sin cambios pendientes' : 'Consulta de solo lectura');
  var pie = h('div', { class: 'pie-revision' }, [indicador, mensaje]);
  var opcionesDocumento = h('div', { class: 'opciones-documento' }), visor = h('div', { class: 'visor-documento' }, h('p', { class: 'vacio' }, 'Buscando el archivo del documento…'));
  var estadoArchivo = h('div', { class: 'enlaces-documento' });
  var panelDocumento = h('section', { class: 'vista-documento', 'aria-label': 'Documento para comprobar' }, [h('div', { class: 'cab-documento' }, [h('h3', {}, 'Documento'), opcionesDocumento]), visor, estadoArchivo]);
  var resumen = h('div', { class: 'resumen-importes', role: 'status' });
  // Para los avisos de abajo: " (Almacenes Ejemplo · nº 12345)" detrás del ID, con los datos ya guardados
  function quienEs() {
    if (hoja !== 'facturas' && hoja !== 'albaranes') return '';
    var numero = texto(hoja === 'facturas' ? base.num_factura : base.num_albaran).trim(), quien = texto(base.nombre).replace(/\s+/g, ' ').trim().slice(0, 28);
    var partes = [quien, numero ? 'nº ' + numero.slice(0, 20) : ''].filter(Boolean);
    return partes.length ? ' (' + partes.join(' · ') + ')' : '';
  }
  function valorEntrada(c) {
    if (c === 'estado_cobro_pago' && !base[c]) return 'Pendiente';      // vacío = Pendiente (no es un cambio)
    return c === 'fecha_vencimiento' && (base[c] === null || base[c] === undefined) ? '' : texto(base[c]);
  }
  function cambiosActuales() { var cambios = {}; Object.keys(entradas).forEach(function (c) { if (entradas[c].value !== valorEntrada(c)) cambios[c] = entradas[c].value; }); return cambios; }
  function actualizarPendientes() {
    pendientes = Object.keys(cambiosActuales()).length;
    indicador.textContent = pendientes ? pendientes + ' campo' + (pendientes === 1 ? ' modificado' : 's modificados') : editable ? 'Sin cambios pendientes' : 'Consulta de solo lectura';
    pie.classList.toggle('con-cambios', pendientes > 0);
    if (guardar) guardar.disabled = !pendientes || guardandoFicha;
    if (hoja === 'facturas') {
      function n(c) { var v = entradas[c] ? entradas[c].value : base[c]; return Number(String(v === undefined || v === null ? '' : v).replace(',', '.')); }
      var calculado = n('base_imponible') + n('cuota_iva') - n('retencion_irpf') + n('otros_importes'), diferencia = n('total') - calculado;
      resumen.className = 'resumen-importes ' + (Number.isFinite(diferencia) && Math.abs(diferencia) <= 0.02 ? 'cuadra' : 'diferencia');
      resumen.textContent = Number.isFinite(diferencia) ? 'Base + IVA − retención + otros = ' + euros(calculado) + (Math.abs(diferencia) > 0.02 ? ' · Diferencia con el total: ' + euros(diferencia) : ' · Coincide con el total') : 'Comprueba los importes introducidos.';
    }
  }
  var marcas = casillasARevisarSeguro(hoja, fila), hayMarcas = Object.keys(marcas).some(function (c) { return conocidos.indexOf(c) >= 0; });
  // (3-dic-2026, prototipo de diseño, como Rossum) Lo primero de la ficha es QUÉ hay que hacer: cada motivo una vez, con
  // las casillas a las que afecta y un botón que lleva a cada una (abre su grupo si estaba plegado). Antes era una línea
  // «En rojo, lo que hay que mirar» y había que buscar las casillas rojas por el formulario.
  var irACasilla = {};
  // (4-dic-2026, encargo de Codex: menos pasos al corregir) Arriba del todo, además de las casillas: los avisos que no
  // tienen casilla (un repetido, una propuesta de pack...) y un acceso directo al comparador que ya hay más abajo en la
  // ficha («Comparar con …»). Un Duplicado lo dice con su nombre: no es lo mismo que «Revisar».
  var esDuplicado = hoja !== 'revision' && base.estado === 'Duplicado';
  var avisosSinCasilla = (hoja === 'facturas' || hoja === 'albaranes') && ['Revisar', 'Duplicado'].indexOf(base.estado) >= 0
    ? avisosDe(base.observaciones).filter(function (a) {
        var t = sinTildes(a);
        if (/^lectura dudosa/.test(t) || NOTAS_SIN_RIESGO.test(t)) return false;
        var conCasilla = AVISOS_CASILLA.some(function (r) { return r[0].test(t) && (hoja === 'facturas' ? r[1] : r[2]).length; });
        return !conCasilla && (MOTIVOS_REVISION.some(function (r) { return r[0].test(t); }) || /repetid|duplicad/.test(t));
      }).slice(0, 4) : [];
  if (hoja === 'albaranes' && texto(base.propuesta_pack).trim())
    avisosSinCasilla.push('Propuesta del programa: va con ' + texto(base.propuesta_pack).replace(/: si es el mismo papel, pulsa «[^»]*»/, ''));
  var queHacer = null, accesosComparar = h('p', { class: 'que-hacer-comparar', hidden: 'hidden' });
  function tituloQueHacer(n) { return esDuplicado ? 'Está como Duplicado: no cuenta' : n > 1 ? 'Qué revisar (' + n + ')' : 'Qué revisar'; }
  if (hayMarcas || avisosSinCasilla.length) {
    var porMotivo = [], vistos = {};
    conocidos.forEach(function (c) { (marcas[c] || []).forEach(function (m) {
      if (!vistos[m]) { vistos[m] = { motivo: m, campos: [] }; porMotivo.push(vistos[m]); }
      if (vistos[m].campos.indexOf(c) < 0) vistos[m].campos.push(c);
    }); });
    avisosSinCasilla.forEach(function (a) { porMotivo.push({ motivo: a, campos: [] }); });
    queHacer = h('section', { class: 'aviso-revisar que-hacer' + (esDuplicado ? ' que-hacer-duplicado' : ''), role: 'note', 'aria-labelledby': 'tituloQueHacer' }, [
      h('h3', { id: 'tituloQueHacer' }, tituloQueHacer(porMotivo.length)),
      h('ul', { class: 'lista-que-hacer' }, porMotivo.map(function (x) {
        return h('li', {}, [h('span', { class: 'que-hacer-motivo' }, x.motivo), x.campos.length ? h('span', { class: 'que-hacer-campos' }, x.campos.map(function (c) {
          return h('button', { type: 'button', class: 'boton enlace ir-casilla', 'data-campo': c, onclick: function () { if (irACasilla[c]) irACasilla[c](); } }, 'Ir a «' + (ETIQUETAS[c] || c) + '»');
        })) : null]);
      })),
      accesosComparar,
      h('p', { class: 'que-hacer-pie' }, esDuplicado ? '«Recuperar» lo vuelve a contar; «Descartar» lo quita. Compáralo antes con el otro.'
        : hayMarcas ? 'En rojo, las casillas afectadas; debajo de cada una, por qué.' : 'Los demás datos siguen más abajo.')]);
    formulario.appendChild(queHacer);
  } else if (hoja === 'revision' && texto(base.motivo).trim()) {
    formulario.appendChild(queHacer = h('section', { class: 'que-hacer que-hacer-manual', role: 'note', 'aria-labelledby': 'tituloQueHacer' }, [
      h('h3', { id: 'tituloQueHacer' }, 'Por qué está aquí'), h('p', { class: 'que-hacer-motivo' }, texto(base.motivo))]));
  }
  // El comparador está más abajo (pack, documentos relacionados) y algunos llegan después (se buscan en el servidor). Cada
  // botón «Comparar» que aparece en la ficha tiene su gemelo arriba: hace lo mismo (pulsa el de abajo), no otra cosa.
  function gemeloComparar(b) {
    if (b._gemelo || b.closest('.que-hacer')) return;
    b._gemelo = true;
    if (!queHacer) {
      queHacer = h('section', { class: 'que-hacer', role: 'note', 'aria-labelledby': 'tituloQueHacer' }, [h('h3', { id: 'tituloQueHacer' }, esDuplicado ? tituloQueHacer(0) : 'Comparar'), accesosComparar]);
      formulario.insertBefore(queHacer, formulario.firstChild);
    }
    var etiqueta = b.getAttribute('aria-label') || b.textContent;
    var gemelo = h('button', { type: 'button', class: 'boton ir-comparar' + (b.classList.contains('principal') ? ' principal' : ''), 'data-foco': 'ir-comparar', onclick: function () {
      if (!b.isConnected || b.disabled) { gemelo.remove(); return; }
      b.click();
      if (comparacion && comparacion.foco === b) comparacion.foco = gemelo;      // al volver, el foco regresa a donde se pulsó (arriba)
    } }, etiqueta);
    accesosComparar.appendChild(gemelo); accesosComparar.hidden = false;
  }
  new MutationObserver(function () { formulario.querySelectorAll('.comparar-boton').forEach(gemeloComparar); }).observe(formulario, { childList: true, subtree: true });
  // (3-dic-2026, segunda pasada del diseño, revisión de Codex) Revisión manual: «Tachar y enviar a la IA» y «Volver a
  // leer» van juntos en el lado de los DATOS, debajo del motivo. Antes uno iba bajo el documento y el otro en el pie: en el
  // móvil, con «Datos / Documento», el de tachar quedaba escondido. Los dos son botones normales (no el principal), con
  // su explicación al lado, y no hacen nada justo después de abrir la ficha (recienAbierta) ni sin su paso de confirmación.
  var accionesManuales = null, filaTachar = null, filaReleer = null;
  if (hoja === 'revision' && editable) {
    filaTachar = h('div', { class: 'accion-manual' }); filaReleer = h('div', { class: 'accion-manual' });
    accionesManuales = h('section', { class: 'acciones-manuales', 'aria-labelledby': 'tituloAccionesManuales' },
      [h('h3', { id: 'tituloAccionesManuales' }, 'Qué puedes hacer'), filaTachar, filaReleer]);
    formulario.appendChild(accionesManuales);
  }
  // En el móvil, con motivos, los grupos que no tienen nada que mirar empiezan plegados (se despliegan al tocarlos)
  var plegarGrupos = hayMarcas && window.matchMedia && window.matchMedia('(max-width:960px)').matches;
  // En la revisión manual el motivo ya sale arriba («Por qué está aquí»): su casilla empieza plegada (no se repite)
  var motivoArriba = hoja === 'revision' && !!texto(base.motivo).trim();
  function marcar(c, caja) {
    if (!marcas[c]) return caja;
    caja.classList.add('campo-revisar');
    // (23-nov-2026, accesibilidad) el motivo queda unido a su casilla (aria-describedby): antes el lector decía «no válido»
    // sin decir por qué («Las cuentas no cuadran»)
    var idm = 'motivo-' + c;
    caja.appendChild(h('span', { class: 'motivo-campo', id: idm }, marcas[c].join(' · ')));
    var e = caja.querySelector('input,select,textarea');
    if (e) { e.setAttribute('aria-describedby', idm); e.setAttribute('data-revisar', 'true'); }
    return caja;
  }
  grupos.forEach(function (grupo, i) {
    var seccion = h('fieldset', { class: 'seccion-ficha' }, [h('legend', {}, (i + 1) + '. ' + grupo[0])]), rejilla = h('div', { class: 'campos-ficha' });
    grupo[1].forEach(function (c) {
      var largo = ['concepto', 'observaciones', 'motivo'].indexOf(c) >= 0, etiqueta = ETIQUETAS[c] || c, valor = valorEntrada(c);
      if (!editable) { rejilla.appendChild(marcar(c, h('div', { class: 'campo-ficha' + (largo ? ' campo-ancho' : '') }, [h('span', { class: 'etiqueta-ficha' }, etiqueta), h('div', { class: 'valor-ficha' }, c === 'fecha_vencimiento' ? vence(base[c]) : /^fecha/.test(c) ? fecha(valor) || '—' : valor || '—')]))); return; }
      var entrada;
      if (c === 'estado_cobro_pago') entrada = h('select', { id: 'campo-' + c }, ['Pendiente', 'Parcial', 'Pagado', 'Cobrado'].map(function (x) { return h('option', { value: x }, x); }));
      else if (c === 'tipo_factura' || c === 'tipo_albaran') {      // emitido = lo hace la empresa; recibido = de un proveedor
        var tipos = c === 'tipo_factura' ? [['Emitida', 'Emitida (la hace la empresa)'], ['Recibida', 'Recibida (de un proveedor)']]
                                         : [['Emitido', 'Emitido (viaje o servicio nuestro)'], ['Recibido', 'Recibido (de un proveedor)']];
        if (!valor) tipos.unshift(['', 'Sin indicar']);
        entrada = h('select', { id: 'campo-' + c }, tipos.map(function (x) { return h('option', { value: x[0] }, x[1]); }));
      }
      else if (largo) entrada = h('textarea', { id: 'campo-' + c, rows: c === 'concepto' ? '3' : '4' });
      else entrada = h('input', { id: 'campo-' + c, type: /^fecha/.test(c) ? 'date' : 'text' });
      if (/base|cuota|retencion|otros|total|importe|porcentaje/.test(c)) entrada.setAttribute('inputmode', 'decimal');
      entrada.value = c === 'estado_cobro_pago' && !valor ? 'Pendiente' : valor; entradas[c] = entrada;
      entrada.addEventListener('input', actualizarPendientes); entrada.addEventListener('change', actualizarPendientes);
      if (marcas[c]) entrada.setAttribute('aria-invalid', 'true');
      rejilla.appendChild(marcar(c, h('div', { class: 'campo-ficha' + (largo ? ' campo-ancho' : '') }, [h('label', { for: 'campo-' + c }, etiqueta), entrada, c === 'fecha' && hoja !== 'revision' ? sugerirFecha(fila, entrada, actualizarPendientes) : null])));
    });
    seccion.appendChild(rejilla);
    if (grupo[0] === 'Importes') seccion.appendChild(resumen);
    if (grupo[0] === 'Cobro o pago') seccion.appendChild(h('p', { class: 'ayuda-campo' }, 'Puedes guardar juntos el estado, el importe y la fecha real del cobro o pago.'));
    // (3-dic-2026) Cada grupo se puede plegar; el que tiene casillas en rojo siempre está abierto
    var conMarca = grupo[1].some(function (c) { return !!marcas[c]; });
    var plegable = h('details', { class: 'grupo-ficha' + (conMarca ? ' con-marca' : ''), open: (plegarGrupos && !conMarca) || motivoArriba ? null : 'open' }, [
      h('summary', {}, [(i + 1) + '. ' + grupo[0], conMarca ? h('span', { class: 'pill aviso' }, 'Revisar') : null]), seccion]);
    grupo[1].forEach(function (c) { irACasilla[c] = function () {
      plegable.open = true;
      var e = entradas[c] || plegable.querySelector('#motivo-' + c);
      var caja = e && e.closest ? e.closest('.campo-ficha') : null;
      if (caja) caja.scrollIntoView({ block: 'center' });
      if (entradas[c]) entradas[c].focus(); else if (caja) { caja.setAttribute('tabindex', '-1'); caja.focus(); }
    }; });
    formulario.appendChild(plegable);
  });
  var clase = hoja === 'albaranes' && id ? seccionClase(empresa, id, fila, editable) : null; if (clase) formulario.appendChild(clase);
  if (hoja === 'albaranes' && id) formulario.appendChild(seccionPack(empresa, id, fila, editable));
  if (id) formulario.appendChild(seccionRelacionados(empresa, hoja, fila));
  var otros = h('div', { class: 'otros-datos' });
  Object.keys(fila).filter(function (c) { return conocidos.indexOf(c) < 0 && c !== 'hash_sha256'; }).forEach(function (c) {
    var v = fila[c]; if (/^fecha|_en$/.test(c)) v = c.slice(-3) === '_en' ? fecha(v) + ' ' + hora(v) : fecha(v);
    otros.appendChild(h('div', { class: 'campo-ficha' }, [h('span', { class: 'etiqueta-ficha' }, ETIQUETAS[c] || c), h('div', { class: 'valor-ficha' }, texto(v) || '—')]));
  });
  formulario.appendChild(h('details', { class: 'datos-adicionales' }, [h('summary', {}, 'Otros datos del documento'), otros]));
  var historialFicha = historialDocumento(empresa, id); if (historialFicha) formulario.appendChild(historialFicha);
  // (3-dic-2026, prototipo de diseño, como Rossum) En el ordenador, documento y datos van uno al lado del otro. En el
  // móvil no caben: arriba hay dos botones, «Datos» y «Documento», y se ve uno u otro (empieza por los datos, que es
  // donde está el motivo). Es solo la vista: lo escrito no se pierde al cambiar.
  var btnVerDatos = h('button', { type: 'button', class: 'alternar-opcion', 'aria-pressed': 'true', 'data-foco': 'ver-datos', onclick: function () { verEnMovil('datos'); } }, 'Datos');
  var btnVerDoc = h('button', { type: 'button', class: 'alternar-opcion', 'aria-pressed': 'false', 'data-foco': 'ver-documento', onclick: function () { verEnMovil('documento'); } }, 'Documento');
  function verEnMovil(que) {
    var caja = document.getElementById('caja'); if (!caja) return;
    caja.classList.toggle('movil-ver-documento', que === 'documento'); caja.classList.toggle('movil-ver-datos', que !== 'documento');
    btnVerDatos.setAttribute('aria-pressed', String(que !== 'documento')); btnVerDoc.setAttribute('aria-pressed', String(que === 'documento'));
    anunciar(que === 'documento' ? 'Viendo el documento' : 'Viendo los datos');
  }
  // (3-dic-2026, segunda pasada) también en la revisión manual: sus acciones («Tachar y enviar a la IA», «Volver a leer»)
  // ya están en el lado de los datos, así que no se esconden al ver los datos
  var alternarEnMovil = true;
  var alternar = alternarEnMovil ? h('div', { class: 'alternar-ficha', role: 'group', 'aria-label': 'Qué ver' }, [btnVerDatos, btnVerDoc]) : null;
  var zona = h('div', { class: 'zona-revision' }, [alternar, panelDocumento, h('section', { class: 'editor-documento' }, [
    h('div', { class: 'resumen-ficha' }, [h('span', { class: 'pill marca' }, empresa === '_revision' ? 'Revisión' : empresa), estado]),
    h('p', { class: 'ayuda-campo' }, editable ? 'Edita directamente los campos. Al guardar se comprueban todos los cambios.' : 'Puedes consultar todos los datos y el documento. Tu rol no permite editarlos.'), formulario])]);
  var guardar = null, marcar = null, descartar = null;
  function ocupado(v) { guardandoFicha = v; formulario.querySelectorAll('input,select,textarea').forEach(function (e) { e.disabled = v; }); if (marcar) marcar.disabled = v; if (descartar) descartar.disabled = v; actualizarPendientes();
    [guardar, marcar].forEach(function (b) { if (b) { if (v) b.setAttribute('aria-busy', 'true'); else b.removeAttribute('aria-busy'); } }); }
  function guardarCambios(revisar) {
    if (guardandoFicha) return;
    var cambios = cambiosActuales(), esperados = { estado: base.estado === undefined ? null : base.estado }, campoMal = null;
    try { Object.keys(cambios).forEach(function (c) { campoMal = c; if (CAMPOS_IMPORTE.indexOf(c) >= 0) cambios[c] = importeEscrito(cambios[c], ETIQUETAS[c] || c); }); }
    // (23-nov-2026, accesibilidad) el importe mal escrito queda marcado, unido al mensaje que dice cómo arreglarlo, y con el foco
    catch (e) { mensaje.className = 'mensaje-ficha fallo'; mensaje.textContent = e.message; campoConError(entradas[campoMal], 'mensajeFicha'); return; }
    Object.keys(cambios).forEach(function (c) { esperados[c] = base[c] === undefined ? null : base[c]; });
    if (!revisar && !Object.keys(cambios).length) return;
    mensaje.className = 'mensaje-ficha'; mensaje.textContent = 'Guardando cambios…'; ocupado(true);
    rpc('panel_guardar_ficha', { p_empresa: empresa, p_hoja: hoja, p_id: id, p_cambios: cambios, p_esperados: esperados, p_revisar: revisar }).then(function (r) {
      if (!r || r.ok !== true || !r.fila || String(r.fila.id_doc) !== String(id)) throw new Error('No se ha podido confirmar el guardado. Tus cambios siguen en pantalla; vuelve a intentarlo.');
      // Un albarán que espera su factura: al revisarlo deja de avisar otros DIAS_AVISO_ALBARAN días
      if (revisar && hoja === 'albaranes' && r.fila.estado_factura === 'PENDIENTE DE FACTURA')
        return rpc('panel_posponer_aviso_albaran', { p_empresa: empresa, p_id: id }).then(function () { return r; });
      return r;
    }).then(function (r) {
      base = Object.assign({}, r.fila);
      Object.keys(entradas).forEach(function (c) { entradas[c].value = c === 'estado_cobro_pago' && !base[c] ? 'Pendiente' : valorEntrada(c); });
      estado.textContent = base.estado || 'Sin estado'; estado.className = 'pill ' + (base.estado === 'Procesado' ? 'ok' : 'aviso');
      ocupado(false);
      if (revisar) {                                   // revisado: la ficha se cierra sola y se avisa abajo
        fichaSucia = null; trasRevisar(titulo + ' ' + id + quienEs() + (/^(Factura|Revisi|Orden)/.test(titulo) ? ' revisada' : ' revisado') + (Object.keys(cambios).length ? ' y cambios guardados' : ''));
        cargar(false); return;
      }
      mensaje.className = 'mensaje-ficha exito'; mensaje.textContent = '✓ Cambios guardados.'; avisoBreve(titulo + ' ' + id + quienEs() + ': cambios guardados');
      cargar(false);
    }).catch(function (e) { mensaje.className = 'mensaje-ficha fallo'; mensaje.textContent = mensajeError(e); ocupado(false); });
  }
  if (editable) {
    guardar = h('button', { type: 'button', class: 'boton principal', onclick: function () { guardarCambios(false); } }, 'Guardar cambios');
    // (26-nov-2026) recienAbierta(): un doble clic en la ficha anterior no da por revisada esta sin haberla mirado
    // (4-dic-2026, encargo de Codex) Dice lo que va a pasar: «Marcar revisado y siguiente» si después se abre el siguiente por
    // revisar de la lista; si no, «Marcar revisado». Si hay cambios sin guardar, se guardan a la vez (como antes). «Guardar
    // cambios» es aparte: guarda y se queda en esta ficha.
    var conSiguiente = !!siguientePorRevisar();
    marcar = h('button', { type: 'button', class: 'boton revisar', onclick: function () { if (recienAbierta()) return; guardarCambios(true); } }, conSiguiente ? 'Marcar revisado y siguiente' : 'Marcar revisado');
    descartar = h('button', { type: 'button', class: 'boton peligro', onclick: async function () {
      if (guardandoFicha || !await confirmar('¿Descartar ' + titulo.toLowerCase() + ' ' + id + quienEs() + '?\n\nDeja de contar. Queda apuntado en el historial y se puede recuperar. Los cambios sin guardar no se aplicarán.', { si: 'Descartar', peligro: true }) || guardandoFicha) return;
      ocupado(true); mensaje.textContent = 'Descartando documento…';
      rpc('panel_descartar', { p_empresa: empresa, p_hoja: hoja, p_id: id }).then(function (r) {
        var sueltos = r && Number(r.anexos_sueltos) || 0;      // era el principal de un pack: sus papeles vuelven a estar sueltos
        pendientes = 0; fichaSucia = null; guardandoFicha = false;
        trasRevisar(titulo + ' ' + id + quienEs() + ' descartado' + (sueltos ?'. Sus ' + sueltos + ' papel' + (sueltos === 1 ? '' : 'es') + ' del pack vuelve' + (sueltos === 1 ? '' : 'n') + ' a estar suelto' + (sueltos === 1 ? '' : 's') : ''));
        cargar(!document.getElementById('modal').classList.contains('abierto')); })
        .catch(function (e) { mensaje.textContent = mensajeError(e); mensaje.className = 'mensaje-ficha fallo'; ocupado(false); });
    } }, 'Descartar');
    // (2-dic-2026) En un documento Descartado o Duplicado, «Marcar revisado» en realidad lo RECUPERA (vuelve a
    // contar como Procesado): ahora el botón lo dice, y «Descartar» no se enseña (ya lo está).
    if (hoja !== 'revision' && (base.estado === 'Descartado' || base.estado === 'Duplicado')) {
      marcar.textContent = 'Recuperar (vuelve a contar como procesado)';
      marcar.title = 'Lo saca de ' + (base.estado === 'Duplicado' ? 'Duplicado' : 'Descartado') + ' y lo deja como Procesado, con los datos que se ven aquí';
      if (base.estado === 'Descartado') descartar.hidden = true;        // un Duplicado todavía se puede descartar
    }
    // Revisión manual: volver a leer el documento tal como llegó (sin tacharlo a mano)
    var releer = null;
    if (hoja === 'revision' && base.estado === 'Reintentar') {
      filaReleer.appendChild(h('p', { class: 'ayuda-campo aviso-tachado' }, 'Ya se ha pedido volver a leerlo. En uno o dos minutos saldrá de esta lista y aparecerá como factura, albarán o ticket (o volverá aquí si sigue sin poder leerse).'));
    } else if (hoja === 'revision') {
      // (25-nov-2026) Tabla de precios cuyo remitente Gmail no ha podido comprobar: solo entra si una persona la da por buena
      var esTabla = /^Tabla de precios (en un correo|de un remitente)/.test(texto(base.motivo));
      releer = h('button', { type: 'button', class: 'boton' + (esTabla ? ' principal' : ''), 'data-foco': 'releer', title: esTabla ? 'La da por buena y usa sus precios' : 'El programa lo lee otra vez tal como llegó, con el mismo tachado automático', onclick: async function () {
        if (recienAbierta() || guardandoFicha || !await confirmar(esTabla ? '¿Usar los precios de esta tabla?\n\nEl programa no ha podido comprobar quién la mandó. Mira arriba que el remitente, la fecha y los precios son los de vuestra gasolinera: con ellos se comprueban los repostajes. Queda apuntado quién la dio por buena.' : '¿Volver a leer este documento tal como llegó?\n\nÚsalo si crees que ahora el programa lo leerá bien (por ejemplo, tras una mejora o si falló por un corte). Tarda uno o dos minutos. Si lo que falta es tapar datos personales, usa «Tachar y enviar a la IA».', { si: esTabla ? 'Es correcta: usarla' : 'Volver a leer', focoEnNo: esTabla }) || guardandoFicha) return;
        ocupado(true); releer.disabled = true; mensaje.className = 'mensaje-ficha'; mensaje.textContent = 'Pidiendo que se vuelva a leer…';
        rpc('panel_reintentar_revision', { p_rev: id }).then(function () { pendientes = 0; fichaSucia = null; guardandoFicha = false; cerrarModal(); avisoBreve(esTabla ? 'Tabla aceptada: sus precios entran en uno o dos minutos' : titulo + ' ' + id + ': se volverá a leer en uno o dos minutos'); cargar(true); })
          .catch(function (e) { mensaje.textContent = mensajeError(e); mensaje.className = 'mensaje-ficha fallo'; ocupado(false); releer.disabled = false; });
      } }, esTabla ? 'Es correcta: usar esta tabla' : 'Volver a leer');
      filaReleer.appendChild(releer);
      filaReleer.appendChild(h('span', { class: 'sub' }, esTabla ? 'Si el remitente, la fecha y los precios son los de vuestra gasolinera.' : 'El programa lo lee otra vez tal como llegó (tarda uno o dos minutos).'));
    }
    // (3-dic-2026, segunda pasada del diseño) Pie compacto: UNA acción principal según el estado y las otras dos al lado,
    // más pequeñas. Pendiente de revisar (o Descartado/Duplicado: «Recuperar») -> «Marcar revisado (y siguiente)»; ya
    // Procesado -> «Guardar cambios». En el móvil los botones dicen su nombre corto («Guardar», «Marcar revisado»), pero
    // el lector de pantalla sigue oyendo el nombre entero (aria-label) y el texto del botón no cambia. Las preguntas de
    // antes de descartar y de cambios sin guardar son las mismas.
    var principal = base.estado === 'Procesado' && hoja !== 'revision' ? guardar : marcar;
    principal.classList.add('accion-principal');
    function nombreCorto(b, corto) { b.setAttribute('aria-label', b.textContent); b.setAttribute('data-corto', corto); }
    nombreCorto(marcar, /^Recuperar/.test(marcar.textContent) ? 'Recuperar' : conSiguiente ? 'Revisado y siguiente' : 'Marcar revisado');
    if (conSiguiente && !/^Recuperar/.test(marcar.textContent)) marcar.setAttribute('data-minimo', 'Revisado →');      // pantallas de 320 px
    if (principal !== guardar) nombreCorto(guardar, 'Guardar');
    pie.classList.add('pie-compacto');
    pie.appendChild(h('div', { class: 'acciones-revision' }, [descartar, guardar, marcar]));
    formulario.addEventListener('submit', function (e) { e.preventDefault(); guardarCambios(false); });
  }
  // «Ampliar formulario» y «Ver documento en grande» se excluyen: antes, pulsando los dos, la ficha se quedaba en
  // blanco (cada modo escondía una mitad). Ahora poner uno quita el otro y los dos botones dicen lo que harán.
  // (23-nov-2026, accesibilidad) «Ampliar formulario» ya no lleva aria-pressed: como su texto cambia («Ver documento y
  // datos»), el lector decía cosas como «Ver documento y datos, pulsado». Ahora el texto dice siempre lo que hará.
  function modoFicha(modo) {
    var caja = document.getElementById('caja');
    caja.classList.toggle('modo-datos', modo === 'datos'); caja.classList.toggle('modo-documento', modo === 'documento');
    ampliar.textContent = modo === 'datos' ? 'Ver documento y datos' : 'Ampliar formulario';
    caja.querySelectorAll('.boton-en-grande').forEach(function (b) { b.textContent = modo === 'documento' ? 'Volver a los datos' : 'Ver documento en grande'; });
  }
  var ampliar = h('button', { type: 'button', class: 'boton ampliar-ficha', onclick: function () {
    modoFicha(document.getElementById('caja').classList.contains('modo-datos') ? '' : 'datos');
  } }, 'Ampliar formulario');
  // abrirFichaPorId abre primero «Cargando…» con abrirModal: el camino de vuelta se conserva hasta aquí
  var veniaDeFicha = historialFichas.length > 0 && document.querySelector('#caja .volver-ficha');
  if (veniaDeFicha) abriendoDesdeFicha = true;
  abrirModal(tituloFicha(titulo, hoja, fila), h('div', { class: 'contenido-revision' }, [zona, pie]), ampliar);
  if (hoja && id) fichaActual = { titulo: titulo, empresa: empresa, hoja: hoja, id: id };
  document.getElementById('caja').classList.add('revision-amplia');
  if (alternarEnMovil) document.getElementById('caja').classList.add('movil-ver-datos');
  fichaSucia = function () { return editable && pendientes > 0; }; actualizarPendientes();
  // Archivos del documento: original y copia tachada (en el almacén de Supabase)
  var numero = secuenciaFicha;
  localizarArchivos(empresa, hoja, id).then(function (d) {
    if (numero !== secuenciaFicha) return;
    opcionesDocumento.textContent = ''; estadoArchivo.textContent = '';
    var pedidoVisor = 0;                    // si se pulsa "Original" y enseguida "Copia tachada", manda la última pulsación
    function mostrar(tipo, archivo) {
      var mio = ++pedidoVisor;
      // (23-nov-2026, accesibilidad) «Original» y «Copia tachada» dicen cuál se está viendo (aria-pressed)
      [].forEach.call(opcionesDocumento.querySelectorAll('button[data-tipo]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-tipo') === tipo)); });
      if (!archivo.enWeb) {
        cerrarVisor();
        avisoEnElOrdenador(visor, archivo.pedido, archivo.buscar, function (traido) {
          if (numero !== secuenciaFicha) return;
          d[tipo === 'original' ? 'original' : 'tachado'] = traido; mostrar(tipo, traido);
        });
        return;
      }
      cerrarVisor(); visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'Abriendo…'));
      rpc('panel_registrar_acceso_archivo', { p_id: id, p_tipo: tipo, p_accion: 'Ver documento' }).then(function () { return urlFirmada(archivo.ruta); }).then(function (url) {
        if (numero !== secuenciaFicha || mio !== pedidoVisor) return;
        crearVisor(visor, url, archivo.nombre); estadoArchivo.textContent = '';
        var enGrande = document.getElementById('caja').classList.contains('modo-documento');
        estadoArchivo.appendChild(h('button', { type: 'button', class: 'boton boton-en-grande', onclick: function () {
          modoFicha(document.getElementById('caja').classList.contains('modo-documento') ? '' : 'documento');
        } }, enGrande ? 'Volver a los datos' : 'Ver documento en grande'));
        if (S.rol === 'Administrador') estadoArchivo.appendChild(h('button', { class: 'boton', onclick: function () { descargar(archivo.ruta, archivo.nombre); } }, 'Descargar'));
      }).catch(function () { if (numero !== secuenciaFicha || mio !== pedidoVisor) return; visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'La vista previa no está disponible. Puedes continuar revisando los datos.')); });
    }
    [['Original', 'original', 'original'], ['Copia tachada', 'tachado', 'tachado']].forEach(function (x) { if (d[x[2]]) opcionesDocumento.appendChild(h('button', { class: 'boton', type: 'button', 'data-tipo': x[1], 'aria-pressed': 'false', onclick: function () { mostrar(x[1], d[x[2]]); } }, x[0])); });
    // Revisión manual: tacharlo a mano y enviarlo a la IA (PDF o foto)
    if (hoja === 'revision' && editable && d.original && ENVIADOS_TACHADO[id]) {
      (filaTachar || panelDocumento).appendChild(h('p', { class: 'ayuda-campo aviso-tachado' }, 'Ya se envió la copia tachada a la IA. En un minuto saldrá de esta lista y aparecerá como factura, albarán o ticket.'));
    } else if (hoja === 'revision' && editable && d.original) {
      var tachable = /\.(pdf|jpe?g|png|webp|gif|bmp)$/i.test(d.original.nombre);
      (filaTachar || panelDocumento).appendChild(h('div', { class: 'aviso-tachado' }, [      // fuera de estadoArchivo: la vista previa lo vacía al cargar
        h('button', { type: 'button', class: 'boton', 'data-foco': 'tachar', disabled: tachable ? null : 'disabled', onclick: async function () {
          if (recienAbierta()) return;
          if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en la ficha. ¿Seguir sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
          fichaSucia = null;
          if (d.original.enWeb) { abrirTachado(id, d.original); return; }
          mostrar('original', d.original);           // primero hay que traerlo del ordenador
        } }, 'Tachar y enviar a la IA'),
        h('span', { class: 'sub' }, tachable ? 'Si no se leyó bien: tapa a mano los datos personales y envíalo.' : 'Este tipo de archivo no se puede tachar aquí (solo PDF o fotos).')]));
    }
    if (d.original) mostrar('original', d.original); else if (d.tachado) mostrar('tachado', d.tachado);
    else { visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'No hay archivo guardado para este documento.')); }
  }).catch(function () { if (numero === secuenciaFicha) { visor.textContent = ''; visor.appendChild(h('p', { class: 'vacio' }, 'La vista previa no está disponible. Puedes continuar revisando los datos.')); } });
}
// ---------------------------------------------------------------------
// TACHAR A MANO Y ENVIAR A LA IA (documentos de revisión que el programa no lee bien)
//  - Se dibujan recuadros negros encima de cada página.
//  - Al enviar, el navegador crea una copia NUEVA: cada página es una imagen con el
//    negro ya pintado encima (no se puede quitar) y sin texto escondido.
//  - Antes de subirla se apunta su huella (panel_registrar_tachado_manual): solo así
//    el servicio la acepta. El servicio vuelve a tachar y comprobar por su cuenta.
//  - El original sin tachar no sale de la revisión.
// ---------------------------------------------------------------------
var ENVIADOS_TACHADO = {};    // revisión -> cuándo se envió su copia tachada (mientras el servicio la lee)
var TACHADOS_SIN_SUBIR = {};  // revisión -> copia ya registrada que no llegó a subirse (solo en la memoria de esta pestaña)
// (2-dic-2026, auditoría) pdf.js 6.5.438, versión «legacy» (para navegadores algo antiguos), servido desde el PROPIO panel
// (carpeta pdfjs/, copiada tal cual del paquete oficial pdfjs-dist de npm) en vez de cdnjs. Antes era la 3.11.174, con un
// fallo de seguridad conocido (GHSA-wgrm-67xf-hhpq, arreglado en la 4.2.67). La librería y su «trabajador» se cargan
// comprobando su huella (integrity). Sin WebAssembly (useWasm: false): la página no lo admite ('wasm-unsafe-eval' no está
// en la lista), así que las imágenes JBIG2, CCITT y JPEG 2000 se leen con las versiones en JavaScript de pdfjs/wasm/.
// Al cambiar de versión: copiar los archivos nuevos, cambiar PDFJS_VERSION y las dos huellas, y pasar
// pruebas/panel_web/probar_pdfjs.py y probar_seguridad_web.py.
var PDFJS_VERSION = '6.5.438';
var PDFJS_SRI = 'sha384-8Nzt4NtLKsO5Ksqwrdc+JzLh0297H8590bi0lcBPKcMRxReio/DNZsRsiBMZydqe';
var PDFJS_WORKER_SRI = 'sha384-h2OX4gf3I6e1sZFfB/7wpAKzqaygzUba1e7GWT5x1gZqWrNDRIrSERQHlEFPSfu+';
var bibliotecaPdf;
function prepararPdf() {
  if (window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions.workerSrc) return Promise.resolve(window.pdfjsLib);
  if (!bibliotecaPdf) bibliotecaPdf = new Promise(function (resolve, reject) {
    function fallo() { bibliotecaPdf = null; reject(new Error('No se pudo cargar el lector de PDF. Recarga la página (Ctrl+F5) y vuelve a intentarlo.')); }
    var script = document.createElement('script');
    script.type = 'module'; script.src = 'pdfjs/pdf.min.mjs?v=' + PDFJS_VERSION; script.integrity = PDFJS_SRI; script.crossOrigin = 'anonymous';
    script.onload = function () {
      if (!window.pdfjsLib) { script.remove(); fallo(); return; }
      // El "trabajador" de pdf.js se descarga comprobando su huella y se usa desde una copia en memoria
      fetch('pdfjs/pdf.worker.min.mjs?v=' + PDFJS_VERSION, { integrity: PDFJS_WORKER_SRI }).then(function (r) { if (!r.ok) throw new Error(); return r.arrayBuffer(); })
        .then(function (b) { window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([b], { type: 'text/javascript' })); resolve(window.pdfjsLib); })
        .catch(fallo);
    };
    script.onerror = function () { script.remove(); fallo(); };
    document.head.appendChild(script);
  });
  return bibliotecaPdf;
}
// Las opciones de siempre al abrir un PDF: sin «eval», sin WebAssembly (las imágenes especiales con pdfjs/wasm/*_nowasm_fallback.js;
// la dirección tiene que ser completa porque el trabajador vive en una copia en memoria) y sin formularios XFA ni programas
function opcionesPdf(datos) {
  return { data: datos, isEvalSupported: false, useWasm: false, wasmUrl: new URL('pdfjs/wasm/', document.baseURI).href, enableXfa: false };
}
// Cerrar un PDF abierto y soltar su memoria (y la del trabajador). En pdf.js 6 el documento ya no tiene destroy(): se cierra
// su «tarea de carga». Nunca falla (puede estar ya cerrado).
function cerrarPdf(doc) {
  try { var tarea = doc && (doc.loadingTask || doc), fin = tarea && tarea.destroy ? tarea.destroy() : null; if (fin && fin.catch) fin.catch(function () {}); }
  catch (e) { /* ya estaba cerrado */ }
}
var ANCHO_TACHADO = 1600, MAX_PAGINAS_TACHADO = 15;
function lienzo(ancho, alto) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(ancho)); c.height = Math.max(1, Math.round(alto)); return c; }
// Páginas del original como imágenes (lienzos) a ~1600 px de ancho
async function paginasComoImagen(url, nombre) {
  var datos = await fetch(url).then(function (r) { if (!r.ok) throw new Error('No se pudo descargar el documento'); return r.arrayBuffer(); });
  if (/\.pdf$/i.test(nombre)) {
    var pdfjs = await prepararPdf();
    var doc = await pdfjs.getDocument(opcionesPdf(new Uint8Array(datos))).promise;
    try {
      if (doc.numPages > MAX_PAGINAS_TACHADO) throw new Error('El documento tiene ' + doc.numPages + ' páginas (máximo ' + MAX_PAGINAS_TACHADO + ').');
      var paginas = [];
      for (var i = 1; i <= doc.numPages; i++) {
        var pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: Math.min(3, ANCHO_TACHADO / v1.width) });
        var c = lienzo(vp.width, vp.height), cx = c.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, c.width, c.height);
        await pg.render({ canvasContext: cx, viewport: vp }).promise;
        paginas.push(c);
      }
      return paginas;
    } finally { cerrarPdf(doc); }                 // las páginas ya están dibujadas: el PDF no hace falta más
  }
  var img = await createImageBitmap(new Blob([datos]));
  var esc = Math.min(1, 2000 / img.width), c2 = lienzo(img.width * esc, img.height * esc), cx2 = c2.getContext('2d');
  cx2.fillStyle = '#fff'; cx2.fillRect(0, 0, c2.width, c2.height); cx2.drawImage(img, 0, 0, c2.width, c2.height);
  return [c2];
}
// PDF sencillo con una imagen JPEG por página (sin texto)
function pdfDeJpegs(paginas) {
  var enc = new TextEncoder(), partes = [], total = 0, offsets = [];
  function add(x) { var b = typeof x === 'string' ? enc.encode(x) : x; partes.push(b); total += b.length; }
  function obj(n, cuerpo, flujo) { offsets[n] = total; add(n + ' 0 obj\n' + cuerpo); if (flujo) { add('\nstream\n'); add(flujo); add('\nendstream'); } add('\nendobj\n'); }
  add('%PDF-1.4\n'); add(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));
  var n = paginas.length, kids = [];
  for (var i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');
  paginas.forEach(function (p, i) {
    var pw = 595, ph = Math.round(595 * p.alto / p.ancho * 100) / 100, base = 3 + i * 3;
    var contenido = enc.encode('q ' + pw + ' 0 0 ' + ph + ' 0 0 cm /Im0 Do Q');
    obj(base, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw + ' ' + ph + '] /Resources << /XObject << /Im0 ' + (base + 2) + ' 0 R >> >> /Contents ' + (base + 1) + ' 0 R >>');
    obj(base + 1, '<< /Length ' + contenido.length + ' >>', contenido);
    obj(base + 2, '<< /Type /XObject /Subtype /Image /Width ' + p.ancho + ' /Height ' + p.alto + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpeg.length + ' >>', p.jpeg);
  });
  var xref = total, filas = ['xref\n0 ' + (3 + n * 3) + '\n0000000000 65535 f \n'];
  for (var k = 1; k < 3 + n * 3; k++) filas.push(String(offsets[k]).padStart(10, '0') + ' 00000 n \n');
  add(filas.join('') + 'trailer\n<< /Size ' + (3 + n * 3) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  return new Blob(partes, { type: 'application/pdf' });
}
function abrirTachado(revId, archivo) {
  var estado = h('p', { class: 'vacio', role: 'status' }, 'Preparando el documento…');
  var zona = h('div', { class: 'tachado-paginas' }, estado);
  var contador = h('span', { class: 'tachado-contador' }, '0 recuadros');
  var historia = [], paginas = [], enviando = false;
  function deshacerUltimo() {
    if (TACHADOS_SIN_SUBIR[revId]) return false;  // la copia ya registrada no cambia: se reintenta tal cual
    var i = historia.pop(); if (i === undefined) return false; paginas[i].recuadros.pop(); pintarPagina(paginas[i]); actualizar(); return true;
  }
  var deshacer = h('button', { type: 'button', class: 'boton', disabled: 'disabled', onclick: function () { deshacerUltimo(); } }, 'Deshacer el último');
  var confirma = h('input', { type: 'checkbox', id: 'tachadoConfirma' });
  var enviar = h('button', { type: 'button', class: 'boton principal', disabled: 'disabled', onclick: function () { enviarTachado(); } }, 'Enviar a la IA');
  var mensaje = h('div', { class: 'mensaje-ficha', role: 'status' });
  confirma.addEventListener('change', actualizar);
  function total() { return paginas.reduce(function (s, p) { return s + p.recuadros.length; }, 0); }
  function actualizar() {
    var n = total(); contador.textContent = n + (n === 1 ? ' recuadro' : ' recuadros');
    if (TACHADOS_SIN_SUBIR[revId]) { deshacer.disabled = true; confirma.disabled = true; enviar.disabled = enviando; enviar.textContent = 'Reintentar el envío'; return; }
    deshacer.disabled = !historia.length; enviar.disabled = !confirma.checked || !paginas.length;
  }
  function ponerEstado(texto, clase) { mensaje.className = 'mensaje-ficha' + (clase ? ' ' + clase : ''); mensaje.textContent = texto; }
  // Ya registrada, la copia no se puede cambiar (otra huella no se admite hasta pasados 15 minutos): se deja de poder tapar
  function bloquearDibujo() {
    paginas.forEach(function (p) { p.esquina = null; pintarPagina(p); });
    zona.classList.add('bloqueada');
  }
  // Lo que se pinta en la pantalla (NO en la copia que se envía: esa sale solo de p.base y p.recuadros, ver enviarTachado).
  // (23-nov-2026, accesibilidad) además del recuadro a medio dibujar: la primera esquina ya puesta (una cruz) y, con el
  // foco en la página, el cursor del teclado (un cuadradito con cruz)
  function pintarPagina(p, previa) {
    var cx = p.vista.getContext('2d'); cx.drawImage(p.base, 0, 0); cx.fillStyle = '#000';
    p.recuadros.forEach(function (r) { cx.fillRect(r[0], r[1], r[2], r[3]); });
    var grosor = Math.max(2, p.vista.width / 400);
    if (previa) { cx.fillStyle = 'rgba(0,0,0,.65)'; cx.fillRect(previa[0], previa[1], previa[2], previa[3]);
      cx.strokeStyle = '#e11d48'; cx.lineWidth = grosor; cx.strokeRect(previa[0], previa[1], previa[2], previa[3]); }
    function cruz(pt, color, lado) {
      cx.strokeStyle = color; cx.lineWidth = grosor; cx.beginPath();
      cx.moveTo(pt[0] - lado, pt[1]); cx.lineTo(pt[0] + lado, pt[1]); cx.moveTo(pt[0], pt[1] - lado); cx.lineTo(pt[0], pt[1] + lado); cx.stroke();
    }
    if (p.esquina) cruz(p.esquina, '#e11d48', p.vista.width / 40);
    if (p.conFoco && p.cursor) {
      var l = p.vista.width / 80;
      cruz(p.cursor, '#0B3E8F', l); cx.strokeStyle = '#0B3E8F'; cx.lineWidth = grosor; cx.strokeRect(p.cursor[0] - l, p.cursor[1] - l, 2 * l, 2 * l);
    }
  }
  function caja(a, b) { return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])]; }
  // Un recuadro nuevo, venga del ratón, del dedo o del teclado: SIEMPRE con la misma regla de siempre (más de 6 puntos de
  // ancho y de alto, y el mismo margen alrededor). Devuelve si se ha añadido.
  function anadirRecuadro(p, i, c) {
    var m = Math.max(2, p.vista.width / 600);                       // un poco de margen alrededor
    if (TACHADOS_SIN_SUBIR[revId]) return false;                    // ya registrada: no cambia
    if (!(c[2] > 6 && c[3] > 6)) return false;
    p.recuadros.push([c[0] - m, c[1] - m, c[2] + 2 * m, c[3] + 2 * m]); historia.push(i);
    return true;
  }
  // (23-nov-2026, accesibilidad) Dos toques o dos pulsaciones de Intro: la primera pone una esquina y la segunda la opuesta.
  // Antes solo se podía arrastrar, y quien no puede arrastrar (o usa solo el teclado) no podía tachar.
  function ponerEsquina(p, i, pt) {
    if (TACHADOS_SIN_SUBIR[revId]) { anunciar('La copia ya está registrada y no se puede cambiar. Pulsa «Reintentar el envío».'); return; }
    paginas.forEach(function (o) { if (o !== p && o.esquina) { o.esquina = null; pintarPagina(o); } });   // una esquina a medias en otra página se olvida
    if (!p.esquina) { p.esquina = pt; pintarPagina(p); anunciar('Esquina 1 puesta en la página ' + (i + 1) + '. Ahora la esquina opuesta.'); return; }
    var c = caja(p.esquina, pt); p.esquina = null;
    var hecho = anadirRecuadro(p, i, c);
    pintarPagina(p); actualizar();
    anunciar(hecho ? 'Recuadro ' + total() + ' añadido en la página ' + (i + 1) + '.' : 'Recuadro demasiado pequeño: no se ha añadido. Vuelve a poner la primera esquina.');
  }
  function prepararDibujo(p, i) {
    var inicio = null, enPantalla = null;
    function punto(e) { var r = p.vista.getBoundingClientRect(); return [(e.clientX - r.left) * p.vista.width / r.width, (e.clientY - r.top) * p.vista.height / r.height]; }
    p.vista.addEventListener('pointerdown', function (e) { e.preventDefault(); inicio = punto(e); enPantalla = [e.clientX, e.clientY]; p.vista.setPointerCapture(e.pointerId); });
    p.vista.addEventListener('pointermove', function (e) {
      if (inicio) pintarPagina(p, caja(inicio, punto(e)));
      else if (p.esquina && e.pointerType === 'mouse') pintarPagina(p, caja(p.esquina, punto(e)));   // con una esquina puesta, se ve cómo quedará
    });
    p.vista.addEventListener('pointerup', function (e) {
      if (!inicio) return; var fin = punto(e), c = caja(inicio, fin), movido = Math.hypot(e.clientX - enPantalla[0], e.clientY - enPantalla[1]); inicio = null;
      if (movido < 6) { ponerEsquina(p, i, fin); return; }             // un toque (sin arrastrar): es una esquina
      p.esquina = null;
      anadirRecuadro(p, i, c);
      pintarPagina(p); actualizar();
    });
    p.vista.addEventListener('pointercancel', function () { inicio = null; pintarPagina(p); });
    // (23-nov-2026, accesibilidad) Con el teclado: las flechas mueven el cursor un 1 % de la página (con Mayúsculas, un 5 %),
    // Intro (o Espacio) pone una esquina y luego la opuesta, Escape cancela la esquina a medias y Retroceso deshace el último
    p.vista.addEventListener('focus', function () { p.conFoco = true; if (!p.cursor) p.cursor = [p.vista.width / 2, p.vista.height / 2]; pintarPagina(p); });
    p.vista.addEventListener('blur', function () { p.conFoco = false; pintarPagina(p); });
    p.vista.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var paso = e.shiftKey ? 0.05 : 0.01, dx = 0, dy = 0;
      if (e.key === 'ArrowLeft') dx = -1; else if (e.key === 'ArrowRight') dx = 1; else if (e.key === 'ArrowUp') dy = -1; else if (e.key === 'ArrowDown') dy = 1;
      if (dx || dy) {
        e.preventDefault();
        p.cursor = [Math.min(p.vista.width, Math.max(0, p.cursor[0] + dx * paso * p.vista.width)), Math.min(p.vista.height, Math.max(0, p.cursor[1] + dy * paso * p.vista.height))];
        pintarPagina(p, p.esquina ? caja(p.esquina, p.cursor) : null);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault(); ponerEsquina(p, i, p.cursor.slice());
      } else if (e.key === 'Escape' && p.esquina) {
        e.preventDefault(); e.stopPropagation();                      // (sin esquina a medias, Escape cierra la ventana como siempre)
        p.esquina = null; pintarPagina(p); anunciar('Esquina cancelada.');
      } else if (e.key === 'Backspace' || e.key === 'Delete') {
        e.preventDefault(); anunciar(deshacerUltimo() ? 'Último recuadro deshecho. Quedan ' + total() + '.' : 'No hay nada que deshacer.');
      }
    });
  }
  // (2-dic-2026, auditoría) Antes la ventana se cerraba y decía «enviada» en cuanto se REGISTRABA la huella, y la subida se
  // hacía después, sin esperarla: si fallaba, la revisión quedaba marcada como «Enviado a la IA» sin que nada hubiera llegado,
  // y la copia se perdía (otra copia distinta no se admite hasta pasados 15 minutos). Ahora va por pasos y solo dice
  // «recibida» cuando la web ha guardado el archivo. La copia preparada se guarda SOLO en la memoria de esta pestaña
  // (TACHADOS_SIN_SUBIR) para «Reintentar el envío» con el MISMO archivo y la misma huella (el servidor admite volver a
  // registrar la misma huella). El nombre en la web lleva la huella: si un reintento encuentra que ya está, es que llegó.
  async function enviarTachado() {
    if (enviando) return;                         // doble clic: un solo envío
    var envio = TACHADOS_SIN_SUBIR[revId];
    var n = total();
    if (!envio && !n && !await confirmar('No has tapado nada. ¿Seguro que este documento no tiene ningún dato personal?', { si: 'Enviar sin tapar nada', peligro: true })) return;
    if (enviando || (!envio && enviar.disabled)) return;
    enviando = true; guardandoFicha = true;       // mientras tanto la ventana no se cierra (se perdería el paso en marcha)
    enviar.disabled = true; deshacer.disabled = true; confirma.disabled = true;
    try {
      if (!envio) {
        ponerEstado('Paso 1 de 3: preparando la copia tachada…');
        var salida = [];
        for (var p of paginas) {
          var c = lienzo(p.base.width, p.base.height), cx = c.getContext('2d');
          cx.drawImage(p.base, 0, 0); cx.fillStyle = '#000'; p.recuadros.forEach(function (r) { cx.fillRect(r[0], r[1], r[2], r[3]); });   // el negro queda pintado en la imagen
          var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.88); });
          salida.push({ ancho: c.width, alto: c.height, jpeg: new Uint8Array(await blob.arrayBuffer()) });
        }
        var pdf = pdfDeJpegs(salida);
        if (pdf.size > 15 * 1024 * 1024) throw new Error('La copia tachada pesa más de 15 MB.');
        var fichero = new File([pdf], 'tachado_' + revId + '.pdf', { type: 'application/pdf' });
        var huella = await huellaArchivo(fichero);
        ponerEstado('Paso 2 de 3: registrando la copia…');
        await rpc('panel_registrar_tachado_manual', { p_rev: revId, p_huella: huella, p_paginas: salida.length, p_recuadros: n });
        envio = TACHADOS_SIN_SUBIR[revId] = { fichero: fichero, huella: huella, paginas: salida.length, recuadros: n };
        bloquearDibujo();
      } else {
        // La misma copia otra vez: se vuelve a registrar su huella (no cambia nada si ya estaba) por si pasó mucho rato
        ponerEstado('Paso 2 de 3: comprobando el registro de la copia…');
        await rpc('panel_registrar_tachado_manual', { p_rev: revId, p_huella: envio.huella, p_paginas: envio.paginas, p_recuadros: envio.recuadros });
      }
      ponerEstado('Paso 3 de 3: subiendo la copia…');
      var r = await conLimite(sb.storage.from('entrada').upload('tachado_' + revId + '_' + envio.huella.slice(0, 12) + '.pdf', envio.fichero,
        { contentType: 'application/pdf', upsert: false }));
      if (r.error && !/already exists|Duplicate|\b409\b/i.test(String(r.error.message || '') + ' ' + String(r.error.statusCode || ''))) throw r.error;
      // Recibida: a partir de aquí lo sigue el servicio
      delete TACHADOS_SIN_SUBIR[revId];
      ENVIADOS_TACHADO[revId] = Date.now();
      var s = { nombre: envio.fichero.name, huella: envio.huella, texto: 'Subido. Esperando a que el servicio lo recoja…', clase: '' };
      SUBIDAS.push(s); pintarSubidas(); seguirSubida(s);
      guardandoFicha = false; enviando = false;
      if (numero === secuenciaFicha) { fichaSucia = null; cerrarModal(); }
      avisoBreve('Copia tachada de ' + revId + ' recibida en la web: el servicio la leerá en un minuto');
      if (S.vista === 'revision') pintar(); else irA('revision');
    } catch (e) {
      guardandoFicha = false; enviando = false;
      if (TACHADOS_SIN_SUBIR[revId]) {
        ponerEstado('La copia está preparada y registrada, pero no ha llegado a la web: ' + mensajeError(e) +
          ' Pulsa «Reintentar el envío»: se manda la misma copia (no hace falta volver a tachar).', 'fallo');
        enviar.textContent = 'Reintentar el envío'; enviar.disabled = false;
      } else {
        ponerEstado('No se ha enviado: ' + mensajeError(e), 'fallo');
        confirma.disabled = false; enviar.disabled = !confirma.checked; deshacer.disabled = !historia.length;
      }
    }
  }
  var cuerpo = h('div', { class: 'contenido-tachado' }, [
    h('p', { class: 'ayuda-campo' }, 'Arrastra con el ratón o el dedo para tapar en negro los datos personales: DNI o NIE, nombres de conductores, ' +
      'números de cuenta (IBAN), correos y teléfonos de personas. Lo que tapes no lo verá la IA. Los datos de las empresas (nombre, CIF, importes) déjalos a la vista.'),
    // (23-nov-2026, accesibilidad) otras formas de dibujar el mismo recuadro, sin arrastrar
    h('p', { class: 'ayuda-campo', id: 'ayudaTachadoTeclado' }, 'También puedes tocar una esquina y después la opuesta. Con el teclado: llega a la página con el tabulador, ' +
      'mueve el cursor con las flechas (con Mayúsculas va más deprisa), pulsa Intro en una esquina y otra vez en la opuesta. Escape cancela la esquina y Retroceso deshace el último recuadro.'),
    h('div', { class: 'tachado-herramientas' }, [deshacer, contador]), zona,
    h('div', { class: 'pie-revision' }, [h('label', { class: 'casilla tachado-confirma', for: 'tachadoConfirma' }, [confirma,
      ' He revisado todas las páginas y he tapado todos los datos personales']), mensaje, h('div', { class: 'acciones-revision' }, [enviar])])]);
  camino = null;                               // tachando no se pasa a otro documento: se perdería lo tapado
  abrirModal('Tachar y enviar a la IA · ' + revId, cuerpo);
  document.getElementById('caja').classList.add('revision-amplia');
  fichaSucia = function () { return total() > 0; };
  var numero = secuenciaFicha;
  // SEGURIDAD (26-nov-2026): abrir el original para tacharlo también queda apuntado en el Historial, como al verlo en la ficha
  rpc('panel_registrar_acceso_archivo', { p_id: revId, p_tipo: 'original', p_accion: 'Ver documento' }).then(function () { return urlFirmada(archivo.ruta); })
    .then(function (url) { return paginasComoImagen(url, archivo.nombre); }).then(function (lienzos) {
    if (numero !== secuenciaFicha) return;
    zona.textContent = '';
    lienzos.forEach(function (base, i) {
      var vista = lienzo(base.width, base.height); vista.className = 'tachado-lienzo';
      // (23-nov-2026, accesibilidad) la página se alcanza con el tabulador, se anuncia como imagen y dice cómo tapar con el teclado
      vista.setAttribute('role', 'img'); vista.setAttribute('tabindex', '0'); vista.setAttribute('aria-describedby', 'ayudaTachadoTeclado');
      vista.setAttribute('aria-label', 'Página ' + (i + 1) + ' de ' + lienzos.length + ': arrastra, toca dos esquinas o usa las flechas e Intro para tapar');
      var p = { base: base, vista: vista, recuadros: [] }; paginas.push(p);
      pintarPagina(p); prepararDibujo(p, i);
      zona.appendChild(h('figure', { class: 'tachado-pagina' }, [vista, h('figcaption', {}, 'Página ' + (i + 1) + ' de ' + lienzos.length)]));
    });
    actualizar();
    if (TACHADOS_SIN_SUBIR[revId]) {
      bloquearDibujo();
      ponerEstado('Ya preparaste y registraste una copia tachada de este documento, pero no llegó a la web. «Reintentar el envío» manda esa misma copia (lo que ves aquí es el original, sin tapar).', 'aviso');
    }
  }).catch(function (e) { if (numero === secuenciaFicha) { estado.textContent = 'No se puede abrir para tachar: ' + mensajeError(e); } });
}

// Dónde guarda el servicio los archivos: originales/AAAA-MM/<id>_<nombre> · tachados/<huella>_tachado.pdf
function localizarArchivos(empresa, hoja, id) {
  var q = hoja === 'revision' ? sb.from('revision').select('archivo_original,hash_sha256,fecha_alta').eq('id_doc', id)
                              : sb.from('documentos').select('archivo_original,hash_sha256,fecha_alta').eq('empresa', empresa).eq('id_doc', id).limit(1);
  return consulta(q.maybeSingle()).then(function (r) {
    var d = r.data || {}, mes = String(d.fecha_alta || '').slice(0, 7);
    function buscarOriginal() {
      if (!mes) return Promise.resolve(null);
      return sb.storage.from('documentos').list('originales/' + mes, { limit: 5, search: id + '_' }).then(function (l) {
        var x = !l.error && (l.data || []).filter(function (o) { return o.id && o.name.indexOf(id + '_') === 0; })[0];
        return x ? { ruta: 'originales/' + mes + '/' + x.name, nombre: x.name.slice(id.length + 1), enWeb: true } : null;
      });
    }
    var tachado = d.hash_sha256 ? { ruta: 'tachados/' + d.hash_sha256 + '_tachado.pdf', nombre: id + '_tachado.pdf' } : null;
    function buscarTachado() { return existe(tachado).then(function (si) { return si ? Object.assign({}, tachado, { enWeb: true }) : null; }); }
    return Promise.all([buscarOriginal(), buscarTachado()]).then(function (ok) {
      // Lo que ya no está en la web sigue en el ordenador: se ofrece traerlo
      var original = ok[0] || (mes && d.archivo_original ? { ruta: 'originales/' + mes + '/' + id + '_' + nombreSeguro(d.archivo_original), nombre: String(d.archivo_original),
        enWeb: false, pedido: { tipo: 'original', id_doc: id, mes: mes }, buscar: buscarOriginal } : null);
      var copia = ok[1] || (tachado ? Object.assign({}, tachado, { enWeb: false, pedido: { tipo: 'tachado', id_doc: id, huella: d.hash_sha256 }, buscar: buscarTachado }) : null);
      return { original: original, tachado: copia };
    });
  });
}
function existe(archivo) {
  if (!archivo) return Promise.resolve(false);
  var partes = archivo.ruta.split('/'), nombre = partes.pop();
  return sb.storage.from('documentos').list(partes.join('/'), { limit: 1, search: nombre }).then(function (r) { return !r.error && (r.data || []).some(function (x) { return x.name === nombre; }); });
}

// Aviso breve abajo de la pantalla (por ejemplo, tras marcar un documento como revisado)
// (23-nov-2026, accesibilidad) Antes duraba 3,5 s (poco para leer «Ojo: … parece repetido») y era una región viva creada ya
// con el texto (a menudo no se leía). Ahora: lo lee la región viva fija (anunciar), se queda 8 s como mínimo, no se va
// mientras el ratón está encima o tiene el foco, tiene «Cerrar aviso» y los «Ojo…» llevan el punto amarillo.
var SEGUNDOS_AVISO = 8;
// deshacer (30-nov-2026, petición de la persona: «Deshacer» tras una acción, como en el correo): { texto, hacer } añade al aviso
// un botón que llama a hacer(); el aviso con botón dura más para dar tiempo a pulsarlo.
function avisoBreve(texto, tipo, deshacer) {
  var viejo = document.getElementById('avisoBreve'); if (viejo) { if (viejo.__parar) viejo.__parar(); viejo.remove(); }
  var esAviso = tipo === 'aviso' || /^Ojo/.test(String(texto || '')), temporizador = null, encima = false;
  var cerrar = h('button', { type: 'button', class: 'aviso-cerrar', 'aria-label': 'Cerrar aviso', title: 'Cerrar aviso', onclick: function () { quitar(true); } }, '×');
  var aviso = h('div', { id: 'avisoBreve', class: 'aviso-flotante' }, [h('span', { class: 'punto ' + (esAviso ? 'aviso' : 'ok'), 'aria-hidden': 'true' }), h('span', { class: 'aviso-texto' }, texto), null, cerrar]);
  var conDeshacer = !!(deshacer && typeof deshacer.hacer === 'function');
  if (conDeshacer) {
    var botonDeshacer = h('button', { type: 'button', class: 'boton enlace aviso-deshacer', onclick: function () { botonDeshacer.disabled = true; quitar(true); deshacer.hacer(); } }, deshacer.texto || 'Deshacer');
    aviso.insertBefore(botonDeshacer, cerrar);
    // (2-dic-2026, accesibilidad) con teclado no daba tiempo a llegar al botón: Alt+Z deshace mientras el aviso está a la vista
    botonDeshacer.setAttribute('aria-keyshortcuts', 'Alt+Z');
    botonDeshacer.title = 'Deshacer (Alt+Z)';
    var teclaDeshacer = function (e) {
      if (e.altKey && !e.ctrlKey && !e.metaKey && (e.key === 'z' || e.key === 'Z') && aviso.isConnected && !botonDeshacer.disabled) { e.preventDefault(); botonDeshacer.click(); }
    };
    document.addEventListener('keydown', teclaDeshacer, true);
  }
  function soltarTecla() { if (teclaDeshacer) document.removeEventListener('keydown', teclaDeshacer, true); }
  function quitar(ahora) {
    clearTimeout(temporizador); soltarTecla(); if (!aviso.isConnected) return;
    var teniaFoco = aviso.contains(document.activeElement);
    if (ahora) aviso.remove(); else { aviso.classList.add('saliendo'); setTimeout(function () { aviso.remove(); }, 400); }
    if (teniaFoco && focoPerdido() && document.getElementById('modal').classList.contains('abierto')) { var c = document.querySelector('#caja .cerrar-modal'); if (c) c.focus(); }
  }
  function programar() { clearTimeout(temporizador); temporizador = setTimeout(function () { if (!encima) quitar(false); }, SEGUNDOS_AVISO * (conDeshacer ? 2500 : 1000)); }
  aviso.__parar = function () { clearTimeout(temporizador); soltarTecla(); };
  aviso.addEventListener('mouseenter', function () { encima = true; clearTimeout(temporizador); });
  aviso.addEventListener('mouseleave', function () { encima = aviso.contains(document.activeElement); if (!encima) programar(); });
  aviso.addEventListener('focusin', function () { encima = true; clearTimeout(temporizador); });
  aviso.addEventListener('focusout', function () { setTimeout(function () { encima = aviso.matches(':hover') || aviso.contains(document.activeElement); if (!encima) programar(); }, 0); });
  document.body.appendChild(aviso);
  anunciar(conDeshacer ? texto + ' Para deshacer, pulsa Alt+Z.' : texto);
  programar();
}
// (25-nov-2026, petición de la persona) Las preguntas y los avisos salen dentro de la web, no en la ventana del navegador.
// confirmar(texto, { si, no, peligro }) -> promesa de true o false. El primer párrafo es la pregunta; el resto, la explicación.
// Escape, pulsar fuera o «Cancelar» = no. Con peligro, el foco empieza en «Cancelar».
var preguntaAbierta = null;
function confirmar(textoPregunta, op) {
  op = op || {};
  if (preguntaAbierta) return Promise.resolve(false);       // una pregunta cada vez (dos pulsaciones seguidas)
  return new Promise(function (decir) {
    var antes = document.activeElement, partes = String(textoPregunta).split(/\n\n/);
    function fin(respuesta) {
      if (preguntaAbierta !== capa) return;
      preguntaAbierta = null; capa.remove(); document.removeEventListener('keydown', teclas, true);
      document.querySelectorAll('[data-inerte-pregunta]').forEach(function (x) { x.inert = false; x.removeAttribute('data-inerte-pregunta'); });
      if (antes && antes.isConnected) antes.focus();
      decir(respuesta);
    }
    var si = h('button', { type: 'button', class: 'boton ' + (op.peligro ? 'peligro' : 'principal') + ' pregunta-si', onclick: function () { fin(true); } }, op.si || 'Sí');
    var no = op.soloAviso ? null : h('button', { type: 'button', class: 'boton pregunta-no', onclick: function () { fin(false); } }, op.no || 'Cancelar');
    var caja = h('div', { class: 'pregunta-caja', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'preguntaTitulo', 'aria-describedby': partes.length > 1 ? 'preguntaTexto' : null }, [
      h('h2', { id: 'preguntaTitulo' }, partes[0]), partes.length > 1 ? h('p', { id: 'preguntaTexto' }, partes.slice(1).join(' ')) : null,
      h('div', { class: 'pregunta-botones' }, [no, si])]);
    var capa = h('div', { class: 'pregunta', id: 'pregunta', onclick: function (e) { if (e.target === capa) fin(false); } }, caja);
    function teclas(e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false); return; }
      if (e.key !== 'Tab') return;
      var b = [no, si].filter(Boolean), i = b.indexOf(document.activeElement);
      e.preventDefault(); e.stopPropagation(); b[(i + (e.shiftKey ? b.length - 1 : 1)) % b.length].focus();
    }
    preguntaAbierta = capa; document.body.appendChild(capa); document.addEventListener('keydown', teclas, true);
    var modal = document.getElementById('modal');              // la ficha de detrás queda inerte mientras se contesta
    if (modal && !modal.inert) { modal.inert = true; modal.setAttribute('data-inerte-pregunta', ''); }
    ((op.peligro || op.focoEnNo) && no ? no : si).focus();   // focoEnNo: decisiones de confianza (26-nov-2026): un Intro repetido no las acepta sin leer
  });
}
function avisar(textoAviso) { return confirmar(textoAviso, { soloAviso: true, si: 'Entendido' }); }
// (25-nov-2026, petición de la persona) Flechas ‹ › en la ficha: pasan al documento anterior o siguiente de la lista desde
// la que se abrió (Facturas, Albaranes, Por revisar, Tickets...), sin cerrar. Al llegar al final de una página se sigue
// con la siguiente. También con las flechas del teclado, si no se está escribiendo ni moviendo el documento.
var VISTAS_CON_CAMINO = ['facturas', 'albaranes', 'revision', 'tickets', 'combustible', 'negocio', 'todo'];
var camino = null;                          // { filas: [tr], i } de la lista desde la que se abrió la ficha
function filasDelCamino() { return [].filter.call(document.querySelectorAll('#vista tr.abrible'), function (x) { return x._abrirFila && x.getClientRects().length; }); }
function prepararCamino(tr) {
  var filas = VISTAS_CON_CAMINO.indexOf(S.vista) >= 0 ? filasDelCamino() : [];
  camino = filas.indexOf(tr) >= 0 ? { filas: filas, i: filas.indexOf(tr) } : null;
}
function paginaVecina(paso) {               // ¿hay otra página de la lista por ese lado?
  var d = S.datos; if (!d || ['facturas', 'albaranes'].indexOf(S.vista) < 0 || !d.tamano) return false;
  return paso < 0 ? d.pagina > 1 : d.pagina * d.tamano < d.total;
}
function hayVecino(paso) { return !!camino && (!!camino.filas[camino.i + paso] || paginaVecina(paso)); }
function abrirDelCamino(i) {
  camino.i = i; var tr = camino.filas[i], boton = tr.querySelector('.abrir-fila');
  if (boton) { focoAntesModal = boton; claveAntesModal = claveFoco(boton); claveVecinaModal = claveFilaVecina(boton); }   // al cerrar, el foco va a la fila del último visto
  tr._abrirFila();
}
async function pasarDocumento(paso) {
  if (!hayVecino(paso) || guardandoFicha) return;
  if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en esta ficha. ¿Pasar al otro documento sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
  if (!hayVecino(paso) || guardandoFicha) return;
  fichaSucia = null; S.focoFlecha = paso;
  if (camino.filas[camino.i + paso]) { abrirDelCamino(camino.i + paso); return; }
  // Fin de la página: se carga la de al lado por debajo y se abre su primer (o último) documento
  var mio = camino; document.querySelectorAll('#caja .flecha-ficha').forEach(function (b) { b.disabled = true; });
  S.alPintar = function () {
    if (camino !== mio) return;
    camino = { filas: filasDelCamino(), i: 0 };
    if (camino.filas.length) abrirDelCamino(paso > 0 ? 0 : camino.filas.length - 1); else cerrarModal();
  };
  S.pagina = S.datos.pagina + paso; cargar(true, true);
}
// (25-nov-2026, petición de la persona) Tras «Marcar revisado (y siguiente)» o «Descartar» no se cierra: se pasa al siguiente
// documento POR REVISAR de la lista, hasta que no queda ninguno. Si la ficha no se abrió desde una lista, se cierra como siempre.
// (4-dic-2026) El cálculo de cuál es el siguiente va aparte: lo usa también el botón para decir «… y siguiente».
// null = no se pasa a otro (la ficha se cierra o sale «todo revisado»); si no, { filas, siguiente }.
function siguientePorRevisar() {
  if (!camino || historialFichas.length || comparacion || !camino.filas[camino.i]) return null;
  var actual = camino.filas[camino.i], clave = actual._claveDoc;
  // se quita de la lista (en Por revisar un documento puede salir dos veces: se quitan las dos)
  var antes = camino.filas.slice(0, camino.i).filter(function (x) { return x._claveDoc !== clave; });
  var despues = camino.filas.slice(camino.i + 1).filter(function (x) { return x._claveDoc !== clave; });
  function pendiente(x) { return S.vista === 'revision' || x._porRevisar; }
  var orden = despues.filter(pendiente).concat(antes.filter(pendiente));      // primero los de abajo y luego los que se saltaron
  if (!orden.length || (S.vista !== 'revision' && !actual._porRevisar)) return null;
  return { filas: antes.concat(despues), siguiente: orden[0] };
}
function trasRevisar(dicho) {
  if (!camino || historialFichas.length || comparacion) { cerrarModal(); avisoBreve(dicho); return; }
  var actual = camino.filas[camino.i], sig = siguientePorRevisar();
  // En Facturas, Albaranes o Tickets: si lo corregido no estaba por revisar, o ya no queda otro en la lista, se cierra como siempre
  if (!sig && S.vista !== 'revision') { cerrarModal(); avisoBreve(dicho + (actual && actual._porRevisar ? '. No queda nada más por revisar en esta lista' : '')); return; }
  if (!sig) { todoRevisado(dicho); return; }
  camino = { filas: sig.filas, i: sig.filas.indexOf(sig.siguiente) }; S.focoFlecha = 0;
  siguienteAbiertaEn = Date.now();
  avisoBreve(dicho); abrirDelCamino(camino.i);
}
// SEGURIDAD (26-nov-2026): al marcar revisado se abre el siguiente documento con el mismo botón en el mismo sitio. Un clic
// repetido (doble clic, ratón que rebota) lo daba por revisado sin haberlo mirado. Durante 7 décimas ese botón no hace nada.
var siguienteAbiertaEn = 0;
function recienAbierta() { return Date.now() - siguienteAbiertaEn < 700; }
function todoRevisado(dicho) {
  camino = null; cerrarModal(); avisoBreve(dicho);
  function mostrar(titulo, textos, boton) {
    abrirModal(titulo, h('div', { class: 'todo-revisado' }, textos.map(function (x) { return h('p', {}, x); }).concat(boton ? [boton] : [])));
    var b = document.querySelector('#caja .todo-revisado button'); if (b) b.focus();
  }
  rpc('panel_revision').then(function (quedan) {
    if (S.vista !== 'revision' || document.getElementById('modal').classList.contains('abierto')) return;
    if (!quedan.length) { mostrar('¡Ya está todo revisado!', ['Gracias por tu trabajo.']); return; }
    mostrar('Esta lista ya está revisada', [quedan.length === 1 ? 'Queda 1 documento por revisar.' : 'Quedan ' + quedan.length + ' documentos por revisar.'],
      h('button', { type: 'button', class: 'boton principal', onclick: function () {
        S.filtro = ''; cerrarModal();
        S.alPintar = function () { var f = document.querySelector('#vista tr.abrible'); if (f) f.click(); };
        cargar(true);
      } }, 'Seguir con lo que queda'));
  }).catch(function () { /* la lista se ve igual por detrás */ });
}
function flechasDelCamino() {
  if (!camino || historialFichas.length) return null;      // en un documento abierto desde otro, lo que toca es «Volver»
  function flecha(paso, signo, nombre) {
    var b = h('button', { type: 'button', class: 'boton flecha-ficha', 'aria-label': nombre, title: nombre + ' (tecla ' + (paso < 0 ? '←' : '→') + ')', onclick: function () { pasarDocumento(paso); } }, signo);
    b.disabled = !hayVecino(paso); return b;
  }
  var total = camino.filas.length, base = 0, d = S.datos;
  if (d && d.tamano && ['facturas', 'albaranes'].indexOf(S.vista) >= 0) { base = (d.pagina - 1) * d.tamano; total = d.total; }
  return h('div', { class: 'flechas-ficha', role: 'group', 'aria-label': 'Pasar de documento' }, [flecha(-1, '←', 'Documento anterior'),
    h('span', { class: 'sub' }, (base + camino.i + 1) + ' de ' + total), flecha(1, '→', 'Documento siguiente')]);
}
// (23-nov-2026) «← Volver a …»: al abrir otro documento desde un enlace de la ficha (un pack, una propuesta), antes se
// perdía la ficha de partida y había que buscarla otra vez. Ahora se apunta y la cabecera ofrece volver a ella.
var historialFichas = [], fichaActual = null, abriendoDesdeFicha = false;
function irAOtraFicha(titulo, empresa, hoja, id) {
  if (fichaActual && fichaActual.id !== id) historialFichas.push(fichaActual);
  abriendoDesdeFicha = true; abrirFichaPorId(titulo, empresa, hoja, id);
}
async function volverAFichaAnterior() {
  if (!historialFichas.length) return;
  if (fichaSucia && fichaSucia() && !await confirmar('Hay cambios sin guardar en esta ficha. ¿Volver sin guardarlos?', { si: 'Seguir sin guardar', peligro: true })) return;
  var anterior = historialFichas.pop(); if (!anterior) return;
  fichaSucia = null; abriendoDesdeFicha = true;
  if (anterior.abrir) anterior.abrir();        // (3-dic-2026) una ficha que no es un documento (la de un camión)
  else abrirFichaPorId(anterior.titulo, anterior.empresa, anterior.hoja, anterior.id);
}
// pestana (opcional): lo que se pone en el título de la pestaña del navegador (si no, el tipo y el ID del documento)
function abrirModal(titulo, contenido, extra, pestana) {
  ++secuenciaFicha; cerrarVisor(); soltarComparacion(); esconderMiniGrande();
  if (!document.getElementById('modal').classList.contains('abierto')) {
    focoAntesModal = document.activeElement;
    // (23-nov-2026, accesibilidad) por si la fila de origen se repinta mientras la ficha está abierta: su clave y la de la de al lado
    claveAntesModal = claveFoco(focoAntesModal); claveVecinaModal = claveFilaVecina(focoAntesModal);
    // (2-dic-2026) la ficha apunta su entrada en el historial del navegador: «Atrás» la cierra (salvo si se está rehaciendo con «Adelante»)
    if (!NAV.reabriendo) apuntarNav(true, { capa: true, reabrir: abridorFicha });
  }
  abridorFicha = null;
  fichaSucia = null; guardandoFicha = false;
  var caja = document.getElementById('caja'); caja.textContent = ''; caja.className = 'caja';
  var cerrar = h('button', { class: 'boton cerrar-modal', onclick: cerrarModal }, 'Cerrar');
  if (!abriendoDesdeFicha) historialFichas = [];         // abierta desde una lista: empieza un camino nuevo
  abriendoDesdeFicha = false; fichaActual = null;
  var anterior = historialFichas[historialFichas.length - 1];
  var atras = anterior ? h('button', { type: 'button', class: 'boton volver-ficha', 'aria-label': 'Volver a la ficha anterior: ' + anterior.id, onclick: volverAFichaAnterior }, '← Volver a ' + anterior.id) : null;
  // (23-nov-2026, accesibilidad) el título de la ficha es un h2 (dentro hay h3); se ve igual
  caja.appendChild(h('div', { class: 'cab' }, [atras, h('h2', { id: 'tituloModal' }, titulo), flechasDelCamino(), extra || null, cerrar]));
  caja.appendChild(contenido);
  document.getElementById('modal').classList.add('abierto'); document.body.style.overflow = 'hidden';
  fondoInerte(true);                           // (23-nov-2026, accesibilidad) lo de detrás queda inerte mientras la ficha está abierta
  // (23-nov-2026, accesibilidad) la pestaña del navegador dice qué ficha está abierta: solo el tipo y el ID, nunca el nombre
  tituloPagina(pestana || (titulo && titulo.getAttribute ? titulo.getAttribute('data-pestana') : null) || (typeof titulo === 'string' ? titulo : 'Ficha'));
  // Pasando con las flechas, el foco se queda en la flecha (o en la otra, al llegar al final): se puede seguir pulsando
  var flechas = caja.querySelectorAll('.flecha-ficha'), mia = S.focoFlecha && flechas.length ? flechas[S.focoFlecha < 0 ? 0 : 1] : null;
  if (mia && mia.disabled) mia = flechas[S.focoFlecha < 0 ? 1 : 0];
  (mia && !mia.disabled ? mia : cerrar).focus();
}
function cerrarModal() {
  if (guardandoFicha) return;
  if (fichaSucia && fichaSucia()) {
    confirmar('Hay cambios sin guardar. ¿Cerrar sin guardarlos?', { si: 'Cerrar sin guardar', peligro: true }).then(function (ok) { if (ok) { fichaSucia = null; cerrarModal(); } });
    return;
  }
  ++secuenciaFicha; fichaSucia = null; cerrarVisor(); soltarComparacion(); historialFichas = []; fichaActual = null; camino = null;
  var estabaAbierta = document.getElementById('modal').classList.contains('abierto');
  document.getElementById('modal').classList.remove('abierto'); document.body.style.overflow = '';
  if (estabaAbierta) quitarCapaNav();          // (2-dic-2026) cerrada con su botón: se quita su entrada del historial
  fondoInerte(false); tituloPagina();          // (23-nov-2026, accesibilidad) el fondo vuelve a funcionar y la pestaña dice otra vez la sección
  // (23-nov-2026, accesibilidad) El foco vuelve a donde estaba. Si esa fila ya no existe (se repintó mientras tanto), a la
  // misma fila repintada o a la de al lado; y se apunta la de al lado por si la fila desaparece al repintar (por ejemplo,
  // tras «Marcar revisado y siguiente» en Por revisar).
  if (focoAntesModal && focoAntesModal.isConnected) { S.focoAlternativo = claveFilaVecina(focoAntesModal) || claveVecinaModal; focoAntesModal.focus(); }
  else if (!devolverFoco(claveAntesModal) && !devolverFoco(claveVecinaModal)) { if (claveAntesModal) enfocarTitulo(); }
  else S.focoAlternativo = claveFilaVecina(document.activeElement);
}
var claveAntesModal = null, claveVecinaModal = null;
// Solo se cierra al pulsar en el fondo si el clic EMPEZÓ en el fondo: al seleccionar el texto de un campo y soltar el
// ratón fuera, el navegador da el clic al fondo y la ficha se cerraba (19-nov-2026)
var pulsadoEnElFondo = false;
document.getElementById('modal').addEventListener('pointerdown', function (e) { pulsadoEnElFondo = e.target.id === 'modal'; });
document.getElementById('modal').addEventListener('click', function (e) { if (e.target.id === 'modal' && pulsadoEnElFondo) cerrarModal(); pulsadoEnElFondo = false; });
document.addEventListener('keydown', function (e) {
  if (preguntaAbierta || !document.getElementById('modal').classList.contains('abierto')) return;
  // Flechas del teclado: documento anterior o siguiente (no al escribir, ni dentro del visor, ni comparando)
  if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && camino && !comparacion && !historialFichas.length
      && !(e.target.closest && e.target.closest('input,textarea,select,summary,[contenteditable],.visor-documento,.vista-documento,canvas'))) {
    e.preventDefault(); pasarDocumento(e.key === 'ArrowLeft' ? -1 : 1); return;
  }
  if (e.key === 'Escape') { e.preventDefault(); if (comparacion) volverDeLaComparacion(); else cerrarModal(); }   // comparando: Escape vuelve a la ficha
  if (e.key === 'Tab') {
    var el = [].slice.call(document.getElementById('caja').querySelectorAll('button,input,select,textarea,a[href],summary,iframe,[tabindex="0"]')).filter(function (x) { return !x.disabled && x.getClientRects().length; });
    var primero = el[0], ultimo = el[el.length - 1];
    if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); } else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
  }
});
document.getElementById('btnActualizar').addEventListener('click', function () { cargar(true, true); });
// (23-nov-2026, accesibilidad) «Pausar actualización automática»: el refresco de cada 30 s se puede parar (WCAG 2.2.2). Se
// recuerda en este navegador. «Actualizar ahora» sigue funcionando con la pausa puesta.
var CLAVE_PAUSA = 'mcd-pausa-refresco';
try { S.pausado = localStorage.getItem(CLAVE_PAUSA) === '1'; } catch (e) { S.pausado = false; }
function pintarPausa() {
  var b = document.getElementById('btnPausa'), t = document.getElementById('textoRefresco');
  if (b) b.setAttribute('aria-pressed', String(!!S.pausado));
  if (t) t.textContent = S.pausado ? 'actualización automática en pausa' : 'se actualiza solo cada 30 segundos';
}
document.getElementById('btnPausa').addEventListener('click', function () {
  S.pausado = !S.pausado;
  try { if (S.pausado) localStorage.setItem(CLAVE_PAUSA, '1'); else localStorage.removeItem(CLAVE_PAUSA); } catch (e) { /* sin almacenamiento: vale hasta recargar */ }
  pintarPausa(); anunciar(S.pausado ? 'Actualización automática en pausa' : 'Actualización automática en marcha: cada 30 segundos');
});
pintarPausa();
prepararSubidaGlobal();

// ---------------------------------------------------------------------
// Arranque: ¿hay sesión? → panel; si no → pantalla de entrada
// ---------------------------------------------------------------------
// (2-dic-2026, auditoría) Si comprobar la sesión tarda (sin conexión, el servidor de cuentas no contesta), la pantalla ya no
// se queda en blanco o en «Cargando…» para siempre: a los ESPERA_ARRANQUE ms dice que está tardando y ofrece «Reintentar»;
// si falla (o pasa el límite de 30 s), dice por qué. Reintentar es seguro: vuelve a empezar y lo que llegue tarde del
// intento anterior se ignora (secuenciaArranque); no se borra la sesión ni se cierra nada.
var ESPERA_ARRANQUE = 8000, secuenciaArranque = 0;
function tarjetaArranque(titulo, texto, esFallo) {
  var vista = document.getElementById('vista'); vista.textContent = '';
  tituloPagina(titulo);
  var reintentar = h('button', { type: 'button', class: 'boton principal', 'data-foco': 'reintentar-arranque', onclick: function () { arrancar(); } }, 'Reintentar');
  vista.appendChild(h('div', { class: 'tarjeta aviso-total arranque' }, [h('h1', {}, titulo), h('p', { role: esFallo ? 'alert' : 'status' }, texto),
    h('div', { class: 'en-linea' }, [reintentar, h('button', { type: 'button', class: 'boton', onclick: function () { ++secuenciaArranque; pantallaAcceso('entrar'); } }, 'Ir a la pantalla de entrada')])]));
  if (esFallo) reintentar.focus();
}
function arrancar() {
  ++secuenciaCarga;
  S.denegado = false; S.vista = 'inicio'; S.rol = null;
  var avisoPendiente = avisoEntradaPendiente(), mio = ++secuenciaArranque, vista = document.getElementById('vista');
  vista.textContent = ''; vista.appendChild(h('div', { class: 'cargando', role: 'status' }, 'Comprobando la sesión…'));
  var lento = setTimeout(function () {
    if (mio === secuenciaArranque) tarjetaArranque('Está tardando', 'Comprobar la sesión está tardando más de lo normal. Puede ser la conexión. Puedes esperar o reintentar.', false);
  }, ESPERA_ARRANQUE);
  conLimite(sb.auth.getSession()).then(function (r) {
    clearTimeout(lento);
    if (mio !== secuenciaArranque) return;            // llegó tarde: ya se ha reintentado o se ha ido a la entrada
    if (!r || !r.data || !r.data.session) { pantallaAcceso('entrar', avisoPendiente); return; }
    // SEGURIDAD (26-nov-2026): hay sesión guardada pero el panel lleva demasiado tiempo sin usarse: se cierra sin enseñar nada
    if (demasiadoSinUso()) { cerrarSesion('inactividad'); return; }
    document.getElementById('vista').textContent = ''; document.getElementById('vista').appendChild(h('div', { class: 'cargando' }, 'Cargando…'));
    empezarNav();                                     // (2-dic-2026) Inicio es la primera entrada: «Atrás» desde aquí sale del panel
    rpc('panel_registrar_entrada').catch(function () {});   // queda en el Historial (una vez por sesión y día); si falla, el panel sigue
    cargar(true);
  }).catch(function (e) {
    clearTimeout(lento);
    if (mio !== secuenciaArranque) return;
    tarjetaArranque('No se ha podido comprobar la sesión', mensajeError(e) + ' Pulsa «Reintentar» cuando vuelva la conexión.', true);
  });
}
// Enlaces que llegan por correo: invitación (primera contraseña) o recuperación de contraseña
// (19-nov-2026) La almohadilla se lee con URLSearchParams: un "%" mal escrito ya no deja el panel en "Cargando…".
// La pantalla "Guardar contraseña" solo sale con un enlace de invitación o recuperación que traiga de verdad su
// sesión (ENLACE === 'contrasena'); un "#type=recovery" suelto ya no se la planta a quien tiene la sesión abierta.
var errorEnlace = parametrosEnlace(location.hash).get('error_description');
if (errorEnlace !== null) {
  history.replaceState(null, '', location.pathname);
  pantallaAcceso('entrar', { tipo: 'error', texto: /expired|invalid/i.test(errorEnlace)
    ? 'El enlace del correo ha caducado o ya se usó. Pide al administrador que te reenvíe la invitación, o usa "He olvidado la contraseña".'
    : 'No se ha podido usar el enlace del correo. Pide una invitación nueva al administrador.' });
} else if (ENLACE === 'otra-cuenta') {
  // Se sigue con la sesión que ya había y se explica por qué no se ha usado el enlace
  arrancar();
  setTimeout(function () {
    avisar('Ese enlace es de otra cuenta' + (CORREO_DEL_ENLACE ? ' (' + CORREO_DEL_ENLACE + ')' : '') + ' y en este navegador ya hay una sesión abierta. ' +
      'Por seguridad no se ha usado. Si el enlace es tuyo, pulsa «Salir» y vuelve a abrirlo desde el correo.');
  }, 300);
} else if (ENLACE === 'contrasena') {
  // SEGURIDAD (26-nov-2026): el enlace se comprueba con el servidor ANTES de usarlo (getUser con su sesión). Solo si
  // vale se guarda esa sesión y se pide la contraseña. Si no vale (caducado, ya usado o escrito por otra persona con el
  // correo de la víctima), no se toca nada: quien tenía la sesión abierta sigue con ella.
  var enlaceResuelto = false;
  var enlaceNoVale = function () {
    if (enlaceResuelto) return; enlaceResuelto = true;
    sb.auth.getSession().then(function (r) {
      if (r.data && r.data.session) {
        arrancar();
        setTimeout(function () { avisar('El enlace del correo no es válido o ha caducado, y no se ha usado.\n\nSigues con la sesión que ya tenías abierta.'); }, 300);
      } else pantallaAcceso('entrar', { tipo: 'error', texto: 'El enlace no es válido o ha caducado.' });
    }, function () { pantallaAcceso('entrar', { tipo: 'error', texto: 'El enlace no es válido o ha caducado.' }); });
  };
  if (!SESION_DEL_ENLACE || !SESION_DEL_ENLACE.access_token || !SESION_DEL_ENLACE.refresh_token) enlaceNoVale();
  else {
    setTimeout(enlaceNoVale, 15000);              // si el servidor no contesta
    sb.auth.getUser(SESION_DEL_ENLACE.access_token).then(function (r) {
      if (enlaceResuelto) return null;
      if (r.error || !r.data || !r.data.user) throw new Error('enlace');
      return sb.auth.setSession(SESION_DEL_ENLACE);
    }).then(function (r) {
      if (enlaceResuelto || !r) return;
      if (r.error || !r.data || !r.data.session) throw new Error('enlace');
      enlaceResuelto = true; SESION_DEL_ENLACE = null; pantallaAcceso('nueva');
    }).catch(enlaceNoVale);
  }
} else arrancar();
function ocupadoConExcel() {
  return [].some.call(document.querySelectorAll('.boton.descarga'), function (b) { return b.disabled; }) ||
    !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.tarjeta-excel, .herramientas'));
}
// Un formulario a medio rellenar (Usuarios, regla periódica) no se borra con el refresco automático: se marca al
// escribir o cambiar algo en él y se desmarca al repintar la pantalla (19-nov-2026)
var formularioTocado = false;
document.getElementById('vista').addEventListener('input', function (e) { if (e.target.closest && e.target.closest('.formulario, .formulario-usuario')) formularioTocado = true; });
document.getElementById('vista').addEventListener('change', function (e) { if (e.target.closest && e.target.closest('.formulario, .formulario-usuario')) formularioTocado = true; });
setInterval(function () {
  if (S.pausado) return;                        // (23-nov-2026, accesibilidad) la persona lo ha puesto en pausa
  if (ocupadoConExcel() || formularioTocado) return;
  // (23-nov-2026, accesibilidad) también con un desplegable con el foco: en Windows, cada flecha cambia su valor
  var escribiendo = document.activeElement && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (S.rol && !S.denegado && !document.getElementById('modal').classList.contains('abierto') && !escribiendo && !document.hidden) cargar(false);
}, 30000);

// =====================================================================
// VISTA RÁPIDA Y BUSCADOR GENERAL (30-nov-2026, petición de la persona: «que todo sea mucho más intuitivo», «funciones que
// faciliten el trabajo»). Ideas de programas conocidos: la vista rápida del explorador de archivos (barra espaciadora) y el
// buscador de «ir a…» (Ctrl+K) de los programas de correo y de tareas.
//   - VISTA RÁPIDA: con el ratón sobre una fila, la barra espaciadora enseña en grande la vista previa de la COPIA TACHADA
//     (la misma imagen que al dejar el ratón sobre la miniatura; nunca el original, así que no se apunta como «Ver
//     documento»). Flechas: otro documento. Intro: abre su ficha. Esc o barra: cierra. Solo actúa si el ratón se acaba de
//     mover sobre la fila: quien usa solo el teclado sigue activando los botones con la barra, como siempre.
//   - BUSCADOR: Ctrl+K (o el botón «Buscar» de arriba) busca a la vez en albaranes, facturas y tickets por número,
//     referencia del viaje, cliente, empresa, matrícula… y abre el documento. Solo busca en las secciones que la persona ve.
//     Lo que se escribe solo va al servidor como filtro de la consulta (igual que el buscador de cada lista).
// =====================================================================
var filaBajoElRaton = null, ultimoRatonEnFila = 0, capaRapida = null, capaBuscador = null;
function apuntarFila(e) { var tr = e.target && e.target.closest ? e.target.closest('tr.abrible') : null; if (tr) { filaBajoElRaton = tr; ultimoRatonEnFila = Date.now(); } }
document.addEventListener('mouseover', apuntarFila); document.addEventListener('mousemove', apuntarFila);
// La dirección (firmada, de una hora) de la vista previa mediana de un documento, o null si no la tiene. Se recuerda.
function urlVistaPrevia(huella) {
  if (!huella || !HUELLA_MINI.test(huella)) return Promise.resolve(null);
  var v = VISTAS_PREVIAS[huella], ahora = Date.now();
  if (v && v.hasta > ahora) return Promise.resolve(v.url || null);
  return sb.storage.from('documentos').createSignedUrl('vistas/' + huella + '.webp', 3600).then(function (x) {
    if (x.error || !x.data || !x.data.signedUrl) { VISTAS_PREVIAS[huella] = { no: true, hasta: ahora + 5 * 60000 }; return null; }
    VISTAS_PREVIAS[huella] = { url: x.data.signedUrl, hasta: ahora + 50 * 60000 }; return x.data.signedUrl;
  }).catch(function () { VISTAS_PREVIAS[huella] = { no: true, hasta: ahora + 5 * 60000 }; return null; });
}
function cerrarVistaRapida() {
  if (!capaRapida) return;
  var c = capaRapida; capaRapida = null; c.remove();
  if (c._antes && c._antes.focus && c._antes.isConnected) c._antes.focus();
}
function vistaRapida(tr) {
  cerrarVistaRapida(); esconderMiniGrande();
  var filas = filasDelCamino(), i = filas.indexOf(tr), turno = 0;
  if (i < 0) { filas = [tr]; i = 0; }
  var img = h('img', { alt: '', hidden: 'hidden' }), titulo = h('p', { class: 'rapida-titulo', id: 'tituloRapida' }), nota = h('p', { class: 'sub', role: 'status' });
  // (2-dic-2026, auditoría) Botones a la vista para el dedo y el tabulador (antes solo había teclas): anterior, siguiente,
  // abrir la ficha y cerrar. Las teclas de siempre siguen valiendo.
  var antes = h('button', { type: 'button', class: 'boton secundario', onclick: function () { capa._mover(-1); } }, '‹ Anterior');
  var despues = h('button', { type: 'button', class: 'boton secundario', onclick: function () { capa._mover(1); } }, 'Siguiente ›');
  var botonesRapida = h('div', { class: 'acciones rapida-botones' }, [antes, despues,
    h('button', { type: 'button', class: 'boton', onclick: function () { capa._abrir(); } }, 'Abrir la ficha'),
    h('button', { type: 'button', class: 'boton secundario rapida-cerrar', onclick: function () { cerrarVistaRapida(); } }, 'Cerrar')]);
  var capa = h('div', { id: 'vistaRapida', class: 'capa-rapida', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tituloRapida', tabindex: '-1' },
    h('div', { class: 'rapida-caja' }, [titulo, img, nota, botonesRapida, h('p', { class: 'sub rapida-teclas' }, '↑ ↓ otro documento · Intro: abrir su ficha · Esc o barra espaciadora: cerrar')]));
  function mostrar(k) {
    i = k; var f = filas[i], boton = f.querySelector('.abrir-fila'), caja = f.querySelector('.mini'), mio = ++turno;
    antes.disabled = i === 0; despues.disabled = i === filas.length - 1;
    titulo.textContent = (boton ? boton.getAttribute('aria-label') || '' : '').replace(/^Abrir /, '') + '  (' + (i + 1) + ' de ' + filas.length + ')';
    img.alt = 'Vista previa de la copia tachada de ' + titulo.textContent;
    img.hidden = true; img.classList.remove('pequena'); nota.textContent = 'Abriendo…';
    f.scrollIntoView({ block: 'nearest' });
    urlVistaPrevia(caja && HUELLAS_VISTAS[caja.getAttribute('data-id')]).then(function (url) {
      if (mio !== turno || capaRapida !== capa) return;
      if (!url) {
        var mini = caja && caja.querySelector('img');
        if (mini) { img.src = mini.src; img.classList.add('pequena'); img.hidden = false; }
        nota.textContent = 'Este documento todavía no tiene vista previa grande. Pulsa Intro para abrir su ficha.'; return;
      }
      img.onload = function () { if (mio === turno) { img.hidden = false; nota.textContent = ''; } };
      img.onerror = function () { if (mio === turno) nota.textContent = 'No se ha podido cargar la vista previa. Pulsa Intro para abrir su ficha.'; };
      img.src = url;
    });
  }
  capa._mover = function (paso) { if (filas[i + paso]) mostrar(i + paso); };
  capa._abrir = function () { var f = filas[i], b = f.querySelector('.abrir-fila'); cerrarVistaRapida(); if (b) b.click(); };
  capa._antes = document.activeElement;
  capa.addEventListener('click', function (e) { if (!(e.target.closest && e.target.closest('button'))) cerrarVistaRapida(); });   // tocar fuera o la imagen: cierra
  capaRapida = capa; document.body.appendChild(capa); capa.focus(); mostrar(i);
}
function cerrarBuscador() {
  if (!capaBuscador) return;
  var c = capaBuscador; capaBuscador = null; c.remove();
  if (c._antes && c._antes.focus && c._antes.isConnected) c._antes.focus();
}
// (9-dic-2026) Qué se busca y cómo: interpretarBusqueda / aplicarBusqueda (fechas, importes, empresa, referencia…)
var POR_TIPO_BUSCADOR = 8;                  // como mucho, estos de cada tipo (los más recientes)
// (2-dic-2026, auditoría) Solo las columnas que hacen falta para nombrar cada resultado (antes se pedían todas: '*')
var CAMPOS_BUSCADOR = {
  albaranes: 'id_doc,empresa,estado,fecha,tipo_albaran,num_albaran,nombre,cliente,destino,origen,importe,clase,referencia_facturacion,matricula',
  facturas: 'id_doc,empresa,estado,fecha,tipo_factura,num_factura,nombre,total,matricula',
  tickets: 'id_doc,empresa,estado,fecha,categoria,estacion,comercio,total,hash_sha256,numero,matricula'
};
function hayBuscador() { return ['albaranes', 'facturas', 'tickets'].some(seccionVisible); }
function abrirBuscador() {
  if (capaBuscador || !S.rol || S.denegado) return;
  cerrarVistaRapida(); esconderMiniGrande();
  var campo = h('input', { type: 'search', id: 'campoBuscador', maxlength: '100', autocomplete: 'off', 'aria-label': 'Buscar en todos los documentos',
    placeholder: 'Número, referencia, cliente, empresa, fecha (15/11), importe (150,50)…' });
  var estado = h('p', { class: 'sub', role: 'status' }, 'Escribe al menos 2 letras o cifras.');
  var entendido = h('p', { class: 'sub como-se-busca', hidden: 'hidden' });           // (9-dic-2026) qué se ha entendido de lo escrito
  var lista = h('ul', { class: 'lista-pack buscador-lista' });
  var capa = h('div', { id: 'buscadorGeneral', class: 'capa-rapida buscador', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tituloBuscador' },
    h('div', { class: 'rapida-caja buscador-caja' }, [h('div', { class: 'buscador-cab' }, [h('h2', { id: 'tituloBuscador' }, 'Buscar un documento'),
      // (2-dic-2026, auditoría) en el móvil no hay Esc: un botón para cerrar
      h('button', { type: 'button', class: 'boton secundario buscador-cerrar', onclick: function () { cerrarBuscador(); } }, 'Cerrar')]), campo, entendido, estado, lista,
      h('p', { class: 'sub rapida-teclas' }, '↑ ↓ para moverte · Intro para abrir · Esc para cerrar')]));
  var turno = 0, temporizador = null;
  function buscar() {
    var b = limpiarBusqueda(campo.value), mio = ++turno;
    lista.textContent = '';
    if (b.length < 2) { estado.textContent = 'Escribe al menos 2 letras o cifras.'; entendido.hidden = true; return; }
    entendido.textContent = explicarBusqueda(campo.value); entendido.hidden = !entendido.textContent;
    estado.textContent = 'Buscando…';
    // (2-dic-2026, auditoría) Antes, si una búsqueda fallaba (sin conexión, el servidor no contestaba) se contaba como «nada
    // encontrado». Ahora se distingue: fallo total (se dice y se puede reintentar), resultados PARCIALES (se dice en qué no se
    // ha podido buscar) y cero coincidencias de verdad.
    function en(tabla) {
      if (!seccionVisible(tabla)) return Promise.resolve({ tabla: tabla, filas: [], fuera: true });
      // (9-dic-2026) cuántos hay en total (count), para ofrecer «Ver los N en Facturas/Albaranes»; Descartados y Duplicados no cuentan
      var q = aplicarBusqueda(sb.from(tabla).select(CAMPOS_BUSCADOR[tabla], { count: 'exact' }), tabla, campo.value);
      if (tabla !== 'tickets') q = q.not('estado', 'in', '("Descartado","Duplicado")');
      return conLimite(consulta(q.order('fecha', { ascending: false, nullsFirst: false }).limit(POR_TIPO_BUSCADOR + 4))).then(function (r) {
        return { tabla: tabla, total: r.count, filas: (r.data || []).filter(VIVO).slice(0, POR_TIPO_BUSCADOR).map(function (f) { return { hoja: tabla, fila: f }; }) };
      }, function (e) { return { tabla: tabla, filas: [], error: e }; });
    }
    function botonReintentar() {
      return h('li', {}, h('button', { type: 'button', class: 'boton secundario buscador-reintentar', onclick: function () { campo.focus(); buscar(); } }, 'Reintentar la búsqueda'));
    }
    Promise.all([en('albaranes'), en('facturas'), en('tickets')]).then(function (rs) {
      if (mio !== turno || capaBuscador !== capa) return;
      var mirados = rs.filter(function (x) { return !x.fuera; }), fallidos = mirados.filter(function (x) { return x.error; });
      var todos = [].concat.apply([], rs.map(function (x) { return x.filas; })), lleno = rs.some(function (x) { return x.filas.length >= POR_TIPO_BUSCADOR; });
      estado.classList.toggle('aviso-buscador', fallidos.length > 0);
      if (fallidos.length && fallidos.length === mirados.length) {
        estado.textContent = 'No se ha podido buscar. ' + mensajeError(fallidos[0].error);
        lista.appendChild(botonReintentar());
        return;
      }
      var parcial = !fallidos.length ? '' : ' No se ha podido buscar en ' + fallidos.map(function (x) { return x.tabla; }).join(' ni en ') + ': puede faltar algo.';
      estado.textContent = (!todos.length ? 'No se ha encontrado nada con «' + b + '».'
        : todos.length + (todos.length === 1 ? ' documento' : ' documentos') + (lleno ? ' (los más recientes de cada tipo; escribe más para afinar)' : '')) + parcial;
      var modo = S.mostrarComo;          // (9-dic-2026) el dato elegido en «Nombre» va delante, en negrita
      todos.forEach(function (x) {
        var dato = modo !== 'nombre' ? valorComo(x.hoja, x.fila, modo) : '';
        // (2-dic-2026, auditoría) con la empresa del grupo: dos documentos con el mismo nombre se distinguen de un vistazo
        lista.appendChild(h('li', {}, h('button', { type: 'button', class: 'boton enlace enlace-doc buscador-resultado', onclick: function () {
          cerrarBuscador(); abrirDocumento(x.fila.id_doc, x.hoja, x.fila.empresa);
        } }, [cajaMiniatura(x.hoja, x.fila.id_doc, x.hoja === 'tickets' ? x.fila.hash_sha256 : null), dato ? h('b', { class: 'valor-como' }, dato + ' · ') : null,
          etiquetaDocumento(x.hoja, x.fila, x.fila.id_doc), x.fila.empresa ? h('span', { class: 'empresa-resultado' }, texto(x.fila.empresa)) : null])));
      });
      // (9-dic-2026) Si hay más de los que caben, «Ver los N en Facturas/Albaranes»: abre la lista con la misma búsqueda, en todas las empresas
      rs.forEach(function (x) {
        if (x.tabla === 'tickets' || !x.total || x.total <= x.filas.length) return;
        var que = campo.value.trim();
        lista.appendChild(h('li', {}, h('button', { type: 'button', class: 'boton secundario buscador-ver-todos', 'data-tabla': x.tabla, onclick: function () {
          cerrarBuscador();
          var extra = { buscar: que, todasEmpresas: true, sentido: '', pagina: 1 };
          if (S.vista === x.tabla) { Object.assign(S, extra); S.firmaDatos = null; cargar(true); } else irA(x.tabla, extra);
        } }, 'Ver los ' + x.total + ' en ' + (x.tabla === 'facturas' ? 'Facturas' : 'Albaranes'))));
      });
      if (fallidos.length) lista.appendChild(botonReintentar());
      ponerMiniaturas(lista);
    });
  }
  campo.addEventListener('input', function () { clearTimeout(temporizador); temporizador = setTimeout(buscar, 300); });
  capa.addEventListener('mousedown', function (e) { if (e.target === capa) cerrarBuscador(); });
  capa.addEventListener('keydown', function (e) {
    var botones = [].slice.call(lista.querySelectorAll('button')), i = botones.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); (botones[i + 1] || botones[0] || campo).focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); (i > 0 ? botones[i - 1] : campo).focus(); }
    else if (e.key === 'Enter' && document.activeElement === campo) { e.preventDefault(); if (botones[0]) botones[0].click(); }
    else if (e.key === 'Tab') {                                   // el foco no se sale de la ventana del buscador
      var el = [].slice.call(capa.querySelectorAll('button, input')), primero = el[0], ultimo = el[el.length - 1];
      if (e.shiftKey && document.activeElement === primero) { e.preventDefault(); ultimo.focus(); } else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primero.focus(); }
    }
  });
  capa._antes = document.activeElement;
  capaBuscador = capa; document.body.appendChild(capa); campo.focus();
}
document.addEventListener('keydown', function (e) {
  if (capaRapida) {
    var hecho = true, enBoton = e.target && e.target.closest && e.target.closest('#vistaRapida button');
    if (e.key === 'Tab') {
      var bs = [].slice.call(capaRapida.querySelectorAll('button:not([disabled])')), k = bs.indexOf(document.activeElement);
      if (bs.length) (e.shiftKey ? bs[k <= 0 ? bs.length - 1 : k - 1] : bs[(k + 1) % bs.length]).focus();
    }
    else if (enBoton && (e.key === 'Enter' || e.key === ' ')) hecho = false;
    else if (e.key === 'Escape' || e.key === ' ') cerrarVistaRapida();
    else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') capaRapida._mover(1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') capaRapida._mover(-1);
    else if (e.key === 'Enter') capaRapida._abrir();
    else hecho = false;
    if (hecho) { e.preventDefault(); e.stopPropagation(); }
    return;
  }
  if (capaBuscador) { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cerrarBuscador(); } return; }
  if (preguntaAbierta || !S.rol || S.denegado) return;
  var conFicha = document.getElementById('modal').classList.contains('abierto');
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); if (!conFicha) abrirBuscador(); return; }
  if (conFicha) return;
  // (2-dic-2026, accesibilidad) la vista rápida solo salía con el ratón encima: con el foco en una fila, la tecla V la enseña
  if ((e.key === 'v' || e.key === 'V') && !e.ctrlKey && !e.metaKey && !e.altKey && e.target && e.target.matches && e.target.matches('.abrir-fila') && e.target.closest('tr')) {
    e.preventDefault(); vistaRapida(e.target.closest('tr')); return;
  }
  if (e.key === ' ' && !e.ctrlKey && !e.metaKey && !e.altKey && filaBajoElRaton && filaBajoElRaton.isConnected && Date.now() - ultimoRatonEnFila < 4000
      && filaBajoElRaton.matches(':hover') && !(e.target && e.target.closest && e.target.closest('input,textarea,select,[contenteditable]'))
      // (2-dic-2026, accesibilidad) con el foco en un botón o un enlace que NO es de esa fila, la barra pulsa ese botón, como siempre
      && !(e.target && e.target.closest && e.target.closest('button,a,[role=button],summary') && !filaBajoElRaton.contains(e.target))) {
    e.preventDefault(); e.stopPropagation(); vistaRapida(filaBajoElRaton);
  }
}, true);
(function () { var b = document.getElementById('btnBuscar'); if (b) b.addEventListener('click', abrirBuscador); })();
(function () { var b = document.getElementById('btnPlegar'); if (b) b.addEventListener('click', alternarMenu); })();   // (3-dic-2026) plegar el menú lateral
// (2-dic-2026, auditoría) En el móvil no hay ratón encima ni barra espaciadora: tocar la MINIATURA de una fila (si tiene
// imagen) abre la vista rápida de la copia tachada; tocar el resto de la fila abre la ficha, como siempre.
var ultimoToque = 0;
document.addEventListener('pointerdown', function (e) { if (e.pointerType === 'touch' || e.pointerType === 'pen') ultimoToque = Date.now(); }, true);
document.addEventListener('click', function (e) {
  if (Date.now() - ultimoToque > 1500 || !e.target || !e.target.closest) return;
  var mini = e.target.closest('tr.abrible .abrir-fila .mini'), tr = mini && mini.closest('tr.abrible');
  if (!tr || !mini.querySelector('img') || capaRapida || document.getElementById('modal').classList.contains('abierto')) return;
  e.preventDefault(); e.stopPropagation(); vistaRapida(tr);
}, true);

// =====================================================================
// EL PDF DEL VIAJE (30-nov-2026, petición de la persona). Hasta ahora, por cada viaje, alguien juntaba los papeles, les
// escribía la referencia de facturación del cliente, los escaneaba en un PDF llamado como la referencia («722457.pdf») y lo
// mandaba por correo al cliente. Ahora el pack tiene un botón que hace ese PDF: todos los papeles del viaje (primero el que
// se factura), cada hoja con «Ref. facturación: 722457» escrita en una franja blanca AÑADIDA arriba (nunca encima de nada), y
// el archivo se llama como la referencia. No se envía a nadie: se descarga y la persona lo adjunta a su correo.
//   - Se hace en ESTE navegador, con los ORIGINALES: no sale a ningún otro sitio ni se guarda en la web.
//   - Son los originales, sin tachar: es una DESCARGA. Cada papel queda apuntado en el historial como «Descargar documento»
//     con la función de siempre, que solo deja al Administrador (por eso el botón solo lo ve él). No rebajarlo sin un sí expreso.
//   - Los papeles que ya no están en la web se piden al ordenador, como en la ficha («Traer del ordenador»).
//   - El original no se toca. Las hojas van como imagen (como un escaneo): PDF con pdf.js, fotos tal cual, giradas como se
//     dejaron en el visor.
// =====================================================================
var ETIQUETA_REFERENCIA = 'Ref. facturación:';     // la misma que sello_referencia.py
var LADO_PDF_VIAJE = 1700;                  // puntos del lado largo de cada hoja (se lee e imprime bien y pesa poco)
var CALIDAD_PDF_VIAJE = 0.8;
var HOJAS_MAXIMAS_VIAJE = 60;               // tope de hojas de TODO el viaje: se comprueba antes de dibujar cada archivo
var BYTES_MAXIMOS_PAPEL_VIAJE = 30e6;       // un archivo más grande no se abre (el almacén admite 25 MB por archivo)
var PUNTOS_MAXIMOS_FOTO_VIAJE = 80e6;       // una foto con más puntos que estos no se abre (protege la memoria del navegador)
var REFERENCIA_PARA_NOMBRE = /^[0-9A-Za-z][0-9A-Za-z._-]{0,23}$/;      // solo así se usa como nombre del archivo
function referenciaDelViaje(papeles) {
  for (var i = 0; i < papeles.length; i++) { var r = texto(papeles[i].referencia_facturacion).replace(/\s+/g, ' ').trim(); if (r) return r.slice(0, 24); }
  return '';
}
function lienzo(ancho, alto) { var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(ancho)); c.height = Math.max(1, Math.round(alto)); return c; }
// La hoja con la referencia escrita en una franja blanca añadida arriba (sin referencia, la hoja tal cual). Devuelve el JPEG.
function hojaParaElViaje(dibujo, referencia) {
  var franja = referencia ? Math.max(34, Math.round(Math.max(dibujo.width, dibujo.height) * 0.03)) : 0;
  var c = lienzo(dibujo.width, dibujo.height + franja), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(dibujo, 0, franja);
  if (referencia) {
    g.fillStyle = '#000'; g.textBaseline = 'middle'; g.textAlign = 'right';
    g.font = 'bold ' + Math.round(franja * 0.62) + 'px Arial, Helvetica, sans-serif';
    g.fillText(ETIQUETA_REFERENCIA + ' ' + referencia, c.width - Math.round(franja * 0.5), franja / 2, c.width - franja);
  }
  return new Promise(function (bien, mal) {
    c.toBlob(function (b) {
      if (!b) { mal(new Error('No se ha podido preparar una hoja del PDF.')); return; }
      b.arrayBuffer().then(function (buf) { bien({ jpeg: new Uint8Array(buf), ancho: c.width, alto: c.height }); }, mal);
    }, 'image/jpeg', CALIDAD_PDF_VIAJE);
  });
}
// Un PDF sencillo con una imagen JPEG por hoja (lo mismo que hace un escáner). Sin librerías: el formato es corto.
function pdfDeHojas(hojas) {
  var trozos = [], pos = 0, sitio = [], cod = new TextEncoder();
  function txt(s) { var b = cod.encode(s); trozos.push(b); pos += b.length; }
  function objeto(n, cuerpo) { sitio[n] = pos; txt(n + ' 0 obj\n' + cuerpo + '\nendobj\n'); }
  trozos.push(new Uint8Array([37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 226, 227, 207, 211, 10])); pos += 15;     // «%PDF-1.4» y la marca de archivo binario
  objeto(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objeto(2, '<< /Type /Pages /Count ' + hojas.length + ' /Kids [' + hojas.map(function (_, i) { return (3 + 3 * i) + ' 0 R'; }).join(' ') + '] >>');
  hojas.forEach(function (hj, i) {
    var pag = 3 + 3 * i, cont = pag + 1, img = pag + 2;
    var W = hj.ancho > hj.alto ? 842 : 595, H = Math.round(W * hj.alto / hj.ancho * 100) / 100;        // ancho de un A4 (de pie o tumbado)
    objeto(pag, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + W + ' ' + H + '] /Resources << /XObject << /Im0 ' + img + ' 0 R >> >> /Contents ' + cont + ' 0 R >>');
    var dibujo = 'q ' + W + ' 0 0 ' + H + ' 0 0 cm /Im0 Do Q';
    objeto(cont, '<< /Length ' + dibujo.length + ' >>\nstream\n' + dibujo + '\nendstream');
    sitio[img] = pos;
    txt(img + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + hj.ancho + ' /Height ' + hj.alto + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + hj.jpeg.length + ' >>\nstream\n');
    trozos.push(hj.jpeg); pos += hj.jpeg.length;
    txt('\nendstream\nendobj\n');
  });
  var total = 2 + 3 * hojas.length, tabla = pos;
  txt('xref\n0 ' + (total + 1) + '\n0000000000 65535 f \n');
  for (var n = 1; n <= total; n++) txt(('0000000000' + sitio[n]).slice(-10) + ' 00000 n \n');
  txt('trailer\n<< /Size ' + (total + 1) + ' /Root 1 0 R >>\nstartxref\n' + tabla + '\n%%EOF\n');
  return new Blob(trozos, { type: 'application/pdf' });
}
// Las hojas (dibujos) de un archivo original: un PDF, hoja a hoja; una foto, una sola. Giradas como se dejaron en el visor.
// (revisión de seguridad, 30-nov-2026) Nunca se tienen todas las hojas en memoria: cada una se entrega con conCadaHoja() nada
// más dibujarla, y ANTES de dibujar ninguna se mira que el archivo quepa en lo que queda del tope del viaje (quedan). Un PDF
// de cientos de páginas (puede llegar por correo de cualquiera) se rechaza sin abrir ni una hoja. Devuelve cuántas ha entregado.
async function dibujosDelArchivo(datos, nombre, quedan, conCadaHoja) {
  var giro = 0; try { giro = (Number(localStorage.getItem(claveDelGiro(nombre))) || 0) % 360; } catch (e) { giro = 0; }
  if (/\.pdf$/i.test(nombre)) {
    // (siempre con opcionesPdf: sin «eval», sin WebAssembly y sin XFA, como en el visor)
    var pdfjs = await prepararPdf(), doc = await pdfjs.getDocument(opcionesPdf(new Uint8Array(await datos.arrayBuffer()))).promise;
    try {
      if (doc.numPages > quedan) throw new Error('tiene ' + doc.numPages + ' páginas y el PDF del viaje admite ' + HOJAS_MAXIMAS_VIAJE + ' hojas en total');
      for (var n = 1; n <= doc.numPages; n++) {
        var pagina = await doc.getPage(n), base = pagina.getViewport({ scale: 1, rotation: (pagina.rotate + giro) % 360 });
        var v = pagina.getViewport({ scale: LADO_PDF_VIAJE / Math.max(base.width, base.height), rotation: (pagina.rotate + giro) % 360 });
        var c = lienzo(v.width, v.height), g = c.getContext('2d');
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
        await pagina.render({ canvasContext: g, viewport: v }).promise;
        await conCadaHoja(c);
        c.width = c.height = 1;                                  // suelta la memoria de la hoja ya entregada
        if (pagina.cleanup) pagina.cleanup();
      }
      return doc.numPages;
    } finally { cerrarPdf(doc); }
  }
  if (!/\.(jpe?g|png|webp|gif|bmp)$/i.test(nombre)) throw new Error('no es un PDF ni una foto');
  if (quedan < 1) throw new Error('el PDF del viaje admite ' + HOJAS_MAXIMAS_VIAJE + ' hojas en total');
  var url = URL.createObjectURL(datos);
  try {
    var foto = await new Promise(function (bien, mal) { var im = new Image(); im.onload = function () { bien(im); }; im.onerror = function () { mal(new Error('la foto no se puede abrir')); }; im.src = url; });
    if (foto.naturalWidth * foto.naturalHeight > PUNTOS_MAXIMOS_FOTO_VIAJE) throw new Error('la foto es demasiado grande');
    var escala = Math.min(1, LADO_PDF_VIAJE / Math.max(foto.naturalWidth, foto.naturalHeight)), w = foto.naturalWidth * escala, a = foto.naturalHeight * escala;
    var tumbada = giro === 90 || giro === 270, lz = lienzo(tumbada ? a : w, tumbada ? w : a), gg = lz.getContext('2d');
    gg.fillStyle = '#fff'; gg.fillRect(0, 0, lz.width, lz.height);
    gg.translate(lz.width / 2, lz.height / 2); gg.rotate(giro * Math.PI / 180); gg.drawImage(foto, -w / 2, -a / 2, w, a);
    await conCadaHoja(lz);
    lz.width = lz.height = 1;
    return 1;
  } finally { URL.revokeObjectURL(url); }
}
// Hace y descarga el PDF de un viaje. papeles: el que se factura y los que van con él (filas de albaranes). progreso(texto).
async function descargarPdfDelViaje(empresa, papeles, progreso) {
  var referencia = referenciaDelViaje(papeles), hojas = [];
  for (var i = 0; i < papeles.length; i++) {
    var id = papeles[i].id_doc;
    progreso('Preparando el papel ' + (i + 1) + ' de ' + papeles.length + '…');
    var archivo = (await localizarArchivos(empresa, 'albaranes', id)).original;
    if (!archivo) throw new Error('El albarán ' + id + ' no tiene su archivo guardado: no se puede meter en el PDF.');
    if (!archivo.enWeb) archivo = await traerDelOrdenador(archivo.pedido, archivo.buscar, progreso);
    await rpc('panel_registrar_acceso_archivo', { p_id: id, p_tipo: 'original', p_accion: 'Descargar documento' });     // (solo el Administrador; queda en el historial)
    var r = await sb.storage.from('documentos').download(archivo.ruta);
    if (r.error) throw new Error('No se ha podido descargar el archivo del albarán ' + id + '.');
    if (r.data && r.data.size > BYTES_MAXIMOS_PAPEL_VIAJE) throw new Error('El archivo del albarán ' + id + ' pesa demasiado para meterlo en el PDF del viaje.');
    try { await dibujosDelArchivo(r.data, archivo.nombre, HOJAS_MAXIMAS_VIAJE - hojas.length, async function (dibujo) { hojas.push(await hojaParaElViaje(dibujo, referencia)); }); }
    catch (e) { throw new Error('El archivo del albarán ' + id + ' no se puede meter en el PDF (' + (e && e.message || 'no se puede abrir') + ').'); }
  }
  if (!hojas.length) throw new Error('No hay ninguna hoja que poner en el PDF.');
  var nombre = (REFERENCIA_PARA_NOMBRE.test(referencia) ? referencia : 'viaje_' + papeles[0].id_doc) + '.pdf';
  var url = URL.createObjectURL(pdfDeHojas(hojas)), a = h('a', { href: url, download: nombre });
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 20000);
  return { nombre: nombre, hojas: hojas.length, referencia: referencia };
}
// El botón, para el pack desplegado de la lista (solo el Administrador: es una descarga de originales)
function botonPdfDelViaje(empresa, papeles) {
  if (S.rol !== 'Administrador') return null;
  var estado = h('span', { class: 'sub', role: 'status' }), referencia = referenciaDelViaje(papeles);
  var boton = h('button', { type: 'button', class: 'boton descarga pdf-viaje', title: 'Un solo PDF con todos los papeles de este viaje' +
    (referencia ? ', con la referencia ' + referencia + ' escrita en cada hoja' : '') + ', para adjuntarlo al correo del cliente', onclick: function (e) {
    e.stopPropagation(); boton.disabled = true; estado.textContent = 'Preparando…';
    descargarPdfDelViaje(empresa, papeles, function (t) { estado.textContent = t; }).then(function (r) {
      estado.textContent = 'Descargado: ' + r.nombre + ' (' + r.hojas + (r.hojas === 1 ? ' hoja' : ' hojas') + ')' +
        (r.referencia ? '' : '. Este viaje no tiene referencia de facturación: el PDF va sin ella.');
    }, function (err) { estado.textContent = mensajeError(err); }).then(function () { boton.disabled = false; });
  } }, 'Descargar el PDF del viaje');
  return h('p', { class: 'pdf-del-viaje' }, [boton, ' ', estado]);
}

// (3-dic-2026, segunda pasada del diseño) Con el teclado del móvil abierto, el campo en el que se escribe no se queda
// tapado por el pie de la ficha ni por «Datos / Documento»: si queda fuera, la ficha se desplaza lo justo. (Chrome encoge
// la página al abrir el teclado: viewport «interactive-widget=resizes-content»; Safari ya sube el campo por su cuenta.)
function campoALaVista(el) {
  var caja = document.getElementById('caja');
  if (!el || !caja || !caja.contains(el) || !/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) return;
  if (!window.matchMedia || !window.matchMedia('(max-width:960px), (max-height:560px)').matches) return;
  var pie = caja.querySelector('.pie-revision'), alt = caja.querySelector('.alternar-ficha');
  var alto = window.visualViewport ? window.visualViewport.height + window.visualViewport.offsetTop : window.innerHeight;
  var arriba = Math.max(caja.getBoundingClientRect().top, alt && alt.offsetParent ? alt.getBoundingClientRect().bottom : 0) + 8;
  var abajo = Math.min(alto, pie && pie.offsetParent ? pie.getBoundingClientRect().top : alto) - 8;
  var etiqueta = el.closest('label') || el, r = etiqueta.getBoundingClientRect(), c = el.getBoundingClientRect();
  if (c.bottom > abajo) caja.scrollTop += c.bottom - abajo;
  else if (r.top < arriba) caja.scrollTop -= Math.min(arriba - r.top, abajo - c.bottom);
}
document.addEventListener('focusin', function (e) {
  if (!document.getElementById('modal').classList.contains('abierto')) return;
  var el = e.target; setTimeout(function () { campoALaVista(el); }, 60); setTimeout(function () { if (document.activeElement === el) campoALaVista(el); }, 400);
});
(function () {
  function reajustar() { var a = document.activeElement; if (a && document.getElementById('modal').classList.contains('abierto')) campoALaVista(a); }
  if (window.visualViewport) window.visualViewport.addEventListener('resize', reajustar);
  window.addEventListener('resize', reajustar);
})();

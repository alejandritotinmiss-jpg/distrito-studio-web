/* Catálogos · Distrito Studio — la app.
   Datos (catálogos e imágenes en IndexedDB), lienzo editable, editor de fichas y el asistente del chat.
   Las órdenes del chat las entiende js/asistente.js; aquí se ejecutan. */
(function () {
  'use strict';

  const A = window.CatalogoAsistente;
  const L = window.CatalogoLienzo;
  const DB = window.CatalogoAlmacen;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);
  const esc = L.esc;
  const EXT_IMAGEN = /\.(jpe?g|jfif|pjpeg|pjp|png|apng|gif|webp|avif|svg|bmp|ico|cur|tiff?|heic|heif|jxl)(?:$|[?#])/i;
  const ESTILO_BASE = { diseno: 'cuadricula', columnas: 3, acento: '#8039fb', tema: 'claro', proporcion: '1/1', ajuste: 'cover', moneda: 'COP', mostrarPrecios: true };
  const MUESTRAS = ['#8039fb', '#111111', '#d62828', '#ea580c', '#eab308', '#15803d', '#0d9488', '#1d4ed8', '#ec4899', '#7c4a1e'];

  const estado = {
    catalogos: [],
    actualId: null,
    filtro: '',
    historial: [],     // pasos para deshacer: { id, antes: JSON | null, etiqueta, t }
    adjuntos: [],      // imágenes listas en el redactor del chat
    cargando: 0,       // imágenes que aún se están leyendo
    pendiente: null,   // lo que el asistente quedó esperando
    ultimoId: null,    // última ficha tocada («ponle…»)
    editando: null,    // { id, sel, antes }
  };
  const registros = new Map(); // id de imagen → { id, nombre, tipo, blob? , url? }
  const urls = new Map();      // id de imagen → URL del objeto

  /* ======================= Datos ======================= */

  const actual = () => estado.catalogos.find((c) => c.id === estado.actualId) || null;
  const fichaPorId = (id) => (actual() ? actual().items.find((i) => i.id === id) : null);
  const sust = (cat = actual()) => (cat && cat.sustantivo) || 'producto';
  const Sust = (cat) => A.capitalizar(sust(cat));
  const fichasPalabra = (n, cat) => `${n} ${n === 1 ? sust(cat) : A.plural(sust(cat))}`;
  const imagenesPalabra = (n) => (n === 1 ? 'la imagen' : `las ${n} imágenes`);
  const refImagen = (reg) => ({ id: reg.id, ajuste: null, foco: [50, 50] });

  function nuevoCatalogo(nombre, plantilla = {}) {
    return {
      id: uid(), nombre: nombre || 'Nuevo catálogo', descripcion: '',
      sustantivo: plantilla.sustantivo || 'producto', campos: [...(plantilla.campos || [])],
      creado: Date.now(), actualizado: Date.now(), estilo: { ...ESTILO_BASE }, portada: null, logo: null, items: [],
    };
  }
  function nuevaFicha(datos = {}) {
    return {
      id: uid(), nombre: datos.nombre || '', precio: datos.precio == null ? null : datos.precio,
      descripcion: datos.descripcion || '', categoria: datos.categoria || '', extras: { ...(datos.extras || {}) },
      imagenes: (datos.imagenes || []).map((r) => ({ ...r })), creado: Date.now(),
    };
  }

  function guardar(cat) {
    DB.guardarCatalogo(JSON.parse(JSON.stringify(cat))).catch((e) => aviso('No se pudo guardar: ' + (e && e.message ? e.message : e)));
  }

  function apuntar(id, antes, etiqueta) {
    estado.historial.push({ id, antes, etiqueta, t: Date.now() });
    if (estado.historial.length > 80) estado.historial.shift();
    $('#deshacer').disabled = false;
  }

  /** Cambia el catálogo abierto dejando un paso para deshacer. `agrupar` junta cambios seguidos (deslizadores). */
  function modificar(etiqueta, fn, { agrupar = false, pintar: repintar = true } = {}) {
    const cat = actual();
    if (!cat) return;
    const ultimo = estado.historial[estado.historial.length - 1];
    if (!(agrupar && ultimo && ultimo.id === cat.id && ultimo.etiqueta === etiqueta && Date.now() - ultimo.t < 2500)) {
      apuntar(cat.id, JSON.stringify(cat), etiqueta);
    } else ultimo.t = Date.now();
    fn(cat);
    cat.actualizado = Date.now();
    guardar(cat);
    if (repintar) pintar();
  }

  async function deshacer() {
    const paso = estado.historial.pop();
    $('#deshacer').disabled = !estado.historial.length;
    if (!paso) { aviso('No hay nada que deshacer.'); return null; }
    const i = estado.catalogos.findIndex((c) => c.id === paso.id);
    if (paso.antes === null) {
      if (i >= 0) estado.catalogos.splice(i, 1);
      await DB.borrarCatalogo(paso.id);
      if (estado.actualId === paso.id) estado.actualId = estado.catalogos[0] ? estado.catalogos[0].id : null;
    } else {
      const cat = JSON.parse(paso.antes);
      if (i >= 0) estado.catalogos[i] = cat; else estado.catalogos.unshift(cat);
      estado.actualId = cat.id;
      guardar(cat);
    }
    if (estado.editando) cerrarEditor(false);
    pintar();
    return paso.etiqueta;
  }

  function crearCatalogo(nombre, plantilla) {
    const cat = nuevoCatalogo(nombre, plantilla || A.plantillaPara(nombre || ''));
    estado.catalogos.unshift(cat);
    estado.actualId = cat.id;
    estado.filtro = '';
    estado.ultimoId = null;
    apuntar(cat.id, null, 'crear catálogo');
    guardar(cat);
    pintar();
    return cat;
  }

  function borrarCatalogo() {
    const cat = actual();
    if (!cat) return;
    apuntar(cat.id, JSON.stringify(cat), 'eliminar catálogo');
    estado.catalogos = estado.catalogos.filter((c) => c.id !== cat.id);
    estado.actualId = estado.catalogos[0] ? estado.catalogos[0].id : null;
    DB.borrarCatalogo(cat.id);
    pintar();
    return cat;
  }

  function duplicarCatalogo() {
    const original = actual();
    if (!original) return;
    const copia = JSON.parse(JSON.stringify(original));
    copia.id = uid();
    copia.nombre = original.nombre + ' (copia)';
    copia.items.forEach((it) => { it.id = uid(); });
    copia.creado = copia.actualizado = Date.now();
    estado.catalogos.unshift(copia);
    estado.actualId = copia.id;
    apuntar(copia.id, null, 'duplicar catálogo');
    guardar(copia);
    pintar();
    return copia;
  }

  /* ======================= Imágenes ======================= */

  function urlDe(ref) {
    if (!ref) return '';
    const r = registros.get(ref.id);
    if (!r) return '';
    if (r.url) return r.url;
    if (!urls.has(r.id)) urls.set(r.id, URL.createObjectURL(r.blob));
    return urls.get(r.id);
  }

  const nombreDeUrl = (url) => {
    if (/^data:/i.test(url)) return 'imagen-pegada';
    try { return decodeURIComponent(new URL(url).pathname.split('/').pop() || 'imagen'); } catch (e) { return 'imagen'; }
  };

  const esImagen = (archivo) => (archivo.type && archivo.type.startsWith('image/')) || EXT_IMAGEN.test(archivo.name || '');

  async function guardarRegistro(reg) {
    await DB.guardarImagen(reg);
    registros.set(reg.id, reg);
    return reg;
  }

  /** Comprueba que un enlace se pueda mostrar como imagen (aunque no deje copiarla). */
  function cargaComoImagen(url) {
    return new Promise((resolver) => {
      const img = new Image();
      const t = setTimeout(() => resolver(false), 20000);
      img.onload = () => { clearTimeout(t); resolver(true); };
      img.onerror = () => { clearTimeout(t); resolver(false); };
      img.referrerPolicy = 'no-referrer';
      img.src = url;
    });
  }

  /**
   * Importa archivos, blobs o enlaces y devuelve sus registros. Se guarda el archivo original tal cual.
   * Si un enlace no deja descargar la imagen (CORS), se guarda el enlace y se muestra desde su sitio.
   */
  async function importar(fuentes) {
    const listos = [];
    const rechazados = [];
    for (const f of fuentes) {
      try {
        if (typeof f === 'string') {
          const url = f.trim();
          let reg = null;
          try {
            const control = new AbortController();
            const t = setTimeout(() => control.abort(), 20000);
            const r = await fetch(url, { mode: 'cors', signal: control.signal, referrerPolicy: 'no-referrer' });
            clearTimeout(t);
            if (r.ok) {
              const blob = await r.blob();
              if ((blob.type && blob.type.startsWith('image/')) || EXT_IMAGEN.test(url)) {
                reg = { id: uid(), nombre: nombreDeUrl(url), tipo: blob.type, blob, origen: /^data:/i.test(url) ? '' : url, creado: Date.now() };
              }
            }
          } catch (e) { /* el sitio no deja copiarla: se intenta enlazar */ }
          if (!reg && !/^data:/i.test(url) && await cargaComoImagen(url)) {
            reg = { id: uid(), nombre: nombreDeUrl(url), tipo: '', url, creado: Date.now() };
          }
          if (reg) listos.push(await guardarRegistro(reg)); else rechazados.push(nombreDeUrl(url));
        } else if (f && esImagen(f)) {
          const nombre = f.name || 'imagen-pegada.' + ((f.type || 'image/png').split('/')[1] || 'png').replace('+xml', '');
          listos.push(await guardarRegistro({ id: uid(), nombre, tipo: f.type || '', blob: f, creado: Date.now() }));
        } else if (f) {
          rechazados.push(f.name || 'archivo');
        }
      } catch (e) {
        rechazados.push((f && f.name) || String(f).slice(0, 60));
      }
    }
    if (rechazados.length) {
      aviso(`No pude leer como imagen: ${rechazados.slice(0, 3).join(', ')}${rechazados.length > 3 ? '…' : ''}`);
    }
    return listos;
  }

  /** Saca imágenes de lo que se arrastra o pega: archivos, imágenes de otra web o enlaces. */
  function fuentesDe(dt, { textoComoEnlace = true } = {}) {
    if (!dt) return [];
    const archivos = [...(dt.files || [])];
    if (!archivos.length && dt.items) {
      for (const item of dt.items) if (item.kind === 'file') { const f = item.getAsFile(); if (f) archivos.push(f); }
    }
    if (archivos.length) return archivos;
    const html = dt.getData && dt.getData('text/html');
    if (html) {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const srcs = [...doc.querySelectorAll('img')].map((i) => i.getAttribute('src')).filter((s) => s && /^(https?:|data:image\/)/i.test(s));
      if (srcs.length) return [...new Set(srcs)];
    }
    const lista = dt.getData && (dt.getData('text/uri-list') || (textoComoEnlace ? dt.getData('text/plain') : ''));
    if (lista) {
      const enlaces = lista.split(/\s+/).filter((u) => /^data:image\//i.test(u) || (/^https?:\/\//i.test(u) && (EXT_IMAGEN.test(u) || dt.types.includes('text/uri-list'))));
      if (enlaces.length) return enlaces;
    }
    return [];
  }
  const llevaImagenes = (dt) => dt && [...(dt.types || [])].some((t) => t === 'Files' || t === 'text/uri-list' || t === 'text/html');

  /** Borra del almacén las imágenes que ya no usa ningún catálogo (solo al arrancar: deshacer sigue funcionando). */
  async function limpiarHuerfanas(todas) {
    const usadas = new Set();
    for (const c of estado.catalogos) {
      if (c.portada) usadas.add(c.portada.id);
      if (c.logo) usadas.add(c.logo.id);
      c.items.forEach((it) => it.imagenes.forEach((r) => usadas.add(r.id)));
    }
    for (const r of todas) if (!usadas.has(r.id)) { registros.delete(r.id); DB.borrarImagen(r.id); }
  }

  /* ======================= Pintar ======================= */

  function pintar() {
    document.body.classList.toggle('sin-catalogo', !actual());
    pintarLateral();
    pintarLienzo();
    pintarBarra();
    pintarSugerencias();
  }

  function pintarLateral() {
    const ul = $('#lista-catalogos');
    ul.innerHTML = '';
    for (const c of estado.catalogos) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-current', String(c.id === estado.actualId));
      const portada = c.portada || (c.items.find((i) => i.imagenes.length) || { imagenes: [] }).imagenes[0];
      const src = portada ? urlDe(portada) : '';
      b.innerHTML = (src ? `<img class="miniatura" src="${esc(src)}" alt="">` : `<span class="miniatura" style="--acento-mini:${esc(c.estilo.acento)};color:${L.sobreAcento(c.estilo.acento)}">${esc((c.nombre || '?').charAt(0).toUpperCase())}</span>`) +
        `<span><strong>${esc(c.nombre)}</strong><small>${fichasPalabra(c.items.length, c)}</small></span>`;
      b.addEventListener('click', () => {
        estado.actualId = c.id; estado.filtro = ''; estado.ultimoId = null; estado.pendiente = null;
        document.body.classList.remove('lateral-abierto');
        pintar();
      });
      li.append(b);
      ul.append(li);
    }
  }

  function pintarLienzo() {
    const cat = actual();
    const lienzo = $('#lienzo');
    $('#bienvenida').hidden = !!cat;
    lienzo.hidden = !cat;
    if (!cat) { lienzo.innerHTML = ''; return; }
    lienzo.innerHTML = L.html(cat, {
      urlDe, editable: true, filtro: estado.filtro,
      vacio: `Este catálogo aún no tiene ${A.plural(sust(cat))}. Arrastra imágenes aquí, usa «+ Agregar» o pídeselo al asistente.`,
    });
  }

  function pintarBarra() {
    const cat = actual();
    $('#agregar-ficha').textContent = '+ Agregar ' + sust(cat);
    $('#deshacer').disabled = !estado.historial.length;
    if ($('#buscar').value !== estado.filtro) $('#buscar').value = estado.filtro;
    if ($('#menu-apariencia').open) pintarApariencia();
  }

  function resaltar(ids) {
    requestAnimationFrame(() => {
      const tarjetas = ids.map((id) => $(`.lz-ficha[data-id="${CSS.escape(id)}"]`)).filter(Boolean);
      tarjetas.forEach((t) => t.classList.add('lz-ficha--nueva'));
      if (tarjetas[0]) tarjetas[0].scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'nearest' });
    });
  }

  let avisoTemporizador;
  function aviso(texto, accion) {
    const el = $('#aviso');
    el.innerHTML = `<span>${esc(texto)}</span>`;
    if (accion) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = accion.texto;
      b.addEventListener('click', () => { el.hidden = true; accion.fn(); });
      el.append(b);
    }
    el.hidden = false;
    clearTimeout(avisoTemporizador);
    avisoTemporizador = setTimeout(() => { el.hidden = true; }, accion ? 7000 : 4500);
  }

  /* ---------- Apariencia ---------- */

  function pintarApariencia() {
    const cat = actual();
    if (!cat) return;
    const e = cat.estilo;
    const radio = (nombre, valor, texto) => `<label><input type="radio" name="${nombre}" value="${valor}"${String(e[nombre]) === String(valor) ? ' checked' : ''}><span>${texto}</span></label>`;
    const panel = $('#panel-apariencia');
    panel.innerHTML = `
      <fieldset class="ajuste"><legend>Diseño</legend><div class="segmentos">${radio('diseno', 'cuadricula', 'Cuadrícula')}${radio('diseno', 'lista', 'Lista')}${radio('diseno', 'revista', 'Revista')}</div></fieldset>
      <div class="ajuste"><span class="ajuste-titulo" id="t-columnas">Columnas</span><div class="fila-ajuste"><input type="range" min="1" max="6" step="1" name="columnas" value="${e.columnas}" aria-labelledby="t-columnas"><output>${e.columnas}</output></div></div>
      <div class="ajuste ajustes"><label class="ajuste-titulo" for="a-proporcion">Forma de las imágenes</label>
        <select id="a-proporcion" name="proporcion">
          ${[['1/1', 'Cuadradas'], ['4/5', 'Verticales'], ['3/4', 'Verticales altas'], ['4/3', 'Horizontales'], ['16/9', 'Panorámicas'], ['auto', 'Como vienen (sin recortar el marco)']].map(([v, t]) => `<option value="${v}"${e.proporcion === v ? ' selected' : ''}>${t}</option>`).join('')}
        </select></div>
      <fieldset class="ajuste"><legend>Encaje de las imágenes</legend><div class="segmentos">${radio('ajuste', 'cover', 'Recortar para llenar')}${radio('ajuste', 'contain', 'Completas')}</div></fieldset>
      <fieldset class="ajuste"><legend>Color</legend><div class="muestras">${MUESTRAS.map((c) => `<button type="button" class="muestra" data-color="${c}" style="background:${c}" aria-label="Color ${c}" aria-pressed="${e.acento === c}"></button>`).join('')}<input type="color" name="acento" value="${esc(e.acento)}" aria-label="Elegir otro color"></div></fieldset>
      <fieldset class="ajuste"><legend>Fondo</legend><div class="segmentos">${radio('tema', 'claro', 'Claro')}${radio('tema', 'oscuro', 'Oscuro')}</div></fieldset>
      <div class="ajuste ajustes"><label class="ajuste-titulo" for="a-moneda">Precios</label>
        <div class="fila-ajuste"><select id="a-moneda" name="moneda">${[['COP', 'Pesos colombianos (COP)'], ['USD', 'Dólares (USD)'], ['EUR', 'Euros (EUR)'], ['MXN', 'Pesos mexicanos (MXN)'], ['PEN', 'Soles (PEN)']].map(([v, t]) => `<option value="${v}"${e.moneda === v ? ' selected' : ''}>${t}</option>`).join('')}</select></div>
        <label class="casilla"><input type="checkbox" name="mostrarPrecios"${e.mostrarPrecios !== false ? ' checked' : ''}> Mostrar precios</label></div>
      <div class="ajuste ajustes"><label class="ajuste-titulo" for="a-sustantivo">Cada ficha es un…</label><input type="text" id="a-sustantivo" name="sustantivo" value="${esc(cat.sustantivo)}" placeholder="producto, plato, obra…"></div>
      <div class="ajuste ajustes"><span class="ajuste-titulo">Campos extra de cada ficha</span>
        <div class="etiquetas-campos">${cat.campos.map((c, i) => `<span class="etiqueta-campo">${esc(c)}<button type="button" data-quitar-campo="${i}" aria-label="Quitar el campo ${esc(c)}">×</button></span>`).join('') || '<span class="pista">Ninguno todavía.</span>'}</div>
        <div class="nuevo-campo"><input type="text" id="a-nuevo-campo" placeholder="p. ej. Talla, Material, Año" aria-label="Nuevo campo"><button type="button" class="boton" id="a-agregar-campo">Añadir</button></div></div>`;
  }

  function aplicarEstilo(nombre, valor, agrupar) {
    modificar('apariencia: ' + nombre, (c) => {
      if (nombre === 'sustantivo') c.sustantivo = valor.trim() || 'producto';
      else c.estilo[nombre] = valor;
    }, { agrupar });
  }

  /* ======================= Chat ======================= */

  const mensajes = $('#mensajes');
  const campo = $('#campo');

  function formatear(texto) {
    return String(texto).split(/\n{2,}/).map((p) => '<p>' + esc(p).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>') + '</p>').join('');
  }

  function bajarChat() { requestAnimationFrame(() => { mensajes.scrollTop = mensajes.scrollHeight; }); }

  /** Mensaje del asistente, con botones opcionales (cada uno se puede pulsar una vez). */
  function decir(texto, { botones = [] } = {}) {
    const el = document.createElement('div');
    el.className = 'burbuja burbuja--asistente';
    el.innerHTML = formatear(texto);
    if (botones.length) {
      const fila = document.createElement('div');
      fila.className = 'opciones';
      for (const b of botones) {
        const boton = document.createElement('button');
        boton.type = 'button';
        boton.className = 'chip' + (b.principal ? ' chip--principal' : '');
        boton.textContent = b.texto;
        boton.addEventListener('click', async () => {
          if (!b.repetible) { $$('button', fila).forEach((x) => { x.disabled = true; }); boton.classList.add('chip--elegido'); }
          if (!b.conservar) estado.pendiente = null;
          await b.fn();
        });
        fila.append(boton);
      }
      el.append(fila);
    }
    mensajes.append(el);
    bajarChat();
    return el;
  }

  function mensajeUsuario(texto, adjuntos) {
    if (adjuntos.length) {
      const fila = document.createElement('div');
      fila.className = 'burbuja-imagenes';
      adjuntos.slice(0, 8).forEach((r) => {
        const img = document.createElement('img');
        img.src = urlDe({ id: r.id });
        img.alt = r.nombre;
        img.title = r.nombre;
        fila.append(img);
      });
      if (adjuntos.length > 8) fila.insertAdjacentHTML('beforeend', `<span class="mas">+${adjuntos.length - 8}</span>`);
      mensajes.append(fila);
    }
    if (texto) {
      const el = document.createElement('div');
      el.className = 'burbuja burbuja--usuario';
      el.textContent = texto;
      mensajes.append(el);
    }
    bajarChat();
  }

  function pintarAdjuntos() {
    const caja = $('#adjuntos');
    caja.hidden = !estado.adjuntos.length && !estado.cargando;
    caja.innerHTML = '';
    estado.adjuntos.forEach((r, i) => {
      const d = document.createElement('div');
      d.className = 'adjunto';
      d.innerHTML = `<img src="${esc(urlDe({ id: r.id }))}" alt="${esc(r.nombre)}" title="${esc(r.nombre)}"><button type="button" aria-label="Quitar ${esc(r.nombre)}">×</button>`;
      $('button', d).addEventListener('click', () => { estado.adjuntos.splice(i, 1); pintarAdjuntos(); });
      caja.append(d);
    });
    for (let i = 0; i < estado.cargando; i++) caja.insertAdjacentHTML('beforeend', '<div class="adjunto adjunto--cargando">Cargando…</div>');
  }

  async function adjuntarAlChat(fuentes) {
    if (!fuentes.length) return;
    abrirChat();
    estado.cargando += fuentes.length;
    pintarAdjuntos();
    const nuevos = await importar(fuentes);
    estado.cargando -= fuentes.length;
    estado.adjuntos.push(...nuevos);
    pintarAdjuntos();
    campo.focus();
  }

  function pintarSugerencias() {
    const cat = actual();
    let lista;
    if (!cat) lista = ['Crea un catálogo de ropa', 'Crea un menú para mi restaurante', '¿Qué puedes hacer?'];
    else if (!cat.items.length) lista = [`Agrega ${cat.sustantivo === 'plato' ? 'Bandeja paisa a 32.000' : 'Camiseta blanca a 45.000'}`, 'Cambia el color a verde', 'Fondo oscuro', 'Ayuda'];
    else lista = ['Ordena por precio', 'Ponlo en lista', 'Imágenes verticales', 'Descárgalo en PDF', 'Genera una página web', 'Resumen'];
    const caja = $('#sugerencias');
    caja.innerHTML = '';
    for (const s of lista) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = s;
      // Las que traen datos de ejemplo se dejan en el campo para editarlas; el resto se envían
      b.addEventListener('click', () => {
        if (/^Agrega /.test(s)) { campo.value = s; autoAltura(); campo.focus(); campo.setSelectionRange(7, s.length); } else enviar(s);
      });
      caja.append(b);
    }
  }

  function autoAltura() {
    campo.style.height = 'auto';
    campo.style.height = Math.min(campo.scrollHeight, 144) + 'px';
  }

  const contexto = (adjuntos) => {
    const cat = actual();
    return {
      hayCatalogo: !!cat,
      items: cat ? cat.items.map((i) => ({ id: i.id, nombre: i.nombre })) : [],
      campos: cat ? cat.campos : [],
      adjuntos,
      ultimoId: estado.ultimoId,
    };
  };

  async function enviar(textoDirecto) {
    const texto = String(textoDirecto != null ? textoDirecto : campo.value).trim();
    if (estado.cargando) { aviso('Espera un momento: aún estoy cargando las imágenes.'); return; }
    if (!texto && !estado.adjuntos.length) return;
    if (textoDirecto == null) { campo.value = ''; autoAltura(); }
    let adjuntos = estado.adjuntos.splice(0);
    pintarAdjuntos();
    const { urls: enlaces, resto } = A.extraerEnlaces(texto);
    mensajeUsuario(texto, adjuntos);
    const escribiendo = document.createElement('div');
    escribiendo.className = 'escribiendo';
    escribiendo.setAttribute('aria-label', 'El asistente está escribiendo');
    escribiendo.innerHTML = '<span></span><span></span><span></span>';
    mensajes.append(escribiendo);
    bajarChat();
    try {
      if (enlaces.length) adjuntos = adjuntos.concat(await importar(enlaces));
      await new Promise((r) => setTimeout(r, 250));
      escribiendo.remove();
      await procesar(resto, adjuntos);
    } catch (e) {
      escribiendo.remove();
      console.error(e);
      decir('Algo falló al hacer eso: ' + (e && e.message ? e.message : e) + '. Prueba otra vez o dímelo de otra forma.');
    }
  }

  const SI = /^(?:si|claro|dale|ok|okay|de una|hagale|hazlo|confirmo|listo|por favor|borralo|borrala|eliminalo|eliminala|adelante|va)\b/;
  const NO = /^(?:no|cancela|cancelar|mejor no|deja(?:lo)? asi|olvidalo|nada)\b/;

  async function procesar(texto, adjuntos) {
    const pendiente = estado.pendiente;
    estado.pendiente = null;
    const n = A.normalizar(texto).trim();
    if (pendiente) {
      if (pendiente.tipo === 'confirmar') {
        if (SI.test(n)) return pendiente.fn();
        if (NO.test(n)) return decir('Listo, no hice nada.');
      }
      if (pendiente.tipo === 'nombre' && texto && !adjuntos.length) {
        const otra = A.interpretar(texto, contexto(0));
        if (otra.length === 1 && ['proponer_item', 'no_entendido', 'abrir_item'].includes(otra[0].tipo)) {
          return ejecutarTodas([{ tipo: 'agregar_item', items: [A.fichaDesdeTexto(texto)], conImagenes: !!(pendiente.adjuntos && pendiente.adjuntos.length) }], pendiente.adjuntos || []);
        }
      }
      if (pendiente.tipo === 'imagenes' && !adjuntos.length) {
        if (NO.test(n)) return decir('Vale, dejé esas imágenes sin colocar.');
        adjuntos = pendiente.adjuntos;
        if (!n) return ACCIONES.preguntar_imagenes({}, adjuntos);
      }
    }
    if (!texto && !adjuntos.length) return;
    await ejecutarTodas(A.interpretar(texto, contexto(adjuntos.length)), adjuntos);
  }

  async function ejecutarTodas(acciones, adjuntos) {
    for (const accion of acciones) {
      const fn = ACCIONES[accion.tipo] || ACCIONES.no_entendido;
      await fn(accion, adjuntos);
    }
  }

  /* ---------- Ayudas para las acciones ---------- */

  function necesitaCatalogo() {
    if (actual()) return actual();
    const cat = crearCatalogo('Mi catálogo', {});
    decir('Como no había ningún catálogo abierto, creé **Mi catálogo**. Cámbiale el nombre cuando quieras (toca el título o dime «llama al catálogo …»).');
    return cat;
  }

  /** Convierte una referencia del intérprete en la ficha, o pregunta cuál si no está clara. */
  function resolver(ref, reintentar, buscado) {
    const cat = actual();
    if (!cat) { decir('Primero crea un catálogo: dime, por ejemplo, «crea un catálogo de zapatos».'); return null; }
    if (ref && ref.id) { const it = cat.items.find((i) => i.id === ref.id); if (it) return it; }
    if (ref && ref.ambiguos) {
      decir('¿Cuál de estas?', { botones: ref.ambiguos.map((id) => cat.items.find((i) => i.id === id)).filter(Boolean).map((it) => ({ texto: it.nombre || 'Sin nombre', fn: () => reintentar({ id: it.id }) })) });
      return null;
    }
    if (!cat.items.length) { decir(`El catálogo todavía no tiene ${A.plural(sust(cat))}.`); return null; }
    decir(`No encontré ${buscado ? `«${buscado}»` : 'esa ficha'}. ¿Es alguna de estas?`, {
      botones: cat.items.slice(0, 10).map((it, i) => ({ texto: `${i + 1}. ${it.nombre || 'Sin nombre'}`, fn: () => reintentar({ id: it.id }) })),
    });
    return null;
  }

  const describirFicha = (it, cat = actual()) => {
    const partes = [`**${it.nombre || 'Sin nombre'}**`];
    const precio = L.formatoPrecio(it.precio, cat.estilo.moneda);
    if (precio) partes.push(precio);
    if (it.categoria) partes.push(it.categoria);
    return partes.join(' · ');
  };

  const botonDeshacer = { texto: 'Deshacer', fn: () => ACCIONES.deshacer() };
  const botonEditar = (id) => ({ texto: 'Abrir la ficha', fn: () => abrirEditor(id) });

  function nombreParaImagen(reg, cat, desplazamiento = 0) {
    return A.nombreDesdeArchivo(reg.nombre) || `${Sust(cat)} ${cat.items.length + 1 + desplazamiento}`;
  }

  function coincidenciasPorNombre(adjuntos) {
    const cat = actual();
    if (!cat || !cat.items.length) return [];
    return adjuntos.map((r) => {
      const nombre = A.nombreDesdeArchivo(r.nombre);
      const ref = nombre ? A.buscarPorNombre(A.normalizar(nombre), cat.items) : null;
      return ref && ref.id ? { reg: r, id: ref.id } : null;
    }).filter(Boolean);
  }

  /* ---------- Acciones del asistente ---------- */

  const ACCIONES = {
    nada() {},

    saludo() {
      decir(actual()
        ? `¡Hola! Estás en **${actual().nombre}**. Envíame imágenes o dime qué agregar o cambiar.`
        : '¡Hola! Dime qué catálogo quieres armar, por ejemplo «crea un catálogo de zapatos», o elige una plantilla.');
    },

    gracias() { decir('Con gusto. Aquí sigo si necesitas algo más.'); },

    ayuda() {
      decir('Puedo hacer todo esto (dímelo con tus palabras):\n\n' +
        '**Catálogos:** «crea un catálogo de zapatos», «llama al catálogo Tienda Luna», «descripción del catálogo: envíos a todo el país».\n\n' +
        '**Fichas:** «agrega Tenis blancos a 120.000 en la categoría Calzado», «agrega camisetas, gorras y medias» o pega una lista con un elemento por línea.\n\n' +
        '**Imágenes (cualquier formato y tamaño):** adjúntalas, arrástralas, pégalas con Ctrl+V o pega un enlace, y di «ponlas en las botas», «para el segundo», «una ficha por cada foto», «repártelas en orden», «colócalas según el nombre» o «úsala de portada».\n\n' +
        '**Cambios:** «cambia el precio de las botas a 250 mil», «sube los precios 10 %», «renombra sandalias a Sandalias playeras», «la descripción de los tenis es …», «elimina el 3», «mueve las botas al principio».\n\n' +
        '**Apariencia:** «ponlo en lista», «4 columnas», «color verde», «fondo oscuro», «imágenes verticales», «que las fotos se vean completas», «precios en dólares».\n\n' +
        '**Compartir:** «descárgalo en PDF», «genera una página web», «haz una copia de seguridad».\n\n' +
        'Si algo no queda como querías, di «deshaz».');
    },

    async deshacer() {
      const etiqueta = await deshacer();
      if (etiqueta) decir(`Deshice el último cambio (${etiqueta}).`);
    },

    crear_catalogo(a) {
      const cat = crearCatalogo(a.nombre, a.plantilla);
      const campos = cat.campos.length ? ` Le puse los campos ${cat.campos.map((c) => `«${c}»`).join(', ')}; puedes quitarlos en Apariencia.` : '';
      decir(`Listo, creé el catálogo **${cat.nombre}**. Cada ficha es un ${cat.sustantivo}.${campos}\n\nAhora envíame imágenes (las coloco donde me digas) o dime «agrega …» con el nombre y el precio.`);
    },

    titulo_catalogo(a) {
      if (!actual()) return ACCIONES.crear_catalogo({ nombre: a.titulo, plantilla: A.plantillaPara(a.titulo) });
      modificar('título', (c) => { c.nombre = a.titulo; });
      decir(`El catálogo ahora se llama **${a.titulo}**.`);
    },

    descripcion_catalogo(a) {
      necesitaCatalogo();
      modificar('descripción del catálogo', (c) => { c.descripcion = a.descripcion; });
      decir('Puse la descripción del catálogo.', { botones: [botonDeshacer] });
    },

    borrar_catalogo() {
      const cat = actual();
      if (!cat) return decir('No hay ningún catálogo abierto.');
      const fn = () => { borrarCatalogo(); decir(`Eliminé **${cat.nombre}**. Si fue sin querer, todavía puedes deshacerlo.`, { botones: [botonDeshacer] }); };
      estado.pendiente = { tipo: 'confirmar', fn };
      decir(`¿Elimino el catálogo **${cat.nombre}** con sus ${fichasPalabra(cat.items.length, cat)}?`, {
        botones: [{ texto: 'Sí, eliminarlo', principal: true, fn }, { texto: 'Cancelar', fn: () => decir('Listo, no lo eliminé.') }],
      });
    },

    duplicar_catalogo() {
      if (!actual()) return decir('No hay ningún catálogo abierto.');
      const copia = duplicarCatalogo();
      decir(`Hice una copia: **${copia.nombre}**. Ahora estás en la copia.`);
    },

    vaciar() {
      const cat = actual();
      if (!cat || !cat.items.length) return decir('El catálogo ya está vacío.');
      const fn = () => { modificar('vaciar', (c) => { c.items = []; }); decir('Quité todas las fichas.', { botones: [botonDeshacer] }); };
      estado.pendiente = { tipo: 'confirmar', fn };
      decir(`¿Quito las ${fichasPalabra(cat.items.length, cat)} de **${cat.nombre}**?`, { botones: [{ texto: 'Sí, quitarlas', principal: true, fn }, { texto: 'Cancelar', fn: () => decir('No toqué nada.') }] });
    },

    resumen() {
      const cat = actual();
      if (!cat) return decir('Aún no tienes catálogos. Dime «crea un catálogo de …» para empezar.');
      const items = cat.items;
      if (!items.length) return decir(`**${cat.nombre}** está vacío por ahora.`);
      const sinImagen = items.filter((i) => !i.imagenes.length);
      const sinPrecio = items.filter((i) => i.precio == null);
      const categorias = [...new Set(items.map((i) => i.categoria).filter(Boolean))];
      const lista = items.slice(0, 15).map((it, i) => `${i + 1}. ${describirFicha(it, cat)}${it.imagenes.length ? '' : ' (sin imagen)'}`).join('\n');
      let texto = `**${cat.nombre}** tiene ${fichasPalabra(items.length, cat)}:\n${lista}${items.length > 15 ? `\n… y ${items.length - 15} más.` : ''}`;
      const notas = [];
      if (sinImagen.length) notas.push(`${sinImagen.length} sin imagen`);
      if (sinPrecio.length && cat.estilo.mostrarPrecios !== false) notas.push(`${sinPrecio.length} sin precio`);
      if (categorias.length) notas.push(`categorías: ${categorias.join(', ')}`);
      if (notas.length) texto += `\n\n${A.capitalizar(notas.join(' · '))}.`;
      decir(texto);
    },

    /* --- Imágenes --- */

    preguntar_imagenes(a, adjuntos) {
      if (!adjuntos.length) return decir('No veo imágenes en tu mensaje. Adjúntalas con el clip, arrástralas aquí, pégalas con Ctrl+V o pega el enlace de una imagen.');
      const n = adjuntos.length;
      const estas = n === 1 ? 'esta imagen' : `estas ${n} imágenes`;
      const cat = actual();
      estado.pendiente = { tipo: 'imagenes', adjuntos };
      if (!cat) {
        return decir(`¿Qué hago con ${estas}? Todavía no hay catálogo.`, {
          botones: [
            { texto: `Crear un catálogo con ${n === 1 ? 'ella' : 'ellas'}`, principal: true, fn: () => { crearCatalogo('Mi catálogo', {}); return ACCIONES.crear_desde_imagenes({}, adjuntos); } },
            { texto: 'Prefiero ponerle nombre primero', fn: () => { estado.pendiente = { tipo: 'imagenes', adjuntos }; decir('Dime, por ejemplo: «crea un catálogo de zapatos y luego una ficha por cada foto».'); }, conservar: true },
          ],
        });
      }
      const botones = [];
      botones.push({ texto: n === 1 ? 'Crear una ficha nueva con ella' : `Una ficha por imagen (${n})`, principal: true, fn: () => ACCIONES.crear_desde_imagenes({}, adjuntos) });
      if (n > 1) botones.push({ texto: 'Todas en una ficha nueva', fn: () => ACCIONES.agregar_item({ items: [{ nombre: '' }], conImagenes: true }, adjuntos) });
      const porNombre = coincidenciasPorNombre(adjuntos);
      if (porNombre.length) botones.push({ texto: `Colocar por nombre de archivo (${porNombre.length} de ${n})`, principal: true, fn: () => ACCIONES.colocar_por_nombre({}, adjuntos) });
      const sinFoto = cat.items.filter((i) => !i.imagenes.length);
      if (sinFoto.length) botones.push({ texto: `Repartir en fichas sin imagen (${Math.min(n, sinFoto.length)})`, fn: () => ACCIONES.distribuir_imagenes({}, adjuntos) });
      cat.items.slice(0, 6).forEach((it) => botones.push({ texto: `→ ${it.nombre || 'Sin nombre'}`, fn: () => ACCIONES.asignar_imagenes({ ref: { id: it.id } }, adjuntos) }));
      botones.push({ texto: 'Usar de portada', fn: () => ACCIONES.imagen_portada({}, adjuntos) });
      botones.push({ texto: 'Usar como logo', fn: () => ACCIONES.imagen_logo({}, adjuntos) });
      decir(`¿Dónde coloco ${estas}? Elige una opción o dímelo con tus palabras: «ponlas en las botas», «para el tercero» o «Tenis rojos a 120.000» para crear una ficha con ${n === 1 ? 'ella' : 'ellas'}.`, { botones });
    },

    crear_desde_imagenes(a, adjuntos) {
      if (!adjuntos.length) return ACCIONES.preguntar_imagenes(a, adjuntos);
      const cat = necesitaCatalogo();
      const nuevas = adjuntos.map((r, i) => nuevaFicha({ nombre: nombreParaImagen(r, cat, i), imagenes: [refImagen(r)] }));
      modificar('crear fichas desde imágenes', (c) => { c.items.push(...nuevas); });
      estado.ultimoId = nuevas[nuevas.length - 1].id;
      resaltar(nuevas.map((f) => f.id));
      const conNombre = adjuntos.filter((r) => A.nombreDesdeArchivo(r.nombre)).length;
      decir(`Creé ${fichasPalabra(nuevas.length, cat)}, ${nuevas.length === 1 ? 'con su imagen' : 'una por imagen'}: ${nuevas.slice(0, 8).map((f) => `**${f.nombre}**`).join(', ')}${nuevas.length > 8 ? '…' : ''}.` +
        (conNombre < nuevas.length ? '\n\nA las que venían con nombre genérico (como IMG_2034) les puse un nombre provisional. Cámbialo tocando la ficha o con «renombra … a …».' : '') +
        '\n\nPara completar, dime por ejemplo «el precio de ' + nuevas[0].nombre + ' es 50.000».', { botones: [botonDeshacer] });
    },

    colocar_por_nombre(a, adjuntos) {
      const cat = necesitaCatalogo();
      const pares = coincidenciasPorNombre(adjuntos);
      const usados = new Set(pares.map((p) => p.reg.id));
      const restantes = adjuntos.filter((r) => !usados.has(r.id));
      if (!pares.length) {
        decir('Ningún nombre de archivo coincide con una ficha del catálogo.');
        return ACCIONES.preguntar_imagenes(a, adjuntos);
      }
      modificar('colocar por nombre', (c) => { pares.forEach((p) => { const it = c.items.find((i) => i.id === p.id); if (it) it.imagenes.push(refImagen(p.reg)); }); });
      resaltar([...new Set(pares.map((p) => p.id))]);
      const detalle = pares.slice(0, 8).map((p) => `${p.reg.nombre} → **${fichaPorId(p.id).nombre}**`).join('\n');
      decir(`Coloqué ${pares.length === 1 ? '1 imagen' : pares.length + ' imágenes'} según su nombre:\n${detalle}`, {
        botones: restantes.length ? [
          { texto: `Crear fichas con las ${restantes.length} restantes`, principal: true, fn: () => ACCIONES.crear_desde_imagenes({}, restantes) },
          { texto: 'Decidir dónde van las restantes', fn: () => ACCIONES.preguntar_imagenes({}, restantes) },
          botonDeshacer,
        ] : [botonDeshacer],
      });
    },

    distribuir_imagenes(a, adjuntos) {
      const cat = necesitaCatalogo();
      const sinFoto = cat.items.filter((i) => !i.imagenes.length);
      if (!sinFoto.length) {
        decir('Todas las fichas ya tienen imagen, así que no hay dónde repartirlas.');
        return ACCIONES.preguntar_imagenes(a, adjuntos);
      }
      const pares = sinFoto.slice(0, adjuntos.length).map((it, i) => ({ id: it.id, reg: adjuntos[i] }));
      modificar('repartir imágenes', (c) => { pares.forEach((p) => { c.items.find((i) => i.id === p.id).imagenes.push(refImagen(p.reg)); }); });
      resaltar(pares.map((p) => p.id));
      const restantes = adjuntos.slice(pares.length);
      decir(`Repartí ${pares.length === 1 ? '1 imagen' : pares.length + ' imágenes'} en orden entre las fichas que no tenían: ${pares.map((p) => `**${fichaPorId(p.id).nombre}**`).join(', ')}.`, {
        botones: restantes.length ? [{ texto: `Crear fichas con las ${restantes.length} que sobran`, principal: true, fn: () => ACCIONES.crear_desde_imagenes({}, restantes) }, botonDeshacer] : [botonDeshacer],
      });
    },

    asignar_imagenes(a, adjuntos) {
      if (!adjuntos.length) return ACCIONES.preguntar_imagenes(a, adjuntos);
      const cat = necesitaCatalogo();
      if (!a.ref && a.nombre && cat) {
        estado.pendiente = { tipo: 'imagenes', adjuntos };
        return decir(`No encontré «${a.nombre}» en el catálogo.`, {
          botones: [
            { texto: `Crear «${a.nombre}» con ${adjuntos.length === 1 ? 'esta imagen' : 'estas imágenes'}`, principal: true, fn: () => ACCIONES.agregar_item({ items: [{ nombre: a.nombre }], conImagenes: true }, adjuntos) },
            ...cat.items.slice(0, 6).map((it) => ({ texto: `→ ${it.nombre || 'Sin nombre'}`, fn: () => ACCIONES.asignar_imagenes({ ...a, ref: { id: it.id } }, adjuntos) })),
          ],
        });
      }
      const it = resolver(a.ref, (ref) => ACCIONES.asignar_imagenes({ ...a, ref }, adjuntos), a.nombre);
      if (!it) { estado.pendiente = { tipo: 'imagenes', adjuntos }; return; }
      modificar(a.reemplazar ? 'reemplazar imágenes' : 'colocar imágenes', (c) => {
        const ficha = c.items.find((i) => i.id === it.id);
        const nuevas = adjuntos.map(refImagen);
        ficha.imagenes = a.reemplazar ? nuevas : ficha.imagenes.concat(nuevas);
      });
      estado.ultimoId = it.id;
      resaltar([it.id]);
      const total = fichaPorId(it.id).imagenes.length;
      decir(`${a.reemplazar ? 'Reemplacé las imágenes de' : `Coloqué ${imagenesPalabra(adjuntos.length)} en`} **${it.nombre}**.` + (total > 1 ? ` Ahora tiene ${total}; la primera es la que se ve en el catálogo (puedes cambiar el orden en la ficha).` : ''), { botones: [botonEditar(it.id), botonDeshacer] });
    },

    imagen_portada(a, adjuntos) {
      if (!adjuntos.length) return decir('Envíame la imagen que quieres de portada y di «úsala de portada».');
      necesitaCatalogo();
      modificar('portada', (c) => { c.portada = refImagen(adjuntos[0]); });
      decir('Puse la imagen de portada. El título va encima con un degradado para que se lea bien.', { botones: [botonDeshacer] });
      if (adjuntos.length > 1) ACCIONES.preguntar_imagenes({}, adjuntos.slice(1));
    },

    imagen_logo(a, adjuntos) {
      if (!adjuntos.length) return decir('Envíame el logo y di «este es mi logo».');
      necesitaCatalogo();
      modificar('logo', (c) => { c.logo = { ...refImagen(adjuntos[0]), ajuste: 'contain' }; });
      decir('Puse el logo encima del título. Si tiene fondo transparente (PNG o SVG), se verá mejor.', { botones: [botonDeshacer] });
      if (adjuntos.length > 1) ACCIONES.preguntar_imagenes({}, adjuntos.slice(1));
    },

    quitar_portada() { if (!actual() || !actual().portada) return decir('El catálogo no tiene portada.'); modificar('quitar portada', (c) => { c.portada = null; }); decir('Quité la portada.', { botones: [botonDeshacer] }); },
    quitar_logo() { if (!actual() || !actual().logo) return decir('El catálogo no tiene logo.'); modificar('quitar logo', (c) => { c.logo = null; }); decir('Quité el logo.', { botones: [botonDeshacer] }); },

    quitar_imagenes(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.quitar_imagenes({ ...a, ref }));
      if (!it) return;
      if (!it.imagenes.length) return decir(`**${it.nombre}** no tiene imágenes.`);
      modificar('quitar imágenes', (c) => { c.items.find((i) => i.id === it.id).imagenes = []; });
      decir(`Quité las imágenes de **${it.nombre}**.`, { botones: [botonDeshacer] });
    },

    ajuste_imagenes(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.ajuste_imagenes({ ...a, ref }));
      if (!it) return;
      modificar('encaje de imágenes', (c) => { c.items.find((i) => i.id === it.id).imagenes.forEach((r) => { r.ajuste = a.ajuste; }); });
      decir(a.ajuste === 'contain' ? `Las imágenes de **${it.nombre}** ahora se ven completas.` : `Las imágenes de **${it.nombre}** ahora llenan el marco.`, { botones: [botonDeshacer] });
    },

    /* --- Fichas --- */

    agregar_item(a, adjuntos) {
      const cat = necesitaCatalogo();
      const conImagenes = a.conImagenes && adjuntos.length;
      const nuevas = a.items.map((d) => nuevaFicha(d));
      if (conImagenes) {
        nuevas[0].imagenes = adjuntos.map(refImagen);
        if (!nuevas[0].nombre) nuevas[0].nombre = A.nombreDesdeArchivo(adjuntos[0].nombre);
      }
      nuevas.forEach((f, i) => { if (!f.nombre) f.nombre = `${Sust(cat)} ${cat.items.length + 1 + i}`; });
      modificar('agregar', (c) => { c.items.push(...nuevas); });
      estado.ultimoId = nuevas[nuevas.length - 1].id;
      resaltar(nuevas.map((f) => f.id));
      if (nuevas.length === 1) {
        const f = nuevas[0];
        let texto = `Agregué ${describirFicha(f, cat)}`;
        texto += conImagenes ? ` con ${adjuntos.length === 1 ? 'la imagen' : adjuntos.length + ' imágenes'}.` : '.';
        if (f.descripcion) texto += ` Descripción: «${f.descripcion}».`;
        if (!conImagenes) texto += '\n\nPara ponerle imagen, envíamela y di «ponla en ' + f.nombre.toLowerCase() + '», o arrástrala sobre la ficha.';
        else if (f.precio == null && cat.estilo.mostrarPrecios !== false) texto += '\n\n¿Tiene precio? Dime «ponle precio 50.000».';
        decir(texto, { botones: [botonEditar(f.id), botonDeshacer] });
      } else {
        decir(`Agregué ${fichasPalabra(nuevas.length, cat)}: ${nuevas.map((f) => describirFicha(f, cat)).join(', ')}.`, { botones: [botonDeshacer] });
      }
    },

    pedir_nombre(a, adjuntos) {
      necesitaCatalogo();
      estado.pendiente = { tipo: 'nombre', adjuntos };
      decir(`¿Cómo se llama? Puedes incluir el precio, por ejemplo «Gorra negra a 35.000».`);
    },

    proponer_item(a) {
      const cat = actual();
      if (!cat) {
        return decir(`¿Quieres crear un catálogo llamado «${a.ficha.nombre}»?`, {
          botones: [{ texto: `Sí, crear «${a.ficha.nombre}»`, principal: true, fn: () => ACCIONES.crear_catalogo({ nombre: a.ficha.nombre, plantilla: A.plantillaPara(a.ficha.nombre) }) }, { texto: '¿Qué puedes hacer?', fn: () => ACCIONES.ayuda() }],
        });
      }
      decir(`¿Agrego «${a.ficha.nombre}»${a.ficha.precio != null ? ' a ' + L.formatoPrecio(a.ficha.precio, cat.estilo.moneda) : ''} al catálogo?`, {
        botones: [{ texto: 'Sí, agregarlo', principal: true, fn: () => ACCIONES.agregar_item({ items: [a.ficha] }, []) }, { texto: 'No, ver qué puedo pedirte', fn: () => ACCIONES.ayuda() }],
      });
    },

    abrir_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.abrir_item({ ref }));
      if (!it) return;
      estado.ultimoId = it.id;
      decir(`Aquí está ${describirFicha(it)}. ¿Qué le cambio? Por ejemplo «ponle precio 80.000» o envíame su foto.`, { botones: [botonEditar(it.id)] });
      resaltar([it.id]);
    },

    precio_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.precio_item({ ...a, ref }), a.nombre);
      if (!it) return;
      modificar('precio', (c) => { c.items.find((i) => i.id === it.id).precio = a.precio; if (c.estilo.mostrarPrecios === false) c.estilo.mostrarPrecios = true; });
      estado.ultimoId = it.id;
      resaltar([it.id]);
      decir(`**${it.nombre}** ahora cuesta ${L.formatoPrecio(a.precio, actual().estilo.moneda)}.`, { botones: [botonDeshacer] });
    },

    ajustar_precios(a) {
      const cat = actual();
      const con = cat ? cat.items.filter((i) => i.precio != null) : [];
      if (!con.length) return decir('No hay fichas con precio para ajustar.');
      const factor = 1 + a.porcentaje / 100;
      modificar('ajustar precios', (c) => { c.items.forEach((i) => { if (i.precio != null) i.precio = c.estilo.moneda === 'COP' ? Math.round(i.precio * factor) : Math.round(i.precio * factor * 100) / 100; }); });
      decir(`${a.porcentaje > 0 ? 'Subí' : 'Bajé'} ${Math.abs(a.porcentaje)} % el precio de ${fichasPalabra(con.length, cat)}.`, { botones: [botonDeshacer] });
    },

    renombrar_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.renombrar_item({ ...a, ref }));
      if (!it) return;
      const antes = it.nombre;
      modificar('renombrar', (c) => { c.items.find((i) => i.id === it.id).nombre = a.nombre; });
      estado.ultimoId = it.id;
      decir(`Cambié «${antes}» por **${a.nombre}**.`, { botones: [botonDeshacer] });
    },

    descripcion_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.descripcion_item({ ...a, ref }));
      if (!it) return;
      modificar('descripción', (c) => { c.items.find((i) => i.id === it.id).descripcion = a.descripcion; });
      estado.ultimoId = it.id;
      decir(`Puse la descripción de **${it.nombre}**.`, { botones: [botonDeshacer] });
    },

    categoria_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.categoria_item({ ...a, ref }));
      if (!it) return;
      modificar('categoría', (c) => { c.items.find((i) => i.id === it.id).categoria = a.categoria; });
      estado.ultimoId = it.id;
      decir(`**${it.nombre}** quedó en la categoría **${a.categoria}**. El catálogo se agrupa por categorías.`, { botones: [botonDeshacer] });
    },

    agregar_campos(a) {
      const cat = necesitaCatalogo();
      const nuevos = a.campos.filter((c) => !cat.campos.some((x) => A.normalizar(x) === A.normalizar(c)));
      if (!nuevos.length) return decir('Esos campos ya existen.');
      modificar('campos', (c) => { c.campos.push(...nuevos); });
      decir(`Añadí ${nuevos.length === 1 ? 'el campo' : 'los campos'} ${nuevos.map((c) => `**${c}**`).join(', ')}. Rellénalo en cada ficha o dime «${nuevos[0].toLowerCase()} de … es …».`);
    },

    campo_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.campo_item({ ...a, ref }));
      if (!it) return;
      modificar('campo', (c) => { const f = c.items.find((i) => i.id === it.id); f.extras = f.extras || {}; f.extras[a.campo] = a.valor; });
      estado.ultimoId = it.id;
      decir(`${a.campo} de **${it.nombre}**: ${a.valor}.`, { botones: [botonDeshacer] });
    },

    duplicar_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.duplicar_item({ ref }));
      if (!it) return;
      const copia = nuevaFicha({ ...JSON.parse(JSON.stringify(it)), nombre: it.nombre + ' (copia)' });
      modificar('duplicar ficha', (c) => { const i = c.items.findIndex((x) => x.id === it.id); c.items.splice(i + 1, 0, copia); });
      estado.ultimoId = copia.id;
      resaltar([copia.id]);
      decir(`Dupliqué **${it.nombre}**.`, { botones: [botonEditar(copia.id), botonDeshacer] });
    },

    mover_item(a) {
      const it = resolver(a.ref, (ref) => ACCIONES.mover_item({ ...a, ref }));
      if (!it) return;
      modificar('mover', (c) => { c.items = c.items.filter((x) => x.id !== it.id); if (a.a === 'inicio') c.items.unshift(it); else c.items.push(it); });
      resaltar([it.id]);
      decir(`Moví **${it.nombre}** ${a.a === 'inicio' ? 'al principio' : 'al final'}.`, { botones: [botonDeshacer] });
    },

    eliminar_items(a) {
      const cat = actual();
      if (!cat) return decir('No hay ningún catálogo abierto.');
      if (a.refs.length > 1) {
        const ids = a.refs.map((r) => r.id);
        const nombres = ids.map((id) => fichaPorId(id).nombre);
        modificar('eliminar', (c) => { c.items = c.items.filter((i) => !ids.includes(i.id)); });
        return decir(`Eliminé ${nombres.map((n) => `**${n}**`).join(', ')}.`, { botones: [botonDeshacer] });
      }
      const it = resolver(a.refs[0], (ref) => ACCIONES.eliminar_items({ refs: [ref] }));
      if (!it) return;
      modificar('eliminar', (c) => { c.items = c.items.filter((i) => i.id !== it.id); });
      decir(`Eliminé **${it.nombre}**.`, { botones: [botonDeshacer] });
    },

    filtrar(a) {
      if (!actual()) return decir('Aún no hay catálogo donde buscar.');
      estado.filtro = a.texto;
      pintar();
      if (!a.texto) return decir('Quité el filtro: ves todas las fichas.');
      const n = actual().items.filter((it) => A.normalizar([it.nombre, it.descripcion, it.categoria, ...Object.values(it.extras || {})].join(' ')).includes(A.normalizar(a.texto))).length;
      decir(n ? `Te muestro ${n === 1 ? 'la ficha' : `las ${n} fichas`} que coinciden con «${a.texto}». Di «muestra todo» para quitar el filtro.` : `Ninguna ficha coincide con «${a.texto}».`, { botones: [{ texto: 'Mostrar todo', fn: () => ACCIONES.filtrar({ texto: '' }) }] });
    },

    ordenar(a) {
      const cat = actual();
      if (!cat || cat.items.length < 2) return decir('Necesito al menos dos fichas para ordenar.');
      const col = new Intl.Collator('es', { sensitivity: 'base', numeric: true });
      const clave = {
        nombre: (x, y) => col.compare(x.nombre, y.nombre),
        precio: (x, y) => (x.precio == null) - (y.precio == null) || (x.precio || 0) - (y.precio || 0),
        fecha: (x, y) => (x.creado || 0) - (y.creado || 0),
        categoria: (x, y) => col.compare(x.categoria || '￿', y.categoria || '￿') || col.compare(x.nombre, y.nombre),
      }[a.por];
      modificar('ordenar', (c) => {
        c.items.sort(clave);
        if (a.desc) { const sinPrecio = a.por === 'precio' ? c.items.filter((i) => i.precio == null) : []; c.items = c.items.filter((i) => !sinPrecio.includes(i)).reverse().concat(sinPrecio); }
      });
      const texto = { nombre: a.desc ? 'por nombre, de la Z a la A' : 'por nombre, de la A a la Z', precio: a.desc ? 'por precio, del más caro al más barato' : 'por precio, del más barato al más caro', fecha: a.desc ? 'de la más reciente a la más antigua' : 'de la más antigua a la más reciente', categoria: 'por categoría' }[a.por];
      decir(`Ordené las fichas ${texto}.`, { botones: [botonDeshacer] });
    },

    estilo(a) {
      necesitaCatalogo();
      modificar('apariencia', (c) => { Object.assign(c.estilo, a.cambios); });
      const k = a.cambios;
      const partes = [];
      if (k.diseno) partes.push({ cuadricula: 'diseño en cuadrícula', lista: 'diseño en lista', revista: 'diseño tipo revista' }[k.diseno]);
      if (k.columnas) partes.push(`${k.columnas} ${k.columnas === 1 ? 'columna' : 'columnas'} (en pantallas pequeñas se reducen solas)`);
      if (k.acento) partes.push(`color ${Object.keys(A.COLORES).find((n) => A.COLORES[n] === k.acento) || k.acento}`);
      if (k.tema) partes.push(k.tema === 'oscuro' ? 'fondo oscuro' : 'fondo claro');
      if (k.proporcion) partes.push({ '1/1': 'imágenes cuadradas', '4/5': 'imágenes verticales', '3/4': 'imágenes verticales altas', '4/3': 'imágenes horizontales', '16/9': 'imágenes panorámicas', auto: 'imágenes con su forma original' }[k.proporcion]);
      if (k.ajuste) partes.push(k.ajuste === 'contain' ? 'imágenes completas, sin recortar' : 'imágenes recortadas para llenar el marco');
      if (k.moneda) partes.push(`precios en ${k.moneda}`);
      else if (k.mostrarPrecios === false) partes.push('precios ocultos');
      else if (k.mostrarPrecios) partes.push('precios visibles');
      decir(`Listo: ${partes.join(', ')}.`, { botones: [botonDeshacer] });
    },

    preguntar_color() {
      decir('¿Qué color quieres? Dime su nombre («verde», «vinotinto»…) o un código como #2d6a4f. También puedes elegirlo en Apariencia.', {
        botones: [['Morado', '#8039fb'], ['Negro', '#111111'], ['Rojo', '#d62828'], ['Verde', '#15803d'], ['Azul', '#1d4ed8'], ['Rosado', '#ec4899']].map(([t, c]) => ({ texto: t, fn: () => ACCIONES.estilo({ cambios: { acento: c } }) })),
      });
    },

    exportar(a) {
      if (!actual()) return decir('Primero crea un catálogo.');
      if (a.formato === 'pdf') { decir('Abro la ventana de impresión: elige **Guardar como PDF** como impresora. Sale solo el catálogo, sin los menús.'); setTimeout(imprimir, 400); return; }
      if (a.formato === 'html') return exportarHtml().then(() => decir('Descargué una **página web** con el catálogo y sus imágenes dentro, en un solo archivo .html. Puedes enviarla por WhatsApp o correo, o subirla a cualquier hosting. Al tocar una ficha se ven todas sus fotos.'));
      if (a.formato === 'json') return exportarJson().then(() => decir('Descargué una **copia de seguridad** (.json) con todo, imágenes incluidas. Para recuperarla, usa «Importar copia» en la barra lateral, en este o en otro navegador.'));
      decir('¿En qué formato?', {
        botones: [
          { texto: 'PDF / imprimir', fn: () => ACCIONES.exportar({ formato: 'pdf' }) },
          { texto: 'Página web (.html)', fn: () => ACCIONES.exportar({ formato: 'html' }) },
          { texto: 'Copia de seguridad', fn: () => ACCIONES.exportar({ formato: 'json' }) },
        ],
      });
    },

    guardado() {
      decir('No hace falta: todo se guarda solo en este navegador mientras trabajas. Si quieres una copia aparte (para otro equipo o por si borras los datos del navegador), te la descargo.', { botones: [{ texto: 'Descargar copia de seguridad', fn: () => ACCIONES.exportar({ formato: 'json' }) }] });
    },

    no_entendido() {
      decir('No te entendí del todo. Prueba con algo como «agrega Gorra negra a 35.000», «ponla en las botas» (con una imagen), «cambia el color a verde» o «descárgalo en PDF».', {
        botones: [{ texto: 'Ver todo lo que puedo hacer', fn: () => ACCIONES.ayuda() }],
      });
    },
  };

  /* ======================= Editor de ficha ======================= */

  const editor = $('#editor');

  function abrirEditor(id) {
    const cat = actual();
    const it = fichaPorId(id);
    if (!cat || !it) return;
    estado.editando = { id, sel: 0, antes: JSON.stringify(cat) };
    estado.ultimoId = id;
    $('#editor-titulo').textContent = `Editar ${sust(cat)}`;
    $('#e-nombre').value = it.nombre;
    $('#e-precio').value = it.precio == null ? '' : it.precio.toLocaleString('es-CO', { maximumFractionDigits: 2 });
    $('#e-precio-vista').textContent = L.formatoPrecio(it.precio, cat.estilo.moneda);
    $('#e-categoria').value = it.categoria || '';
    $('#e-descripcion').value = it.descripcion || '';
    $('#lista-categorias').innerHTML = [...new Set(cat.items.map((i) => i.categoria).filter(Boolean))].map((c) => `<option value="${esc(c)}">`).join('');
    pintarExtras();
    pintarImagenesEditor();
    if (!editor.open) editor.showModal();
    if (!it.nombre) $('#e-nombre').focus();
  }

  /** Cierra el editor; si hubo cambios, quedan como un solo paso para deshacer. */
  function cerrarEditor(registrar = true) {
    const ed = estado.editando;
    estado.editando = null;
    if (editor.open) editor.close();
    if (!ed || !registrar) return;
    const cat = actual();
    const it = cat && cat.items.find((i) => i.id === ed.id);
    if (it && !it.nombre.trim()) { it.nombre = `${Sust(cat)} ${cat.items.indexOf(it) + 1}`; guardar(cat); pintar(); }
    if (cat && JSON.stringify(cat) !== ed.antes) apuntar(cat.id, ed.antes, 'editar ficha');
  }

  let guardadoDiferido;
  /** Cambio dentro del editor: se guarda y se repinta el fondo sin crear pasos sueltos. */
  function cambiarEnEditor(fn, { repintarImagenes = false } = {}) {
    const cat = actual();
    const it = estado.editando && fichaPorId(estado.editando.id);
    if (!cat || !it) return;
    fn(it, cat);
    cat.actualizado = Date.now();
    clearTimeout(guardadoDiferido);
    guardadoDiferido = setTimeout(() => guardar(cat), 300);
    pintarLienzo();
    pintarLateral();
    if (repintarImagenes) pintarImagenesEditor();
  }

  function pintarExtras() {
    const cat = actual();
    const it = fichaPorId(estado.editando.id);
    const caja = $('#e-extras');
    caja.innerHTML = '';
    cat.campos.forEach((c) => {
      const fila = document.createElement('label');
      fila.className = 'campo';
      fila.innerHTML = `${esc(c)} <input type="text" autocomplete="off">`;
      const input = $('input', fila);
      input.value = (it.extras && it.extras[c]) || '';
      input.addEventListener('input', () => cambiarEnEditor((f) => { f.extras = f.extras || {}; f.extras[c] = input.value; }));
      caja.append(fila);
    });
  }

  function pintarImagenesEditor() {
    const it = fichaPorId(estado.editando.id);
    const cat = actual();
    const imgs = it.imagenes;
    if (estado.editando.sel >= imgs.length) estado.editando.sel = Math.max(0, imgs.length - 1);
    const sel = estado.editando.sel;
    const vista = $('#editor-vista');
    const herramientas = $('#editor-herramientas');
    if (!imgs.length) {
      vista.innerHTML = `<div class="vacio"><span>Sin imágenes todavía.</span><button type="button" class="boton boton--primario" data-editor="elegir">Elegir imágenes</button><span class="pista">o suéltalas / pégalas aquí</span></div>`;
      herramientas.innerHTML = '';
    } else {
      const ref = imgs[sel];
      const foco = ref.foco || [50, 50];
      vista.innerHTML = `<img src="${esc(urlDe(ref))}" alt="${esc(it.nombre)}"><span class="foco" style="left:${foco[0]}%;top:${foco[1]}%"></span>`;
      const ajuste = ref.ajuste || cat.estilo.ajuste;
      herramientas.innerHTML =
        `<button type="button" class="boton" data-editor="ajuste">${ajuste === 'contain' ? 'Se ve completa · recortar' : 'Recortada · ver completa'}</button>` +
        (sel > 0 ? '<button type="button" class="boton" data-editor="principal">Usar como principal</button>' : '') +
        `<button type="button" class="boton" data-editor="izquierda"${sel === 0 ? ' disabled' : ''} aria-label="Mover a la izquierda">←</button>` +
        `<button type="button" class="boton" data-editor="derecha"${sel === imgs.length - 1 ? ' disabled' : ''} aria-label="Mover a la derecha">→</button>` +
        '<button type="button" class="boton" data-editor="portada-catalogo">Portada del catálogo</button>' +
        '<button type="button" class="boton boton--peligro" data-editor="quitar">Quitar</button>';
      const img = $('img', vista);
      img.addEventListener('error', () => { vista.innerHTML = '<div class="vacio">Este navegador no puede mostrar este formato (por ejemplo HEIC). El archivo se conserva tal cual; ábrelo en Safari o conviértelo a JPG para verlo aquí.</div>'; });
    }
    const minis = $('#editor-miniaturas');
    minis.innerHTML = imgs.map((r, i) => `<button type="button" draggable="true" data-indice="${i}" aria-current="${i === sel}" aria-label="Imagen ${i + 1}${i === 0 ? ' (principal)' : ''}"><img src="${esc(urlDe(r))}" alt="">${i === 0 ? '<span class="principal-marca">Principal</span>' : ''}</button>`).join('') +
      '<button type="button" class="agregar-miniatura" data-editor="elegir" aria-label="Agregar imágenes">+</button>';
  }

  async function agregarImagenesAEditor(fuentes) {
    if (!estado.editando || !fuentes.length) return;
    const nuevos = await importar(fuentes);
    if (!nuevos.length) return;
    cambiarEnEditor((f) => { f.imagenes.push(...nuevos.map(refImagen)); estado.editando.sel = f.imagenes.length - nuevos.length; }, { repintarImagenes: true });
  }

  function moverImagen(desde, hasta) {
    cambiarEnEditor((f) => {
      const [r] = f.imagenes.splice(desde, 1);
      f.imagenes.splice(hasta, 0, r);
      estado.editando.sel = hasta;
    }, { repintarImagenes: true });
  }

  /* ======================= Exportar e importar ======================= */

  const nombreArchivo = (s) => (A.normalizar(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'catalogo');

  function descargar(contenido, nombre, tipo) {
    const blob = contenido instanceof Blob ? contenido : new Blob([contenido], { type: tipo });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = nombre;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  const aDataUrl = (blob) => new Promise((resolver, rechazar) => {
    const lector = new FileReader();
    lector.onload = () => resolver(lector.result);
    lector.onerror = () => rechazar(lector.error);
    lector.readAsDataURL(blob);
  });

  function idsDeImagenes(cat) {
    const ids = new Set();
    if (cat.portada) ids.add(cat.portada.id);
    if (cat.logo) ids.add(cat.logo.id);
    cat.items.forEach((it) => it.imagenes.forEach((r) => ids.add(r.id)));
    return [...ids];
  }

  async function imagenesIncrustadas(cat) {
    const mapa = new Map();
    for (const id of idsDeImagenes(cat)) {
      const r = registros.get(id);
      if (!r) continue;
      mapa.set(id, { id, nombre: r.nombre, tipo: r.tipo, datos: r.url ? r.url : await aDataUrl(r.blob) });
    }
    return mapa;
  }

  function imprimir() {
    const filtro = estado.filtro;
    if (filtro) { estado.filtro = ''; pintarLienzo(); }
    window.print();
    if (filtro) { estado.filtro = filtro; pintarLienzo(); }
  }

  async function exportarHtml() {
    const cat = actual();
    aviso('Preparando la página…');
    const mapa = await imagenesIncrustadas(cat);
    const cuerpo = L.html(cat, { urlDe: (ref) => (mapa.get(ref.id) || {}).datos || '', editable: false });
    const galeria = `
(function(){var capa=document.createElement('div');capa.className='gal';capa.hidden=true;capa.setAttribute('role','dialog');capa.setAttribute('aria-modal','true');document.body.appendChild(capa);
function cerrar(){capa.hidden=true;capa.innerHTML='';document.body.style.overflow='';}
document.addEventListener('click',function(e){if(e.target===capa||e.target.closest('.gal-cerrar')){cerrar();return;}var f=e.target.closest('.lz-ficha');if(!f||capa.contains(f))return;
var imgs=[].slice.call(f.querySelectorAll('img'));var cuerpo=f.querySelector('.lz-cuerpo');
capa.innerHTML='<div class="gal-caja"><button class="gal-cerrar" aria-label="Cerrar">×</button><div class="gal-fotos"></div><div class="gal-texto"></div></div>';
imgs.forEach(function(i){var c=i.cloneNode();c.removeAttribute('class');c.removeAttribute('style');c.loading='eager';capa.querySelector('.gal-fotos').appendChild(c);});
if(!imgs.length)capa.querySelector('.gal-fotos').remove();
capa.querySelector('.gal-texto').appendChild(cuerpo.cloneNode(true));capa.hidden=false;document.body.style.overflow='hidden';capa.querySelector('.gal-cerrar').focus();});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!capa.hidden)cerrar();});})();`;
    const extra = `
body{margin:0;background:#e9e7ee;font-family:"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif}
.marco{max-width:1200px;margin:0 auto;padding:clamp(0px,3vw,32px)}
.lz-ficha{cursor:zoom-in}
.gal{position:fixed;inset:0;z-index:10;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.8)}
.gal[hidden]{display:none}
.gal-caja{position:relative;width:min(960px,100%);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;color:#17151c;border-radius:14px}
.gal-fotos{display:flex;gap:8px;overflow-x:auto;scroll-snap-type:x mandatory;background:#111}
.gal-fotos img{flex:0 0 100%;max-height:70dvh;width:100%;object-fit:contain;scroll-snap-align:center}
.gal-texto .lz-cuerpo{padding:16px 20px 22px}
.gal-texto .lz-desc{color:#5c5866}
.gal-texto .lz-precio::before{background:${esc(cat.estilo.acento)}}
.gal-cerrar{position:absolute;top:8px;right:8px;z-index:1;width:40px;height:40px;border:0;border-radius:50%;background:rgba(0,0,0,.7);color:#fff;font-size:24px;cursor:pointer}
@media print{body{background:#fff}.marco{padding:0}}`;
    const html = `<!DOCTYPE html>
<html lang="es-CO">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(cat.nombre)}</title>
${cat.descripcion ? `<meta name="description" content="${esc(cat.descripcion)}">` : ''}
<style>${L.css}${extra}</style>
</head>
<body>
<main class="marco">${cuerpo}</main>
<script>${galeria}<\/script>
</body>
</html>`;
    descargar(html, nombreArchivo(cat.nombre) + '.html', 'text/html');
  }

  async function exportarJson() {
    const cat = actual();
    aviso('Preparando la copia…');
    const mapa = await imagenesIncrustadas(cat);
    const datos = { formato: 'distrito-catalogos', version: 1, exportado: new Date().toISOString(), catalogos: [cat], imagenes: [...mapa.values()] };
    descargar(JSON.stringify(datos), nombreArchivo(cat.nombre) + '.catalogo.json', 'application/json');
  }

  async function importarCopia(archivo) {
    let datos;
    try { datos = JSON.parse(await archivo.text()); } catch (e) { aviso('Ese archivo no es una copia válida.'); return; }
    if (!datos || datos.formato !== 'distrito-catalogos' || !Array.isArray(datos.catalogos)) { aviso('Ese archivo no es una copia de Catálogos.'); return; }
    aviso('Importando…');
    for (const img of datos.imagenes || []) {
      if (registros.has(img.id)) continue;
      if (/^data:/i.test(img.datos)) {
        const blob = await (await fetch(img.datos)).blob();
        await guardarRegistro({ id: img.id, nombre: img.nombre, tipo: img.tipo || blob.type, blob, creado: Date.now() });
      } else if (img.datos) {
        await guardarRegistro({ id: img.id, nombre: img.nombre, tipo: '', url: img.datos, creado: Date.now() });
      }
    }
    const nombres = [];
    for (const c of datos.catalogos) {
      const cat = { ...nuevoCatalogo(c.nombre), ...c, estilo: { ...ESTILO_BASE, ...(c.estilo || {}) } };
      if (estado.catalogos.some((x) => x.id === cat.id)) { cat.id = uid(); cat.nombre += ' (importado)'; }
      estado.catalogos.unshift(cat);
      estado.actualId = cat.id;
      apuntar(cat.id, null, 'importar');
      guardar(cat);
      nombres.push(cat.nombre);
    }
    pintar();
    decir(`Importé ${nombres.map((n) => `**${n}**`).join(', ')}.`);
  }

  /* ======================= Eventos ======================= */

  function abrirChat() { document.body.classList.add('chat-abierto'); }

  function conectar() {
    // Chat
    $('#redactar').addEventListener('submit', (e) => { e.preventDefault(); enviar(); });
    campo.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); enviar(); } });
    campo.addEventListener('input', autoAltura);
    $('#adjuntar').addEventListener('click', () => $('#archivo-chat').click());
    $('#archivo-chat').addEventListener('change', (e) => { adjuntarAlChat([...e.target.files]); e.target.value = ''; });
    $('#abrir-chat').addEventListener('click', () => { abrirChat(); campo.focus(); });
    $('#cerrar-chat').addEventListener('click', () => document.body.classList.remove('chat-abierto'));

    const chat = $('#chat');
    let profundidadChat = 0;
    chat.addEventListener('dragenter', (e) => { if (llevaImagenes(e.dataTransfer)) { profundidadChat++; $('#soltar-chat').hidden = false; } });
    chat.addEventListener('dragleave', () => { profundidadChat = Math.max(0, profundidadChat - 1); if (!profundidadChat) $('#soltar-chat').hidden = true; });
    chat.addEventListener('dragover', (e) => { if (llevaImagenes(e.dataTransfer)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    chat.addEventListener('drop', (e) => {
      e.preventDefault(); e.stopPropagation();
      profundidadChat = 0; $('#soltar-chat').hidden = true;
      adjuntarAlChat(fuentesDe(e.dataTransfer));
    });

    // Barra lateral y bienvenida
    $('#nuevo-catalogo').addEventListener('click', () => {
      document.body.classList.remove('lateral-abierto');
      crearCatalogo('Nuevo catálogo', {});
      requestAnimationFrame(() => { const t = $('.lz-titulo'); if (t) { t.focus(); getSelection().selectAllChildren(t); } });
    });
    $('#abrir-lateral').addEventListener('click', () => document.body.classList.add('lateral-abierto'));
    $('#cerrar-lateral').addEventListener('click', () => document.body.classList.remove('lateral-abierto'));
    $('#plantillas').addEventListener('click', (e) => {
      const b = e.target.closest('[data-plantilla]');
      if (!b) return;
      const nombre = b.dataset.plantilla;
      const cat = crearCatalogo(nombre || 'Nuevo catálogo', A.plantillaPara(nombre));
      if (/colecci/i.test(nombre)) modificar('apariencia', (c) => { c.estilo.mostrarPrecios = false; }, { pintar: true });
      decir(`Creé **${cat.nombre}**. Cada ficha es un ${cat.sustantivo}${cat.campos.length ? `, con los campos ${cat.campos.join(', ')}` : ''}. Envíame las imágenes y te ayudo a colocarlas, o toca el título para cambiarlo.`);
    });
    $('#importar').addEventListener('click', () => $('#archivo-importar').click());
    $('#archivo-importar').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) importarCopia(f); e.target.value = ''; });

    // Barra de herramientas
    $('#agregar-ficha').addEventListener('click', () => {
      const f = nuevaFicha({ nombre: '' });
      modificar('agregar', (c) => { c.items.push(f); });
      abrirEditor(f.id);
      // Agregar y rellenar la ficha cuentan como un solo paso para deshacer
      estado.editando.antes = estado.historial.pop().antes;
      $('#deshacer').disabled = !estado.historial.length;
    });
    $('#subir-imagenes').addEventListener('click', () => $('#archivo-imagenes').click());
    $('#archivo-imagenes').addEventListener('change', async (e) => {
      const archivos = [...e.target.files];
      e.target.value = '';
      if (!archivos.length) return;
      const regs = await importar(archivos);
      if (regs.length) { abrirChat(); mensajeUsuario('', regs); ACCIONES.preguntar_imagenes({}, regs); }
    });
    let busquedaT;
    $('#buscar').addEventListener('input', (e) => { clearTimeout(busquedaT); busquedaT = setTimeout(() => { estado.filtro = e.target.value.trim(); pintarLienzo(); }, 150); });
    $('#deshacer').addEventListener('click', async () => { const et = await deshacer(); if (et) aviso(`Deshecho: ${et}`); });

    // Menús: cerrar al hacer clic fuera o con Escape
    $$('.menu').forEach((m) => m.addEventListener('toggle', () => {
      if (m.open) { $$('.menu').forEach((o) => { if (o !== m) o.open = false; }); if (m.id === 'menu-apariencia') pintarApariencia(); }
    }));
    document.addEventListener('click', (e) => { $$('.menu[open]').forEach((m) => { if (!m.contains(e.target)) m.open = false; }); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $$('.menu[open]').forEach((m) => { m.open = false; $('summary', m).focus(); }); });

    $('#menu-compartir').addEventListener('click', (e) => {
      const b = e.target.closest('[data-exportar]');
      if (!b) return;
      $('#menu-compartir').open = false;
      const f = b.dataset.exportar;
      if (f === 'pdf') imprimir(); else if (f === 'html') exportarHtml(); else exportarJson();
    });
    $('#duplicar-catalogo').addEventListener('click', () => { $('#menu-mas').open = false; const c = duplicarCatalogo(); if (c) aviso(`Copia creada: ${c.nombre}`); });
    $('#borrar-catalogo').addEventListener('click', () => {
      $('#menu-mas').open = false;
      const c = borrarCatalogo();
      if (c) aviso(`Eliminaste «${c.nombre}».`, { texto: 'Deshacer', fn: deshacer });
    });

    // Panel de apariencia
    const panel = $('#panel-apariencia');
    panel.addEventListener('input', (e) => {
      const t = e.target;
      if (!t.name) return;
      if (t.name === 'columnas') { t.nextElementSibling.textContent = t.value; aplicarEstilo('columnas', Number(t.value), true); return; }
      if (t.name === 'acento') { aplicarEstilo('acento', t.value, true); $$('.muestra', panel).forEach((m) => m.setAttribute('aria-pressed', 'false')); return; }
      if (t.name === 'sustantivo') { aplicarEstilo('sustantivo', t.value, true); return; }
    });
    panel.addEventListener('change', (e) => {
      const t = e.target;
      if (!t.name || ['columnas', 'acento', 'sustantivo'].includes(t.name)) return;
      aplicarEstilo(t.name, t.type === 'checkbox' ? t.checked : t.value, false);
    });
    panel.addEventListener('click', (e) => {
      const m = e.target.closest('[data-color]');
      if (m) { aplicarEstilo('acento', m.dataset.color, false); pintarApariencia(); return; }
      const q = e.target.closest('[data-quitar-campo]');
      if (q) { modificar('campos', (c) => { c.campos.splice(Number(q.dataset.quitarCampo), 1); }); pintarApariencia(); return; }
      if (e.target.id === 'a-agregar-campo') {
        const input = $('#a-nuevo-campo');
        const v = input.value.trim();
        if (v) { modificar('campos', (c) => { if (!c.campos.includes(v)) c.campos.push(A.capitalizar(v)); }); pintarApariencia(); $('#a-nuevo-campo').focus(); }
      }
    });
    panel.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'a-nuevo-campo') { e.preventDefault(); $('#a-agregar-campo').click(); } });

    // Lienzo: abrir fichas, editar título, portada y logo
    const lienzo = $('#lienzo');
    let elegirPara = null; // 'portada' | 'logo' | id de ficha
    lienzo.addEventListener('click', (e) => {
      const acc = e.target.closest('[data-accion]');
      if (acc) {
        const a = acc.dataset.accion;
        if (a === 'agregar') { $('#agregar-ficha').click(); return; }
        if (a === 'portada' || a === 'logo') { elegirPara = a; $('#archivo-imagenes-unico').click(); return; }
        if (a === 'quitar-portada') { ACCIONES.quitar_portada(); return; }
        if (a === 'quitar-logo') { ACCIONES.quitar_logo(); return; }
      }
      if (e.target.closest('[contenteditable]')) return;
      const f = e.target.closest('.lz-ficha');
      if (f) abrirEditor(f.dataset.id);
    });
    lienzo.addEventListener('keydown', (e) => {
      const f = e.target.closest('.lz-ficha');
      if (f && (e.key === 'Enter' || e.key === ' ') && e.target === f) { e.preventDefault(); abrirEditor(f.dataset.id); }
      if (e.target.matches('.lz-titulo') && e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    });
    lienzo.addEventListener('focusout', (e) => {
      const t = e.target;
      if (!t.matches || !t.matches('[contenteditable][data-campo]')) return;
      const valor = t.textContent.replace(/\s+/g, ' ').trim();
      const cat = actual();
      if (!cat || cat[t.dataset.campo] === valor) return;
      if (t.dataset.campo === 'nombre' && !valor) { t.textContent = cat.nombre; return; }
      modificar(t.dataset.campo === 'nombre' ? 'título' : 'descripción del catálogo', (c) => { c[t.dataset.campo] = valor; });
    });
    lienzo.addEventListener('error', (e) => {
      if (e.target.tagName !== 'IMG') return;
      const nota = document.createElement('div');
      nota.className = 'lz-roto';
      nota.textContent = 'Este navegador no puede mostrar este formato (el archivo se conserva).';
      e.target.replaceWith(nota);
    }, true);

    const elegirUnico = document.createElement('input');
    elegirUnico.type = 'file';
    elegirUnico.id = 'archivo-imagenes-unico';
    elegirUnico.accept = $('#archivo-imagenes').accept;
    elegirUnico.hidden = true;
    document.body.append(elegirUnico);
    elegirUnico.addEventListener('change', async () => {
      const regs = await importar([...elegirUnico.files]);
      elegirUnico.value = '';
      if (!regs.length) return;
      if (elegirPara === 'portada') ACCIONES.imagen_portada({}, regs);
      else if (elegirPara === 'logo') ACCIONES.imagen_logo({}, regs);
    });

    // Arrastrar sobre el lienzo: imágenes a una ficha, a la cabecera (portada) o al fondo (fichas nuevas); fichas para reordenar
    let arrastrada = null;
    const limpiarDestinos = () => $$('.es-destino, .antes-de', lienzo).forEach((x) => x.classList.remove('es-destino', 'antes-de'));
    lienzo.addEventListener('dragstart', (e) => {
      const f = e.target.closest && e.target.closest('.lz-ficha');
      if (!f) return;
      arrastrada = f.dataset.id;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('application/x-ficha', arrastrada);
      requestAnimationFrame(() => f.classList.add('arrastrando'));
    });
    lienzo.addEventListener('dragend', () => { arrastrada = null; limpiarDestinos(); $$('.arrastrando', lienzo).forEach((x) => x.classList.remove('arrastrando')); });
    lienzo.addEventListener('dragover', (e) => {
      if (arrastrada) {
        const f = e.target.closest('.lz-ficha');
        if (!f || f.dataset.id === arrastrada) return;
        e.preventDefault();
        limpiarDestinos();
        f.classList.add('antes-de');
        return;
      }
      if (!llevaImagenes(e.dataTransfer) || !actual()) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      limpiarDestinos();
      const destino = e.target.closest('.lz-ficha') || e.target.closest('.lz-cabecera') || e.target.closest('.lz');
      if (destino) destino.classList.add('es-destino');
    });
    lienzo.addEventListener('dragleave', (e) => { if (!lienzo.contains(e.relatedTarget)) limpiarDestinos(); });
    lienzo.addEventListener('drop', async (e) => {
      limpiarDestinos();
      if (arrastrada) {
        const f = e.target.closest('.lz-ficha');
        e.preventDefault();
        if (!f || f.dataset.id === arrastrada) return;
        const id = arrastrada;
        const destinoId = f.dataset.id;
        modificar('mover', (c) => {
          const it = c.items.find((i) => i.id === id);
          const destino = c.items.find((i) => i.id === destinoId);
          c.items = c.items.filter((i) => i.id !== id);
          if (it.categoria !== destino.categoria) it.categoria = destino.categoria;
          c.items.splice(c.items.findIndex((i) => i.id === destinoId), 0, it);
        });
        return;
      }
      if (!actual()) return;
      e.preventDefault();
      e.stopPropagation();
      const fuentes = fuentesDe(e.dataTransfer);
      if (!fuentes.length) return;
      const ficha = e.target.closest('.lz-ficha');
      const cabecera = e.target.closest('.lz-cabecera');
      const regs = await importar(fuentes);
      if (!regs.length) return;
      mensajeUsuario('', regs);
      if (ficha) await ACCIONES.asignar_imagenes({ ref: { id: ficha.dataset.id } }, regs);
      else if (cabecera) await ACCIONES.imagen_portada({}, regs);
      else await ACCIONES.crear_desde_imagenes({}, regs);
    });

    // Fuera de las zonas: que el navegador no abra el archivo; las imágenes van al asistente
    window.addEventListener('dragover', (e) => { if (llevaImagenes(e.dataTransfer)) e.preventDefault(); });
    window.addEventListener('drop', (e) => {
      if (!llevaImagenes(e.dataTransfer)) return;
      e.preventDefault();
      if (editor.open) return;
      adjuntarAlChat(fuentesDe(e.dataTransfer));
    });

    // Pegar imágenes en cualquier parte: al editor si está abierto, si no al asistente
    document.addEventListener('paste', (e) => {
      const enCampo = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
      const fuentes = fuentesDe(e.clipboardData, { textoComoEnlace: !enCampo });
      if (!fuentes.length) return;
      // Pegar un enlace como texto en el chat: se deja como texto (el asistente lo leerá al enviar)
      if (enCampo && fuentes.every((f) => typeof f === 'string') && e.target === campo) return;
      if (enCampo && e.target !== campo && fuentes.every((f) => typeof f === 'string')) return;
      e.preventDefault();
      if (editor.open) agregarImagenesAEditor(fuentes);
      else adjuntarAlChat(fuentes);
    });

    // Atajos
    document.addEventListener('keydown', (e) => {
      const enCampo = e.target.closest && e.target.closest('input, textarea, [contenteditable]');
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && !enCampo && !editor.open) {
        e.preventDefault();
        deshacer().then((et) => { if (et) aviso(`Deshecho: ${et}`); });
      }
    });

    // Editor
    $('#editor-form').addEventListener('submit', () => { /* method=dialog cierra solo */ });
    editor.addEventListener('close', () => { if (estado.editando) cerrarEditor(true); });
    editor.addEventListener('click', (e) => { if (e.target === editor) cerrarEditor(true); });
    $('#e-nombre').addEventListener('input', (e) => cambiarEnEditor((f) => { f.nombre = e.target.value; }));
    $('#e-precio').addEventListener('input', (e) => cambiarEnEditor((f, cat) => {
      const v = e.target.value.trim();
      f.precio = v ? A.leerPrecio(v) : null;
      $('#e-precio-vista').textContent = v && f.precio == null ? 'No entiendo ese precio' : L.formatoPrecio(f.precio, cat.estilo.moneda);
    }));
    $('#e-categoria').addEventListener('input', (e) => cambiarEnEditor((f) => { f.categoria = e.target.value.trim(); }));
    $('#e-descripcion').addEventListener('input', (e) => cambiarEnEditor((f) => { f.descripcion = e.target.value; }));
    $('#e-agregar-campo').addEventListener('click', () => {
      const input = $('#e-nuevo-campo');
      const v = A.capitalizar(input.value.trim());
      if (!v) { input.focus(); return; }
      cambiarEnEditor((f, cat) => { if (!cat.campos.includes(v)) cat.campos.push(v); });
      input.value = '';
      pintarExtras();
      const ultimo = $$('#e-extras input').pop();
      if (ultimo) ultimo.focus();
    });
    $('#e-nuevo-campo').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#e-agregar-campo').click(); } });
    $('#e-eliminar').addEventListener('click', () => {
      const id = estado.editando.id;
      const nombre = fichaPorId(id).nombre || 'la ficha';
      cambiarEnEditor((f, cat) => { cat.items = cat.items.filter((i) => i.id !== id); });
      cerrarEditor(true);
      guardar(actual());
      pintar();
      aviso(`Eliminaste «${nombre}».`, { texto: 'Deshacer', fn: deshacer });
    });
    $('#e-duplicar').addEventListener('click', () => {
      const it = fichaPorId(estado.editando.id);
      cerrarEditor(true);
      ACCIONES.duplicar_item({ ref: { id: it.id } });
    });
    $('#archivo-editor').addEventListener('change', (e) => { agregarImagenesAEditor([...e.target.files]); e.target.value = ''; });

    const vista = $('#editor-vista');
    vista.addEventListener('click', (e) => {
      if (e.target.closest('[data-editor="elegir"]')) { $('#archivo-editor').click(); return; }
      const img = e.target.closest('img');
      if (!img) return;
      // Punto de foco: en coordenadas de la imagen real (se muestra completa, con bandas)
      const caja = img.getBoundingClientRect();
      const escala = Math.min(caja.width / img.naturalWidth, caja.height / img.naturalHeight) || 1;
      const ancho = img.naturalWidth * escala;
      const alto = img.naturalHeight * escala;
      const x = Math.min(100, Math.max(0, ((e.clientX - caja.left - (caja.width - ancho) / 2) / ancho) * 100));
      const y = Math.min(100, Math.max(0, ((e.clientY - caja.top - (caja.height - alto) / 2) / alto) * 100));
      cambiarEnEditor((f) => { f.imagenes[estado.editando.sel].foco = [Math.round(x), Math.round(y)]; }, { repintarImagenes: true });
    });
    let profundidadVista = 0;
    const zonaEditor = $('.editor-imagenes');
    zonaEditor.addEventListener('dragenter', (e) => { if (llevaImagenes(e.dataTransfer)) { profundidadVista++; vista.classList.add('es-destino'); } });
    zonaEditor.addEventListener('dragleave', () => { profundidadVista = Math.max(0, profundidadVista - 1); if (!profundidadVista) vista.classList.remove('es-destino'); });
    zonaEditor.addEventListener('dragover', (e) => { if (llevaImagenes(e.dataTransfer) || e.dataTransfer.types.includes('application/x-miniatura')) e.preventDefault(); });
    zonaEditor.addEventListener('drop', (e) => {
      profundidadVista = 0; vista.classList.remove('es-destino');
      if (e.dataTransfer.types.includes('application/x-miniatura')) {
        e.preventDefault();
        const desde = Number(e.dataTransfer.getData('application/x-miniatura'));
        const destino = e.target.closest('[data-indice]');
        if (destino) moverImagen(desde, Number(destino.dataset.indice));
        return;
      }
      e.preventDefault(); e.stopPropagation();
      agregarImagenesAEditor(fuentesDe(e.dataTransfer));
    });
    $('#editor-miniaturas').addEventListener('dragstart', (e) => {
      const b = e.target.closest('[data-indice]');
      if (b) { e.dataTransfer.setData('application/x-miniatura', b.dataset.indice); e.dataTransfer.effectAllowed = 'move'; }
    });
    $('#editor-miniaturas').addEventListener('click', (e) => {
      if (e.target.closest('[data-editor="elegir"]')) { $('#archivo-editor').click(); return; }
      const b = e.target.closest('[data-indice]');
      if (b) { estado.editando.sel = Number(b.dataset.indice); pintarImagenesEditor(); }
    });
    $('#editor-herramientas').addEventListener('click', (e) => {
      const b = e.target.closest('[data-editor]');
      if (!b) return;
      const sel = estado.editando.sel;
      const accion = b.dataset.editor;
      if (accion === 'ajuste') cambiarEnEditor((f, cat) => { const r = f.imagenes[sel]; r.ajuste = (r.ajuste || cat.estilo.ajuste) === 'contain' ? 'cover' : 'contain'; }, { repintarImagenes: true });
      if (accion === 'principal') moverImagen(sel, 0);
      if (accion === 'izquierda') moverImagen(sel, sel - 1);
      if (accion === 'derecha') moverImagen(sel, sel + 1);
      if (accion === 'quitar') cambiarEnEditor((f) => { f.imagenes.splice(sel, 1); }, { repintarImagenes: true });
      if (accion === 'portada-catalogo') { cambiarEnEditor((f, cat) => { cat.portada = { ...f.imagenes[sel], foco: [...(f.imagenes[sel].foco || [50, 50])] }; }); aviso('Esta imagen es ahora la portada del catálogo.'); }
    });
  }

  /* ======================= Arranque ======================= */

  async function iniciar() {
    const estilos = document.createElement('style');
    estilos.id = 'estilos-lienzo';
    estilos.textContent = L.css;
    document.head.append(estilos);
    conectar();
    await DB.abrir();
    const [catalogos, imagenes] = await Promise.all([DB.todosCatalogos(), DB.todasImagenes()]);
    imagenes.forEach((r) => registros.set(r.id, r));
    estado.catalogos = (catalogos || []).sort((a, b) => (b.actualizado || 0) - (a.actualizado || 0));
    estado.catalogos.forEach((c) => { c.estilo = { ...ESTILO_BASE, ...(c.estilo || {}) }; c.campos = c.campos || []; c.items = c.items || []; });
    estado.actualId = estado.catalogos[0] ? estado.catalogos[0].id : null;
    limpiarHuerfanas(imagenes);
    pintar();

    decir(estado.catalogos.length
      ? `Hola de nuevo. Estás en **${actual().nombre}**. Envíame imágenes y te ayudo a colocarlas, o dime qué agregar o cambiar.`
      : 'Hola, soy el asistente de tus catálogos. Puedo crear catálogos de lo que quieras, agregar fichas y colocar las imágenes donde me digas.\n\nAcepto imágenes de cualquier formato y tamaño, sin recomprimirlas: arrástralas aquí, pégalas con Ctrl+V, adjúntalas con el clip o pega un enlace.\n\nPara empezar, dime por ejemplo «crea un catálogo de zapatos».');
    if (DB.enMemoria) decir('Ojo: este navegador no me deja guardar (puede ser una ventana privada). Lo que hagas se perderá al cerrar; descarga una copia de seguridad antes de salir.');

    DB.persistir();
    const espacio = await DB.espacio();
    if (espacio && espacio.usage != null) {
      const mb = (espacio.usage / 1048576);
      $('#espacio').textContent = `Todo se guarda solo en este navegador (${mb < 1 ? 'menos de 1' : Math.round(mb)} MB usados).`;
    }
  }

  iniciar();
})();

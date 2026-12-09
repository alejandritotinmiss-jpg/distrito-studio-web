/* Interacciones de la landing de Distrito Studio.
   Script clásico (no módulo): funciona abriendo index.html como archivo.
   Cada bloque arranca por separado: si uno falla, los demás siguen y el contenido se ve igual.
   Animaciones solo con transform y opacity; con movimiento reducido no se anima nada. */
(function () {
  'use strict';

  var html = document.documentElement;
  var R = window.DistritoRecomendador;

  function consulta(q) {
    return window.matchMedia ? window.matchMedia(q) : { matches: false, addEventListener: function () {} };
  }
  var reducir = consulta('(prefers-reduced-motion: reduce)');
  var punteroFino = consulta('(hover: hover) and (pointer: fine)');
  var escritorio = consulta('(min-width: 1024px)');
  function alCambiar(mq, fn) {
    if (mq.addEventListener) mq.addEventListener('change', fn);
    else if (mq.addListener) mq.addListener(fn);
  }
  function todos(sel, raiz) { return Array.prototype.slice.call((raiz || document).querySelectorAll(sel)); }
  function limitar(v, min, max) { return Math.min(max, Math.max(min, v)); }

  function seguro(nombre, fn) {
    try { fn(); } catch (error) { if (window.console) console.error('[' + nombre + ']', error); }
  }

  /* ---------- Ir al formulario con datos rellenados (lo usan Servicios y el selector) ---------- */
  function irAlFormulario(tipo, mensaje) {
    var form = document.querySelector('[data-formulario]');
    var destino = document.getElementById('contacto');
    if (!form || !destino) return;
    if (tipo) form.elements.tipo.value = tipo;
    if (typeof mensaje === 'string') form.elements.mensaje.value = mensaje;
    ['tipo', 'mensaje'].forEach(function (n) { if (form.elements[n].getAttribute('aria-invalid') === 'true') marcarCampo(form, n, false); });
    destino.scrollIntoView({ behavior: reducir.matches ? 'auto' : 'smooth', block: 'start' });
    var primero = ['nombre', 'email'].map(function (n) { return form.elements[n]; }).filter(function (c) { return !c.value; })[0] || form.elements.mensaje;
    primero.focus({ preventScroll: true });
  }

  /* ---------- 4 · Entradas al hacer scroll: una sola vez, con ritmo distinto por bloque ---------- */
  function revelar() {
    todos('.servicio__fila[data-revela]').forEach(function (el, i) { el.style.setProperty('--orden', i); });
    if (!html.classList.contains('anima')) return;
    var observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (e.isIntersecting) { e.target.classList.add('visto'); observador.unobserve(e.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    todos('[data-revela]').forEach(function (el) { observador.observe(el); });
  }

  /* ---------- 1 · Titular: las letras se levantan cerca del cursor; las líneas se separan al hacer scroll ---------- */
  function titular() {
    var h1 = document.querySelector('[data-titular]');
    if (!h1) return;
    var seccion = h1.closest('section') || h1;
    var lineas = todos('.titular__linea', h1);
    var leido = lineas.map(function (l) { return l.textContent.trim(); }).join(' ');
    var letras = [];
    var movibles = [];

    lineas.forEach(function (linea) {
      var mueve = document.createElement('span');
      mueve.className = 'titular__mueve';
      var palabras = linea.textContent.trim().split(/\s+/);
      palabras.forEach(function (p, i) {
        var palabra = document.createElement('span');
        palabra.className = 'palabra';
        Array.from(p).forEach(function (c) {
          var letra = document.createElement('span');
          letra.className = 'letra';
          letra.textContent = c;
          palabra.appendChild(letra);
          letras.push({ el: letra, x: 0, y: 0, actual: 0, objetivo: 0 });
        });
        mueve.appendChild(palabra);
        if (i < palabras.length - 1) mueve.appendChild(document.createTextNode(' '));
      });
      linea.textContent = '';
      linea.appendChild(mueve);
      linea.setAttribute('aria-hidden', 'true');
      movibles.push({ el: mueve, actual: 0 });
    });
    // El lector de pantalla lee la frase entera, no letra a letra
    var leer = document.createElement('span');
    leer.className = 'sr-only';
    leer.textContent = leido;
    h1.appendChild(leer);

    var cuerpo = 16;
    function medir() {
      var base = h1.getBoundingClientRect();
      cuerpo = parseFloat(getComputedStyle(h1).fontSize) || 16;
      letras.forEach(function (l) {
        var r = l.el.getBoundingClientRect();
        l.x = r.left + r.width / 2 - base.left;
        l.y = r.top + r.height / 2 - base.top;
      });
    }

    var puntero = null;
    var corriendo = false;

    function pedir() { if (!corriendo) { corriendo = true; requestAnimationFrame(cuadro); } }

    function cuadro() {
      corriendo = false;
      if (reducir.matches) { reposo(); return; }
      var base = h1.getBoundingClientRect();
      var radio = cuerpo * 1.6;
      var quieto = true;

      letras.forEach(function (l) {
        var k = 0;
        if (puntero) {
          var d = Math.hypot(puntero.x - base.left - l.x, puntero.y - base.top - l.y);
          k = limitar(1 - d / radio, 0, 1);
          k = k * k * (3 - 2 * k);
        }
        l.objetivo = k;
        l.actual += (l.objetivo - l.actual) * 0.2;
        if (Math.abs(l.objetivo - l.actual) > 0.002) quieto = false;
        l.el.style.transform = l.actual < 0.002 ? '' :
          'translateY(' + (-l.actual * cuerpo * 0.1).toFixed(2) + 'px) scaleY(' + (1 + l.actual * 0.08).toFixed(3) + ')';
      });

      // Scroll: al bajar, las líneas se separan en direcciones contrarias (hasta un 6 % del ancho)
      var caja = seccion.getBoundingClientRect();
      var progreso = limitar(-caja.top / Math.max(caja.height, 1), 0, 1);
      movibles.forEach(function (m, i) {
        var objetivo = (i % 2 ? 1 : -1) * progreso * window.innerWidth * 0.06;
        m.actual += (objetivo - m.actual) * 0.18;
        if (Math.abs(objetivo - m.actual) > 0.2) quieto = false;
        m.el.style.transform = Math.abs(m.actual) < 0.2 ? '' : 'translateX(' + m.actual.toFixed(1) + 'px)';
      });

      if (!quieto) pedir();
    }

    function reposo() {
      letras.forEach(function (l) { l.actual = 0; l.el.style.transform = ''; });
      movibles.forEach(function (m) { m.actual = 0; m.el.style.transform = ''; });
    }

    medir();
    window.addEventListener('resize', function () { medir(); pedir(); });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(medir);
    // Se vuelve a medir cuando termina la entrada del titular (las líneas suben 0,3em al cargar)
    window.setTimeout(medir, 1100);

    seccion.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse' || !punteroFino.matches) return;
      puntero = { x: e.clientX, y: e.clientY };
      pedir();
    });
    seccion.addEventListener('pointerleave', function () { puntero = null; pedir(); });
    // En móvil no hay cursor: el equivalente es el scroll, que funciona igual con el dedo
    window.addEventListener('scroll', pedir, { passive: true });
    alCambiar(reducir, function () { if (reducir.matches) reposo(); else pedir(); });
  }

  /* ---------- 2 · Servicios: hover o toque despliega el detalle; en escritorio, la muestra sigue al cursor ---------- */
  function servicios() {
    var lista = document.querySelector('[data-servicios]');
    if (!lista) return;
    var items = todos('.servicio', lista);
    var seguidor = document.querySelector('[data-seguidor]');
    var seccion = lista.closest('section');
    var alto = 0;

    function soloUno(item) { items.forEach(function (o) { if (o !== item && o.open) o.open = false; }); }

    // En escritorio el detalle va en absoluto a la derecha: la lista reserva el alto del más alto visto
    function medir(reiniciar) {
      if (!escritorio.matches) { lista.style.removeProperty('--alto-detalle'); alto = 0; return; }
      if (reiniciar) alto = 0;
      var abierto = items.filter(function (i) { return i.open; })[0];
      if (!abierto) return;
      var detalle = abierto.querySelector('.servicio__detalle');
      alto = Math.max(alto, detalle.offsetHeight + 24);
      lista.style.setProperty('--alto-detalle', alto + 'px');
    }

    items.forEach(function (item) {
      var fila = item.querySelector('summary');
      var espera = null;
      item.addEventListener('toggle', function () { if (item.open) { soloUno(item); medir(false); } });
      // En escritorio siempre queda uno abierto: el panel de la derecha nunca se queda vacío
      fila.addEventListener('click', function (e) { if (escritorio.matches && item.open) e.preventDefault(); });
      fila.addEventListener('pointerenter', function (e) {
        if (e.pointerType !== 'mouse' || !escritorio.matches || !punteroFino.matches) return;
        espera = window.setTimeout(function () { if (!item.open) item.open = true; }, 90);
        if (seguidorActivo()) mostrarMuestra(item);
      });
      fila.addEventListener('pointerleave', function () { window.clearTimeout(espera); });
    });

    // Enlaces "Pedir presupuesto de…": llevan al formulario con el tipo ya elegido
    todos('[data-prellenar]', lista).forEach(function (a) {
      a.addEventListener('click', function (e) {
        e.preventDefault();
        irAlFormulario(a.getAttribute('data-prellenar'));
      });
    });

    /* Muestra que sigue al cursor */
    var pos = { x: 0, y: 0 }, objetivo = { x: 0, y: 0 }, visible = false, corriendo = false, actual = null;
    function seguidorActivo() { return !!seguidor && escritorio.matches && punteroFino.matches && !reducir.matches; }
    function aplicarModo() {
      if (seccion) seccion.classList.toggle('sigue-cursor', seguidorActivo());
      if (!seguidorActivo()) ocultar();
      medir(true);
    }
    function mostrarMuestra(item) {
      if (actual !== item) {
        var hueco = item.querySelector('[data-muestra]');
        seguidor.innerHTML = '';
        if (hueco) seguidor.appendChild(hueco.cloneNode(true));
        actual = item;
      }
      if (!visible) { visible = true; seguidor.classList.add('esta-visible'); pos.x = objetivo.x; pos.y = objetivo.y; }
      pedir();
    }
    function ocultar() { visible = false; actual = null; if (seguidor) seguidor.classList.remove('esta-visible'); }
    function pedir() { if (!corriendo) { corriendo = true; requestAnimationFrame(cuadro); } }
    function cuadro() {
      corriendo = false;
      pos.x += (objetivo.x - pos.x) * 0.16;
      pos.y += (objetivo.y - pos.y) * 0.16;
      var inclinacion = limitar((objetivo.x - pos.x) * 0.04, -4, 4);
      seguidor.style.transform = 'translate3d(' + pos.x.toFixed(1) + 'px,' + pos.y.toFixed(1) + 'px,0) rotate(' + inclinacion.toFixed(2) + 'deg)';
      if (visible && (Math.abs(objetivo.x - pos.x) > 0.3 || Math.abs(objetivo.y - pos.y) > 0.3)) pedir();
    }
    if (seguidor) {
      lista.addEventListener('pointermove', function (e) {
        if (e.pointerType !== 'mouse' || !seguidorActivo()) return;
        var ancho = seguidor.offsetWidth || 300, altoS = seguidor.offsetHeight || 190;
        objetivo.x = limitar(e.clientX + 28, 8, window.innerWidth - ancho - 8);
        objetivo.y = limitar(e.clientY - altoS / 2, 8, window.innerHeight - altoS - 8);
        var fila = e.target.closest && e.target.closest('summary');
        if (fila) mostrarMuestra(fila.parentElement); else if (visible) ocultar();
        pedir();
      });
      lista.addEventListener('pointerleave', ocultar);
    }

    aplicarModo();
    alCambiar(escritorio, aplicarModo);
    alCambiar(punteroFino, aplicarModo);
    alCambiar(reducir, aplicarModo);
    window.addEventListener('resize', function () { medir(true); });
  }

  /* ---------- WhatsApp: todo queda oculto hasta que <body data-whatsapp> tenga un número real ---------- */
  var numeroWhatsApp = '';
  function enlaceWhatsApp(texto) {
    return 'https://wa.me/' + numeroWhatsApp + '?text=' + encodeURIComponent(texto);
  }
  function whatsapp() {
    var cifras = (document.body.getAttribute('data-whatsapp') || '').replace(/\D/g, '');
    if (cifras.length < 8 || cifras.length > 15) return;
    numeroWhatsApp = cifras;
    todos('[data-whatsapp-enlace]').forEach(function (a) {
      a.href = enlaceWhatsApp(a.getAttribute('data-whatsapp-texto') || '');
      a.hidden = false;
    });
    todos('[data-whatsapp-dato]').forEach(function (el) { el.hidden = false; });
    document.body.classList.add('con-whatsapp');
  }

  /* ---------- Párrafo que se ilumina palabra a palabra al hacer scroll (solo opacidad, por clases) ---------- */
  function ilumina() {
    if (reducir.matches) return;
    todos('[data-ilumina]').forEach(function (p) {
      var palabras = p.textContent.trim().split(/\s+/);
      p.textContent = '';
      var spans = palabras.map(function (w, i) {
        var s = document.createElement('span');
        s.className = 'ilu';
        s.textContent = w;
        p.appendChild(s);
        if (i < palabras.length - 1) p.appendChild(document.createTextNode(' '));
        return s;
      });
      p.classList.add('ilumina-activa');
      var encendidas = -1, corriendo = false;
      function cuadro() {
        corriendo = false;
        var alto = window.innerHeight, caja = p.getBoundingClientRect();
        // Empieza cuando el párrafo asoma por abajo; termina cuando su final pasa por el centro de la pantalla
        var recorrido = alto * 0.4 + caja.height;
        var progreso = limitar((alto * 0.9 - caja.top) / recorrido, 0, 1);
        var n = Math.round(progreso * spans.length);
        if (n === encendidas) return;
        encendidas = n;
        spans.forEach(function (s, i) { s.classList.toggle('encendida', i < n); });
      }
      function pedir() { if (!corriendo) { corriendo = true; requestAnimationFrame(cuadro); } }
      window.addEventListener('scroll', pedir, { passive: true });
      window.addEventListener('resize', pedir);
      // Si el visitante activa "reducir movimiento" con la página abierta, todo encendido
      alCambiar(reducir, function () { if (reducir.matches) { p.classList.remove('ilumina-activa'); } else { p.classList.add('ilumina-activa'); pedir(); } });
      pedir();
    });
  }

  /* ---------- 3 · ¿Qué necesitas?: tres pasos, recomendación y salto al formulario ---------- */
  function selector() {
    var form = document.querySelector('[data-selector]');
    if (!form || !R) return;
    var preguntas = todos('[data-pregunta]', form);
    var progreso = form.querySelector('[data-progreso]');
    var pasoTexto = form.querySelector('[data-paso-texto]');
    var barra = form.querySelector('[data-barra]');
    var aviso = form.querySelector('[data-aviso]');
    var acciones = form.querySelector('[data-acciones]');
    var atras = form.querySelector('[data-atras]');
    var siguiente = form.querySelector('[data-siguiente]');
    var resultado = form.querySelector('[data-resultado]');
    var titulo = form.querySelector('[data-resultado-titulo]');
    var motivos = form.querySelector('[data-resultado-motivos]');
    var noNecesitas = form.querySelector('[data-resultado-no]');
    var porWhatsApp = form.querySelector('[data-whatsapp-resultado]');
    var total = preguntas.length;
    var paso = 0;
    var recomendacion = null;

    form.classList.add('selector--activo');
    progreso.hidden = false;

    function valor(nombre) {
      var marcado = form.querySelector('input[name="' + nombre + '"]:checked');
      return marcado ? marcado.value : '';
    }

    function mostrar(n, enfocar) {
      paso = n;
      aviso.hidden = true;
      var fin = n >= total;
      preguntas.forEach(function (p, i) { p.hidden = i !== n; });
      acciones.hidden = fin;
      resultado.hidden = !fin;
      atras.hidden = n === 0;
      siguiente.firstChild.nodeValue = n === total - 1 ? 'Ver recomendación ' : 'Siguiente ';
      pasoTexto.textContent = fin ? 'Tu recomendación' : 'Paso ' + (n + 1) + ' de ' + total;
      barra.style.transform = 'scaleX(' + (fin ? 1 : (n + 1) / total) + ')';
      if (enfocar) (fin ? resultado : preguntas[n].querySelector('legend')).focus();
    }

    function avanzar() {
      var nombre = preguntas[paso].getAttribute('data-pregunta');
      if (!valor(nombre)) {
        aviso.hidden = false;
        var primera = preguntas[paso].querySelector('input');
        if (primera) primera.focus();
        return;
      }
      if (paso < total - 1) { mostrar(paso + 1, true); return; }
      recomendacion = R.recomendar({ objetivo: valor('objetivo'), plazo: valor('plazo'), presupuesto: valor('presupuesto') });
      if (!recomendacion) return;
      titulo.textContent = recomendacion.titulo;
      motivos.textContent = '';
      recomendacion.motivos.forEach(function (m) {
        var li = document.createElement('li');
        li.textContent = m;
        motivos.appendChild(li);
      });
      noNecesitas.textContent = recomendacion.noNecesitas;
      // Con número de WhatsApp configurado, el mismo mensaje también se puede mandar por ahí
      if (porWhatsApp && numeroWhatsApp) {
        porWhatsApp.href = enlaceWhatsApp(recomendacion.mensaje);
        porWhatsApp.hidden = false;
      }
      mostrar(total, true);
    }

    siguiente.addEventListener('click', avanzar);
    atras.addEventListener('click', function () { if (paso > 0) mostrar(paso - 1, true); });
    // Enter dentro del selector: avanza en lugar de enviar nada
    form.addEventListener('submit', function (e) { e.preventDefault(); if (paso < total) avanzar(); });
    // Los navegadores no envían el formulario con Enter desde una opción de radio: Enter sobre una opción avanza
    form.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.type === 'radio' && paso < total) { e.preventDefault(); avanzar(); }
    });
    form.addEventListener('change', function () { aviso.hidden = true; });
    form.querySelector('[data-ir-contacto]').addEventListener('click', function () {
      if (recomendacion) irAlFormulario(recomendacion.tipo, recomendacion.mensaje);
    });
    form.querySelector('[data-reiniciar]').addEventListener('click', function () {
      form.reset();
      recomendacion = null;
      if (porWhatsApp) porWhatsApp.hidden = true;
      mostrar(0, true);
    });

    mostrar(0, false);
  }

  /* ---------- Contacto: validación (mismas reglas y textos que server/contrato.js) y envío ---------- */
  var CORREO_EJEMPLO = 'hola@distritostudio.example'; // [EJEMPLO] cambiar por el email real
  var PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var TIPOS = ['web', 'tienda', 'producto', 'otro'];

  function limpiarTexto(v, multilinea) {
    var s = String(v == null ? '' : v);
    s = multilinea ? s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '') : s.replace(/[\u0000-\u001F\u007F]/g, ' ');
    return (s.normalize ? s.normalize('NFC') : s).trim();
  }

  var REGLAS = {
    nombre: function (f) { var v = limpiarTexto(f.nombre.value); return v.length >= 2 && v.length <= 80; },
    email: function (f) { var v = limpiarTexto(f.email.value); return v.length <= 254 && PATRON_EMAIL.test(v); },
    empresa: function (f) { return limpiarTexto(f.empresa.value).length <= 120; },
    tipo: function (f) { return TIPOS.indexOf(f.tipo.value) !== -1; },
    mensaje: function (f) { var v = limpiarTexto(f.mensaje.value, true); return v.length >= 20 && v.length <= 2000; },
    privacidad: function (f) { return f.privacidad.checked; }
  };

  function marcarCampo(form, nombre, mal, texto) {
    var campo = form.elements[nombre];
    var error = document.getElementById('f-' + nombre + '-err');
    if (!campo || !error) return;
    if (mal) campo.setAttribute('aria-invalid', 'true'); else campo.removeAttribute('aria-invalid');
    if (texto) error.textContent = texto;
    error.hidden = !mal;
  }

  function uuid() {
    var c = window.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    if (!c || !c.getRandomValues) return '';
    var b = c.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    var h = Array.prototype.map.call(b, function (x) { return (x + 0x100).toString(16).slice(1); }).join('');
    return h.slice(0, 8) + '-' + h.slice(8, 12) + '-' + h.slice(12, 16) + '-' + h.slice(16, 20) + '-' + h.slice(20);
  }

  function formulario() {
    var form = document.querySelector('[data-formulario]');
    if (!form) return;
    var f = form.elements;
    var clave = form.querySelector('[data-clave]');
    var estado = form.querySelector('[data-estado]');
    var boton = form.querySelector('[data-enviar]');
    var correo = form.querySelector('[data-correo]');
    var textoBoton = boton.innerHTML;
    var enviando = false;

    function nuevaClave() { clave.value = uuid(); }
    function avisar(texto, tipo) { estado.textContent = texto; estado.setAttribute('data-tipo', tipo || ''); }

    function validar() {
      var mal = [];
      Object.keys(REGLAS).forEach(function (n) {
        var ok = REGLAS[n](f);
        marcarCampo(form, n, !ok);
        if (!ok) mal.push(n);
      });
      return mal;
    }

    // Al corregir un campo marcado, el error se va en cuanto el valor es válido
    Object.keys(REGLAS).forEach(function (n) {
      var campo = f[n];
      var revisar = function () { if (campo.getAttribute('aria-invalid') === 'true' && REGLAS[n](f)) marcarCampo(form, n, false); };
      campo.addEventListener('input', revisar);
      campo.addEventListener('change', revisar);
    });

    function enlaceCorreo() {
      var tipo = f.tipo.options[f.tipo.selectedIndex] ? f.tipo.options[f.tipo.selectedIndex].text : '';
      var cuerpo = 'Nombre: ' + limpiarTexto(f.nombre.value) + '\n' +
        (limpiarTexto(f.empresa.value) ? 'Empresa: ' + limpiarTexto(f.empresa.value) + '\n' : '') +
        'Tipo de proyecto: ' + tipo + '\n\n' + limpiarTexto(f.mensaje.value, true);
      return 'mailto:' + CORREO_EJEMPLO + '?subject=' + encodeURIComponent('Presupuesto: ' + tipo) + '&body=' + encodeURIComponent(cuerpo);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (enviando) return;
      correo.hidden = true;
      var mal = validar();
      if (mal.length) {
        avisar(mal.length === 1 ? 'Hay 1 campo por corregir. Está marcado debajo.' : 'Hay ' + mal.length + ' campos por corregir. Están marcados debajo de cada uno.', 'error');
        f[mal[0]].focus();
        return;
      }
      // Abierta como archivo (sin servidor) no hay a dónde enviar: se ofrece el correo
      if (location.protocol === 'file:') {
        avisar('Estás viendo la página como archivo, sin servidor, así que el formulario no puede enviarse desde aquí. Abre el mensaje en tu correo o arranca el servidor (npm start) y entra en http://127.0.0.1:3000/interactiva/.', 'error');
        correo.href = enlaceCorreo();
        correo.hidden = false;
        return;
      }

      enviando = true;
      boton.disabled = true;
      boton.textContent = 'Enviando…';
      form.setAttribute('aria-busy', 'true');
      avisar('', '');
      var control = window.AbortController ? new AbortController() : null;
      var limite = control ? window.setTimeout(function () { control.abort(); }, 15000) : null;

      fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' }, signal: control ? control.signal : undefined })
        .then(function (res) {
          return res.json().catch(function () { return null; }).then(function (datos) { return { res: res, datos: datos }; });
        })
        .then(function (r) {
          var d = r.datos;
          if (r.res.ok && d && d.ok) {
            form.reset();
            Object.keys(REGLAS).forEach(function (n) { marcarCampo(form, n, false); });
            nuevaClave();
            avisar('Tu solicitud de presupuesto ha llegado. Te contestamos por email.', 'ok');
            return;
          }
          if (d && d.campos) {
            var primero = null;
            Object.keys(d.campos).forEach(function (n) { marcarCampo(form, n, true, d.campos[n]); primero = primero || n; });
            if (primero && f[primero]) f[primero].focus();
          }
          avisar((d && d.mensaje) || 'Algo ha fallado en el servidor. Inténtalo de nuevo en un minuto: lo que escribiste sigue aquí.', 'error');
        })
        .catch(function () {
          avisar('No hemos podido conectar con el servidor. Revisa tu conexión y vuelve a enviarlo: lo que escribiste sigue aquí y no se duplicará.', 'error');
        })
        .then(function () {
          if (limite) window.clearTimeout(limite);
          enviando = false;
          boton.disabled = false;
          boton.innerHTML = textoBoton;
          form.removeAttribute('aria-busy');
        });
    });

    nuevaClave();
  }

  seguro('revelar', revelar);
  seguro('titular', titular);
  seguro('servicios', servicios);
  seguro('whatsapp', whatsapp);
  seguro('ilumina', ilumina);
  seguro('selector', selector);
  seguro('formulario', formulario);
  // .listo: arranca la entrada del titular y desactiva la red de seguridad de arranque.js
  requestAnimationFrame(function () { html.classList.add('listo'); });
})();

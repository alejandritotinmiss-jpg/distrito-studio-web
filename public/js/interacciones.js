/* Interacciones de la landing de Distrito Studio.
   Script clásico (no módulo): funciona abriendo index.html como archivo.
   Cada bloque arranca por separado: si uno falla, los demás siguen y el contenido se ve igual.
   Animaciones solo con transform y opacity; con movimiento reducido no se anima nada. */
(function () {
  'use strict';

  var html = document.documentElement;
  var R = window.DistritoRecomendador;
  var PATRON_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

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

  /* ---------- 2 · Servicios: hover o toque despliega el detalle (con su muestra) ---------- */
  function servicios() {
    var lista = document.querySelector('[data-servicios]');
    if (!lista) return;
    var items = todos('.servicio', lista);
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

    medir(true);
    alCambiar(escritorio, function () { medir(true); });
    // Las fuentes cambian el alto del detalle: se vuelve a medir cuando cargan
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { medir(true); });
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

  /* ---------- Datos de contacto: salen de los atributos data-* del <body>; vacíos, no aparecen ---------- */
  var correoEstudio = '';
  function contacto() {
    var cuerpo = document.body;
    var email = (cuerpo.getAttribute('data-email') || '').trim();
    var ciudad = (cuerpo.getAttribute('data-ciudad') || '').trim();
    var nit = (cuerpo.getAttribute('data-nit') || '').trim();
    // Hay un bloque de datos en Contacto y otro en el pie: se muestran los dos en cuanto haya un dato
    function mostrarDatos() { todos('[data-datos]').forEach(function (el) { el.hidden = false; }); }
    if (PATRON_EMAIL.test(email)) {
      correoEstudio = email;
      todos('[data-contacto-email]').forEach(function (a) { a.href = 'mailto:' + email; a.textContent = email; });
      todos('[data-dato="email"]').forEach(function (el) { el.hidden = false; });
      mostrarDatos();
    }
    if (ciudad) {
      todos('[data-contacto-ciudad]').forEach(function (dd) { dd.textContent = ciudad; });
      todos('[data-dato="ciudad"]').forEach(function (el) { el.hidden = false; });
      todos('[data-ciudad-texto]').forEach(function (el) { el.textContent = ' · ' + ciudad; el.hidden = false; });
      mostrarDatos();
    }
    if (numeroWhatsApp) mostrarDatos();
    if (/^[0-9][0-9. -]{4,18}$/.test(nit)) {
      todos('[data-nit-texto]').forEach(function (el) { el.textContent = ' · NIT ' + nit; el.hidden = false; });
    }
    todos('[data-red]').forEach(function (a) {
      var url = (cuerpo.getAttribute('data-' + a.getAttribute('data-red')) || '').trim();
      if (/^https:\/\/[^\s"<>]+$/.test(url)) { a.href = url; a.hidden = false; }
    });
  }

  /* ---------- Precio orientativo: <p data-desde="3500000"> muestra "Desde $3.500.000"; vacío, no cambia ---------- */
  function precios() {
    todos('[data-desde]').forEach(function (p) {
      var cifras = (p.getAttribute('data-desde') || '').replace(/\D/g, '');
      if (!cifras) return;
      var valor = Number(cifras).toLocaleString('es-CO', { maximumFractionDigits: 0 });
      p.textContent = 'Desde $' + valor + ' COP · cotización cerrada por escrito';
    });
  }

  /* ---------- Cabecera: menú desplegable por debajo de 1200 px y su alto para los anclajes ---------- */
  function cabecera() {
    var cab = document.querySelector('[data-cabecera]');
    if (!cab) return;
    var boton = cab.querySelector('[data-menu]');
    var nav = document.getElementById(boton ? boton.getAttribute('aria-controls') : '');
    var compacta = consulta('(max-width: 1199px)');

    // Los anclajes (#servicios…) se paran justo debajo de la cabecera fija, mida lo que mida
    function medir() { html.style.setProperty('--alto-cabecera', cab.offsetHeight + 'px'); }

    function cerrar(enfocar) {
      if (!boton || boton.getAttribute('aria-expanded') !== 'true') return;
      boton.setAttribute('aria-expanded', 'false');
      cab.classList.remove('menu-abierto');
      if (compacta.matches) nav.hidden = true;
      if (enfocar) boton.focus();
    }
    function abrir() {
      nav.hidden = false;
      boton.setAttribute('aria-expanded', 'true');
      cab.classList.add('menu-abierto');
    }
    function aplicar() {
      if (boton && nav) {
        cab.classList.toggle('cabecera--menu', compacta.matches);
        boton.hidden = !compacta.matches;
        boton.setAttribute('aria-expanded', 'false');
        cab.classList.remove('menu-abierto');
        nav.hidden = compacta.matches;
      }
      medir();
    }

    if (boton && nav) {
      boton.addEventListener('click', function () {
        if (boton.getAttribute('aria-expanded') === 'true') cerrar(false); else abrir();
      });
      nav.addEventListener('click', function (e) { if (e.target.closest('a')) cerrar(false); });
      document.addEventListener('keydown', function (e) { if (e.key === 'Escape') cerrar(true); });
      document.addEventListener('click', function (e) { if (!cab.contains(e.target)) cerrar(false); });
      alCambiar(compacta, aplicar);
    }
    aplicar();
    window.addEventListener('resize', medir);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(medir);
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
    var porWhatsApp = form.querySelector('[data-whatsapp-formulario]');
    var textoBoton = boton.innerHTML;
    var enviando = false;
    // Destino de respaldo cuando no hay servidor propio (GitHub Pages o la página abierta como archivo):
    // un servicio que reenvía formularios por email, en <body data-destino-formulario="https://…">.
    var externo = (document.body.getAttribute('data-destino-formulario') || '').trim();
    if (!/^https:\/\/[^\s"<>]+$/.test(externo)) externo = '';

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
      return 'mailto:' + correoEstudio + '?subject=' + encodeURIComponent('Cotización: ' + tipo) + '&body=' + encodeURIComponent(cuerpo);
    }

    function empezar() {
      enviando = true;
      boton.disabled = true;
      boton.textContent = 'Enviando…';
      form.setAttribute('aria-busy', 'true');
      avisar('', '');
    }
    function terminar() {
      enviando = false;
      boton.disabled = false;
      boton.innerHTML = textoBoton;
      form.removeAttribute('aria-busy');
    }
    function exito() {
      form.reset();
      Object.keys(REGLAS).forEach(function (n) { marcarCampo(form, n, false); });
      nuevaClave();
      avisar('Tu solicitud de cotización ha llegado. Te contestamos por email.', 'ok');
    }
    // Mensaje de WhatsApp con la solicitud completa, listo para que el cliente solo pulse «Enviar»
    function textoWhatsApp() {
      var tipo = f.tipo.options[f.tipo.selectedIndex] ? f.tipo.options[f.tipo.selectedIndex].text : '';
      var empresa = limpiarTexto(f.empresa.value);
      return 'Hola, quiero pedir una cotización.\n\n' +
        'Nombre: ' + limpiarTexto(f.nombre.value) + '\n' +
        (empresa ? 'Empresa: ' + empresa + '\n' : '') +
        'Email: ' + limpiarTexto(f.email.value) + '\n' +
        'Tipo de proyecto: ' + tipo + '\n\n' +
        limpiarTexto(f.mensaje.value, true);
    }
    // Sin servidor ni servicio de email: con número de WhatsApp, la solicitud se envía por ahí;
    // si no, se avisa de que es una vista previa y se ofrece el email del estudio (si lo hay)
    function sinDestino(texto) {
      if (numeroWhatsApp && porWhatsApp) {
        porWhatsApp.href = enlaceWhatsApp(textoWhatsApp());
        porWhatsApp.hidden = false;
        boton.hidden = true;
        avisar('Tu solicitud está lista. Pulsa «Enviar por WhatsApp»: se abre el chat con el mensaje ya escrito y solo tienes que enviarlo.', '');
        porWhatsApp.focus();
        return;
      }
      avisar(texto + (correoEstudio ? ' Puedes mandarnos el mismo mensaje por email:' : ''), 'error');
      if (correoEstudio) { correo.href = enlaceCorreo(); correo.hidden = false; }
    }
    // fetch con límite de 15 s; devuelve la respuesta y su JSON (o null si no es JSON)
    function conLimite(url, opciones) {
      var control = window.AbortController ? new AbortController() : null;
      var limite = control ? window.setTimeout(function () { control.abort(); }, 15000) : null;
      opciones.signal = control ? control.signal : undefined;
      function soltar() { if (limite) window.clearTimeout(limite); }
      return fetch(url, opciones)
        .then(function (res) {
          return res.json().catch(function () { return null; }).then(function (datos) { soltar(); return { res: res, datos: datos }; });
        }, function (error) { soltar(); throw error; });
    }

    // Envío al servicio externo: JSON con los mismos campos y las claves que entienden FormSubmit y Formspree
    function enviarExterno() {
      // Un bot que rellenó el campo trampa ve la misma respuesta que una persona, pero no se envía nada
      if (f.sitio_web && f.sitio_web.value) { exito(); return Promise.resolve(); }
      var tipo = f.tipo.options[f.tipo.selectedIndex] ? f.tipo.options[f.tipo.selectedIndex].text : '';
      var nombre = limpiarTexto(f.nombre.value);
      var email = limpiarTexto(f.email.value);
      var datos = {
        nombre: nombre,
        email: email,
        empresa: limpiarTexto(f.empresa.value) || '—',
        tipo: tipo,
        mensaje: limpiarTexto(f.mensaje.value, true),
        autoriza_datos: 'Sí, según la política de tratamiento de datos',
        _subject: 'Cotización: ' + tipo + ' · ' + nombre,
        _replyto: email,
        _template: 'table',
        _captcha: 'false'
      };
      return conLimite(externo, { method: 'POST', body: JSON.stringify(datos), headers: { 'Content-Type': 'application/json', Accept: 'application/json' } })
        .then(function (r) {
          var d = r.datos;
          // FormSubmit responde {success: "true"} y Formspree {ok: true}: cualquier 2xx sin "success: false" vale
          var fallo = d && (d.success === false || d.success === 'false');
          if (r.res.ok && !fallo) { exito(); return; }
          avisar('No hemos podido enviar tu solicitud. Inténtalo de nuevo en un minuto: lo que escribiste sigue aquí.', 'error');
          if (correoEstudio) { correo.href = enlaceCorreo(); correo.hidden = false; }
        });
    }

    // Si el cliente cambia algo después de preparar el WhatsApp, vuelve el botón normal: el mensaje se rehace al enviar
    function rehacerWhatsApp() {
      if (!porWhatsApp || porWhatsApp.hidden) return;
      porWhatsApp.hidden = true;
      boton.hidden = false;
      avisar('', '');
    }
    form.addEventListener('input', rehacerWhatsApp);
    form.addEventListener('change', rehacerWhatsApp);

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (enviando) return;
      correo.hidden = true;
      if (porWhatsApp) porWhatsApp.hidden = true;
      var mal = validar();
      if (mal.length) {
        avisar(mal.length === 1 ? 'Hay 1 campo por corregir. Está marcado debajo.' : 'Hay ' + mal.length + ' campos por corregir. Están marcados debajo de cada uno.', 'error');
        f[mal[0]].focus();
        return;
      }
      var errorConexion = function () {
        avisar('No hemos podido conectar con el servidor. Revisa tu conexión y vuelve a enviarlo: lo que escribiste sigue aquí y no se duplicará.', 'error');
      };

      // Abierta como archivo no hay servidor: va directo al servicio externo, si lo hay; si no, se ofrece el correo
      if (location.protocol === 'file:') {
        if (externo) { empezar(); enviarExterno().catch(errorConexion).then(terminar); return; }
        sinDestino('Estás viendo la página como archivo, sin servidor, así que el formulario no puede enviarse desde aquí. Arranca el servidor (npm start) y entra en http://127.0.0.1:3000/.');
        return;
      }

      empezar();
      conLimite(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
        .then(function (r) {
          var d = r.datos;
          if (r.res.ok && d && d.ok) { exito(); return; }
          // Alojada sin servidor (p. ej. GitHub Pages): no existe la API → servicio externo o, si no hay, el email
          if (!d && (r.res.status === 404 || r.res.status === 405)) {
            if (externo) return enviarExterno();
            sinDestino('Esta es una versión de vista previa y el formulario no envía solicitudes desde aquí.');
            return;
          }
          if (d && d.campos) {
            var primero = null;
            Object.keys(d.campos).forEach(function (n) { marcarCampo(form, n, true, d.campos[n]); primero = primero || n; });
            if (primero && f[primero]) f[primero].focus();
          }
          avisar((d && d.mensaje) || 'Algo ha fallado en el servidor. Inténtalo de nuevo en un minuto: lo que escribiste sigue aquí.', 'error');
        })
        .catch(errorConexion)
        .then(terminar);
    });

    nuevaClave();
  }

  seguro('cabecera', cabecera);
  seguro('precios', precios);
  seguro('revelar', revelar);
  seguro('titular', titular);
  seguro('servicios', servicios);
  seguro('whatsapp', whatsapp);
  seguro('contacto', contacto);
  seguro('ilumina', ilumina);
  seguro('selector', selector);
  seguro('formulario', formulario);
  // .listo: arranca la entrada del titular y desactiva la red de seguridad de arranque.js
  requestAnimationFrame(function () { html.classList.add('listo'); });
})();

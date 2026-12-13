/* La Mesa · demo de menú digital de Distrito Studio.
   El restaurante, los platos y los precios son de ejemplo.
   Sin dependencias: la carta vive en CARTA y la página se arma con ella. */
(function () {
  'use strict';

  // WhatsApp de Distrito Studio (el mismo de data-whatsapp en public/index.html)
  var WHATSAPP_ESTUDIO = '573113001029';

  // Horario del restaurante ficticio, en hora de Bogotá. Días: 0 = domingo.
  var HORARIO = { dias: [1, 2, 3, 4, 5, 6], turnos: [[12 * 60, 15 * 60], [18 * 60, 22 * 60]] };

  var CARTA = [
    {
      id: 'almuerzo', nombre: 'Almuerzo del día', nota: 'De lunes a viernes, hasta agotar existencias.',
      platos: [
        { id: 'corrientazo', nombre: 'Almuerzo completo', precio: 18000, desc: 'Sopa de guineo, arroz, frijoles, maduro, ensalada y jugo natural. Con carne en bistec o pechuga a la plancha.', destacado: 'Hoy' }
      ]
    },
    {
      id: 'entradas', nombre: 'Entradas',
      platos: [
        { id: 'empanadas', nombre: 'Empanadas de pipián', precio: 9000, desc: 'Tres empanadas crocantes con ají de maní.', veg: true },
        { id: 'patacon', nombre: 'Patacón con hogao', precio: 11000, desc: 'Patacón grande, hogao casero y quesito rallado.', veg: true },
        { id: 'arepa', nombre: 'Arepa de choclo', precio: 10000, desc: 'Arepa dulce de maíz tierno con quesito derretido.', veg: true }
      ]
    },
    {
      id: 'fuertes', nombre: 'Platos fuertes',
      platos: [
        { id: 'ajiaco', nombre: 'Ajiaco santafereño', precio: 29000, desc: 'Con pollo desmechado, mazorca, crema, alcaparras y aguacate.', destacado: 'El más pedido' },
        { id: 'bandeja', nombre: 'Bandeja paisa', precio: 36000, desc: 'Frijoles, arroz, carne molida, chicharrón, chorizo, huevo, maduro, arepa y aguacate.' },
        { id: 'sobrebarriga', nombre: 'Sobrebarriga en salsa criolla', precio: 34000, desc: 'Cocinada a fuego lento, con papa salada y arroz blanco.' },
        { id: 'trucha', nombre: 'Trucha al ajillo', precio: 38000, desc: 'Trucha entera, patacón y ensalada de la casa.', agotado: true },
        { id: 'lentejas', nombre: 'Cazuela de lentejas', precio: 24000, desc: 'Lentejas con verduras, arroz, maduro y aguacate.', veg: true }
      ]
    },
    {
      id: 'bebidas', nombre: 'Bebidas',
      platos: [
        { id: 'limonada', nombre: 'Limonada de coco', precio: 10000, desc: 'Limón, crema de coco y hielo frappé.', veg: true },
        { id: 'lulo', nombre: 'Jugo de lulo', precio: 7000, desc: 'En agua o en leche.', veg: true },
        { id: 'aguapanela', nombre: 'Aguapanela con limón', precio: 5000, desc: 'Fría o caliente.', veg: true }
      ]
    },
    {
      id: 'postres', nombre: 'Postres',
      platos: [
        { id: 'natas', nombre: 'Postre de natas', precio: 9000, desc: 'Receta de la abuela, con un toque de canela.', veg: true },
        { id: 'brevas', nombre: 'Brevas con arequipe', precio: 10000, desc: 'Brevas caladas, arequipe y queso campesino.', veg: true },
        { id: 'oblea', nombre: 'Oblea', precio: 7000, desc: 'Arequipe, crema de leche y mora.', veg: true }
      ]
    }
  ];

  var $ = function (id) { return document.getElementById(id); };
  var pesos = function (n) { return '$' + n.toLocaleString('es-CO').replace(/,/g, '.'); };
  var platosPorId = {};
  CARTA.forEach(function (c) { c.platos.forEach(function (p) { platosPorId[p.id] = p; }); });

  var pedido = {}; // id -> cantidad
  var soloVeg = false;
  var reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- Carta ---------- */
  function crear(etiqueta, clase, texto) {
    var el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = texto;
    return el;
  }

  function pintarCarta() {
    var menu = $('menu');
    var lista = $('categorias');
    CARTA.forEach(function (cat) {
      var li = crear('li');
      var a = crear('a', 'categorias__enlace', cat.nombre);
      a.href = '#' + cat.id;
      a.dataset.cat = cat.id;
      li.appendChild(a);
      lista.appendChild(li);

      var seccion = crear('section', 'seccion');
      seccion.id = cat.id;
      seccion.setAttribute('aria-labelledby', cat.id + '-titulo');
      var h2 = crear('h2', 'seccion__titulo', cat.nombre);
      h2.id = cat.id + '-titulo';
      seccion.appendChild(h2);
      if (cat.nota) seccion.appendChild(crear('p', 'seccion__nota', cat.nota));

      cat.platos.forEach(function (p) {
        var art = crear('article', 'plato' + (p.agotado ? ' plato--agotado' : ''));
        art.dataset.id = p.id;
        art.dataset.texto = (p.nombre + ' ' + p.desc).toLowerCase();
        if (p.veg) art.dataset.veg = '';

        var info = crear('div', 'plato__info');
        var cabeza = crear('div', 'plato__cabeza');
        cabeza.appendChild(crear('h3', 'plato__nombre', p.nombre));
        if (p.destacado) cabeza.appendChild(crear('span', 'sello', p.destacado));
        if (p.veg) cabeza.appendChild(crear('span', 'sello sello--veg', 'Veg'));
        info.appendChild(cabeza);
        info.appendChild(crear('p', 'plato__desc', p.desc));
        info.appendChild(crear('p', 'plato__precio', pesos(p.precio)));
        art.appendChild(info);

        var acciones = crear('div', 'plato__acciones');
        if (p.agotado) {
          acciones.appendChild(crear('span', 'plato__agotado', 'Agotado'));
        } else {
          var boton = crear('button', 'agregar', 'Agregar');
          boton.type = 'button';
          boton.dataset.agregar = p.id;
          boton.setAttribute('aria-label', 'Agregar ' + p.nombre);
          acciones.appendChild(boton);
        }
        art.appendChild(acciones);
        seccion.appendChild(art);
      });
      menu.appendChild(seccion);
    });
  }

  /* ---------- Buscar y filtrar ---------- */
  function filtrar() {
    var q = $('buscar').value.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    var visibles = 0;
    document.querySelectorAll('.seccion').forEach(function (sec) {
      var enSeccion = 0;
      sec.querySelectorAll('.plato').forEach(function (art) {
        var texto = art.dataset.texto.normalize('NFD').replace(/[̀-ͯ]/g, '');
        var ok = (!q || texto.indexOf(q) !== -1) && (!soloVeg || art.hasAttribute('data-veg'));
        art.hidden = !ok;
        if (ok) enSeccion++;
      });
      sec.hidden = enSeccion === 0;
      visibles += enSeccion;
    });
    $('vacio').hidden = visibles > 0;
  }

  /* ---------- Sección activa en la barra de categorías ---------- */
  function vigilarSecciones() {
    if (!('IntersectionObserver' in window)) return;
    var enlaces = document.querySelectorAll('.categorias__enlace');
    var obs = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (e) {
        if (!e.isIntersecting) return;
        enlaces.forEach(function (a) {
          var activo = a.dataset.cat === e.target.id;
          a.classList.toggle('es-activo', activo);
          if (activo) {
            a.setAttribute('aria-current', 'true');
            a.scrollIntoView({ block: 'nearest', inline: 'center', behavior: reducido ? 'auto' : 'smooth' });
          } else {
            a.removeAttribute('aria-current');
          }
        });
      });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.seccion').forEach(function (s) { obs.observe(s); });
  }

  /* ---------- Abierto / cerrado ---------- */
  function horaBogota() {
    // Bogotá está en UTC-5 todo el año (sin horario de verano)
    var ahora = new Date(Date.now() - 5 * 3600 * 1000);
    return { dia: ahora.getUTCDay(), minutos: ahora.getUTCHours() * 60 + ahora.getUTCMinutes() };
  }

  function formatoHora(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (h === 12 && m === 0) return '12:00 m.';
    var sufijo = h < 12 ? 'a. m.' : 'p. m.';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + sufijo;
  }

  function pintarEstado() {
    var t = horaBogota();
    var el = $('estado');
    var abiertoHoy = HORARIO.dias.indexOf(t.dia) !== -1;
    var turno = abiertoHoy && HORARIO.turnos.filter(function (r) { return t.minutos >= r[0] && t.minutos < r[1]; })[0];
    if (turno) {
      el.innerHTML = '';
      el.appendChild(crear('span', 'punto punto--abierto'));
      el.appendChild(document.createTextNode('Abierto ahora · cierra a las ' + formatoHora(turno[1])));
      return;
    }
    var siguiente = abiertoHoy && HORARIO.turnos.filter(function (r) { return t.minutos < r[0]; })[0];
    var texto;
    if (siguiente) {
      texto = 'Cerrado · abre hoy a las ' + formatoHora(siguiente[0]);
    } else {
      var manana = (t.dia + 1) % 7;
      texto = HORARIO.dias.indexOf(manana) !== -1
        ? 'Cerrado · abre mañana a las ' + formatoHora(HORARIO.turnos[0][0])
        : 'Cerrado · abre el lunes a las ' + formatoHora(HORARIO.turnos[0][0]);
    }
    el.innerHTML = '';
    el.appendChild(crear('span', 'punto'));
    el.appendChild(document.createTextNode(texto));
  }

  /* ---------- Pedido ---------- */
  function cantidadTotal() {
    return Object.keys(pedido).reduce(function (s, id) { return s + pedido[id]; }, 0);
  }
  function valorTotal() {
    return Object.keys(pedido).reduce(function (s, id) { return s + pedido[id] * platosPorId[id].precio; }, 0);
  }

  function cambiar(id, delta) {
    var n = (pedido[id] || 0) + delta;
    if (n <= 0) delete pedido[id]; else pedido[id] = n;
    pintarPedido();
  }

  function pintarPedido() {
    var cant = cantidadTotal();
    var total = pesos(valorTotal());
    var barra = $('barra');
    var antes = barra.hidden;
    barra.hidden = cant === 0;
    if (antes && cant > 0 && !reducido) {
      barra.classList.remove('barra--entra');
      void barra.offsetWidth;
      barra.classList.add('barra--entra');
    }
    $('barra-cantidad').textContent = cant;
    $('barra-total').textContent = total;
    $('hoja-total').textContent = total;

    // Botones "Agregar" de la carta muestran cuántos hay
    document.querySelectorAll('[data-agregar]').forEach(function (b) {
      var n = pedido[b.dataset.agregar] || 0;
      b.textContent = n ? n + ' en el pedido' : 'Agregar';
      b.classList.toggle('agregar--con', n > 0);
    });

    var lista = $('pedido');
    lista.innerHTML = '';
    Object.keys(pedido).forEach(function (id) {
      var p = platosPorId[id];
      var li = crear('li', 'pedido__linea');
      var datos = crear('div');
      datos.appendChild(crear('p', 'pedido__nombre', p.nombre));
      datos.appendChild(crear('p', 'pedido__precio', pesos(p.precio * pedido[id])));
      li.appendChild(datos);
      var ctrl = crear('div', 'contador');
      var menos = crear('button', 'contador__boton', '−');
      menos.type = 'button';
      menos.setAttribute('aria-label', 'Quitar uno de ' + p.nombre);
      menos.addEventListener('click', function () { cambiar(id, -1); if (!cantidadTotal()) cerrarHoja(); });
      var num = crear('span', 'contador__num', String(pedido[id]));
      num.setAttribute('aria-label', pedido[id] + ' unidades');
      var mas = crear('button', 'contador__boton', '+');
      mas.type = 'button';
      mas.setAttribute('aria-label', 'Agregar otro ' + p.nombre);
      mas.addEventListener('click', function () { cambiar(id, 1); });
      ctrl.appendChild(menos); ctrl.appendChild(num); ctrl.appendChild(mas);
      li.appendChild(ctrl);
      lista.appendChild(li);
    });
  }

  function mensajePedido() {
    var entrega = document.querySelector('input[name="entrega"]:checked').value;
    var lineas = ['Hola, La Mesa. Quiero pedir:', ''];
    Object.keys(pedido).forEach(function (id) {
      var p = platosPorId[id];
      lineas.push(pedido[id] + ' x ' + p.nombre + ' · ' + pesos(p.precio * pedido[id]));
    });
    lineas.push('', 'Total: ' + pesos(valorTotal()));
    var mesa = $('mesa').value.trim();
    if (entrega === 'mesa') lineas.push('En la mesa' + (mesa ? ' ' + mesa : ''));
    if (entrega === 'recoger') lineas.push('Para recoger');
    if (entrega === 'domicilio') lineas.push('Para domicilio');
    var nota = $('nota').value.trim();
    if (nota) lineas.push('Nota: ' + nota);
    return lineas.join('\n');
  }

  /* ---------- Hoja del pedido ---------- */
  var hoja = $('hoja');
  function abrirHoja() {
    $('previa').hidden = true;
    hoja.querySelector('.hoja__cuerpo').hidden = false;
    if (typeof hoja.showModal === 'function') hoja.showModal(); else hoja.setAttribute('open', '');
    document.body.classList.add('sin-scroll');
  }
  function cerrarHoja() {
    if (typeof hoja.close === 'function') hoja.close(); else hoja.removeAttribute('open');
    document.body.classList.remove('sin-scroll');
  }

  function enlaceEstudio(texto) {
    return 'https://wa.me/' + WHATSAPP_ESTUDIO + '?text=' + encodeURIComponent(texto);
  }

  /* ---------- Arranque ---------- */
  pintarCarta();
  pintarPedido();
  pintarEstado();
  setInterval(pintarEstado, 60 * 1000);
  vigilarSecciones();

  $('contacto-estudio').href = enlaceEstudio('Hola, vi el demo del menú digital de La Mesa y quiero uno para mi restaurante.');
  $('previa-estudio').href = enlaceEstudio('Hola, probé el demo del menú con pedidos por WhatsApp y quiero algo así para mi restaurante.');
  $('contacto-estudio').target = '_blank';
  $('previa-estudio').target = '_blank';
  $('contacto-estudio').rel = 'noopener';
  $('previa-estudio').rel = 'noopener';

  $('menu').addEventListener('click', function (e) {
    var b = e.target.closest('[data-agregar]');
    if (!b) return;
    cambiar(b.dataset.agregar, 1);
    if (!reducido) {
      b.classList.remove('agregar--pulso');
      void b.offsetWidth;
      b.classList.add('agregar--pulso');
    }
  });

  $('buscar').addEventListener('input', filtrar);
  $('filtro-veg').addEventListener('click', function () {
    soloVeg = !soloVeg;
    this.setAttribute('aria-pressed', String(soloVeg));
    filtrar();
  });

  $('abrir-pedido').addEventListener('click', abrirHoja);
  $('cerrar-pedido').addEventListener('click', cerrarHoja);
  hoja.addEventListener('close', function () { document.body.classList.remove('sin-scroll'); });
  hoja.addEventListener('click', function (e) { if (e.target === hoja) cerrarHoja(); });

  document.querySelectorAll('input[name="entrega"]').forEach(function (r) {
    r.addEventListener('change', function () { $('campo-mesa').hidden = this.value !== 'mesa' || !this.checked; });
  });

  $('enviar').addEventListener('click', function () {
    $('previa-mensaje').textContent = mensajePedido();
    hoja.querySelector('.hoja__cuerpo').hidden = true;
    $('previa').hidden = false;
    $('volver').focus();
  });
  $('volver').addEventListener('click', function () {
    pedido = {};
    $('nota').value = '';
    $('mesa').value = '';
    pintarPedido();
    cerrarHoja();
  });
})();

/* La Mesa · demo de reservas de Distrito Studio.
   El restaurante, los nombres y las reservas son de ejemplo, y no se envía nada a nadie.
   Sin dependencias. Las reservas de ejemplo salen de una semilla por fecha, así que
   cada día se ve igual cada vez que se abre la página. */
(function () {
  'use strict';

  // WhatsApp de Distrito Studio (el mismo de data-whatsapp en public/index.html)
  var WHATSAPP_ESTUDIO = '573113001029';

  // Horario del restaurante ficticio, en hora de Bogotá. Días: 0 = domingo.
  // Se reserva hasta una hora antes de cerrar cada turno.
  var DIAS_ABIERTO = [1, 2, 3, 4, 5, 6];
  var TURNOS = [
    { nombre: 'Almuerzo', horas: [12 * 60, 12 * 60 + 30, 13 * 60, 13 * 60 + 30, 14 * 60] },
    { nombre: 'Cena', horas: [18 * 60, 18 * 60 + 30, 19 * 60, 19 * 60 + 30, 20 * 60, 20 * 60 + 30, 21 * 60] }
  ];
  var MESAS_POR_HORA = 4;        // mesas que se pueden apartar en cada media hora
  var DIAS_VISIBLES = 10;        // hoy y los nueve siguientes
  var CERRADO_FESTIVO = { '12-25': 'Navidad', '01-01': 'Año Nuevo' };
  var FIN_DE_ANO = '12-31';      // solo cena, y se llena

  var NOMBRES = ['Andrés', 'Camila', 'Juliana', 'Felipe', 'Valentina', 'Santiago', 'Daniela', 'Mateo',
    'Natalia', 'Sebastián', 'Mariana', 'Carlos', 'Paula', 'Jorge', 'Laura', 'Diego', 'Sara', 'Tomás',
    'Catalina', 'Ricardo', 'Isabela', 'Óscar', 'Manuela', 'Esteban', 'Luisa', 'Martín', 'Gabriela', 'Hernán'];
  var APELLIDOS = ['Gómez', 'Rodríguez', 'Martínez', 'López', 'Hernández', 'Díaz', 'Moreno', 'Rojas',
    'Vargas', 'Castro', 'Ortiz', 'Ramírez', 'Suárez', 'Cárdenas', 'Pardo', 'Restrepo'];
  var OCASIONES = ['Cumpleaños', 'Aniversario', 'Reunión de trabajo'];

  var $ = function (id) { return document.getElementById(id); };
  var reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function crear(etiqueta, clase, texto) {
    var el = document.createElement(etiqueta);
    if (clase) el.className = clase;
    if (texto != null) el.textContent = texto;
    return el;
  }

  /* ---------- Fechas en hora de Bogotá ---------- */
  // Bogotá está en UTC-5 todo el año. Cada día se guarda como medianoche UTC de esa fecha,
  // y se formatea en UTC, así que el día nunca se corre por la zona del celular.
  var UN_DIA = 24 * 3600 * 1000;
  function ahoraBogota() {
    var a = new Date(Date.now() - 5 * 3600 * 1000);
    return {
      fecha: Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), a.getUTCDate()),
      minutos: a.getUTCHours() * 60 + a.getUTCMinutes()
    };
  }
  var HOY = ahoraBogota().fecha;

  function clave(fecha) { return new Date(fecha).toISOString().slice(0, 10); }
  function mesDia(fecha) { return clave(fecha).slice(5); }
  function diaSemana(fecha) { return new Date(fecha).getUTCDay(); }

  var fmtCorto = new Intl.DateTimeFormat('es-CO', { weekday: 'short', timeZone: 'UTC' });
  var fmtLargo = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  function sinPunto(t) { return t.replace('.', ''); }
  function nombreCorto(fecha) {
    if (fecha === HOY) return 'Hoy';
    if (fecha === HOY + UN_DIA) return 'Mañana';
    return sinPunto(fmtCorto.format(new Date(fecha)));
  }
  function nombreLargo(fecha) { return fmtLargo.format(new Date(fecha)).replace(',', ''); }
  function cuandoRelativo(fecha) {
    if (fecha === HOY) return 'hoy';
    if (fecha === HOY + UN_DIA) return 'mañana';
    return 'el ' + nombreLargo(fecha);
  }

  function formatoHora(min) {
    var h = Math.floor(min / 60), m = min % 60;
    if (h === 12 && m === 0) return '12:00 m.';
    var sufijo = h < 12 ? 'a. m.' : 'p. m.';
    var h12 = h % 12 === 0 ? 12 : h % 12;
    return h12 + ':' + (m < 10 ? '0' : '') + m + ' ' + sufijo;
  }

  function estadoDia(fecha) {
    var md = mesDia(fecha);
    if (CERRADO_FESTIVO[md]) return { abierto: false, motivo: 'Cerrado por ' + CERRADO_FESTIVO[md] };
    if (md === FIN_DE_ANO) return { abierto: true, soloCena: true };
    if (DIAS_ABIERTO.indexOf(diaSemana(fecha)) === -1) return { abierto: false, motivo: 'Los domingos no abrimos' };
    return { abierto: true };
  }

  function horasDelDia(fecha) {
    var e = estadoDia(fecha);
    if (!e.abierto) return [];
    return TURNOS.filter(function (t) { return !e.soloCena || t.nombre === 'Cena'; });
  }

  /* ---------- Reservas de ejemplo ---------- */
  function semilla(texto) {
    var h = 2166136261;
    for (var i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h = Math.imul(h ^ (h >>> 15), 2246822507);
      h = Math.imul(h ^ (h >>> 13), 3266489909);
      h ^= h >>> 16;
      return (h >>> 0) / 4294967296;
    };
  }

  // Cuántas mesas suelen estar apartadas a cada hora: más a la 1 y a las 8, y más el viernes y el sábado
  function demanda(fecha, min) {
    var md = mesDia(fecha), dia = diaSemana(fecha);
    if (md === FIN_DE_ANO) return min >= 19 * 60 && min <= 20 * 60 + 30 ? 1 : 0.8;
    var pico = (min === 13 * 60 || min === 20 * 60) ? 0.8 : (min === 12 * 60 + 30 || min === 19 * 60 + 30 || min === 13 * 60 + 30) ? 0.6 : 0.3;
    var finde = dia === 5 || dia === 6 ? 1.3 : 1;
    return Math.min(1, pico * finde);
  }

  var ejemplo = {};   // clave de fecha -> lista de reservas de ejemplo
  var propias = [];   // las que se hacen en el demo
  var secuencia = 0;

  function reservasDeEjemplo(fecha) {
    var k = clave(fecha);
    if (ejemplo[k]) return ejemplo[k];
    var lista = [];
    var azar = semilla('la-mesa-' + k);
    var ahora = ahoraBogota();
    horasDelDia(fecha).forEach(function (turno) {
      turno.horas.forEach(function (min) {
        var d = demanda(fecha, min);
        // Con demanda 1 la hora queda llena; si no, se llena una parte
        var n = d >= 1 ? MESAS_POR_HORA : Math.floor(azar() * (MESAS_POR_HORA + 1) * d);
        for (var i = 0; i < n; i++) {
          var personas = 2 + Math.floor(azar() * 4);
          if (azar() < 0.12) personas = 6 + Math.floor(azar() * 3);
          var r = {
            id: 'e' + k + '-' + min + '-' + i,
            fecha: fecha,
            hora: min,
            nombre: NOMBRES[Math.floor(azar() * NOMBRES.length)] + ' ' + APELLIDOS[Math.floor(azar() * APELLIDOS.length)],
            personas: personas,
            ocasion: azar() < 0.18 ? OCASIONES[Math.floor(azar() * OCASIONES.length)] : '',
            estado: 'confirmada'
          };
          var yaPaso = fecha < ahora.fecha || (fecha === ahora.fecha && min + 15 <= ahora.minutos);
          if (yaPaso) r.estado = azar() < 0.9 ? 'llego' : 'no-vino';
          lista.push(r);
        }
      });
    });
    // Una reserva cancelada por WhatsApp en un día con cupo, para mostrar que la mesa se libera
    var libres = lista.filter(function (r) { return r.estado === 'confirmada'; });
    if (libres.length > 3 && mesDia(fecha) !== FIN_DE_ANO) libres[Math.floor(azar() * libres.length)].estado = 'cancelada';
    ejemplo[k] = lista;
    return lista;
  }

  function reservasDe(fecha) {
    return reservasDeEjemplo(fecha).concat(propias.filter(function (r) { return r.fecha === fecha; }))
      .sort(function (a, b) { return a.hora - b.hora || (a.propia ? 1 : 0) - (b.propia ? 1 : 0); });
  }

  function mesasUsadas(fecha, min) {
    return reservasDe(fecha).reduce(function (s, r) {
      if (r.hora !== min || r.estado === 'cancelada') return s;
      return s + (r.personas > 6 ? 2 : 1);
    }, 0);
  }
  function mesasNecesarias(personas) { return personas > 6 ? 2 : 1; }

  /* ---------- Vista del cliente ---------- */
  var eleccion = { personas: 2, fecha: null, hora: null };

  function grupoRadio(contenedor, alElegir) {
    contenedor.addEventListener('click', function (e) {
      var b = e.target.closest('[role="radio"]');
      if (!b || b.disabled) return;
      alElegir(b);
    });
    contenedor.addEventListener('keydown', function (e) {
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].indexOf(e.key) === -1) return;
      var botones = Array.prototype.filter.call(contenedor.querySelectorAll('[role="radio"]'), function (b) { return !b.disabled; });
      var i = botones.indexOf(document.activeElement);
      if (i === -1) return;
      e.preventDefault();
      var j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + botones.length) % botones.length;
      botones[j].focus();
      alElegir(botones[j]);
    });
  }
  function marcar(contenedor, elegido) {
    contenedor.querySelectorAll('[role="radio"]').forEach(function (b) {
      var si = b === elegido;
      b.setAttribute('aria-checked', String(si));
      b.tabIndex = si ? 0 : -1;
    });
  }
  function enfocable(contenedor) {
    // Si nada está elegido, el primero habilitado recibe el foco con Tab
    if (contenedor.querySelector('[aria-checked="true"]')) return;
    var primero = contenedor.querySelector('[role="radio"]:not(:disabled)');
    if (primero) primero.tabIndex = 0;
  }

  function pintarPersonas() {
    var c = $('personas');
    for (var n = 1; n <= 8; n++) {
      var b = crear('button', 'opcion', String(n));
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-label', n === 1 ? '1 persona' : n + ' personas');
      b.dataset.valor = n;
      c.appendChild(b);
    }
    marcar(c, c.querySelector('[data-valor="' + eleccion.personas + '"]'));
    grupoRadio(c, function (b) {
      eleccion.personas = Number(b.dataset.valor);
      marcar(c, b);
      pintarHoras();
    });
  }

  function botonDia(fecha, paraPanel) {
    var e = estadoDia(fecha);
    var b = crear('button', 'dia');
    b.type = 'button';
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', 'false');
    b.dataset.fecha = fecha;
    b.appendChild(crear('span', 'dia__nombre', nombreCorto(fecha)));
    b.appendChild(crear('span', 'dia__num', String(new Date(fecha).getUTCDate())));
    var sub = '';
    if (!e.abierto) sub = 'Cerrado';
    else if (mesDia(fecha) === FIN_DE_ANO) sub = 'Fin de año';
    if (sub) b.appendChild(crear('span', 'dia__sub', sub));
    b.setAttribute('aria-label', nombreLargo(fecha) + (sub ? ', ' + sub.toLowerCase() : ''));
    if (!e.abierto && !paraPanel) b.disabled = true;
    return b;
  }

  function pintarDias() {
    var c = $('dias');
    for (var i = 0; i < DIAS_VISIBLES; i++) c.appendChild(botonDia(HOY + i * UN_DIA, false));
    grupoRadio(c, function (b) {
      eleccion.fecha = Number(b.dataset.fecha);
      eleccion.hora = null;
      marcar(c, b);
      pintarHoras();
    });
    // Empieza en el primer día que todavía tenga horas libres
    var botones = c.querySelectorAll('[role="radio"]:not(:disabled)');
    for (var j = 0; j < botones.length; j++) {
      var f = Number(botones[j].dataset.fecha);
      if (horasLibres(f).length) { eleccion.fecha = f; marcar(c, botones[j]); break; }
    }
    enfocable(c);
  }

  function horaDisponible(fecha, min) {
    var ahora = ahoraBogota();
    if (fecha === ahora.fecha && min < ahora.minutos + 30) return 'pasada';
    var quedan = MESAS_POR_HORA - mesasUsadas(fecha, min);
    if (quedan < mesasNecesarias(eleccion.personas)) return 'llena';
    return quedan <= 1 ? 'ultima' : 'libre';
  }
  function horasLibres(fecha) {
    var libres = [];
    horasDelDia(fecha).forEach(function (t) {
      t.horas.forEach(function (min) {
        var e = horaDisponible(fecha, min);
        if (e === 'libre' || e === 'ultima') libres.push(min);
      });
    });
    return libres;
  }

  function pintarHoras() {
    var c = $('horas');
    c.innerHTML = '';
    var nota = $('nota-dia');
    nota.hidden = true;
    if (eleccion.fecha == null) { c.appendChild(crear('p', 'paso__nota', 'Elige primero el día.')); pintarResumen(); return; }
    if (mesDia(eleccion.fecha) === FIN_DE_ANO) {
      nota.hidden = false;
      nota.textContent = 'El 31 solo abrimos para la cena de fin de año.';
    }
    var hayLibre = false;
    horasDelDia(eleccion.fecha).forEach(function (turno) {
      var grupo = crear('div', 'turno');
      grupo.appendChild(crear('p', 'turno__nombre', turno.nombre));
      var fila = crear('div', 'horas');
      fila.setAttribute('role', 'radiogroup');
      fila.setAttribute('aria-label', turno.nombre);
      turno.horas.forEach(function (min) {
        var estado = horaDisponible(eleccion.fecha, min);
        var b = crear('button', 'hora hora--' + estado);
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String(eleccion.hora === min));
        b.tabIndex = -1;
        b.dataset.hora = min;
        b.appendChild(crear('span', 'hora__valor', formatoHora(min)));
        var etiqueta = { llena: 'Lleno', ultima: 'Última mesa', pasada: 'Ya pasó' }[estado];
        if (etiqueta) b.appendChild(crear('span', 'hora__estado', etiqueta));
        b.setAttribute('aria-label', formatoHora(min) + (etiqueta ? ', ' + etiqueta.toLowerCase() : ''));
        if (estado === 'llena' || estado === 'pasada') b.disabled = true; else hayLibre = true;
        fila.appendChild(b);
      });
      grupo.appendChild(fila);
      c.appendChild(grupo);
    });
    if (!hayLibre) {
      eleccion.hora = null;
      c.appendChild(crear('p', 'paso__nota', 'Ese día ya no quedan mesas para ' + eleccion.personas + (eleccion.personas === 1 ? ' persona' : ' personas') + '. Prueba otro día.'));
    } else if (eleccion.hora != null && ['llena', 'pasada'].indexOf(horaDisponible(eleccion.fecha, eleccion.hora)) !== -1) {
      eleccion.hora = null;
    }
    // Un solo grupo de radio para todas las horas del día, aunque estén en dos filas
    var elegido = c.querySelector('[aria-checked="true"]') || c.querySelector('[role="radio"]:not(:disabled)');
    if (elegido) elegido.tabIndex = 0;
    pintarResumen();
  }

  function pintarResumen() {
    var r = $('resumen');
    if (eleccion.fecha == null || eleccion.hora == null) {
      r.textContent = 'Elige la hora para ver tu reserva.';
      r.classList.remove('resumen--listo');
      return;
    }
    $('error-hora').hidden = true;
    r.textContent = 'Mesa para ' + eleccion.personas + (eleccion.personas === 1 ? ' persona, ' : ' personas, ') +
      cuandoRelativo(eleccion.fecha) + ' a las ' + formatoHora(eleccion.hora);
    r.classList.add('resumen--listo');
  }

  /* ---------- Mensajes de WhatsApp (solo vista previa) ---------- */
  function mensajeConfirmacion(r) {
    var t = 'Hola, ' + r.nombre + '. Tu mesa en La Mesa quedó apartada para ' + cuandoRelativo(r.fecha) +
      ' a las ' + formatoHora(r.hora) + ', para ' + r.personas + (r.personas === 1 ? ' persona.' : ' personas.');
    if (r.ocasion === 'Cumpleaños') t += ' Ya le avisamos a la cocina que es un cumpleaños.';
    if (r.ocasion === 'Aniversario') t += ' Te guardamos una mesa tranquila para el aniversario.';
    if (r.ocasion === 'Reunión de trabajo') t += ' Te guardamos una mesa tranquila para la reunión.';
    return t + '\n\nSi necesitas cambiar algo, respóndenos por aquí.';
  }
  function cuandoRecordatorio(r) {
    if (r.fecha === HOY) return 'Hoy, dos horas antes';
    if (r.fecha === HOY + UN_DIA) return 'Hoy a las 10:00 a. m.';
    return 'El ' + nombreLargo(r.fecha - UN_DIA) + ' a las 10:00 a. m.';
  }
  function mensajeRecordatorio(r) {
    var cuando = r.fecha === HOY ? 'hoy' : 'mañana';
    return 'Hola, ' + r.nombre + '. Te esperamos ' + cuando + ' a las ' + formatoHora(r.hora) + ' en La Mesa.\n\n' +
      'Responde SÍ para confirmar, o CANCELAR si no puedes venir y liberamos la mesa.';
  }

  /* ---------- Confirmar ---------- */
  var hoja = $('hoja');
  var ultima = null;

  function abrirHoja() {
    if (typeof hoja.showModal === 'function') hoja.showModal(); else hoja.setAttribute('open', '');
    document.body.classList.add('sin-scroll');
  }
  function cerrarHoja() {
    if (typeof hoja.close === 'function') hoja.close(); else hoja.removeAttribute('open');
    document.body.classList.remove('sin-scroll');
  }

  function primerNombre(texto) {
    var limpio = texto.trim().replace(/\s+/g, ' ');
    return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : '';
  }

  $('reserva').addEventListener('submit', function (e) {
    e.preventDefault();
    var nombre = primerNombre($('nombre').value);
    var falta = false;
    $('error-nombre').hidden = !!nombre;
    $('error-hora').hidden = eleccion.hora != null;
    if (eleccion.hora == null) { falta = true; (document.querySelector('#horas [tabindex="0"]') || $('horas')).focus(); }
    else if (!nombre) { falta = true; $('nombre').focus(); }
    if (falta) return;

    var ocasion = document.querySelector('input[name="ocasion"]:checked').value;
    var r = {
      id: 'p' + (++secuencia),
      fecha: eleccion.fecha,
      hora: eleccion.hora,
      nombre: nombre,
      personas: eleccion.personas,
      ocasion: ocasion,
      estado: 'confirmada',
      propia: true
    };
    propias.push(r);
    ultima = r;

    $('hoja-detalle').textContent = nombreLargo(r.fecha).replace(/^./, function (c) { return c.toUpperCase(); }) +
      ' · ' + formatoHora(r.hora) + ' · ' + r.personas + (r.personas === 1 ? ' persona' : ' personas');
    $('msg-confirmacion').textContent = mensajeConfirmacion(r);
    $('msg-cuando').textContent = cuandoRecordatorio(r);
    $('msg-recordatorio').textContent = mensajeRecordatorio(r);

    var num = $('tab-num');
    num.textContent = String(propias.length);
    num.hidden = false;

    abrirHoja();
    $('ver-panel').focus();
  });

  $('otra').addEventListener('click', function () {
    cerrarHoja();
    $('nombre').value = '';
    $('celular').value = '';
    document.querySelector('input[name="ocasion"][value=""]').checked = true;
    eleccion.hora = null;
    pintarHoras();
    window.scrollTo({ top: 0, behavior: reducido ? 'auto' : 'smooth' });
  });
  $('ver-panel').addEventListener('click', function () {
    cerrarHoja();
    panelFecha = ultima ? ultima.fecha : HOY;
    cambiarVista('panel');
  });
  hoja.addEventListener('close', function () { document.body.classList.remove('sin-scroll'); });
  hoja.addEventListener('click', function (e) { if (e.target === hoja) cerrarHoja(); });

  $('horas').addEventListener('click', function (e) {
    var b = e.target.closest('[role="radio"]');
    if (!b || b.disabled) return;
    elegirHora(b);
  });
  $('horas').addEventListener('keydown', function (e) {
    if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].indexOf(e.key) === -1) return;
    var botones = Array.prototype.filter.call($('horas').querySelectorAll('[role="radio"]'), function (b) { return !b.disabled; });
    var i = botones.indexOf(document.activeElement);
    if (i === -1) return;
    e.preventDefault();
    var j = (i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1) + botones.length) % botones.length;
    botones[j].focus();
    elegirHora(botones[j]);
  });
  function elegirHora(b) {
    eleccion.hora = Number(b.dataset.hora);
    $('horas').querySelectorAll('[role="radio"]').forEach(function (x) {
      var si = x === b;
      x.setAttribute('aria-checked', String(si));
      x.tabIndex = si ? 0 : -1;
    });
    pintarResumen();
  }

  /* ---------- Vista del restaurante ---------- */
  var panelFecha = HOY;
  var ETIQUETA_ESTADO = { confirmada: 'Confirmada', llego: 'Llegó', 'no-vino': 'No vino', cancelada: 'Canceló por WhatsApp' };

  function pintarDiasPanel() {
    var c = $('dias-panel');
    c.innerHTML = '';
    for (var i = 0; i < DIAS_VISIBLES; i++) {
      var f = HOY + i * UN_DIA;
      var b = botonDia(f, true);
      c.appendChild(b);
      if (f === panelFecha) marcar(c, b);
    }
    enfocable(c);
  }

  function pintarPanel() {
    pintarDiasPanel();
    $('panel-fecha').textContent = nombreLargo(panelFecha).replace(/^./, function (c) { return c.toUpperCase(); });
    var lista = reservasDe(panelFecha);
    var activas = lista.filter(function (r) { return r.estado !== 'cancelada'; });
    $('c-reservas').textContent = activas.length;
    $('c-personas').textContent = activas.reduce(function (s, r) { return s + r.personas; }, 0);
    $('c-llegaron').textContent = activas.filter(function (r) { return r.estado === 'llego'; }).length;

    var agenda = $('agenda');
    agenda.innerHTML = '';
    var e = estadoDia(panelFecha);
    $('panel-vacio').textContent = e.abierto ? 'Ese día no hay reservas.' : e.motivo + '.';
    $('panel-vacio').hidden = lista.length > 0;

    var porHora = {};
    lista.forEach(function (r) { (porHora[r.hora] = porHora[r.hora] || []).push(r); });
    Object.keys(porHora).map(Number).sort(function (a, b) { return a - b; }).forEach(function (min) {
      var bloque = crear('section', 'franja');
      var cab = crear('div', 'franja__cabeza');
      cab.appendChild(crear('h3', 'franja__hora', formatoHora(min)));
      var usadas = mesasUsadas(panelFecha, min);
      cab.appendChild(crear('span', 'franja__cupo' + (usadas >= MESAS_POR_HORA ? ' franja__cupo--lleno' : ''),
        usadas >= MESAS_POR_HORA ? 'Lleno' : 'Quedan ' + (MESAS_POR_HORA - usadas) + ' de ' + MESAS_POR_HORA + ' mesas'));
      bloque.appendChild(cab);
      var ul = crear('ul', 'reservas');
      porHora[min].forEach(function (r) {
        var li = crear('li', 'fila fila--' + r.estado + (r.propia ? ' fila--propia' : ''));
        li.dataset.id = r.id;
        var datos = crear('div', 'fila__datos');
        var nom = crear('p', 'fila__nombre', r.nombre);
        if (r.propia) nom.appendChild(crear('span', 'sello sello--nueva', 'Nueva'));
        datos.appendChild(nom);
        var detalle = r.personas + (r.personas === 1 ? ' persona' : ' personas');
        if (r.ocasion) detalle += ' · ' + r.ocasion;
        datos.appendChild(crear('p', 'fila__detalle', detalle));
        li.appendChild(datos);

        var acciones = crear('div', 'fila__acciones');
        if (r.estado === 'cancelada') {
          acciones.appendChild(crear('span', 'estado estado--cancelada', ETIQUETA_ESTADO.cancelada));
        } else {
          [['llego', 'Llegó'], ['no-vino', 'No vino']].forEach(function (par) {
            var b = crear('button', 'marca marca--' + par[0], par[1]);
            b.type = 'button';
            b.dataset.marca = par[0];
            b.setAttribute('aria-pressed', String(r.estado === par[0]));
            b.setAttribute('aria-label', par[1] + ': ' + r.nombre + ', ' + formatoHora(r.hora));
            acciones.appendChild(b);
          });
        }
        li.appendChild(acciones);
        ul.appendChild(li);
      });
      bloque.appendChild(ul);
      agenda.appendChild(bloque);
    });

    var nueva = agenda.querySelector('.fila--propia');
    if (nueva && ultima && ultima.fecha === panelFecha) {
      nueva.scrollIntoView({ block: 'center', behavior: reducido ? 'auto' : 'smooth' });
    }
  }

  function buscarReserva(id) {
    return reservasDe(panelFecha).filter(function (r) { return r.id === id; })[0];
  }

  $('agenda').addEventListener('click', function (e) {
    var b = e.target.closest('[data-marca]');
    if (!b) return;
    var li = b.closest('.fila');
    var r = buscarReserva(li.dataset.id);
    if (!r) return;
    r.estado = r.estado === b.dataset.marca ? 'confirmada' : b.dataset.marca;
    ultima = null; // que no vuelva a saltar a la reserva nueva
    var y = window.scrollY;
    pintarPanel();
    window.scrollTo(0, y);
    var mismo = document.querySelector('.fila[data-id="' + r.id + '"] [data-marca="' + b.dataset.marca + '"]');
    if (mismo) mismo.focus();
  });

  grupoRadio($('dias-panel'), function (b) {
    panelFecha = Number(b.dataset.fecha);
    ultima = null;
    pintarPanel();
    var mismo = $('dias-panel').querySelector('[data-fecha="' + panelFecha + '"]');
    if (mismo) mismo.focus();
  });

  /* ---------- Pestañas ---------- */
  function cambiarVista(cual) {
    var panel = cual === 'panel';
    $('tab-cliente').setAttribute('aria-selected', String(!panel));
    $('tab-panel').setAttribute('aria-selected', String(panel));
    $('tab-cliente').tabIndex = panel ? -1 : 0;
    $('tab-panel').tabIndex = panel ? 0 : -1;
    $('vista-cliente').hidden = panel;
    $('vista-panel').hidden = !panel;
    if (panel) {
      pintarPanel();
      if (!ultima) window.scrollTo(0, 0);
    } else {
      pintarHoras();
      window.scrollTo(0, 0);
    }
  }
  $('tab-cliente').addEventListener('click', function () { cambiarVista('cliente'); });
  $('tab-panel').addEventListener('click', function () { ultima = null; cambiarVista('panel'); });
  document.querySelector('.vistas').addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    var otro = document.activeElement === $('tab-cliente') ? $('tab-panel') : $('tab-cliente');
    otro.focus();
    otro.click();
  });

  /* ---------- Arranque ---------- */
  pintarPersonas();
  pintarDias();
  pintarHoras();
  enfocable($('personas'));

  function enlaceEstudio(texto) {
    return 'https://wa.me/' + WHATSAPP_ESTUDIO + '?text=' + encodeURIComponent(texto);
  }
  var contacto = $('contacto-estudio');
  contacto.href = enlaceEstudio('Hola, vi el demo de reservas de La Mesa y quiero algo así para mi restaurante.');
  contacto.target = '_blank';
  contacto.rel = 'noopener';
})();

/* Asistente de catálogos: entiende órdenes en español (de Colombia) y las convierte en acciones.
   No toca el DOM ni guarda nada: recibe el texto y un resumen del catálogo y devuelve una lista
   de acciones que ejecuta app.js. Así se puede probar en Node (test/catalogos-asistente.test.js).

   Acción = { tipo: string, ...datos }. Las referencias a fichas ya vienen resueltas a su id:
   { ref: { id } } si se encontró, { ref: { ambiguos: [id, …] } } si hay varias candidatas
   o { ref: null } si no se encontró ninguna. */
(function (raiz) {
  'use strict';

  const MARCAS = /[̀-ͯ]/g;

  /** Minúsculas y sin tildes, conservando la longitud carácter a carácter (para recortar el original). */
  function normalizar(texto) {
    let salida = '';
    for (const c of String(texto).normalize('NFC')) {
      let n = c.normalize('NFD').replace(MARCAS, '').toLowerCase();
      if (n.length !== c.length) {
        const bajo = c.toLowerCase();
        n = bajo.length === c.length ? bajo : c;
      }
      salida += n;
    }
    return salida;
  }

  const limpiar = (s) => String(s || '')
    .replace(/^[\s"'«“‘¡¿:,-]+|[\s"'»”’.!?,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const capitalizar = (s) => (s ? s.charAt(0).toLocaleUpperCase('es-CO') + s.slice(1) : s);

  /** Texto original correspondiente a un grupo de una coincidencia hecha sobre el normalizado. */
  function tomar(orig, m, grupo) {
    if (!m || !m.indices || !m.indices[grupo]) return '';
    const [a, b] = m.indices[grupo];
    return limpiar(orig.slice(a, b));
  }

  /* ---------- Cifras y precios ---------- */

  const CIFRA = String.raw`\$?\s*\d[\d.,]*(?:\s*(?:millones|millon|mil|k)\b)?`;
  const MONEDA_PALABRA = String.raw`(?:\s*(?:pesos(?:\s+colombianos)?|cop|usd|dolares|euros|eur|us\$))?`;

  /** Lee «120.000», «45,50», «1.5 mil», «$ 2 millones», «80k». Devuelve número o null. */
  function leerPrecio(texto) {
    const n = normalizar(texto).replace(/\$/g, ' ').replace(/\s+/g, ' ').trim();
    const m = n.match(/(\d[\d.,]*)\s*(millones|millon|mil|k)?\b/);
    if (!m) return null;
    let cifra = m[1].replace(/[.,]+$/, '');
    let valor;
    const p = cifra.lastIndexOf('.');
    const c = cifra.lastIndexOf(',');
    if (p >= 0 && c >= 0) {
      const dec = p > c ? '.' : ',';
      const mil = dec === '.' ? ',' : '.';
      valor = parseFloat(cifra.split(mil).join('').replace(dec, '.'));
    } else if (p >= 0 || c >= 0) {
      const sep = p >= 0 ? '.' : ',';
      const partes = cifra.split(sep);
      const esMiles = partes.length > 2 || (partes[1].length === 3 && partes[0].length <= 3);
      valor = esMiles ? parseFloat(partes.join('')) : parseFloat(partes[0] + '.' + partes[1]);
    } else {
      valor = parseFloat(cifra);
    }
    if (!Number.isFinite(valor)) return null;
    const suf = m[2];
    if (suf === 'mil' || suf === 'k') valor *= 1e3;
    else if (suf === 'millon' || suf === 'millones') valor *= 1e6;
    return Math.round(valor * 100) / 100;
  }

  /**
   * Busca un precio dentro de un fragmento («Tenis rojos a 120.000, con descripción…»).
   * Devuelve { precio, resto } con el precio quitado del texto original, o null.
   */
  function extraerPrecio(orig) {
    const n = normalizar(orig);
    const finPrecio = String.raw`(?=\s*(?:$|,|;|\.\s|\s+(?:con|y\s+(?:con|descripcion|categoria)|en\s+la\s+categoria|categoria|descripcion)\b))`;
    const patrones = [
      // con palabra clave explícita: «precio 120000», «cuesta $50.000», «vale 20 mil»
      new RegExp(String.raw`(?:^|[\s,])(?:(?:a\s+)?(?:un\s+)?precio(?:\s+de)?|valor(?:\s+de)?|cuesta|vale|costo(?:\s+de)?|sale\s+en)\s*:?\s*(${CIFRA})${MONEDA_PALABRA}`, 'd'),
      // con signo de pesos en cualquier parte: «Tenis $120.000»
      new RegExp(String.raw`(?:^|[\s,(])(\$\s*\d[\d.,]*(?:\s*(?:millones|millon|mil|k)\b)?)${MONEDA_PALABRA}`, 'd'),
      // «a 120000», «por 80 mil», «en 50.000» solo si el número cierra la frase o una cláusula
      new RegExp(String.raw`(?:^|\s)(?:a|por|en|de)\s+(${CIFRA})${MONEDA_PALABRA}${finPrecio}`, 'd'),
      // número suelto al final con moneda o miles: «Tenis rojos 120.000», «Botas 80 mil»
      new RegExp(String.raw`(?:^|\s)(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?\s*(?:millones|millon|mil|k)|\d{4,})${MONEDA_PALABRA}${finPrecio}`, 'd'),
    ];
    for (const re of patrones) {
      const m = n.match(re);
      if (!m) continue;
      const precio = leerPrecio(n.slice(m.indices[1][0], m.indices[1][1]));
      if (precio == null) continue;
      const [a, b] = m.indices[0];
      const resto = (orig.slice(0, a) + ' ' + orig.slice(b)).replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim();
      return { precio, resto };
    }
    return null;
  }

  /* ---------- Vocabulario ---------- */

  const SUSTANTIVOS = 'productos?|articulos?|items?|elementos?|fichas?|tarjetas?|platos?|obras?|referencias?|modelos?|servicios?|inmuebles?|vehiculos?|piezas?|proyectos?|libros?|plantas?|recetas?|bebidas?|prendas?|cosas?';
  const ORDINALES = {
    primer: 1, primero: 1, primera: 1, segundo: 2, segunda: 2, tercer: 3, tercero: 3, tercera: 3,
    cuarto: 4, cuarta: 4, quinto: 5, quinta: 5, sexto: 6, sexta: 6, septimo: 7, septima: 7,
    octavo: 8, octava: 8, noveno: 9, novena: 9, decimo: 10, decima: 10,
  };
  const NUMEROS = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

  const COLORES = {
    rojo: '#d62828', roja: '#d62828', azul: '#1d4ed8', 'azul oscuro': '#1e3a8a', 'azul claro': '#38bdf8', celeste: '#38bdf8',
    verde: '#15803d', 'verde oscuro': '#14532d', 'verde claro': '#4ade80', menta: '#2dd4bf', turquesa: '#0d9488', aguamarina: '#14b8a6',
    amarillo: '#eab308', dorado: '#b8860b', naranja: '#ea580c', anaranjado: '#ea580c', coral: '#f97362',
    morado: '#8039fb', violeta: '#7c3aed', lila: '#b08cff', purpura: '#7e22ce', rosado: '#ec4899', rosa: '#ec4899', fucsia: '#d946ef',
    negro: '#111111', gris: '#6b7280', plateado: '#9ca3af', blanco: '#ffffff', cafe: '#7c4a1e', marron: '#7c4a1e', beige: '#d6c3a5',
    vinotinto: '#7b1e2b', vino: '#7b1e2b', terracota: '#c2562f', mostaza: '#c99a06', oliva: '#6b7a2b',
  };
  const NOMBRES_COLOR = Object.keys(COLORES).sort((a, b) => b.length - a.length).join('|');

  const MONEDAS = [
    [/\b(?:pesos?\s+colombianos?|cop|pesos?)\b/, 'COP'],
    [/\b(?:dolares?|usd|us\$)\b/, 'USD'],
    [/\b(?:euros?|eur)\b/, 'EUR'],
    [/\b(?:pesos?\s+mexicanos?|mxn)\b/, 'MXN'],
    [/\b(?:soles?|pen)\b/, 'PEN'],
  ];

  /** Elige sustantivo, género y campos sugeridos según el tema del catálogo. Sin datos inventados. */
  function plantillaPara(nombre) {
    const n = normalizar(nombre);
    const reglas = [
      [/\b(menu|restaurante|carta|platos?|comidas?|almuerzos?|corrientazo|cocina)\b/, 'plato', false, []],
      [/\b(bebidas?|cocteles?|cafes?|jugos?|licores?|vinos?)\b/, 'bebida', true, []],
      [/\b(recetas?|recetario)\b/, 'receta', true, ['Porciones', 'Tiempo']],
      [/\b(arte|obras?|galeria|pinturas?|cuadros?|ilustraciones?|esculturas?)\b/, 'obra', true, ['Técnica', 'Medidas']],
      [/\b(portafolio|portfolio|proyectos?|trabajos?)\b/, 'proyecto', false, ['Cliente', 'Año']],
      [/\b(inmuebles?|casas?|apartamentos?|apartaestudios?|propiedades|fincas?|lotes?|arriendos?|bienes raices)\b/, 'inmueble', false, ['Ubicación', 'Habitaciones', 'Área']],
      [/\b(carros?|autos?|vehiculos?|motos?|camionetas?)\b/, 'vehículo', false, ['Año', 'Kilometraje']],
      [/\b(ropa|zapatos?|tenis|moda|camisetas?|vestidos?|prendas?|calzado|jeans?|bolsos?)\b/, 'producto', false, ['Tallas', 'Colores']],
      [/\b(libros?|libreria|biblioteca)\b/, 'libro', false, ['Autor']],
      [/\b(plantas?|vivero|flores?|suculentas?)\b/, 'planta', true, ['Cuidados']],
      [/\b(servicios?|tarifas?)\b/, 'servicio', false, []],
      [/\b(coleccion|colecciones|figuras?|cartas?|monedas antiguas|estampillas?|juguetes?|vinilos?)\b/, 'pieza', true, []],
      [/\b(mascotas?|adopcion|perros?|gatos?)\b/, 'mascota', true, ['Edad', 'Raza']],
    ];
    for (const [re, sustantivo, femenino, campos] of reglas) {
      if (re.test(n)) return { sustantivo, femenino, campos };
    }
    return { sustantivo: 'producto', femenino: false, campos: [] };
  }

  const plural = (s) => (/[aeiouáéó]$/i.test(s) ? s + 's' : s + 'es');

  /* ---------- Buscar fichas por nombre, número o pronombre ---------- */

  const VACIAS = new Set(('de del la el los las un una unos unas con para por en al a y o e que se le les lo esta este estas estos esa ese esas esos ' +
    'imagen imagenes foto fotos fotografia archivo archivos pon ponla ponlas ponle ponles coloca colocala colocalas agrega agregala agregalas anade anadela ' +
    'mete metela usa usala sube subela ahi aqui alla mi mis su sus como ficha fichas producto productos item articulo tarjeta elemento cambia reemplaza ' +
    'nueva nuevo por favor porfa quiero va van vaya tambien precio cuesta vale nombre descripcion categoria llamado llamada asigna asignala asignalas').split(' '));

  const raizPalabra = (p) => (p.length > 4 && p.endsWith('es') ? p.slice(0, -2) : p.length > 3 && p.endsWith('s') ? p.slice(0, -1) : p);
  const fichas = (n) => n.split(/[^a-z0-9ñ]+/).filter((p) => p && !VACIAS.has(p)).map(raizPalabra);

  /**
   * Puntúa qué fichas nombra el texto. Devuelve { id } | { ambiguos } | null.
   * Cuenta si el texto contiene el nombre entero, si nombra todas sus palabras («botas negras» → «Botas»)
   * o si comparte la mitad de las palabras y casi nada más («los tenis» → «Tenis rojos»).
   */
  function buscarPorNombre(textoNorm, items) {
    const delTexto = fichas(textoNorm).filter((p) => !/^\d+$/.test(p));
    const del = new Set(delTexto);
    const textoPlano = ' ' + textoNorm.replace(/[^a-z0-9ñ]+/g, ' ') + ' ';
    let mejores = [];
    let mejor = 0;
    for (const item of items) {
      const nombre = normalizar(item.nombre).replace(/[^a-z0-9ñ]+/g, ' ').trim();
      if (!nombre) continue;
      const suyas = fichas(nombre);
      let puntos;
      if (textoPlano.includes(' ' + nombre + ' ')) puntos = 2 + nombre.length / 100;
      else if (!suyas.length) continue;
      else {
        const aciertos = suyas.filter((p) => del.has(p)).length;
        if (!aciertos) continue;
        puntos = aciertos / suyas.length;
        const cubreTexto = delTexto.length ? delTexto.filter((p) => suyas.includes(p)).length / delTexto.length : 0;
        if (puntos < 1 && !(puntos >= 0.5 && cubreTexto > 0.5)) continue;
        puntos += aciertos / 1000; // a igualdad, la que más palabras comparte
      }
      if (puntos > mejor + 1e-9) { mejor = puntos; mejores = [item.id]; }
      else if (Math.abs(puntos - mejor) < 1e-9) mejores.push(item.id);
    }
    if (!mejores.length) return null;
    return mejores.length === 1 ? { id: mejores[0] } : { ambiguos: mejores };
  }

  /** Referencia a una ficha: «la 3», «el segundo», «el último», un nombre o «ponle» (la última tocada). */
  function referencia(textoNorm, ctx, { permitirPronombre = true } = {}) {
    const items = ctx.items || [];
    const n = ' ' + textoNorm + ' ';
    const porNumero = n.match(new RegExp(String.raw`(?:#\s*(\d{1,3})\b|\b(?:${SUSTANTIVOS}|numero|posicion|n[°º.o]?|el|la|al|del|de la)\s+(?:numero\s+|#\s*)?(\d{1,3})(?!\s*(?:mil|k|millones|%|[.,]\d)))\b`)) ||
      n.match(/^\s*()(\d{1,3})\s*$/);
    if (porNumero) {
      const i = parseInt(porNumero[1] || porNumero[2], 10) - 1;
      if (items[i]) return { id: items[i].id };
    }
    const ordinal = n.match(/\b(primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa]|quint[oa]|sext[oa]|septim[oa]|octav[oa]|noven[oa]|decim[oa]|ultim[oa]|penultim[oa])\b/);
    if (ordinal && items.length) {
      const w = ordinal[1];
      const i = w.startsWith('ultim') ? items.length - 1 : w.startsWith('penultim') ? items.length - 2 : ORDINALES[w] - 1;
      if (items[i]) return { id: items[i].id };
    }
    const porNombre = buscarPorNombre(textoNorm, items);
    if (porNombre) return porNombre;
    if (permitirPronombre && ctx.ultimoId && items.some((it) => it.id === ctx.ultimoId) &&
      /\b(ponle|ponselas?|agregale|agregaselas?|anadele|cambiale|quitale|cambiasela|ponla ahi|describelo|describela|al mismo|a la misma|ese producto|este producto|esa ficha|esta ficha|el mismo|la misma|ahi mismo|ultimo que|ultima que)\b/.test(textoNorm)) {
      return { id: ctx.ultimoId };
    }
    return null;
  }

  /* ---------- Fichas a partir de texto ---------- */

  const LIMPIA_ARTICULOS = new RegExp(String.raw`^(?:(?:un|una|unos|unas|el|la|los|las|otro|otra|otros|otras|nuevo|nueva|nuevos|nuevas)\s+)*(?:(?:${SUSTANTIVOS})\s+)?(?:(?:nuevo|nueva)\s+)?(?:(?:llamad[oa]s?|que se llamen?|de nombre|con (?:el )?nombre(?: de)?|con nombre)\s*:?\s+)?`);

  /** «Tenis rojos a 120.000, en la categoría Calzado, con descripción Cómodos» → ficha. */
  function fichaDesdeTexto(orig) {
    let texto = orig;
    const n0 = normalizar(texto);
    const art = n0.match(LIMPIA_ARTICULOS);
    if (art && art[0]) texto = texto.slice(art[0].length);

    let descripcion = '';
    let n = normalizar(texto);
    const md = n.match(/(?:,\s*|\s+)(?:y\s+)?(?:con\s+(?:la\s+)?descripcion|descripcion|que diga|con el texto|detalle)\s*:?\s*(.+)$/d);
    if (md) { descripcion = tomar(texto, md, 1); texto = texto.slice(0, md.indices[0][0]); n = normalizar(texto); }

    let categoria = '';
    const mc = n.match(/(?:,\s*|\s+)(?:y\s+)?(?:en\s+(?:la\s+)?categoria|categoria|en\s+la\s+seccion|seccion)\s*:?\s*(.+?)\s*(?=,|$)/d);
    if (mc) { categoria = capitalizar(tomar(texto, mc, 1)); texto = (texto.slice(0, mc.indices[0][0]) + texto.slice(mc.indices[0][1])); }

    let precio = null;
    const p = extraerPrecio(texto);
    if (p) { precio = p.precio; texto = p.resto; }

    const nombre = capitalizar(limpiar(texto
      .replace(/\s+(?:a|al|en|para)\s+(?:el\s+|este\s+|mi\s+)?cat[aá]logo\b.*$/i, '')
      .replace(/\s+(?:a|por|en|de|con|y)\s*$/i, '')));
    return { nombre, precio, descripcion: capitalizar(descripcion), categoria };
  }

  /** Línea de una lista pegada: «- Tenis rojos: $120.000», «2. Botas — 80 mil». */
  function fichaDesdeLinea(linea) {
    const sinVineta = linea.replace(/^\s*(?:[-*•·–—]|\d{1,3}[.)])\s*/, '');
    const m = sinVineta.match(/^(.*?)(?:\s*[:|–—-]\s*|\s+)(\$?\s*\d[\d.,]*(?:\s*(?:millones|millón|millon|mil|k))?)\s*(?:pesos|cop|usd)?\s*$/i);
    if (m && m[1].trim()) return { nombre: capitalizar(limpiar(m[1])), precio: leerPrecio(m[2]), descripcion: '', categoria: '' };
    return fichaDesdeTexto(sinVineta);
  }

  /** Nombre legible a partir del nombre de archivo, o '' si es genérico (IMG_2034, captura…). */
  function nombreDesdeArchivo(archivo) {
    let base = String(archivo || '').replace(/\?.*$/, '').split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,5}$/i, '');
    try { base = decodeURIComponent(base); } catch (e) { /* nombre con % suelto: se deja igual */ }
    base = base.replace(/[_+-]+/g, ' ').replace(/\s+/g, ' ').trim();
    const n = normalizar(base);
    if (!base || /^(img|image|imagen|foto|photo|pic|picture|dsc|dscn|dcim|pxl|mvimg|screenshot|captura|screen shot|whatsapp|pexels|unsplash|pixabay|download|descarga|untitled|sin titulo|file|archivo|blob|original|thumbnail|images?)\b/.test(n)) return '';
    const letras = (n.match(/[a-zñ]/g) || []).length;
    if (letras < 3 || /^[0-9a-f]{12,}$/.test(n.replace(/\s/g, ''))) return '';
    return capitalizar(base.replace(/\s+\d{6,}.*$/, ''));
  }

  /* ---------- Intérprete ---------- */

  const VERBO_AGREGAR = String.raw`(?:agrega|agregar|agregame|agregue|anade|anadir|anademe|incluye|incluir|incluyeme|mete|meter|metele|suma|sumar|registra|registrar|adiciona|carga|cargar|sube|subir)`;
  const VERBO_CREAR_FICHA = new RegExp(String.raw`^(?:crea|crear|creame|haz|hazme|pon|ponme|nuevo|nueva|otro|otra)\s+(?:(?:un|una|otro|otra|el|la)\s+)?(?:nuevo\s+|nueva\s+)?(?:${SUSTANTIVOS})\b`);

  /** Coincidencia de «agrega …» o «crea un producto …»; el grupo 1 es lo que sigue. */
  function coincidenciaAgregar(n) {
    const quiero = String.raw`(?:(?:por favor|porfa|ahora|tambien|quiero|quisiera|necesito|puedes|podrias|me ayudas a|ayudame a|vamos a|hay que)\s+)*`;
    return n.match(new RegExp(String.raw`^${quiero}${VERBO_AGREGAR}\b\s*(.*)$`, 'd')) ||
      n.match(new RegExp(String.raw`^${quiero}` + VERBO_CREAR_FICHA.source.slice(1) + String.raw`\s*(.*)$`, 'd'));
  }

  const DEICTICO_IMAGEN = String.raw`(?:(?:esta|estas|este|estos|esa|esas|la|las|el|los|una|unas|mi|mis)\s+)?(?:imagen(?:es)?|fotos?|fotografias?|archivos?|capturas?)\b|(?:esta|estas|esa|esas)\b`;

  function interpretarUno(texto, ctx) {
    let orig = String(texto || '').normalize('NFC').replace(/\s+/g, ' ').trim();
    let n = normalizar(orig);
    // Saludo o cortesía delante de una orden: «hola, crea un catálogo…», «por favor agrega…»
    const cortesia = n.match(/^(?:(?:hola|holi|buenas|hey|oye|porfa|por favor|bueno|listo|ahora|ok|vale|dale)[\s,!.]+)+(?=\S)/);
    if (cortesia && n.length > cortesia[0].length + 3) { orig = orig.slice(cortesia[0].length); n = n.slice(cortesia[0].length); }
    const adjuntos = ctx.adjuntos || 0;
    let m;

    if (!n) return adjuntos ? { tipo: 'preguntar_imagenes' } : { tipo: 'nada' };

    // Conversación
    if (/^(?:hola|holi|buenas|buenos dias|buenas tardes|buenas noches|hey|que mas|quiubo|saludos)\b/.test(n) && n.split(' ').length <= 5 && !adjuntos) return { tipo: 'saludo' };
    if (/\b(?:ayuda|que puedes hacer|que sabes hacer|como funciona|como se usa|comandos|instrucciones|no se como)\b/.test(n)) return { tipo: 'ayuda' };
    if (/^(?:deshaz|deshacer|deshazlo|deshaga|revierte|revertir|anula|anular|undo|ctrl\s*\+?\s*z)\b|\bdeshaz(?:lo)?\b|\bvuelve como estaba\b/.test(n)) return { tipo: 'deshacer' };
    if (/^(?:gracias|muchas gracias|listo|perfecto|genial|excelente|super|chevere|bacano|ok|okay|vale|bien|dale)\W*$/.test(n)) return { tipo: 'gracias' };

    // Catálogo: título, descripción, borrar, crear
    if ((m = n.match(/\b(?:llama|nombra|titula|renombra|bautiza)\s+(?:al|el|este)\s+catalogo\s+(?:como\s+|asi\s*:?\s*)?(.+)$/d)) ||
        (m = n.match(/\b(?:cambia|pon|ponle|actualiza|cambiale)\s+(?:el\s+|un\s+)?(?:titulo|nombre)\s+(?:del\s+catalogo\s+|al\s+catalogo\s+)?(?:a|por|como|:)\s*(.+)$/d)) ||
        (m = n.match(/^(?:el\s+)?(?:titulo|nombre)\s+del\s+catalogo\s*(?::|es|sera|=)\s*(.+)$/d)) ||
        (m = n.match(/^(?:el\s+)?titulo\s*(?::|es|sera|=)\s*(.+)$/d))) {
      return { tipo: 'titulo_catalogo', titulo: capitalizar(tomar(orig, m, 1)) };
    }
    if ((m = n.match(/\b(?:descripcion|subtitulo|eslogan|lema|frase)\s+del\s+catalogo\s*(?::|es|sera|a|como|=)?\s*(.+)$/d)) ||
        (m = n.match(/^(?:pon|cambia|ponle|actualiza)\s+(?:el\s+|un\s+|la\s+)?(?:subtitulo|eslogan|lema|frase)\s*(?:a|por|como|:)?\s*(.+)$/d)) ||
        (m = n.match(/^(?:el\s+)?(?:subtitulo|eslogan|lema)\s*(?::|es|sera|=)\s*(.+)$/d))) {
      return { tipo: 'descripcion_catalogo', descripcion: capitalizar(tomar(orig, m, 1)) };
    }
    if (/\b(?:elimina|borra|quita|suprime|bota)\s+(?:este\s+|el\s+|todo\s+el\s+)?catalogo\b/.test(n)) return { tipo: 'borrar_catalogo' };
    if (/\b(?:duplica|copia|clona)\s+(?:este\s+|el\s+)?catalogo\b/.test(n)) return { tipo: 'duplicar_catalogo' };
    if (/\b(?:elimina|borra|quita|vacia|limpia)\s+(?:todos los|todas las|todo|el contenido)\b(?!.*\bimagen|.*\bfoto)/.test(n) || /^vacia(?:r)?\b/.test(n)) return { tipo: 'vaciar' };
    const tras = String.raw`\s*(?:(?:de|del|de la|de los|de las|sobre|para|con|llamado|llamada|con el nombre(?: de)?|que se llame|:)\s*)?(.*)$`;
    if ((m = n.match(new RegExp(String.raw`^(?:(?:quiero|necesito|vamos a|me gustaria|puedes|podrias|ayudame a)\s+)?(?:crea|crear|creame|haz|hazme|hacer|arma|armame|armar|monta|montame|montar|empieza|empezar|inicia|iniciar|abre|abrir|tener|disena|disenar|disename)?\s*(?:(?:un|una|el|mi|otro|nuevo|nueva)\s+)+catalogos?\b` + tras, 'd'))) ||
        (m = n.match(new RegExp(String.raw`^(?:(?:quiero|necesito|vamos a|puedes|podrias|ayudame a)\s+)?(?:crea|crear|creame|haz|hazme|hacer|arma|armame|armar|monta|montame|empieza|inicia|abre|disena|disename)\s+catalogos?\b` + tras, 'd'))) ||
        (m = n.match(new RegExp(String.raw`^catalogos?\b` + tras, 'd')))) {
      const nombre = capitalizar(tomar(orig, m, 1)) || '';
      return { tipo: 'crear_catalogo', nombre: nombre || 'Nuevo catálogo', plantilla: plantillaPara(nombre) };
    }

    // Lo que viene necesita un catálogo abierto (app.js lo crea si no hay)
    if (/^(?:lista|enumera|muestra(?:me)?)\s+(?:los|las|todos|todas)\s*(?:los|las)?\s*(?:productos|fichas|items|articulos|elementos|platos|obras)?\s*$/.test(n) ||
        /\b(?:cuantos|cuantas|resumen|que hay|que tengo|que llevo|como va|estado del catalogo)\b/.test(n)) return { tipo: 'resumen' };

    // Imágenes que vienen con el mensaje (adjuntas o enlaces)
    if (adjuntos) {
      if (/\b(?:portada|cabecera|banner|encabezado|fondo del catalogo|imagen principal del catalogo|imagen del catalogo)\b/.test(n)) return { tipo: 'imagen_portada' };
      if (/\b(?:logo|logotipo|marca)\b/.test(n)) return { tipo: 'imagen_logo' };
      if (/\b(?:reparte|repartelas|distribuye|distribuyelas|una (?:a|en|por|para) cada|en orden|a las que no tienen|las que faltan|donde falten)\b/.test(n)) return { tipo: 'distribuir_imagenes' };
      if (/\b(?:cada (?:imagen|foto|archivo)|una ficha por|un producto por|por cada|(?:nuevas?|nuevos)\s+(?:fichas|productos|articulos|items|elementos|tarjetas)|como (?:fichas|productos|articulos|items|elementos|tarjetas)|(?:crea|haz|genera|arma)(?:me)?\s+(?:las\s+|los\s+)?(?:fichas|productos|articulos|items|elementos|tarjetas))\b/.test(n)) return { tipo: 'crear_desde_imagenes' };
      if (/\b(?:segun|por|con) (?:el|su|sus|los) nombres?\b|\bcada una (?:en|a) (?:su|la que)\b|\bdonde (?:corresponda|vaya)\b/.test(n)) return { tipo: 'colocar_por_nombre' };
      if (/\b(?:una sola ficha|un solo producto|todas en una|todas juntas|en la misma ficha)\b/.test(n)) return { tipo: 'agregar_item', items: [{ nombre: '', precio: null, descripcion: '', categoria: '' }], conImagenes: true };
      const reemplazar = /\b(?:reemplaza|sustituye|cambia|cambiale|cambiasela|en vez de|en lugar de)\b/.test(n);
      // Solo palabras de relleno («mira», «estas fotos», «ponlas»): hay que preguntar dónde van
      if (new RegExp(String.raw`^(?:(?:mira|toma|ten|aqui|aca|ahi|te|van|tienes|paso|mando|envio|comparto|dejo|son|hay|para|el|del|al|catalogo|ponla|ponlas|colocala|colocalas|agregala|agregalas|subela|subelas|usala|usalas|sube|agrega|pon|coloca|por favor|porfa|nuevas?|otras?|mas)\b[\s,!.]*|(?:${DEICTICO_IMAGEN})[\s,!.]*)+$`).test(n)) return { tipo: 'preguntar_imagenes' };
      // «ponla en el segundo», «coloca estas fotos en Tenis rojos», «agrega esta foto a las botas»
      const destino = n.match(new RegExp(String.raw`^(?:${VERBO_AGREGAR}|pon|ponla|ponlas|ponle|ponles|coloca|colocala|colocalas|mete|metela|metelas|asigna|asignala|asignalas|usa|usala|usalas|reemplaza|cambia|sustituye|va|van|es|son)\b(?:\s+(?:${DEICTICO_IMAGEN}))?\s+(?:en|a|al|para|de|del|como)\s+(.+)$`, 'd'));
      if (destino) {
        const objetivo = tomar(orig, destino, 1);
        const ref = referencia(normalizar(objetivo), ctx);
        return { tipo: 'asignar_imagenes', ref, reemplazar, nombre: capitalizar(fichaDesdeTexto(objetivo).nombre) };
      }
      // «agrega Tenis rojos a 120000» con foto: ficha nueva con esa foto
      if ((m = coincidenciaAgregar(n))) {
        const resto = tomar(orig, m, 1);
        if (!resto) return { tipo: 'preguntar_imagenes' };
        return { tipo: 'agregar_item', items: [fichaDesdeTexto(resto)], conImagenes: true };
      }
      // «para el segundo», «los tenis», «ponle esta» (a la última ficha tocada)
      const ref = referencia(n, ctx);
      if (ref) return { tipo: 'asignar_imagenes', ref, reemplazar };
      // Frase corta: es el nombre de una ficha nueva («Tenis rojos 120.000»)
      if (n.split(' ').length <= 10 && !/[?]/.test(orig)) {
        const ficha = fichaDesdeTexto(orig);
        if (ficha.nombre) return { tipo: 'agregar_item', items: [ficha], conImagenes: true };
      }
      return { tipo: 'preguntar_imagenes' };
    }

    // Apariencia
    if ((m = n.match(/\b(?:fondo|tema|modo|estilo)\s+(?:en\s+|de\s+)?(oscuro|negro|noche|claro|blanco|dia)\b/)) || (m = n.match(/^(?:pon(?:lo)?|ponlo|cambia(?:lo)?\s+a|usa)\s+(oscuro|claro)\b/))) {
      return { tipo: 'estilo', cambios: { tema: /oscuro|negro|noche/.test(m[1]) ? 'oscuro' : 'claro' } };
    }
    if ((m = n.match(/\b(?:diseno|vista|formato|presentacion|modo|estilo|organiza(?:lo)?|muestra(?:lo)?|ver)\b.*?\b(cuadricula|grilla|mosaico|lista|revista|editorial|tarjetas)\b/)) ||
        (m = n.match(/^(?:(?:cambia(?:lo)?|pasa(?:lo)?|pon(?:lo)?|usa|quiero|muestra(?:lo)?)\s+)?(?:(?:a|en|el|la|un|una|como|de|tipo)\s+)*(cuadricula|grilla|mosaico|lista|revista|editorial|tarjetas)$/))) {
      const diseno = /lista/.test(m[1]) ? 'lista' : /revista|editorial/.test(m[1]) ? 'revista' : 'cuadricula';
      return { tipo: 'estilo', cambios: { diseno } };
    }
    if ((m = n.match(/\b(\d|una|un|dos|tres|cuatro|cinco|seis)\s+columnas?\b/))) {
      const num = NUMEROS[m[1]] || parseInt(m[1], 10);
      return { tipo: 'estilo', cambios: { columnas: Math.min(6, Math.max(1, num)), diseno: 'cuadricula' } };
    }
    if (/\b(?:imagen(?:es)?|fotos?|fotografias?)\b/.test(n) &&
        (m = n.match(/\b(cuadrad[oa]s?|vertical(?:es)?|retrato|horizontal(?:es)?|apaisad[oa]s?|panoramic[oa]s?|original(?:es)?|como vienen|libres?)\b/))) {
      const w = m[1];
      const proporcion = /cuadrad/.test(w) ? '1/1' : /vertical|retrato/.test(w) ? '4/5' : /horizontal|apaisad/.test(w) ? '4/3' : /panoramic/.test(w) ? '16/9' : 'auto';
      return { tipo: 'estilo', cambios: { proporcion } };
    }
    if (/\b(?:imagen(?:es)?|fotos?)\b/.test(n) && /\b(?:complet[oa]s?|enter[oa]s?|sin recortar|no (?:las )?recortes|que se vean? (?:toda|complet|enter)|que quepan?|ajustad[oa]s?)\b/.test(n)) {
      const ref = referencia(n, ctx, { permitirPronombre: true });
      return ref ? { tipo: 'ajuste_imagenes', ref, ajuste: 'contain' } : { tipo: 'estilo', cambios: { ajuste: 'contain' } };
    }
    if (/\b(?:imagen(?:es)?|fotos?)\b/.test(n) && /\b(?:recorta(?:das?|r|las)?|rellen\w*|que llenen|llenar|cubr\w*)\b/.test(n)) {
      const ref = referencia(n, ctx, { permitirPronombre: true });
      return ref ? { tipo: 'ajuste_imagenes', ref, ajuste: 'cover' } : { tipo: 'estilo', cambios: { ajuste: 'cover' } };
    }
    if (/\b(?:oculta|ocultar|quita|quitar|esconde|esconder|sin|elimina|borra)\s+(?:los\s+|el\s+)?precios?\b/.test(n) && !/\bprecio\s+(?:de|del)\b/.test(n)) return { tipo: 'estilo', cambios: { mostrarPrecios: false } };
    if (/\b(?:muestra|mostrar|pon|ponle|activa|ver|ensena)\s+(?:los\s+)?precios\b/.test(n)) return { tipo: 'estilo', cambios: { mostrarPrecios: true } };
    if (/\b(?:precios?|moneda|valores|cobra|cobrar)\b/.test(n) || /^(?:en|a|pasa(?:lo)?\s+a|cambia(?:lo)?\s+a)\s+(?:pesos|dolares|euros|soles)\b/.test(n)) {
      if (!/\b(?:de|del|de la)\s+\S+.*\b(?:a|en|por)\s+\$?\d/.test(n) && !/\d/.test(n)) {
        for (const [re, moneda] of MONEDAS) if (re.test(n)) return { tipo: 'estilo', cambios: { moneda, mostrarPrecios: true } };
      }
    }
    if ((m = n.match(/\b(?:color|acento|tono|paleta|colores)\b/)) && !new RegExp(String.raw`^${VERBO_AGREGAR}\b`).test(n)) {
      const hex = orig.match(/#([0-9a-f]{6}|[0-9a-f]{3})\b/i);
      if (hex) return { tipo: 'estilo', cambios: { acento: expandirHex(hex[0]) } };
      const c = n.match(new RegExp(String.raw`\b(${NOMBRES_COLOR})\b`));
      if (c) return { tipo: 'estilo', cambios: { acento: COLORES[c[1]] } };
      return { tipo: 'preguntar_color' };
    }

    // Ordenar
    if ((m = n.match(/\b(?:ordena|ordenalos|ordenalas|ordenar|organiza|organizalos|acomoda|acomodalos|clasifica)\b.*?\b(precio|precios|nombre|nombres|alfabetic\w*|abc|reciente\w*|nuev\w*|antigu\w*|categoria\w*)\b/))) {
      const w = m[1];
      const por = /precio/.test(w) ? 'precio' : /reciente|nuev|antigu/.test(w) ? 'fecha' : /categoria/.test(w) ? 'categoria' : 'nombre';
      const desc = /\b(?:mayor a menor|mas caro|mas caros primero|descendente|de la z|z a la a|mas recientes?|mas nuev)\b/.test(n);
      return { tipo: 'ordenar', por, desc };
    }

    // Exportar
    if (/\b(?:copia de seguridad|respaldo|backup)\b/.test(n)) return { tipo: 'exportar', formato: 'json' };
    if (/\b(?:exporta|exportar|exportalo|descarga|descargar|descargalo|genera|generar|comparte|compartir|compartirlo|imprime|imprimir|imprimelo|bajar|bajalo|saca|sacame|guarda|guardar|guardalo|convierte|pasa(?:lo)?)\b/.test(n) || /^(?:pdf|html|json)$/.test(n)) {
      if (/\b(?:pdf|imprim\w*|papel|impreso)\b/.test(n)) return { tipo: 'exportar', formato: 'pdf' };
      if (/\b(?:html|pagina|web|sitio|enlace|link|compartir|comparte|whatsapp|correo)\b/.test(n)) return { tipo: 'exportar', formato: 'html' };
      if (/\b(?:copia|respaldo|backup|json|seguridad|archivo|otro computador|otro navegador)\b/.test(n)) return { tipo: 'exportar', formato: 'json' };
      if (/^(?:guarda|guardar|guardalo)\b/.test(n)) return { tipo: 'guardado' };
      if (/\b(?:exporta|exportar|exportalo|descarga|descargar|descargalo|imprime|imprimir|imprimelo)\b/.test(n)) return { tipo: 'exportar', formato: 'preguntar' };
    }

    // Campos personalizados
    if ((m = n.match(/\b(?:agrega|anade|crea|incluye|pon|suma|necesito|quiero)\s+(?:un|el|otro|una|la)?\s*(?:nuevo\s+)?(?:campo|dato|columna|propiedad|caracteristica|atributo)\s+(?:de\s+|llamad[oa]\s+|para\s+(?:la\s+|el\s+)?|que se llame\s+)?(.+)$/d))) {
      const nombres = tomar(orig, m, 1).split(/\s*(?:,|\by\b)\s*/i).map((s) => capitalizar(limpiar(s))).filter(Boolean);
      return { tipo: 'agregar_campos', campos: nombres };
    }
    for (const campo of ctx.campos || []) {
      const c = normalizar(campo).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if ((m = n.match(new RegExp(String.raw`\b(?:la\s+|el\s+|las\s+|los\s+)?${c}\s+(?:de|del|de la|para)\s+(.+?)\s*(?::|=|\bes\b|\bson\b|\bsera\b|\bva a ser\b)\s*(.+)$`, 'd'))) ||
          (m = n.match(new RegExp(String.raw`\b(?:ponle|pon|cambia)\s+(?:la\s+|el\s+)?${c}\s+(?:de|del|de la|a|al|a la)\s+(.+?)\s+(?:a|en|como|:)\s*(.+)$`, 'd')))) {
        const ref = referencia(normalizar(tomar(orig, m, 1)), ctx);
        return { tipo: 'campo_item', ref, campo, valor: tomar(orig, m, 2) };
      }
      if ((m = n.match(new RegExp(String.raw`^(?:ponle\s+|y\s+)?(?:la\s+|el\s+)?${c}\s*(?::|=|\bes\b|\bson\b)?\s*(.+)$`, 'd'))) && ctx.ultimoId) {
        return { tipo: 'campo_item', ref: { id: ctx.ultimoId }, campo, valor: tomar(orig, m, 1) };
      }
    }

    // Quitar imágenes de una ficha
    if ((m = n.match(/\b(?:quita|quitale|elimina|borra|saca|remueve)\s+(?:la|las|el|los|sus|su)?\s*(?:imagen(?:es)?|fotos?|fotografias?)\s*(?:de|del|de la|al|a la|a)?\s*(.*)$/d))) {
      const destino = normalizar(tomar(orig, m, 1));
      if (/^(?:la\s+)?portada$|^(?:del\s+)?catalogo$/.test(destino)) return { tipo: 'quitar_portada' };
      if (/^logo$/.test(destino)) return { tipo: 'quitar_logo' };
      return { tipo: 'quitar_imagenes', ref: referencia(destino || n, ctx) };
    }

    // Precios
    if ((m = n.match(new RegExp(String.raw`\b(sube|subir|aumenta|aumentar|incrementa|baja|bajar|reduce|reducir|descuenta|rebaja|rebajar)\s+(?:todos\s+)?(?:los\s+)?precios\s+(?:un|en|a)?\s*(\d+(?:[.,]\d+)?)\s*(?:%|por\s*ciento)`)))) {
      const pct = parseFloat(m[2].replace(',', '.'));
      return { tipo: 'ajustar_precios', porcentaje: /sub|aument|increment/.test(m[1]) ? pct : -pct };
    }
    if ((m = n.match(new RegExp(String.raw`\b(?:precio|valor|costo)\s+(?:de|del|de la|al|a la|para)\s+(.+?)\s*(?:\ba\b|\ben\b|\bpor\b|\bes\b|\bsera\b|:|=|queda en)\s*(${CIFRA})${MONEDA_PALABRA}\s*$`, 'd'))) ||
        (m = n.match(new RegExp(String.raw`\b(?:sube|baja|cambia|cambiale|actualiza|ajusta|pon|ponle|deja)\s+(?:el\s+)?precio\s+(?:de|del|de la|a|al|a la)?\s*(.+?)\s+(?:a|en|por)\s+(${CIFRA})${MONEDA_PALABRA}\s*$`, 'd'))) ||
        (m = n.match(new RegExp(String.raw`^(?:el\s+|la\s+|los\s+|las\s+)?(.+?)\s+(?:cuesta|cuestan|vale|valen|sale en|salen en|queda en|ahora (?:cuesta|vale|en|a))\s+(${CIFRA})${MONEDA_PALABRA}\s*$`, 'd')))) {
      const ref = referencia(normalizar(tomar(orig, m, 1)), ctx);
      const precio = leerPrecio(n.slice(m.indices[2][0], m.indices[2][1]));
      return { tipo: 'precio_item', ref, precio, nombre: tomar(orig, m, 1) };
    }
    if ((m = n.match(new RegExp(String.raw`^(?:ponle|ponele|cambiale el|y)\s+(?:un\s+|el\s+)?precio\s*(?:de|a|en|:)?\s*(${CIFRA})${MONEDA_PALABRA}\s*$`, 'd'))) && ctx.ultimoId) {
      return { tipo: 'precio_item', ref: { id: ctx.ultimoId }, precio: leerPrecio(n.slice(m.indices[1][0], m.indices[1][1])) };
    }

    // Renombrar, describir, categoría
    if ((m = n.match(/\b(?:renombra|cambia(?:le)?\s+el\s+nombre\s+(?:de|del|de la|a|al|a la)|ponle\s+otro\s+nombre\s+a)\s+(.+?)\s+(?:a|por|como|para que se llame)\s+(.+)$/d))) {
      return { tipo: 'renombrar_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx, { permitirPronombre: false }), nombre: capitalizar(tomar(orig, m, 2)) };
    }
    if ((m = n.match(/^(?:ponle|cambiale)\s+(?:de|el|como)?\s*nombre\s*(?:a|:)?\s*(.+)$/d)) && ctx.ultimoId) {
      return { tipo: 'renombrar_item', ref: { id: ctx.ultimoId }, nombre: capitalizar(tomar(orig, m, 1)) };
    }
    if ((m = n.match(/\b(?:descripcion|detalle|texto|resena)\s+(?:de|del|de la|al|a la|para)\s+(.+?)\s*(?::|=|\bes\b|\bsera\b|\bdice\b|\bque diga\b)\s*(.+)$/d)) ||
        (m = n.match(/\b(?:describe|describeme)\s+(?:a\s+|al\s+|el\s+|la\s+)?(.+?)\s+(?:como|asi|:)\s*(.+)$/d)) ||
        (m = n.match(/\b(?:ponle|pon|agrega|agregale|anade|anadele)\s+(?:a\s+|al\s+|a la\s+)?(.+?)\s+(?:la|una|de)\s+descripcion\s*:?\s*(.+)$/d))) {
      return { tipo: 'descripcion_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx), descripcion: capitalizar(tomar(orig, m, 2)) };
    }
    if ((m = n.match(/^(?:ponle|y)\s+(?:de\s+|la\s+|una\s+)?descripcion\s*:?\s*(.+)$/d)) && ctx.ultimoId) {
      return { tipo: 'descripcion_item', ref: { id: ctx.ultimoId }, descripcion: capitalizar(tomar(orig, m, 1)) };
    }
    if ((m = n.match(/\b(?:pon|mueve|mete|pasa|clasifica|lleva|deja)\s+(.+?)\s+(?:en|a|dentro de)\s+(?:la\s+)?(?:categoria|seccion)\s+(.+)$/d)) ||
        (m = n.match(/\b(?:categoria|seccion)\s+(?:de|del|de la|para)\s+(.+?)\s*(?::|=|\bes\b|\bsera\b)\s*(.+)$/d))) {
      return { tipo: 'categoria_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx), categoria: capitalizar(tomar(orig, m, 2)) };
    }

    // Duplicar, mover, eliminar
    if ((m = n.match(new RegExp(String.raw`^(?:duplica|copia|clona|repite)\s+(?:el\s+|la\s+)?(?:(?:${SUSTANTIVOS})\s+)?(.+)$`, 'd')))) {
      return { tipo: 'duplicar_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx) };
    }
    if ((m = n.match(/^(?:mueve|pasa|lleva|pon|sube)\s+(.+?)\s+(?:al\s+(?:principio|inicio|comienzo)|de\s+primer[oa]|primero|arriba del todo)\b/d))) {
      return { tipo: 'mover_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx), a: 'inicio' };
    }
    if ((m = n.match(/^(?:mueve|pasa|lleva|pon|baja)\s+(.+?)\s+(?:al\s+final|de\s+ultim[oa]|abajo del todo)\b/d))) {
      return { tipo: 'mover_item', ref: referencia(normalizar(tomar(orig, m, 1)), ctx), a: 'final' };
    }
    if ((m = n.match(new RegExp(String.raw`^(?:por favor\s+)?(?:elimina|eliminar|borra|borrar|quita|quitar|saca|sacar|suprime|remueve|bota)\s+(?:el\s+|la\s+|los\s+|las\s+)?(?:(?:${SUSTANTIVOS})\s+)?(.+)$`, 'd')))) {
      const lista = tomar(orig, m, 1).split(/\s*(?:,|\by\b)\s*/i).filter(Boolean);
      const refs = lista.map((p) => referencia(normalizar(p), ctx));
      if (refs.length > 1 && refs.every((r) => r && r.id)) return { tipo: 'eliminar_items', refs };
      return { tipo: 'eliminar_items', refs: [referencia(normalizar(tomar(orig, m, 1)), ctx)] };
    }

    // Buscar / filtrar
    if (/^(?:muestra(?:me)?|ver|ensename)\s+(?:todo|todos|todas)\b|\b(?:quita|borra|limpia)\s+(?:el\s+)?(?:filtro|busqueda)\b/.test(n)) return { tipo: 'filtrar', texto: '' };
    if ((m = n.match(/^(?:busca|buscar|buscame|encuentra|encuentrame|filtra|filtrar|muestra(?:me)?\s+solo|solo)\s+(?:los\s+|las\s+|el\s+|la\s+)?(?:que\s+(?:tengan|digan|sean)\s+)?(.+)$/d))) {
      return { tipo: 'filtrar', texto: tomar(orig, m, 1) };
    }

    // Agregar fichas
    if ((m = coincidenciaAgregar(n))) {
      const resto = tomar(orig, m, 1);
      const restoN = normalizar(resto);
      if (!resto || new RegExp(String.raw`^(?:(?:un|una|otro|otra|nuevo|nueva)\s*)*(?:${SUSTANTIVOS})?$`).test(restoN)) return { tipo: 'pedir_nombre' };
      const conPrecio = extraerPrecio(resto);
      const tieneExtras = conPrecio || /\b(?:descripcion|categoria|que diga)\b/.test(restoN);
      const partes = resto.split(/\s*,\s*|\s+y\s+(?=[^,]+$)/i).map(limpiar).filter(Boolean);
      // Varias fichas con su precio: «Tenis a 120.000 en la categoría Deportivos, Botas a 250 mil»
      const conSuPrecio = partes.filter((p) => extraerPrecio(p));
      if (conSuPrecio.length >= 2 && !/\bdescripcion\b/.test(restoN)) {
        return { tipo: 'agregar_item', items: partes.map((p) => fichaDesdeTexto(p)).filter((f) => f.nombre) };
      }
      if (!tieneExtras && /,/.test(resto) && partes.length > 1 && partes.every((p) => p.split(' ').length <= 5)) {
        return { tipo: 'agregar_item', items: partes.map((p) => fichaDesdeTexto(p)) };
      }
      const ficha = fichaDesdeTexto(resto);
      if (!ficha.nombre) return { tipo: 'pedir_nombre', ficha };
      return { tipo: 'agregar_item', items: [ficha] };
    }

    // Frase corta suelta: «Tenis rojos 120.000» → si existe, cambia el precio; si no, ofrece agregarla
    const palabras = n.split(' ').length;
    if (palabras <= 8 && !/[?]/.test(orig) && !/^(?:que|como|cuando|donde|por que|porque|cual|quien|puedes|podrias|sabes|no|si)\b/.test(n)) {
      const ficha = fichaDesdeTexto(orig);
      if (ficha.nombre) {
        const ref = buscarPorNombre(normalizar(ficha.nombre), ctx.items || []);
        if (ref && ref.id && ficha.precio != null) return { tipo: 'precio_item', ref, precio: ficha.precio };
        if (ref && ref.id && ficha.precio == null) return { tipo: 'abrir_item', ref };
        return { tipo: 'proponer_item', ficha };
      }
    }
    return { tipo: 'no_entendido' };
  }

  function expandirHex(hex) {
    const h = hex.replace('#', '').toLowerCase();
    return '#' + (h.length === 3 ? h.split('').map((c) => c + c).join('') : h);
  }

  /** Divide un mensaje en órdenes y las interpreta. Las listas con viñetas se agregan como fichas. */
  function interpretar(texto, ctx = {}) {
    const orig = String(texto || '').normalize('NFC').trim();
    const lineas = orig.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

    // Lista pegada: varias líneas con viñetas o «nombre - precio», con o sin encabezado
    if (lineas.length > 1 && !ctx.adjuntos) {
      const cabecera = normalizar(lineas[0]);
      const conCabecera = /:\s*$/.test(lineas[0]) || new RegExp(String.raw`^${VERBO_AGREGAR}\b`).test(cabecera);
      const cuerpo = conCabecera ? lineas.slice(1) : lineas;
      const esLista = cuerpo.length > 1 && cuerpo.every((l) => /^\s*(?:[-*•·–—]|\d{1,3}[.)])\s+/.test(l) || /\d/.test(l) || l.split(' ').length <= 6) &&
        !cuerpo.some((l) => /^(?:crea|cambia|pon|ordena|exporta|elimina|borra|busca)\b/.test(normalizar(l)));
      if (esLista || (conCabecera && cuerpo.length)) {
        const acciones = [];
        if (conCabecera && /\bcatalogo\b/.test(cabecera)) acciones.push(interpretarUno(lineas[0].replace(/:\s*$/, ''), ctx));
        acciones.push({ tipo: 'agregar_item', items: cuerpo.map(fichaDesdeLinea).filter((f) => f.nombre) });
        return acciones;
      }
    }

    // Varias órdenes en una línea: «crea un catálogo de zapatos y luego agrega tenis a 50 mil»
    const VERBOS_ORDEN = '(?:agrega|agregale|añade|anade|añádele|incluye|pon|ponle|ponlo|ponla|ponlas|cambia|cámbiale|cambiale|crea|ordena|ordénalos|exporta|descarga|imprime|elimina|borra|quita|usa|úsala|úsalas|sube|baja|haz|muestra|busca|describe|renombra|mueve|duplica|coloca|colócala|colócalas|reparte|repártelas|llama|titula)';
    const trozos = orig.split(new RegExp(String.raw`\s*(?:\r?\n|;|\.\s+(?=\S)|\s+y\s+(?:luego|después|despues|también|tambien|además|ademas)\s+|,\s*(?:luego|después|despues|y luego|y después|y despues)\s+|,?\s+y\s+(?=${VERBOS_ORDEN}\b))\s*`, 'i')).map((s) => s.trim()).filter(Boolean);
    if (!trozos.length) return [interpretarUno('', ctx)];
    const acciones = [];
    let local = { ...ctx };
    trozos.forEach((trozo, i) => {
      const accion = interpretarUno(trozo, { ...local, adjuntos: i === trozos.length - 1 || trozos.length === 1 ? ctx.adjuntos : 0 });
      acciones.push(accion);
      if (accion.tipo === 'crear_catalogo') local = { ...local, hayCatalogo: true, items: [], campos: accion.plantilla.campos };
    });
    // Si había imágenes y ninguna orden las usó, se pregunta qué hacer con ellas
    const usanImagenes = ['preguntar_imagenes', 'imagen_portada', 'imagen_logo', 'distribuir_imagenes', 'crear_desde_imagenes', 'colocar_por_nombre', 'asignar_imagenes'];
    if (ctx.adjuntos && !acciones.some((a) => usanImagenes.includes(a.tipo) || a.conImagenes)) acciones.push({ tipo: 'preguntar_imagenes' });
    return acciones;
  }

  /** Separa los enlaces a imágenes que vengan escritos en el mensaje. */
  function extraerEnlaces(texto) {
    const urls = [];
    const resto = String(texto || '').replace(/\b(?:https?:\/\/[^\s<>"']+|data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+)/gi, (u) => {
      urls.push(u.replace(/[),.;!?]+$/, ''));
      return ' ';
    }).replace(/\s+/g, ' ').trim();
    return { urls, resto };
  }

  const api = {
    normalizar, leerPrecio, extraerPrecio, plantillaPara, plural, buscarPorNombre, referencia,
    fichaDesdeTexto, fichaDesdeLinea, nombreDesdeArchivo, interpretar, extraerEnlaces, capitalizar, COLORES,
  };
  raiz.CatalogoAsistente = api;
})(typeof window !== 'undefined' ? window : globalThis);

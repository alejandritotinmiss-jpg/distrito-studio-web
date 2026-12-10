/* Recomendador del bloque "¿Qué necesitas?".
   Lógica pura, sin DOM: recibe las tres respuestas y devuelve el servicio que encaja, los motivos,
   lo que todavía no le hace falta y el mensaje con el que se rellena el formulario de contacto.
   Script clásico (no módulo) para que funcione abriendo index.html como archivo.
   Se expone como window.DistritoRecomendador; test/pagina.test.js lo carga con node:vm. */
(function (raiz) {
  'use strict';

  // Los textos de las opciones son los mismos que los <label> de index.html (la prueba lo comprueba).
  var OPCIONES = {
    objetivo: {
      contacto: { texto: 'Que me encuentren y me escriban', servicio: 'web' },
      vender: { texto: 'Vender mis productos por internet', servicio: 'tienda' },
      herramienta: { texto: 'Una herramienta para mi equipo o mis clientes', servicio: 'producto' },
      nolose: { texto: 'Aún no lo tengo claro', servicio: 'otro' }
    },
    plazo: {
      urgente: { texto: 'En menos de un mes' },
      medio: { texto: 'En uno a tres meses' },
      abierto: { texto: 'No tengo fecha cerrada' }
    },
    // Rangos orientativos en pesos colombianos: ajústenlos a las tarifas del estudio (con el mismo texto en index.html).
    presupuesto: {
      bajo: { texto: 'Menos de 5 millones de pesos' },
      medio: { texto: 'Entre 5 y 20 millones de pesos' },
      alto: { texto: 'Más de 20 millones de pesos' },
      orientar: { texto: 'No lo sé, oriéntenme' }
    }
  };

  // Las claves coinciden con los valores de "tipo" del formulario y de server/contrato.js.
  var SERVICIOS = {
    web: {
      titulo: 'Sitio web',
      motivo: 'Para que te encuentren y te escriban, lo primero es una web de empresa clara, que se lea bien en el celular y con un formulario que te llegue.',
      noNecesitas: 'Ni una tienda online ni una app a medida. Si más adelante quieres vender por internet, la tienda se monta sobre esta misma web.'
    },
    tienda: {
      titulo: 'Tienda online',
      motivo: 'Para vender por internet necesitas catálogo, carrito y pago en tu propia web, y un panel para gestionar los pedidos.',
      noNecesitas: 'Una aplicación a medida. Catálogo, pagos y pedidos ya los resuelve la tienda; una app solo tiene sentido si tu forma de vender se sale de lo habitual.'
    },
    producto: {
      titulo: 'Producto digital',
      motivo: 'Una herramienta a medida, como un área de cliente o un panel interno, se diseña a partir de cómo trabaja ya tu equipo.',
      noNecesitas: 'Rehacer tu web a la vez. La herramienta puede ir primero; la web, después y solo si hace falta.'
    },
    otro: {
      titulo: 'Una primera conversación',
      motivo: 'Si aún no lo tienes claro, lo útil es hablar: nos cuentas tu negocio y te proponemos por dónde empezar.',
      noNecesitas: 'Decidir hoy entre web, tienda o app. Eso sale de la primera conversación, no de adivinarlo antes.'
    }
  };

  var NOTAS_PLAZO = {
    urgente: 'Con menos de un mes, te propondremos una primera versión con lo imprescindible y el resto en una segunda fase.',
    medio: 'Entre uno y tres meses hay margen para diseñarlo, programarlo y revisarlo contigo antes de publicar.',
    abierto: 'Sin fecha cerrada, ordenamos el trabajo por prioridades y empezamos por lo que antes te ayude.'
  };

  function notaPresupuesto(servicio, presupuesto) {
    if (presupuesto === 'orientar') return 'Te mandamos la cotización por escrito con las opciones, para que decidas con números delante.';
    if (presupuesto === 'bajo' && servicio === 'producto') return 'Una aplicación a medida con ese presupuesto suele quedarse corta: te diremos qué parte merece la pena hacer primero.';
    if (presupuesto === 'bajo') return 'Con ese presupuesto nos centramos en lo que más te ayude a vender o a que te contacten.';
    return null;
  }

  function tiene(grupo, clave) {
    return typeof clave === 'string' && Object.prototype.hasOwnProperty.call(OPCIONES[grupo], clave);
  }

  /** Texto con el que se rellena "Qué necesitas" en el formulario (el visitante puede editarlo). */
  function mensaje(r, titulo) {
    return [
      'Hola. He usado el selector de la web y me encaja: ' + titulo + '.',
      'Qué quiero conseguir: ' + OPCIONES.objetivo[r.objetivo].texto + '.',
      'Plazo: ' + OPCIONES.plazo[r.plazo].texto + '.',
      'Presupuesto aproximado: ' + OPCIONES.presupuesto[r.presupuesto].texto + '.',
      '',
      'Les cuento un poco más: '
    ].join('\n');
  }

  /**
   * @param {{ objetivo: string, plazo: string, presupuesto: string }} r
   * @returns {null | { tipo: string, titulo: string, motivos: string[], noNecesitas: string, mensaje: string }}
   */
  function recomendar(r) {
    if (!r || !tiene('objetivo', r.objetivo) || !tiene('plazo', r.plazo) || !tiene('presupuesto', r.presupuesto)) return null;
    var tipo = OPCIONES.objetivo[r.objetivo].servicio;
    var servicio = SERVICIOS[tipo];
    var motivos = [servicio.motivo, NOTAS_PLAZO[r.plazo]];
    var nota = notaPresupuesto(tipo, r.presupuesto);
    if (nota) motivos.push(nota);
    return { tipo: tipo, titulo: servicio.titulo, motivos: motivos, noNecesitas: servicio.noNecesitas, mensaje: mensaje(r, servicio.titulo) };
  }

  raiz.DistritoRecomendador = { OPCIONES: OPCIONES, SERVICIOS: SERVICIOS, recomendar: recomendar };
})(typeof window !== 'undefined' ? window : globalThis);

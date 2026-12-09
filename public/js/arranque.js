/* Se carga en <head>, antes de pintar.
   Activa las entradas animadas (.anima) solo si hay IntersectionObserver y el visitante no pidió
   movimiento reducido. Si interacciones.js no llega a arrancar (falla o no carga), a los 2,5 s se
   quita .anima y todo el contenido queda visible: la página nunca se queda en blanco. */
(function () {
  'use strict';
  var html = document.documentElement;
  var reducir = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducir || !('IntersectionObserver' in window)) return;
  html.classList.add('anima');
  window.setTimeout(function () {
    if (!html.classList.contains('listo')) html.classList.remove('anima');
  }, 2500);
})();

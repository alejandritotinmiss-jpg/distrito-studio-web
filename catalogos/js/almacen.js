/* Almacén local con IndexedDB: catálogos e imágenes se guardan en este navegador.
   Las imágenes se guardan tal cual llegan (sin recomprimir ni límite de tamaño propio);
   el único tope es el espacio que el navegador conceda al sitio.
   Si IndexedDB no está disponible (modo privado de algunos navegadores), trabaja en memoria. */
(function (raiz) {
  'use strict';

  const NOMBRE = 'distrito-catalogos';
  const VERSION = 1;
  let conexion = null;
  let enMemoria = false;
  const memoria = { catalogos: new Map(), imagenes: new Map() };

  function abrir() {
    if (conexion || enMemoria) return Promise.resolve(conexion);
    return new Promise((resolver) => {
      let peticion;
      try { peticion = indexedDB.open(NOMBRE, VERSION); } catch (e) { enMemoria = true; resolver(null); return; }
      peticion.onupgradeneeded = () => {
        const db = peticion.result;
        if (!db.objectStoreNames.contains('catalogos')) db.createObjectStore('catalogos', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('imagenes')) db.createObjectStore('imagenes', { keyPath: 'id' });
      };
      peticion.onsuccess = () => { conexion = peticion.result; resolver(conexion); };
      peticion.onerror = () => { enMemoria = true; resolver(null); };
      peticion.onblocked = () => { enMemoria = true; resolver(null); };
    });
  }

  async function operar(almacen, modo, accion) {
    const db = await abrir();
    if (!db) return accion(null, memoria[almacen]);
    return new Promise((resolver, rechazar) => {
      const tx = db.transaction(almacen, modo);
      const tienda = tx.objectStore(almacen);
      let resultado;
      const peticion = accion(tienda, null);
      if (peticion) peticion.onsuccess = () => { resultado = peticion.result; };
      tx.oncomplete = () => resolver(resultado);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error || new Error('Operación cancelada'));
    });
  }

  const api = {
    get enMemoria() { return enMemoria; },
    abrir,
    todosCatalogos: () => operar('catalogos', 'readonly', (t, m) => (t ? t.getAll() : [...m.values()])),
    guardarCatalogo: (catalogo) => operar('catalogos', 'readwrite', (t, m) => (t ? t.put(catalogo) : m.set(catalogo.id, structuredClone(catalogo)))),
    borrarCatalogo: (id) => operar('catalogos', 'readwrite', (t, m) => (t ? t.delete(id) : m.delete(id))),
    todasImagenes: () => operar('imagenes', 'readonly', (t, m) => (t ? t.getAll() : [...m.values()])),
    guardarImagen: (registro) => operar('imagenes', 'readwrite', (t, m) => (t ? t.put(registro) : m.set(registro.id, registro))),
    borrarImagen: (id) => operar('imagenes', 'readwrite', (t, m) => (t ? t.delete(id) : m.delete(id))),
    /** Pide al navegador que no borre los datos si le falta espacio. */
    async persistir() {
      try { if (navigator.storage && navigator.storage.persist) return await navigator.storage.persist(); } catch (e) { /* sin permiso: sigue igual */ }
      return false;
    },
    async espacio() {
      try { if (navigator.storage && navigator.storage.estimate) return await navigator.storage.estimate(); } catch (e) { /* no disponible */ }
      return null;
    },
  };
  raiz.CatalogoAlmacen = api;
})(window);

// Pruebas del asistente de catálogos (catalogos/js/asistente.js): que entienda las órdenes en español
// de Colombia, lea bien los precios y coloque las imágenes en la ficha que toca.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const contexto = { window: {} };
vm.runInNewContext(await readFile(path.join(RAIZ, 'catalogos/js/asistente.js'), 'utf8'), contexto);
const A = contexto.window.CatalogoAsistente;

const items = [
  { id: 'a', nombre: 'Tenis rojos' },
  { id: 'b', nombre: 'Botas de cuero' },
  { id: 'c', nombre: 'Sandalias' },
  { id: 'd', nombre: 'Tenis azules' },
];
const ctx = (extra = {}) => ({ hayCatalogo: true, items, campos: ['Tallas'], ...extra });
/** Primera acción del mensaje, como objeto plano (vm devuelve objetos de otro contexto) */
const una = (texto, extra) => JSON.parse(JSON.stringify(A.interpretar(texto, ctx(extra))[0]));
const todas = (texto, extra) => JSON.parse(JSON.stringify(A.interpretar(texto, ctx(extra))));

describe('precios', () => {
  test('formatos colombianos y abreviados', () => {
    assert.equal(A.leerPrecio('120.000'), 120000);
    assert.equal(A.leerPrecio('$ 1.250.000'), 1250000);
    assert.equal(A.leerPrecio('45,50'), 45.5);
    assert.equal(A.leerPrecio('80 mil'), 80000);
    assert.equal(A.leerPrecio('1.5 millones'), 1500000);
    assert.equal(A.leerPrecio('35k'), 35000);
  });
  test('saca el precio de la frase sin confundirlo con otros números', () => {
    assert.deepEqual({ ...A.extraerPrecio('Tenis rojos a 120.000') }, { precio: 120000, resto: 'Tenis rojos' });
    assert.equal(A.extraerPrecio('Camiseta en 3 colores a 50 mil').precio, 50000);
    assert.equal(A.extraerPrecio('Camiseta en 3 colores'), null);
    assert.equal(A.extraerPrecio('Torta de 3 leches'), null);
  });
});

describe('catálogos', () => {
  test('crear con tema y plantilla', () => {
    const a = una('Crea un catálogo de menú para mi restaurante', { hayCatalogo: false, items: [] });
    assert.equal(a.tipo, 'crear_catalogo');
    assert.equal(a.nombre, 'Menú para mi restaurante');
    assert.equal(a.plantilla.sustantivo, 'plato');
    assert.equal(una('hola, quiero un catálogo de zapatos').nombre, 'Zapatos');
    assert.equal(una('nuevo catálogo').nombre, 'Nuevo catálogo');
  });
  test('«agrega tenis al catálogo» no crea otro catálogo', () => {
    assert.equal(una('quiero agregar tenis al catálogo').tipo, 'agregar_item');
  });
  test('título, borrar y apariencia', () => {
    assert.deepEqual(una('cambia el título a Tienda Luna'), { tipo: 'titulo_catalogo', titulo: 'Tienda Luna' });
    assert.equal(una('borra este catálogo').tipo, 'borrar_catalogo');
    assert.deepEqual(una('ponlo en lista').cambios, { diseno: 'lista' });
    assert.deepEqual(una('quiero 4 columnas').cambios, { columnas: 4, diseno: 'cuadricula' });
    assert.deepEqual(una('cambia el color a verde').cambios, { acento: '#15803d' });
    assert.deepEqual(una('color #ff0').cambios, { acento: '#ffff00' });
    assert.deepEqual(una('fondo oscuro').cambios, { tema: 'oscuro' });
    assert.deepEqual(una('las imágenes verticales').cambios, { proporcion: '4/5' });
    assert.deepEqual(una('que las fotos se vean completas').cambios, { ajuste: 'contain' });
    assert.deepEqual(una('precios en dólares').cambios, { moneda: 'USD', mostrarPrecios: true });
    assert.deepEqual(una('oculta los precios').cambios, { mostrarPrecios: false });
  });
  test('ordenar y exportar', () => {
    assert.deepEqual(una('ordena por precio de mayor a menor'), { tipo: 'ordenar', por: 'precio', desc: true });
    assert.deepEqual(una('descárgalo en PDF'), { tipo: 'exportar', formato: 'pdf' });
    assert.deepEqual(una('quiero compartirlo, genera una página web'), { tipo: 'exportar', formato: 'html' });
    assert.deepEqual(una('haz una copia de seguridad y guárdala'), { tipo: 'exportar', formato: 'json' });
  });
});

describe('fichas', () => {
  test('agregar con precio, categoría y descripción', () => {
    const a = una('agrega Tenis blancos a 120.000 en la categoría calzado con descripción Suela de goma');
    assert.equal(a.tipo, 'agregar_item');
    assert.deepEqual(a.items[0], { nombre: 'Tenis blancos', precio: 120000, descripcion: 'Suela de goma', categoria: 'Calzado' });
    assert.equal(una('crea un producto llamado Gorra negra por $35.000').items[0].nombre, 'Gorra negra');
  });
  test('varias de una vez separadas por comas', () => {
    assert.deepEqual(una('agrega camisetas, gorras y medias').items.map((i) => i.nombre), ['Camisetas', 'Gorras', 'Medias']);
  });
  test('varias con su precio y categoría en una frase', () => {
    const a = una('agrega Tenis blancos a 120.000 en la categoría Deportivos, Botas de cuero a 250 mil');
    assert.deepEqual(a.items.map((i) => [i.nombre, i.precio, i.categoria]), [['Tenis blancos', 120000, 'Deportivos'], ['Botas de cuero', 250000, '']]);
  });
  test('lista pegada con viñetas', () => {
    const a = una('Agrega:\n- Pan de bono: 2.500\n- Almojábana $3.000\n- Buñuelo 2 mil');
    assert.deepEqual(a.items.map((i) => [i.nombre, i.precio]), [['Pan de bono', 2500], ['Almojábana', 3000], ['Buñuelo', 2000]]);
  });
  test('cambiar precio, nombre, descripción, categoría y campo', () => {
    assert.deepEqual(una('cambia el precio de las botas a 250 mil'), { tipo: 'precio_item', ref: { id: 'b' }, precio: 250000, nombre: 'las botas' });
    assert.equal(una('las sandalias cuestan 60.000').ref.id, 'c');
    assert.deepEqual(una('ponle precio 90000', { ultimoId: 'c' }).ref, { id: 'c' });
    assert.deepEqual(una('renombra sandalias a Sandalias playeras'), { tipo: 'renombrar_item', ref: { id: 'c' }, nombre: 'Sandalias playeras' });
    assert.equal(una('la descripción de los tenis rojos es Edición limitada').descripcion, 'Edición limitada');
    assert.deepEqual(una('pon las botas en la categoría Invierno'), { tipo: 'categoria_item', ref: { id: 'b' }, categoria: 'Invierno' });
    assert.deepEqual(una('las tallas de las botas son 38 a 42'), { tipo: 'campo_item', ref: { id: 'b' }, campo: 'Tallas', valor: '38 a 42' });
    assert.deepEqual(una('sube los precios 10%'), { tipo: 'ajustar_precios', porcentaje: 10 });
  });
  test('eliminar por nombre, número u ordinal; ambigüedad', () => {
    assert.deepEqual(una('elimina las sandalias').refs, [{ id: 'c' }]);
    assert.deepEqual(una('borra el 2').refs, [{ id: 'b' }]);
    assert.deepEqual(una('quita el último').refs, [{ id: 'd' }]);
    assert.deepEqual(una('elimina los tenis').refs, [{ ambiguos: ['a', 'd'] }]);
    assert.deepEqual(una('elimina la chaqueta').refs, [null]);
  });
  test('frase suelta: precio si existe, propuesta si no', () => {
    assert.deepEqual(una('Sandalias 75.000'), { tipo: 'precio_item', ref: { id: 'c' }, precio: 75000 });
    assert.equal(una('Chaqueta de jean').tipo, 'proponer_item');
  });
});

describe('imágenes', () => {
  const conFotos = (texto, extra) => una(texto, { adjuntos: 2, ...extra });
  test('sin texto o solo relleno: pregunta dónde colocarlas', () => {
    assert.equal(conFotos('').tipo, 'preguntar_imagenes');
    assert.equal(conFotos('mira estas fotos').tipo, 'preguntar_imagenes');
    assert.equal(conFotos('ponlas').tipo, 'preguntar_imagenes');
  });
  test('a una ficha concreta', () => {
    assert.deepEqual(conFotos('ponlas en las botas'), { tipo: 'asignar_imagenes', ref: { id: 'b' }, reemplazar: false, nombre: 'Botas' });
    assert.equal(conFotos('para el tercero').ref.id, 'c');
    assert.equal(conFotos('agrega esta foto a los tenis rojos').ref.id, 'a');
    assert.equal(conFotos('cambia la foto de la ficha 4').reemplazar, true);
    assert.equal(conFotos('ponle esta', { ultimoId: 'b' }).ref.id, 'b');
  });
  test('a una ficha que no existe: lo dice en vez de inventar', () => {
    const a = conFotos('ponla en la chaqueta');
    assert.equal(a.tipo, 'asignar_imagenes');
    assert.equal(a.ref, null);
    assert.equal(a.nombre, 'Chaqueta');
  });
  test('ficha nueva con las fotos', () => {
    const a = conFotos('agrega Tenis verdes a 99.000');
    assert.equal(a.tipo, 'agregar_item');
    assert.equal(a.conImagenes, true);
    assert.deepEqual([a.items[0].nombre, a.items[0].precio], ['Tenis verdes', 99000]);
    assert.equal(conFotos('Tenis rosados 80 mil').items[0].nombre, 'Tenis rosados', 'no confunde «Tenis rosados» con «Tenis rojos»');
  });
  test('portada, logo, repartir, una ficha por imagen y por nombre de archivo', () => {
    assert.equal(conFotos('úsala de portada').tipo, 'imagen_portada');
    assert.equal(conFotos('este es mi logo').tipo, 'imagen_logo');
    assert.equal(conFotos('repártelas en orden').tipo, 'distribuir_imagenes');
    assert.equal(conFotos('crea una ficha por cada foto').tipo, 'crear_desde_imagenes');
    assert.equal(conFotos('colócalas según el nombre').tipo, 'colocar_por_nombre');
  });
  test('varias órdenes: crear catálogo y luego usar las fotos', () => {
    const acciones = todas('crea un catálogo de plantas y luego crea fichas con estas fotos', { adjuntos: 3, hayCatalogo: false, items: [] });
    assert.deepEqual(acciones.map((a) => a.tipo), ['crear_catalogo', 'crear_desde_imagenes']);
  });
  test('nombres desde el archivo', () => {
    assert.equal(A.nombreDesdeArchivo('tenis-rojos_nike.JPG'), 'Tenis rojos nike');
    assert.equal(A.nombreDesdeArchivo('IMG_2034.jpeg'), '');
    assert.equal(A.nombreDesdeArchivo('WhatsApp Image 2026-03-01 at 10.22.11.jpeg'), '');
    assert.equal(A.nombreDesdeArchivo('https://ejemplo.com/fotos/Silla%20Eames.png?w=800'), 'Silla Eames');
  });
  test('enlaces escritos en el mensaje', () => {
    const r = A.extraerEnlaces('ponla en las botas https://ejemplo.com/b.jpg.');
    assert.deepEqual([...r.urls], ['https://ejemplo.com/b.jpg']);
    assert.equal(r.resto, 'ponla en las botas');
  });
});

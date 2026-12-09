// Pruebas de la validación (server/contrato.js): casos normales, vacíos, límites y formatos raros.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validarSolicitud, leerClave, limpiarTexto, LIMITES, MENSAJES } from '../server/contrato.js';

const valida = () => ({
  nombre: 'Ana Ejemplo',
  email: 'Ana@Empresa.example',
  empresa: '',
  tipo: 'web',
  mensaje: 'Necesitamos una web nueva para la empresa antes del verano.',
  privacidad: 'si',
});

describe('validarSolicitud', () => {
  test('acepta una solicitud correcta y normaliza el email a minúsculas', () => {
    const r = validarSolicitud(valida());
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.datos.email, 'ana@empresa.example');
    assert.equal(r.ok && r.datos.privacidad, true);
  });

  test('una entrada vacía devuelve un error por cada campo obligatorio y ninguno para empresa', () => {
    const r = validarSolicitud({});
    assert.equal(r.ok, false);
    assert.deepEqual(Object.keys(!r.ok ? r.campos : {}).sort(), ['email', 'mensaje', 'nombre', 'privacidad', 'tipo']);
  });

  test('los mensajes de error son los del contrato (los mismos que muestra el HTML)', () => {
    const r = validarSolicitud({ ...valida(), email: 'sin-arroba' });
    assert.equal(!r.ok && r.campos.email, MENSAJES.email);
  });

  test('solo espacios cuenta como vacío', () => {
    const r = validarSolicitud({ ...valida(), nombre: '     ' });
    assert.equal(!r.ok && r.campos.nombre, MENSAJES.nombre);
  });

  describe('límites de nombre', () => {
    for (const [largo, ok] of [[1, false], [2, true], [LIMITES.nombre.max, true], [LIMITES.nombre.max + 1, false]]) {
      test(`${largo} caracteres → ${ok ? 'válido' : 'inválido'}`, () => {
        assert.equal(validarSolicitud({ ...valida(), nombre: 'a'.repeat(largo) }).ok, ok);
      });
    }
  });

  describe('límites de mensaje', () => {
    for (const [largo, ok] of [[0, false], [19, false], [20, true], [2000, true], [2001, false]]) {
      test(`${largo} caracteres → ${ok ? 'válido' : 'inválido'}`, () => {
        assert.equal(validarSolicitud({ ...valida(), mensaje: 'x'.repeat(largo) }).ok, ok);
      });
    }
  });

  test('empresa: opcional, pero con máximo', () => {
    assert.equal(validarSolicitud({ ...valida(), empresa: 'e'.repeat(120) }).ok, true);
    const r = validarSolicitud({ ...valida(), empresa: 'e'.repeat(121) });
    assert.equal(!r.ok && r.campos.empresa, MENSAJES.empresa);
  });

  describe('formatos de email', () => {
    const casos = [
      ['nombre@empresa.es', true],
      ['a.b+c@sub.dominio.com', true],
      ['sin-arroba.es', false],
      ['nombre@sin-punto', false],
      ['nombre@dominio.e', false],
      ['dos@@arrobas.es', false],
      ['con espacio@empresa.es', false],
      ['', false],
      [`${'a'.repeat(250)}@b.es`, false], // 255 caracteres: pasa del máximo de 254
    ];
    for (const [email, ok] of casos) {
      test(`${JSON.stringify(email.length > 30 ? email.slice(0, 12) + '…' : email)} → ${ok ? 'válido' : 'inválido'}`, () => {
        assert.equal(validarSolicitud({ ...valida(), email }).ok, ok);
      });
    }
  });

  test('tipo de proyecto fuera de la lista (o heredado del prototipo) es inválido', () => {
    for (const tipo of ['', 'WEB', 'otro-tipo', 'constructor', '__proto__', 'toString']) {
      const r = validarSolicitud({ ...valida(), tipo });
      assert.equal(!r.ok && r.campos.tipo, MENSAJES.tipo, `tipo ${tipo}`);
    }
  });

  test('privacidad: solo vale la casilla marcada (value="si")', () => {
    for (const privacidad of [undefined, '', 'no', 'true', 'on', 1]) {
      assert.equal(validarSolicitud({ ...valida(), privacidad }).ok, false, `privacidad ${privacidad}`);
    }
  });

  test('tipos inesperados (números, arrays, objetos) no rompen la validación', () => {
    const r = validarSolicitud({ nombre: 42, email: ['a@b.es'], tipo: { web: 1 }, mensaje: null, privacidad: true });
    assert.equal(r.ok, false);
  });

  test('quita caracteres de control y conserva los saltos de línea del mensaje', () => {
    const r = validarSolicitud({ ...valida(), nombre: 'Ana\u0000 Ejemplo\u0007', mensaje: 'Primera línea del proyecto\r\nSegunda línea\u0000 con más detalle' });
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.datos.nombre, 'Ana  Ejemplo');
    assert.equal(r.ok && r.datos.mensaje, 'Primera línea del proyecto\nSegunda línea con más detalle');
  });

  test('el HTML del usuario se guarda como texto, sin ejecutarse ni alterarse', () => {
    const mensaje = '<script>alert(1)</script> quiero una tienda online';
    const r = validarSolicitud({ ...valida(), mensaje });
    assert.equal(r.ok && r.datos.mensaje, mensaje);
  });

  test('cuenta los emojis como un carácter (igual que el usuario los ve)', () => {
    assert.equal(validarSolicitud({ ...valida(), nombre: '😀😀' }).ok, true);
  });
});

describe('leerClave', () => {
  test('acepta un UUID y lo pasa a minúsculas', () => {
    assert.equal(leerClave('3F2A1B4C-1234-4ABC-8DEF-0123456789AB'), '3f2a1b4c-1234-4abc-8def-0123456789ab');
  });
  test('rechaza lo que no es un UUID', () => {
    for (const v of ['', 'abc', '../../etc/passwd', null, 123, '3f2a1b4c-1234-4abc-8def-0123456789abX']) assert.equal(leerClave(v), null);
  });
});

describe('limpiarTexto', () => {
  test('normaliza a NFC: una tilde escrita en dos códigos se guarda como un carácter', () => {
    assert.equal(limpiarTexto('José'), 'José');
  });
});

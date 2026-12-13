// Pruebas de herramientas/voz.mjs sin llamar a ElevenLabs: preparar el texto y armar los subtítulos.
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { textoParaVoz, palabrasDesdeAlineacion, agruparSubtitulos, tiempoSrt, aSrt } from '../herramientas/voz.mjs';

/** Alineación falsa: cada carácter dura 0,1 s, como la devuelve la API. */
function alinear(texto) {
  const characters = [...texto];
  return {
    characters,
    character_start_times_seconds: characters.map((_, i) => i / 10),
    character_end_times_seconds: characters.map((_, i) => (i + 1) / 10)
  };
}

describe('voz en off (herramientas/voz.mjs)', () => {
  test('el texto: sin líneas vacías y las MAYÚSCULAS en minúscula para que no las deletree', () => {
    assert.equal(textoParaVoz('  Comenta DEMO.\r\n\n¿Clientes? Cero.  \n'), 'Comenta demo.\n¿Clientes? Cero.');
    assert.equal(textoParaVoz('El MENÚ de hoy'), 'El menú de hoy');
    // Una sola mayúscula no se toca
    assert.equal(textoParaVoz('Somos Distrito Estudio'), 'Somos Distrito Estudio');
  });

  test('las palabras llevan sus tiempos y se marcan los cortes de frase y de línea', () => {
    const p = palabrasDesdeAlineacion(alinear('Hola, mesa\nuno dos'));
    assert.deepEqual(p.map((x) => x.texto), ['Hola,', 'mesa', 'uno', 'dos']);
    assert.deepEqual(p.map((x) => x.corte), [true, true, false, true]);
    assert.equal(p[0].inicio, 0);
    assert.equal(p[0].fin, 0.5);
  });

  test('los subtítulos se cierran en cada corte o a las 4 palabras', () => {
    const g = agruparSubtitulos(palabrasDesdeAlineacion(alinear('uno dos tres cuatro cinco seis.\nsiete')));
    assert.deepEqual(g.map((x) => x.texto), ['uno dos tres cuatro', 'cinco seis.', 'siete']);
    assert.ok(g.every((x) => x.fin > x.inicio));
  });

  test('formato SRT', () => {
    assert.equal(tiempoSrt(3.5), '00:00:03,500');
    assert.equal(tiempoSrt(3725.0429), '01:02:05,043');
    assert.equal(aSrt([{ texto: 'Hola', inicio: 0, fin: 1.2 }]), '1\n00:00:00,000 --> 00:00:01,200\nHola\n');
  });
});

test('los subtítulos recuperan las MAYÚSCULAS del guion aunque la voz las recibiera en minúscula', async () => {
  const { restaurarPalabras } = await import('../herramientas/voz.mjs');
  const guion = '¿Tienes restaurante? Comenta DEMO.';
  const p = restaurarPalabras(palabrasDesdeAlineacion(alinear(textoParaVoz(guion))), guion);
  assert.deepEqual(p.map((x) => x.texto), ['¿Tienes', 'restaurante?', 'Comenta', 'DEMO.']);
  // Si no coinciden las palabras, no se toca nada
  assert.equal(restaurarPalabras(p, 'otra cosa')[0].texto, '¿Tienes');
});

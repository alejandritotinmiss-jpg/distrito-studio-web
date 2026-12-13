#!/usr/bin/env node
/* Voz en off para los reels de @distrito_estudio con la API de ElevenLabs.
   Sin dependencias: usa fetch de Node 22+. La CLI oficial de ElevenLabs no corre en
   este equipo (Windows bloquea su ejecutable sin firma), por eso se llama a la API directo.

   La clave se lee de la variable ELEVENLABS_API_KEY. Guárdala tú, nunca en el código:
     setx ELEVENLABS_API_KEY "TU_CLAVE"      (luego cierra y abre la terminal o la app)

   Uso:
     node herramientas/voz.mjs voces [--buscar texto]          tus voces (las que puedes usar ya)
     node herramientas/voz.mjs biblioteca [--buscar texto]     voces públicas en español
     node herramientas/voz.mjs generar guion.txt --voz ID [--salida carpeta] [--modelo ID]
                                     [--estabilidad 0.5] [--similitud 0.75] [--estilo 0] [--velocidad 1]
     node herramientas/voz.mjs subtitulos guion.txt [--salida carpeta]   rehace el .srt sin gastar saldo

   "generar" deja, junto al guion (o en --salida):
     <guion>.mp3   la voz en off
     <guion>.srt   subtítulos de 2 a 4 palabras, sincronizados con el audio
     <guion>.json  tiempos de cada carácter, por si el editor los necesita */

import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const API = 'https://api.elevenlabs.io';
const MODELO_POR_DEFECTO = 'eleven_multilingual_v2';
const MAX_PALABRAS_SUBTITULO = 4;

/* ---------- Funciones puras (tienen pruebas en test/voz.test.js) ---------- */

/** Prepara el guion para la voz: una frase por línea, sin líneas vacías, y las
 *  palabras en MAYÚSCULAS pasan a minúsculas para que no las deletree (DEMO -> demo). */
export function textoParaVoz(guion) {
  return guion
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    // \b no entiende tildes (MENÚ), por eso se usan lookarounds con \p{L}
    .map((l) => l.replace(/(?<![\p{L}\p{N}])\p{Lu}{2,}(?![\p{L}\p{N}])/gu, (p) => p.toLowerCase()))
    .join('\n');
}

/** Junta los caracteres con sus tiempos en palabras: [{ texto, inicio, fin, corte }].
 *  "corte" marca fin de frase o de línea, donde conviene cerrar un subtítulo. */
export function palabrasDesdeAlineacion(alineacion) {
  const { characters: c, character_start_times_seconds: ini, character_end_times_seconds: fin } = alineacion;
  const palabras = [];
  let actual = null;
  for (let i = 0; i < c.length; i++) {
    if (/\s/.test(c[i])) {
      if (actual) {
        if (c[i] === '\n') actual.corte = true;
        palabras.push(actual);
        actual = null;
      }
      continue;
    }
    if (!actual) actual = { texto: '', inicio: ini[i], fin: fin[i], corte: false };
    actual.texto += c[i];
    actual.fin = fin[i];
  }
  if (actual) palabras.push(actual);
  for (const p of palabras) if (/[.!?¿¡:;,]$/.test(p.texto)) p.corte = true;
  if (palabras.length) palabras[palabras.length - 1].corte = true;
  return palabras;
}

/** La voz recibe las MAYÚSCULAS en minúscula; los subtítulos deben decir lo que dice el guion.
 *  Como solo cambia la caja, las palabras coinciden una a una: se devuelve la forma original. */
export function restaurarPalabras(palabras, guion) {
  const originales = guion.split(/\s+/).filter(Boolean);
  if (originales.length !== palabras.length) return palabras;
  return palabras.map((p, i) => (originales[i].toLowerCase() === p.texto.toLowerCase() ? { ...p, texto: originales[i] } : p));
}

/** Agrupa palabras en subtítulos cortos: se cierran en un corte o al llegar al máximo. */
export function agruparSubtitulos(palabras, max = MAX_PALABRAS_SUBTITULO) {
  const grupos = [];
  let grupo = [];
  for (const p of palabras) {
    grupo.push(p);
    if (p.corte || grupo.length >= max) {
      grupos.push({ texto: grupo.map((g) => g.texto).join(' '), inicio: grupo[0].inicio, fin: grupo[grupo.length - 1].fin });
      grupo = [];
    }
  }
  if (grupo.length) grupos.push({ texto: grupo.map((g) => g.texto).join(' '), inicio: grupo[0].inicio, fin: grupo[grupo.length - 1].fin });
  return grupos;
}

/** 3.5 -> "00:00:03,500" */
export function tiempoSrt(segundos) {
  const ms = Math.max(0, Math.round(segundos * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const dos = (n) => String(n).padStart(2, '0');
  return `${dos(h)}:${dos(m)}:${dos(s)},${String(r).padStart(3, '0')}`;
}

export function aSrt(grupos) {
  return grupos.map((g, i) => `${i + 1}\n${tiempoSrt(g.inicio)} --> ${tiempoSrt(g.fin)}\n${g.texto}\n`).join('\n');
}

/* ---------- API ---------- */

function clave() {
  let k = process.env.ELEVENLABS_API_KEY;
  // En Windows, "setx" guarda la variable pero los programas ya abiertos no la ven: se lee del registro
  if (!k && process.platform === 'win32') {
    try {
      const salida = execFileSync('reg', ['query', 'HKCU\\Environment', '/v', 'ELEVENLABS_API_KEY'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
      k = salida.match(/ELEVENLABS_API_KEY\s+REG_\w+\s+(\S+)/)?.[1];
    } catch { /* no está */ }
  }
  if (!k) {
    console.error('Falta la clave de ElevenLabs. Guárdala con:\n  setx ELEVENLABS_API_KEY "TU_CLAVE"\ny vuelve a abrir la terminal.');
    process.exit(2);
  }
  return k;
}

async function pedir(ruta, opciones = {}) {
  const res = await fetch(API + ruta, {
    ...opciones,
    headers: { 'xi-api-key': clave(), 'Content-Type': 'application/json', ...opciones.headers }
  });
  if (!res.ok) {
    let detalle = await res.text();
    try { detalle = JSON.stringify(JSON.parse(detalle).detail ?? detalle); } catch { /* texto plano */ }
    const pista = res.status === 401
      ? (detalle.includes('missing_permissions')
        ? ' (a la clave le falta un permiso: en elevenlabs.io, edita la clave y activa Voces: lectura y Texto a voz: acceso)'
        : ' (la clave no es válida)')
      : '';
    throw new Error(`ElevenLabs respondió ${res.status}${pista}: ${detalle.slice(0, 400)}`);
  }
  return res.json();
}

/* ---------- Comandos ---------- */

async function voces(args) {
  const q = new URLSearchParams({ page_size: '100' });
  if (args.buscar) q.set('search', args.buscar);
  const { voices } = await pedir(`/v2/voices?${q}`);
  if (!voices.length) return console.log('No hay voces en tu cuenta con esa búsqueda. Prueba "biblioteca".');
  for (const v of voices) {
    const l = v.labels ?? {};
    console.log(`${v.voice_id}  ${v.name}  ·  ${[l.gender, l.age, l.accent, l.language].filter(Boolean).join(', ')}`);
  }
}

async function biblioteca(args) {
  const q = new URLSearchParams({ page_size: '30', language: 'es' });
  if (args.buscar) q.set('search', args.buscar);
  const { voices } = await pedir(`/v1/shared-voices?${q}`);
  if (!voices.length) return console.log('Sin resultados.');
  for (const v of voices) {
    console.log(`${v.voice_id}  ${v.name}  ·  ${[v.gender, v.age, v.accent, v.use_case].filter(Boolean).join(', ')}`);
    if (v.preview_url) console.log(`    muestra: ${v.preview_url}`);
  }
  console.log('\nPara usar una voz de la biblioteca, agrégala primero a "Mis voces" en elevenlabs.io.');
}

async function generar(args) {
  const archivo = args._[0];
  if (!archivo || !args.voz) {
    console.error('Uso: node herramientas/voz.mjs generar guion.txt --voz ID_DE_LA_VOZ');
    process.exit(1);
  }
  const guion = await readFile(archivo, 'utf8');
  const texto = textoParaVoz(guion);
  if (!texto) throw new Error(`${archivo} está vacío.`);

  const cuerpo = {
    text: texto,
    model_id: args.modelo || MODELO_POR_DEFECTO,
    voice_settings: {
      stability: Number(args.estabilidad ?? 0.5),
      similarity_boost: Number(args.similitud ?? 0.75),
      style: Number(args.estilo ?? 0),
      use_speaker_boost: true,
      ...(args.velocidad ? { speed: Number(args.velocidad) } : {})
    }
  };
  console.log(`Generando ${texto.split(/\s+/).length} palabras con la voz ${args.voz}…`);
  const r = await pedir(`/v1/text-to-speech/${encodeURIComponent(args.voz)}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    body: JSON.stringify(cuerpo)
  });

  const carpeta = args.salida || path.dirname(archivo);
  await mkdir(carpeta, { recursive: true });
  const base = path.join(carpeta, path.basename(archivo, path.extname(archivo)));
  // "alignment" sigue el texto tal como se envió, así los subtítulos dicen lo mismo que el guion
  const alineacion = r.alignment ?? r.normalized_alignment;
  if (!alineacion) throw new Error('ElevenLabs no devolvió los tiempos de las palabras.');
  const grupos = agruparSubtitulos(restaurarPalabras(palabrasDesdeAlineacion(alineacion), guion));

  await writeFile(base + '.mp3', Buffer.from(r.audio_base64, 'base64'));
  await writeFile(base + '.srt', aSrt(grupos));
  await writeFile(base + '.json', JSON.stringify({ voz: args.voz, modelo: cuerpo.model_id, alineacion }, null, 2));

  const duracion = grupos.length ? grupos[grupos.length - 1].fin : 0;
  console.log(`Listo: ${duracion.toFixed(1).replace('.', ',')} s de audio, ${grupos.length} subtítulos.`);
  console.log(`  ${base}.mp3\n  ${base}.srt\n  ${base}.json`);
}

/** Rehace el .srt desde el .json de tiempos, sin llamar a ElevenLabs (no gasta saldo). */
async function subtitulos(args) {
  const archivo = args._[0];
  if (!archivo) {
    console.error('Uso: node herramientas/voz.mjs subtitulos guion.txt [--salida carpeta]');
    process.exit(1);
  }
  const carpeta = args.salida || path.dirname(archivo);
  const base = path.join(carpeta, path.basename(archivo, path.extname(archivo)));
  const { alineacion } = JSON.parse(await readFile(base + '.json', 'utf8'));
  const grupos = agruparSubtitulos(restaurarPalabras(palabrasDesdeAlineacion(alineacion), await readFile(archivo, 'utf8')));
  await writeFile(base + '.srt', aSrt(grupos));
  console.log(`Listo: ${grupos.length} subtítulos en ${base}.srt`);
}

/* ---------- Arranque ---------- */

function leerArgs(lista) {
  const args = { _: [] };
  for (let i = 0; i < lista.length; i++) {
    const a = lista[i];
    if (a.startsWith('--')) {
      const siguiente = lista[i + 1];
      args[a.slice(2)] = siguiente && !siguiente.startsWith('--') ? (i++, siguiente) : true;
    } else {
      args._.push(a);
    }
  }
  return args;
}

const esPrincipal = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esPrincipal) {
  const [comando, ...resto] = process.argv.slice(2);
  const comandos = { voces, biblioteca, generar, subtitulos };
  if (!comandos[comando]) {
    console.log('Uso:\n  node herramientas/voz.mjs voces [--buscar texto]\n  node herramientas/voz.mjs biblioteca [--buscar texto]\n  node herramientas/voz.mjs generar guion.txt --voz ID [--salida carpeta] [--velocidad 1.1]\n  node herramientas/voz.mjs subtitulos guion.txt [--salida carpeta]');
    process.exit(comando ? 1 : 0);
  }
  comandos[comando](leerArgs(resto)).catch((e) => {
    console.error(e.message);
    // exitCode y no exit(): en Windows, salir de golpe con fetch abierto hace fallar a Node (UV_HANDLE_CLOSING)
    process.exitCode = 1;
  });
}

/* Lienzo: dibuja un catálogo como HTML. Lo usa la app (modo editable) y la página que se exporta
   para compartir (modo estático, con sus estilos incrustados), así ambos se ven igual. */
(function (raiz) {
  'use strict';

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

  /** Color de texto legible sobre el color de acento (contraste WCAG). */
  function sobreAcento(hex) {
    const h = String(hex || '#8039fb').replace('#', '');
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return (l + 0.05) / 0.05 > 1.05 / (l + 0.05) ? '#111111' : '#ffffff';
  }

  function formatoPrecio(valor, moneda) {
    if (valor == null || valor === '' || !Number.isFinite(Number(valor))) return '';
    const sinDecimales = moneda === 'COP' || Number.isInteger(Number(valor));
    try {
      return new Intl.NumberFormat('es-CO', { style: 'currency', currency: moneda || 'COP', minimumFractionDigits: sinDecimales ? 0 : 2, maximumFractionDigits: sinDecimales ? 0 : 2 }).format(valor);
    } catch (e) {
      return String(valor);
    }
  }

  const plural = (s) => (/[aeiouáéó]$/i.test(s) ? s + 's' : s + 'es');

  /** Agrupa por categoría conservando el orden; si hay categorías, las fichas sin ella van al final en «Otros». */
  function agrupar(items) {
    const grupos = new Map();
    for (const it of items) {
      const clave = (it.categoria || '').trim();
      if (!grupos.has(clave)) grupos.set(clave, []);
      grupos.get(clave).push(it);
    }
    const sin = grupos.get('') || [];
    grupos.delete('');
    const lista = [...grupos.entries()].map(([nombre, its]) => ({ nombre, items: its }));
    if (sin.length) lista.push({ nombre: lista.length ? 'Otros' : '', items: sin });
    return lista;
  }

  const coincide = (it, filtro) => {
    if (!filtro) return true;
    const n = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const texto = n([it.nombre, it.descripcion, it.categoria, ...Object.values(it.extras || {})].join(' '));
    return n(filtro).split(/\s+/).filter(Boolean).every((p) => texto.includes(p));
  };

  function imagen(ref, urlDe, estilo, alt, clase) {
    const src = urlDe(ref);
    if (!src) return '';
    const ajuste = ref.ajuste || estilo.ajuste || 'cover';
    const foco = ref.foco || [50, 50];
    return `<img class="${clase || ''}" src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" data-img="${esc(ref.id)}" style="object-fit:${ajuste};object-position:${foco[0]}% ${foco[1]}%">`;
  }

  /**
   * @param {object} cat catálogo
   * @param {{ urlDe: (ref) => string, editable?: boolean, filtro?: string, vacio?: string }} op
   */
  function html(cat, op) {
    const e = cat.estilo || {};
    const editable = !!op.editable;
    const sust = cat.sustantivo || 'producto';
    const visibles = (cat.items || []).filter((it) => coincide(it, op.filtro));
    const acento = e.acento || '#8039fb';
    const vars = `--acento:${acento};--sobre-acento:${sobreAcento(acento)};--columnas:${e.columnas || 3};--proporcion:${e.proporcion && e.proporcion !== 'auto' ? e.proporcion : 'auto'}`;
    const clases = ['lz', `lz--${e.diseno || 'cuadricula'}`, `lz--${e.tema || 'claro'}`, e.proporcion === 'auto' ? 'lz--libre' : '', editable ? 'lz--editable' : ''].filter(Boolean).join(' ');
    const portada = cat.portada ? op.urlDe(cat.portada) : '';
    const logo = cat.logo ? imagen(cat.logo, op.urlDe, { ajuste: 'contain' }, 'Logo', 'lz-logo') : '';
    const total = (cat.items || []).length;

    let out = `<div class="${clases}" style="${vars}">`;
    out += `<header class="lz-cabecera${portada ? ' lz-cabecera--portada' : ''}">`;
    if (portada) out += `<div class="lz-portada">${imagen(cat.portada, op.urlDe, { ajuste: 'cover' }, '', 'lz-portada-img')}</div>`;
    out += `<div class="lz-cabecera-texto">${logo}`;
    out += `<h1 class="lz-titulo"${editable ? ' contenteditable="plaintext-only" spellcheck="true" data-campo="nombre" aria-label="Título del catálogo"' : ''}>${esc(cat.nombre || 'Catálogo')}</h1>`;
    if (cat.descripcion || editable) out += `<p class="lz-descripcion"${editable ? ' contenteditable="plaintext-only" spellcheck="true" data-campo="descripcion" data-vacio="Añade una descripción (opcional)" aria-label="Descripción del catálogo"' : ''}>${esc(cat.descripcion || '')}</p>`;
    out += `<p class="lz-conteo">${total} ${total === 1 ? esc(sust) : esc(plural(sust))}</p>`;
    out += `</div>`;
    if (editable) {
      out += `<div class="lz-cabecera-acciones">` +
        `<button type="button" class="lz-boton-suave" data-accion="portada">${portada ? 'Cambiar portada' : 'Poner portada'}</button>` +
        (portada ? `<button type="button" class="lz-boton-suave" data-accion="quitar-portada">Quitar portada</button>` : '') +
        `<button type="button" class="lz-boton-suave" data-accion="logo">${logo ? 'Cambiar logo' : 'Poner logo'}</button>` +
        (logo ? `<button type="button" class="lz-boton-suave" data-accion="quitar-logo">Quitar logo</button>` : '') +
        `</div>`;
    }
    out += `</header>`;

    if (!visibles.length) {
      out += `<div class="lz-vacio">${esc(op.filtro ? `Ninguna ficha coincide con «${op.filtro}».` : (op.vacio || 'Este catálogo aún no tiene fichas.'))}</div>`;
    }
    for (const grupo of agrupar(visibles)) {
      out += `<section class="lz-grupo">`;
      if (grupo.nombre) out += `<h2 class="lz-categoria">${esc(grupo.nombre)}</h2>`;
      out += `<div class="lz-rejilla">`;
      grupo.items.forEach((it, i) => {
        const imgs = it.imagenes || [];
        const destacada = e.diseno === 'revista' && i % 7 === 0 && grupo.items.length > 2;
        const precio = e.mostrarPrecios !== false ? formatoPrecio(it.precio, e.moneda) : '';
        const extras = (cat.campos || []).filter((c) => it.extras && String(it.extras[c] || '').trim());
        out += `<article class="lz-ficha${destacada ? ' lz-ficha--destacada' : ''}" data-id="${esc(it.id)}"${editable ? ' draggable="true" tabindex="0" role="button" aria-label="Editar ' + esc(it.nombre || 'ficha') + '"' : ''}>`;
        out += `<div class="lz-media">`;
        if (imgs.length) {
          out += imagen(imgs[0], op.urlDe, e, it.nombre, 'lz-foto');
          if (!editable) imgs.slice(1).forEach((r) => { out += imagen(r, op.urlDe, e, it.nombre, 'lz-foto lz-foto-extra'); });
          if (imgs.length > 1) out += `<span class="lz-mas">+${imgs.length - 1}</span>`;
        } else if (editable) {
          out += `<div class="lz-sin-imagen"><span>Suelta, pega o elige una imagen</span></div>`;
        } else {
          out += `<div class="lz-sin-imagen lz-sin-imagen--inicial" aria-hidden="true">${esc((it.nombre || '·').trim().charAt(0).toUpperCase())}</div>`;
        }
        out += `</div><div class="lz-cuerpo">`;
        out += `<h3 class="lz-nombre">${esc(it.nombre || 'Sin nombre')}</h3>`;
        if (precio) out += `<p class="lz-precio">${esc(precio)}</p>`;
        if (it.descripcion) out += `<p class="lz-desc">${esc(it.descripcion)}</p>`;
        if (extras.length) out += `<dl class="lz-extras">${extras.map((c) => `<div><dt>${esc(c)}</dt><dd>${esc(it.extras[c])}</dd></div>`).join('')}</dl>`;
        out += `</div></article>`;
      });
      out += `</div></section>`;
    }
    if (editable && !op.filtro) {
      out += `<button type="button" class="lz-agregar" data-accion="agregar"><span aria-hidden="true">+</span> Agregar ${esc(sust)}<small>o suelta aquí imágenes para crear fichas</small></button>`;
    }
    out += `</div>`;
    return out;
  }

  /* Estilos del lienzo: los usa la app y se incrustan en la página exportada. */
  const css = `
.lz{--fondo:#ffffff;--texto:#17151c;--suave:#5c5866;--borde:#e6e3eb;--tarjeta:#ffffff;--hueco:#f3f1f6;--gap:clamp(.75rem,2vw,1.25rem);
  background:var(--fondo);color:var(--texto);font-family:var(--letra-lienzo,"Geist","Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif);
  padding:clamp(1rem,3vw,2.5rem);border-radius:14px;line-height:1.5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.lz--oscuro{--fondo:#0f0e12;--texto:#f4f2f8;--suave:#aaa6b3;--borde:rgba(255,255,255,.13);--tarjeta:#18171d;--hueco:#202027}
.lz *,.lz *::before,.lz *::after{box-sizing:border-box}
.lz h1,.lz h2,.lz h3,.lz p,.lz dl,.lz dd{margin:0}
.lz-cabecera{position:relative;display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:1rem;
  padding:clamp(1.25rem,4vw,2.75rem);margin-bottom:clamp(1.25rem,3vw,2rem);border-radius:12px;background:var(--acento);color:var(--sobre-acento);overflow:hidden;isolation:isolate}
.lz-cabecera--portada{min-height:clamp(220px,34vw,380px);color:#fff}
.lz-portada{position:absolute;inset:0;z-index:-1}
.lz-portada::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.05) 0%,rgba(0,0,0,.25) 45%,rgba(0,0,0,.72) 100%)}
.lz-portada-img{width:100%;height:100%;display:block}
.lz-cabecera-texto{display:grid;gap:.35rem;max-width:62ch}
.lz-logo{display:block;max-height:64px;max-width:200px;width:auto;height:auto;margin-bottom:.5rem}
.lz-titulo{font-size:clamp(1.9rem,1.2rem + 3vw,3.4rem);line-height:1.02;font-weight:700;letter-spacing:-.035em;word-break:break-word}
.lz-descripcion{font-size:clamp(1rem,.95rem + .3vw,1.15rem);opacity:.92}
.lz-conteo{font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;opacity:.8;font-weight:600;margin-top:.35rem}
.lz-cabecera-acciones{display:flex;flex-wrap:wrap;gap:.4rem}
.lz-grupo+.lz-grupo{margin-top:clamp(1.75rem,4vw,2.75rem)}
.lz-categoria{font-size:clamp(1.2rem,1rem + .8vw,1.6rem);font-weight:700;letter-spacing:-.02em;margin-bottom:1rem;padding-bottom:.5rem;border-bottom:3px solid var(--acento);display:inline-block}
.lz-rejilla{display:grid;gap:var(--gap);grid-template-columns:repeat(auto-fill,minmax(max(150px,calc((100% - (var(--columnas) - 1) * var(--gap)) / var(--columnas))),1fr))}
.lz-ficha{display:flex;flex-direction:column;background:var(--tarjeta);border:1px solid var(--borde);border-radius:12px;overflow:hidden;break-inside:avoid;page-break-inside:avoid;position:relative}
.lz-media{position:relative;aspect-ratio:var(--proporcion);background:var(--hueco);overflow:hidden}
.lz--libre .lz-media{aspect-ratio:auto;min-height:120px}
.lz-foto{display:block;width:100%;height:100%}
.lz--libre .lz-foto{height:auto}
.lz-foto-extra{display:none}
.lz-mas{position:absolute;right:.5rem;bottom:.5rem;background:rgba(0,0,0,.66);color:#fff;font-size:.75rem;font-weight:600;padding:.15rem .5rem;border-radius:99px}
.lz-sin-imagen{position:absolute;inset:0;display:grid;place-items:center;padding:1rem;text-align:center;color:var(--suave);font-size:.85rem}
.lz-sin-imagen--inicial{font-size:clamp(2rem,5vw,3.5rem);font-weight:700;color:var(--acento);opacity:.55}
.lz--libre .lz-sin-imagen{position:relative;min-height:160px}
.lz-cuerpo{display:grid;gap:.3rem;padding:.9rem 1rem 1.1rem}
.lz-nombre{font-size:1.05rem;font-weight:650;letter-spacing:-.01em;line-height:1.25}
.lz-precio{font-weight:700;font-size:1.05rem;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center;gap:.45rem}
.lz-precio::before{content:"";width:.55rem;height:.55rem;border-radius:2px;background:var(--acento);flex:none}
.lz-desc{color:var(--suave);font-size:.9rem;white-space:pre-line}
.lz-extras{display:flex;flex-wrap:wrap;gap:.35rem;margin-top:.2rem}
.lz-extras div{display:inline-flex;gap:.3rem;font-size:.78rem;border:1px solid var(--borde);border-radius:99px;padding:.12rem .55rem}
.lz-extras dt{color:var(--suave)}
.lz-extras dd{font-weight:600}
.lz-vacio{padding:2.5rem 1rem;text-align:center;color:var(--suave);border:2px dashed var(--borde);border-radius:12px}
.lz--lista .lz-rejilla{grid-template-columns:1fr}
.lz--lista .lz-ficha{flex-direction:row;align-items:stretch}
.lz--lista .lz-media{width:clamp(96px,24%,200px);flex:none}
.lz--lista.lz--libre .lz-media{align-self:center}
.lz--lista .lz-cuerpo{align-content:center;grid-template-columns:1fr auto;column-gap:1rem}
.lz--lista .lz-precio{grid-column:2;grid-row:1}
.lz--lista .lz-desc,.lz--lista .lz-extras{grid-column:1/-1}
.lz--revista .lz-nombre{font-family:Georgia,"Times New Roman",serif;font-weight:600;font-size:1.2rem}
.lz--revista .lz-titulo{font-family:Georgia,"Times New Roman",serif;font-weight:600;letter-spacing:-.02em}
.lz--revista .lz-ficha{border:0;border-radius:4px;background:transparent}
.lz--revista .lz-media{border-radius:4px}
.lz--revista .lz-cuerpo{padding:.75rem .1rem 0}
@media (min-width:700px){.lz--revista .lz-ficha--destacada{grid-column:span 2;grid-row:span 2}
  .lz--revista .lz-ficha--destacada .lz-media{flex:1}
  .lz--revista .lz-ficha--destacada .lz-nombre{font-size:1.6rem}}
.lz-agregar{display:none}
@media print{.lz{border-radius:0;padding:0}.lz-cabecera-acciones,.lz-agregar,.lz-mas{display:none!important}.lz-ficha{box-shadow:none}}
`;

  raiz.CatalogoLienzo = { html, css, esc, formatoPrecio, sobreAcento, plural };
})(window);

# Distrito Studio · web

Landing page de Distrito Studio (estudio de diseño y desarrollo web) con formulario para **pedir cotización**. Pensada para clientes en **Colombia** (español de Colombia, precios en pesos, normativa colombiana). Una sola página con Inicio, Servicios, Proceso, «¿Qué necesitas?», Preguntas frecuentes y Contacto, más tratamiento de datos, aviso legal y 404. Funciona con Node.js y **sin dependencias**: no hay que instalar paquetes ni carga nada de terceros.

- **Ver la landing:** https://alejandritotinmiss-jpg.github.io/distrito-studio-web/ (vista previa en GitHub Pages; el formulario no envía solicitudes ahí, solo con el servidor)
- Decisiones y sus motivos: [docs/DECISIONES.md](docs/DECISIONES.md)
- Contrato de la API: [docs/openapi.yaml](docs/openapi.yaml)

---

## 1. Puesta en marcha

Requisitos: **Node.js 22 o superior** (probado con Node 24.19).

```powershell
npm start
```

Abre http://127.0.0.1:3000. Para parar el servidor, pulsa `Ctrl+C`. En Windows también puedes hacer doble clic en `iniciar-web.cmd` (o en el acceso directo «Distrito Studio (web)» del escritorio): arranca el servidor en http://127.0.0.1:3100 y abre la web en el navegador. Usa el puerto 3100 para no chocar con otro servidor en el 3000. Para pararlo, cierra su ventana.

```powershell
npm test
```

Ejecuta las pruebas automáticas (contrato, servidor de punta a punta, aviso al estudio y la página).

---

## 2. Rellenar los datos del estudio

Nada de esta web está inventado. Lo que depende de datos reales está preparado para rellenarse en un solo sitio y **no aparece** mientras esté vacío.

### Contacto y redes: `public/index.html`, etiqueta `<body>`

```html
<body data-email="" data-whatsapp="" data-ciudad="" data-instagram="" data-linkedin="" data-nit="">
```

| Atributo | Ejemplo de formato | Qué aparece al rellenarlo |
|---|---|---|
| `data-email` | `hola@tudominio.co` | Email en Contacto y en el pie, y la opción «Abrir el mensaje en tu correo» |
| `data-whatsapp` | `573001234567` (solo cifras, con el prefijo 57) | Botón flotante, dato en Contacto y en el pie, y «Enviarlo por WhatsApp» en el selector |
| `data-ciudad` | `Bogotá` | Ciudad en Contacto, en el pie y en la línea sobre el titular |
| `data-instagram`, `data-linkedin` | `https://…` (dirección completa) | Enlace en el pie |
| `data-nit` | `900123456-7` | «NIT …» junto al © del pie |

### Aviso legal: `public/aviso-legal.html`
Cambia cada «Pendiente» (en rojo) por el dato real: nombre o razón social, NIT o cédula, domicilio, teléfono y email. **El Estatuto del Consumidor (Ley 1480 de 2011) exige identificar al proveedor antes de publicar.** Usa ese mismo email para las consultas y reclamos de datos personales (Ley 1581 de 2012), que la política de `privacidad.html` remite al aviso legal.

### Proyectos reales: sección «Trabajo»
Ya está en `index.html` (después de «Servicios»), vacía y oculta. Copia el modelo `<article class="caso">` del comentario que tiene encima dentro de `<div class="trabajo__lista">`, uno por proyecto publicado y con permiso del cliente, con la captura en `public/img/trabajo/` (1440×900). En cuanto hay un caso, la sección y su enlace en el menú y en el pie aparecen solos. Es lo que más confianza da a un cliente nuevo.

### Equipo: sección «Estudio»
Igual que «Trabajo»: copia el modelo `<article class="persona">` dentro de `<div class="estudio__lista">`, con un retrato vertical en `public/img/equipo/` (600×750). Aparece sola, con su enlace, en cuanto hay una persona.

### Precio orientativo de cada servicio
Cada servicio tiene `<p class="servicio__precio" data-desde="">`. Escribe el precio mínimo en pesos, solo cifras (`data-desde="3500000"`), y se muestra «Desde $3.500.000 COP · cotización cerrada por escrito». Vacío, se queda «Cotización cerrada tras la primera conversación».

### Rangos de presupuesto del selector
Las opciones «Menos de 5 millones de pesos», etc. están en `index.html` y en `public/js/recomendador.js` con el mismo texto (una prueba comprueba que coinciden). Ajústalos a sus tarifas.

---

## 3. Aviso por email cuando llega una solicitud

Cada solicitud se guarda en `data/solicitudes.jsonl`. Para que además les llegue un aviso, configura uno o los dos canales con variables de entorno (detalles en `server/aviso.js`):

| Variable | Para qué |
|---|---|
| `RESEND_API_KEY` | Clave de [Resend](https://resend.com) para enviar el aviso por email |
| `AVISO_EMAIL_PARA` | Buzón del estudio (varios, separados por comas) |
| `AVISO_EMAIL_DE` | Remitente verificado en Resend, p. ej. `Web Distrito <web@tudominio.es>` |
| `AVISO_WEBHOOK_URL` | Dirección `https://` de un webhook (Slack, Discord, Make, Zapier, n8n) |

```powershell
$env:RESEND_API_KEY = "re_..."; $env:AVISO_EMAIL_PARA = "hola@tudominio.es"; $env:AVISO_EMAIL_DE = "Web Distrito <web@tudominio.es>"; npm start
```

El email del aviso lleva «Responder a» con el email del cliente: contestas directamente. Si el aviso falla, la solicitud sigue guardada y el fallo queda en el registro (sin datos personales). Al arrancar, el servidor dice si el aviso está activado.

Otras variables: `PORT` (por defecto `3000`), `HOST` (`127.0.0.1`) y `DATA_DIR` (`./data`).

---

## 4. Estructura

```
├─ iniciar-web.cmd        doble clic: arranca el servidor (puerto 3100) y abre la web
├─ server/
│  ├─ contrato.js         tipos, límites, mensajes de error y validación (los comparte la página)
│  ├─ almacen.js          guardado en JSONL con idempotencia y cola de escritura
│  ├─ aviso.js            aviso al estudio por email (Resend) o webhook
│  ├─ seguridad.js        cabeceras, CSP con hashes y limitador de envíos
│  └─ servidor.js         servidor HTTP: API + archivos estáticos
├─ public/
│  ├─ index.html          la landing
│  ├─ privacidad.html, aviso-legal.html, 404.html, robots.txt
│  ├─ css/estilos.css     todo el estilo; solo anima transform y opacity
│  ├─ js/arranque.js      en <head>: activa las entradas si hay movimiento permitido
│  ├─ js/recomendador.js  reglas del selector «¿Qué necesitas?»
│  ├─ js/interacciones.js cabecera y menú, titular, servicios, precios, selector, datos de contacto y envío
│  ├─ fonts/              Geist y Geist Mono (woff2, licencia OFL)
│  ├─ img/logo-blanco.png, favicon.svg, share.png (imagen para compartir, 1440×900)
├─ iniciar-catalogos.cmd  doble clic: abre la app de catálogos (sección 9)
├─ catalogos/             app de catálogos con asistente (no depende de la landing salvo fuentes e icono)
│  ├─ index.html, css/app.css
│  ├─ js/asistente.js     entiende las órdenes del chat (sin DOM; se prueba en Node)
│  ├─ js/lienzo.js        dibuja el catálogo; lo usan la app y la página exportada
│  ├─ js/almacen.js       catálogos e imágenes en IndexedDB
│  └─ js/app.js           interfaz, editor de fichas, chat, exportar e importar
├─ test/                  contrato, servidor, aviso, página y asistente de catálogos
├─ docs/                  decisiones, contrato OpenAPI, logo original e icono del acceso directo
└─ data/                  solicitudes recibidas (se crea sola; fuera de git)
```

### Secciones de la página

| Sección | Qué hay |
|---|---|
| Inicio | Titular, entradilla, «Pedir cotización» y «No sé qué necesito»; ilustración de una web en navegador y celular |
| Lo que incluye | Cuatro compromisos: diseño a medida, primero el celular, rápida y accesible, tuya de verdad |
| Servicios | Sitios web, Tiendas online, Producto digital: qué incluye cada uno, precio «Desde» (si está relleno), esquema ilustrado y enlace que rellena el formulario |
| Trabajo | Casos publicados (solo aparece si hay alguno) |
| Proceso | Cuatro pasos con lo que recibe el cliente en cada uno (tarjetas que se apilan al hacer scroll) |
| Cómo trabajamos | Frase que se ilumina palabra a palabra |
| ¿Qué necesitas? | Tres preguntas → servicio recomendado y formulario prerrellenado |
| Estudio | Las personas del equipo (solo aparece si hay alguna) |
| Preguntas frecuentes | Seis preguntas (también como datos estructurados `FAQPage` para Google) |
| Contacto | Qué pasa después de enviar, datos de contacto (si están rellenos) y el formulario |

---

## 5. El formulario

Mensajes de error iguales en navegador y servidor (salen de `server/contrato.js`; una prueba lo comprueba). Funciona sin JavaScript. Cada carga lleva una clave UUID: reintentar tras un corte de red no duplica la solicitud. Campo trampa y límite de 5 envíos por IP cada 10 minutos contra el spam.

| Código | Cuándo |
|---|---|
| 201 | solicitud guardada |
| 200 | la misma solicitud ya estaba guardada (reintento) |
| 413 / 415 / 422 | demasiado grande / formato no válido / campos por corregir |
| 429 | demasiados envíos seguidos (`Retry-After`) |
| 503 | no se pudo escribir en disco; el usuario conserva lo escrito |

Leer las solicitudes (la fecha `recibidaEn` está en UTC):

```powershell
Get-Content data\solicitudes.jsonl | ForEach-Object { $_ | ConvertFrom-Json } | Format-Table recibidaEn, nombre, email, tipo
```

### Sin servidor (GitHub Pages): solicitudes por WhatsApp o por email

GitHub Pages solo sirve archivos y no puede recibir el formulario. Hay dos formas de que las solicitudes te lleguen igual; si están las dos, se usa el email.

**Por WhatsApp (lo más sencillo):** basta con rellenar `data-whatsapp` en `<body>` (solo cifras, con el 57: `573001234567`). Al enviar el formulario, el cliente ve el botón «Enviar por WhatsApp», que abre el chat con tu número y la solicitud ya escrita (nombre, empresa, email, tipo de proyecto y mensaje); solo tiene que pulsar enviar. WhatsApp no permite que una web mande mensajes por su cuenta, así que el último toque lo da el cliente.

**Por email:** la página manda la solicitud a un servicio que te la reenvía por email. Se configura en `public/index.html`, en `<body data-destino-formulario="">`:

1. Escribe `https://formsubmit.co/ajax/TU_EMAIL` (por ejemplo `https://formsubmit.co/ajax/hola@tudominio.co`) y publica.
2. Envía una solicitud de prueba desde la web publicada. [FormSubmit](https://formsubmit.co) te manda un correo **«Confirm your email»**: ábrelo y pulsa el botón de activar. Desde ese momento, cada solicitud te llega a ese email, con el del cliente como «Responder a».
3. Opcional: en el correo de activación FormSubmit da un alias aleatorio; si cambias tu email por ese alias en la dirección, tu correo no queda visible en el código de la página.

También vale [Formspree](https://formspree.io) (pide crear cuenta): pon la dirección del formulario que te dé, `https://formspree.io/f/…`.

Con el servidor propio en marcha no cambia nada: el formulario usa `/api/solicitudes` y solo recurre al servicio externo cuando esa API no existe. Sin email ni WhatsApp, la página publicada sin servidor dice que es una vista previa y ofrece el email del estudio, si está relleno.

---

## 6. Estilo

- Colores del logo: fondo `#0a0a0a`, texto `#f4f2f8`, morado `#8039fb` (botones y letra grande), lila `#b08cff` (enlaces y texto pequeño en morado), gris `#a6a3ad`, superficie `#141318`, error `#ff7b6e`. Contrastes AA comprobados (detalle al principio de `css/estilos.css`).
- Tipografía Geist, servida desde el propio servidor: la web no contacta con Google ni con ningún tercero.
- Las ilustraciones son SVG dentro del HTML: se ven nítidas a cualquier tamaño y usan los colores de la página.

---

## 7. Antes de publicar en un dominio real

- [ ] Datos del titular en `aviso-legal.html` y revisión por un abogado de `aviso-legal.html` y `privacidad.html` (Ley 1581 de 2012, Ley 1480 de 2011)
- [ ] Email, ciudad y redes en `<body>` de `index.html`
- [ ] Aviso por email configurado (sección 3) y probado con una solicitud real
- [ ] Dominio: descomentar `canonical` y poner `og:image` con la dirección completa en `index.html`; añadir `Sitemap:` en `robots.txt`
- [ ] HTTPS con un proxy (Caddy, Nginx) delante, con `Strict-Transport-Security`; `HOST` sigue en `127.0.0.1`
- [ ] Detrás del proxy, que el limitador lea la IP real de `X-Forwarded-For` **solo** si viene del proxy
- [ ] Proceso que reinicie el servidor si se cae (systemd, pm2) y copia de seguridad de `data/`
- [ ] Probar el formulario de punta a punta en el dominio (éxito, error, sin conexión) y PageSpeed Insights
- [ ] Logo en SVG si el estudio lo tiene (hoy es un PNG derivado del JPG original)
- [ ] Sección «Trabajo» con proyectos reales en cuanto los haya

## 8. Qué revisar periódicamente

| Qué | Cada cuánto |
|---|---|
| Versión de Node.js en soporte (≥ 22) | cada 6 meses |
| Borrar de `data/solicitudes.jsonl` lo que supere el plazo de la política de privacidad | cada mes |
| Copia de seguridad de `data/` | cada semana |
| `npm test` y una prueba manual del formulario | tras cada cambio |

## 9. App de catálogos

Herramienta aparte de la landing para **crear catálogos de lo que sea** (productos, menú, portafolio, inmuebles, colecciones…) con un **asistente en el chat** que coloca las imágenes donde le digas. No necesita servidor, internet ni instalar nada.

- **Abrirla:** doble clic en `iniciar-catalogos.cmd` (o abre `catalogos/index.html` en Chrome o Edge).
- **Imágenes:** cualquier formato (JPG, PNG, WebP, GIF, SVG, AVIF, HEIC, TIFF…) y cualquier tamaño, sin recomprimir. Entran adjuntándolas con el clip, arrastrándolas (al chat, a una ficha, a la cabecera para la portada o al fondo para crear fichas), pegándolas con Ctrl+V o pegando un enlace. Si un sitio no deja copiar la imagen, se guarda el enlace y se muestra desde allí. HEIC solo se ve en Safari; en otros navegadores se conserva el archivo y se avisa.
- **Asistente:** entiende español natural, por ejemplo «crea un catálogo de zapatos y luego agrega Tenis blancos a 120.000», «ponlas en las botas», «una ficha por cada foto», «colócalas según el nombre», «úsala de portada», «cambia el precio de las botas a 250 mil», «sube los precios 10 %», «ponlo en lista», «fondo oscuro», «descárgalo en PDF». Si no está claro a qué ficha te refieres, pregunta con botones. Todo se puede deshacer («deshaz» o Ctrl+Z). Funciona en el navegador, sin enviar nada a ningún servicio.
- **Guardado:** automático en el navegador (IndexedDB). Es local a ese navegador y ese equipo: para pasarlo a otro, **Compartir → Copia de seguridad** y luego **Importar copia**. Borrar los datos del navegador borra los catálogos.
- **Compartir:** PDF (ventana de impresión → «Guardar como PDF», sale solo el catálogo) o **página web .html** de un solo archivo con las imágenes dentro y galería al tocar cada ficha.

---

## 10. Voz en off para los reels (ElevenLabs)

`herramientas/voz.mjs` convierte un guion en la voz en off de un reel con la API de ElevenLabs, sin dependencias. La CLI oficial de ElevenLabs no sirve en este equipo: Windows bloquea su ejecutable porque no está firmado.

1. Guarda tu clave (sale de tu cuenta de ElevenLabs, en la sección de claves de API) y vuelve a abrir la terminal:
   ```powershell
   setx ELEVENLABS_API_KEY "TU_CLAVE"
   ```
2. Elige una voz:
   ```powershell
   npm run voz -- voces
   npm run voz -- biblioteca --buscar colombiana
   ```
   Las de la biblioteca hay que agregarlas primero a «Mis voces» en elevenlabs.io.
3. Genera el audio, una frase por línea en el guion:
   ```powershell
   npm run voz -- generar ruta\al\guion.txt --voz ID_DE_LA_VOZ
   ```
   Deja junto al guion el `.mp3`, un `.srt` con subtítulos de 2 a 4 palabras sincronizados y un `.json` con los tiempos. Opcionales: `--salida carpeta`, `--modelo`, `--estabilidad`, `--similitud`, `--estilo`.

La clave nunca va en el código ni en el repositorio.

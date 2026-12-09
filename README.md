# Distrito Studio · web

Landing page de Distrito Studio (estudio de desarrollo web y digital) con dos secciones, **Inicio** y **Servicios**, y un formulario para **pedir presupuesto**. Funciona en local con Node.js y sin dependencias externas.

- Decisiones y sus motivos: [docs/DECISIONES.md](docs/DECISIONES.md)
- Contrato de la API: [docs/openapi.yaml](docs/openapi.yaml)

---

## 1. Puesta en marcha

Requisitos: **Node.js 22 o superior** (probado con Node 24.19 y npm 11.17). No hay que instalar paquetes: el proyecto no tiene dependencias.

```powershell
npm start
```

Abre http://127.0.0.1:3000. Para parar el servidor, pulsa `Ctrl+C`.

```powershell
npm test
```

Ejecuta las 74 pruebas automáticas (contrato, servidor de punta a punta y HTML).

### Configuración (variables de entorno)

| Variable | Por defecto | Para qué sirve |
|---|---|---|
| `PORT` | `3000` | Puerto del servidor |
| `HOST` | `127.0.0.1` | Interfaz donde escucha. En local no lo cambies. |
| `DATA_DIR` | `./data` | Carpeta donde se guardan las solicitudes |

```powershell
$env:PORT = "8080"; npm start
```

No hay credenciales, claves ni secretos que configurar.

---

## 2. Estructura de archivos

```
prueba landing page/
├─ package.json            scripts start y test; sin dependencias
├─ README.md
├─ docs/
│  ├─ DECISIONES.md        decisiones, alternativas, puntos únicos de fallo, supuestos
│  ├─ openapi.yaml         contrato de POST /api/solicitudes y GET /api/salud
│  └─ marca/logo-original.jpg  el logo tal como lo entregó el cliente (fuente de los PNG)
├─ server/
│  ├─ contrato.js          tipos (JSDoc), límites, mensajes de error y validación compartida
│  ├─ almacen.js           guardado en JSONL con idempotencia y cola de escritura
│  ├─ seguridad.js         cabeceras, CSP con hashes y limitador de envíos
│  └─ servidor.js          servidor HTTP: API + archivos estáticos
├─ public/                 lo que ve el navegador
│  ├─ index.html           la landing (Inicio, Servicios, Enfoque, Presupuesto)
│  ├─ privacidad.html      política de privacidad (borrador: revisar con un profesional)
│  ├─ 404.html
│  ├─ favicon.svg          la D del logo, redibujada en vector sobre negro
│  ├─ img/logo-tinta.png   logo en negro y morado, para fondo claro (cabecera)
│  ├─ img/logo-blanco.png  logo en blanco y morado, para el pie oscuro
│  ├─ share.jpg            imagen para compartir (Open Graph), captura del inicio 1440×900
│  ├─ css/pagina.css       estilos propios de esta página
│  ├─ js/solicitud.js      genera la clave de idempotencia del formulario
│  ├─ assets/              sistema de diseño (no editar a mano: ver sección 7)
│  └─ interactiva/         landing interactiva de una página, fondo negro (sin librerías; abre también como archivo)
│     ├─ index.html        Inicio, Servicios, ¿Qué necesitas?, Contacto
│     ├─ css/estilos.css   todo el estilo; solo anima transform y opacity
│     ├─ js/arranque.js    en <head>: activa las entradas si hay movimiento permitido
│     ├─ js/recomendador.js  reglas del selector (respuestas → servicio + mensaje)
│     ├─ js/interacciones.js titular, servicios, selector y envío del formulario
│     └─ share.jpg, favicon.svg, img/logo-blanco.png  imagen para compartir, icono y logo
├─ test/
│  ├─ contrato.test.js
│  ├─ servidor.test.js
│  ├─ html.test.js
│  └─ interactiva.test.js  la landing interactiva: contrato, selector, solo transform/opacity
└─ data/                   solicitudes recibidas (se crea sola; fuera de git)
   └─ solicitudes.jsonl
```

---

## 3. Mapa del sitio

```
/                     Landing
├─ #top               Inicio (hero)
├─ #servicios         Servicios
├─ #enfoque           Cómo entregamos (frase destacada)
├─ #presupuesto       Formulario de presupuesto
└─ #contact           Cierre y pie
/privacidad.html      Política de privacidad
/404.html             Página no encontrada
/interactiva/         Landing interactiva: #inicio, #servicios, #trabajo, #enfoque, #elegir, #contacto
/api/solicitudes      POST: recibe una solicitud de presupuesto
/api/salud            GET: estado del servidor
```

## 4. Estructura de la página, sección a sección

| # | Sección | Qué contiene | Acción |
|---|---|---|---|
| 0 | Cabecera | Enlace "Saltar al contenido", logo de Distrito, Inicio · Servicios · Enfoque, botón "Pedir presupuesto". En móvil: menú desplegable y barra inferior con el botón. | Ir al formulario |
| 1 | **Inicio** | H1 "Estudio de desarrollo web para empresas", una frase con lo que se entrega, un solo botón. A la derecha, un editor con la función que valida el formulario (versión resumida). Entra con una animación corta al cargar. | Pedir presupuesto |
| 2 | **Servicios** | Tres filas: Sitios web, Tiendas online, Producto digital, cada una con "Precio a consultar". Al pasar el ratón o el foco por una fila, la ventana de la derecha cambia de esquema (web, tienda, aplicación). | — |
| 3 | Enfoque | Frase "Cada web que entregamos…" que se resalta palabra a palabra al hacer scroll (sin animación si el sistema pide movimiento reducido). | — |
| 4 | Presupuesto | Título, explicación y tres pasos; formulario: nombre, email, empresa (opcional), tipo de proyecto, qué necesitas, casilla de privacidad. | Enviar |
| 5 | Cierre y pie | Fondo negro, como el logo. "Cuéntanos tu proyecto" con botón grande; logo en blanco; enlaces de Servicios, Estudio y Legal; © 2026. | Pedir presupuesto |

## 5. Componentes

| Componente | Dónde | Notas |
|---|---|---|
| Nav dividida (`nav--split`) | cabecera | botón de menú con `aria-expanded` |
| Hero partido (`hero--split`) | Inicio | texto en 5 columnas, panel en 6 |
| Editor de código (`ui-code`) | Inicio | `role="img"` con descripción; código de `server/contrato.js` resumido |
| Filas con vista (`rows` + `data-peek`) | Servicios | filas enfocables con teclado (`tabindex="0"`); cada ventana es un SVG con `aria-label` |
| Momento `word-highlight` | Enfoque | respeta `prefers-reduced-motion` |
| Formulario (`form`) | Presupuesto | ver sección 6 |
| Cierre `close--type` y pie oscuro (`footer--dark ground-inverse`) | final | colores invertidos: fondo negro, texto blanco |
| Barra de acción móvil (`actionbar`) | móvil | el botón principal siempre a mano |

## 6. El formulario: estados y flujo

| Estado | Qué ve el usuario |
|---|---|
| Inicial | campos vacíos, botón "Pedir presupuesto" |
| Error de campos (navegador) | "Hay {n} campos por corregir. Están marcados debajo de cada uno." y el mensaje bajo cada campo; el foco va al primero |
| Enviando | el botón muestra "Enviando" |
| Éxito | "Tu solicitud de presupuesto ha llegado. Te contestamos por email."; el formulario se vacía y se crea una clave nueva |
| Fallo del servidor o sin conexión | mensaje de fallo; lo escrito **no se borra** y se puede reintentar sin duplicar |
| Sin JavaScript | el formulario se envía igual y el servidor responde con una página HTML de confirmación o de errores |

Los mensajes de error dicen cómo resolverlo (p. ej. "Escribe un email con @ y dominio, como nombre@empresa.es.") y son **los mismos** en el navegador y en el servidor: salen de `server/contrato.js` y una prueba comprueba que coinciden.

**No duplicar:** cada carga del formulario lleva una clave UUID. Si el usuario reintenta tras un fallo de red, el servidor reconoce la clave y responde `200` con `duplicada: true` sin guardar de nuevo. Sin JavaScript se usa una huella de email + tipo + mensaje.

Contrato completo (entrada, salida, errores, permisos): [docs/openapi.yaml](docs/openapi.yaml). Resumen:

| Código | Cuándo |
|---|---|
| 201 | solicitud guardada |
| 200 | la misma solicitud ya estaba guardada (reintento) |
| 405 | método distinto de POST |
| 413 | cuerpo de más de 32 KB |
| 415 | no es `multipart/form-data` ni `application/x-www-form-urlencoded` |
| 422 | algún campo no es válido (`campos` dice cuáles y cómo corregirlos) |
| 429 | más de 5 envíos en 10 minutos desde la misma IP (`Retry-After`) |
| 503 | no se pudo escribir en disco (`Retry-After: 60`); el usuario conserva lo escrito |

**Permisos:** el envío es público y anónimo. No hay ningún endpoint que lea solicitudes: solo se consultan abriendo `data/solicitudes.jsonl` en el propio equipo.

---

## 7. Mantenimiento

### Leer las solicitudes
Cada línea de `data/solicitudes.jsonl` es una solicitud en JSON. La fecha `recibidaEn` está en **UTC** (ISO 8601): en España peninsular suma 1 hora en invierno y 2 en verano.

```powershell
Get-Content data\solicitudes.jsonl | ForEach-Object { $_ | ConvertFrom-Json } | Format-Table recibidaEn, nombre, email, tipo
```

Si una línea se corrompe (por ejemplo, un corte de luz a mitad de escritura), el servidor la ignora al arrancar y sigue funcionando.

### Cambiar textos
- Textos de la página: `public/index.html`.
- Mensajes de error o límites de campos: `server/contrato.js`, y el mismo texto en `index.html`. `npm test` avisa si no coinciden.
- Tipos de proyecto: `TIPOS` en `server/contrato.js` y las `<option>` del `<select>`; la prueba también lo comprueba.

### Estilos
- Solo `public/css/pagina.css` y el bloque `:root` de `index.html` (colores y tipografía).
- **No edites** `public/assets/`: es el sistema de diseño; un cambio ahí se pierde al actualizarlo.
- Colores (los del logo): fondo `#ffffff`, superficie `#f3f2f7`, tinta `#0a0a0a`, texto secundario `#646464`, morado de marca `#8039fb` (botones, enlaces, acentos). En el pie oscuro: fondo `#0a0a0a`, texto `#ffffff`.
- Contraste comprobado: blanco sobre morado 5,39:1; secundario sobre blanco 5,92:1; tinta sobre blanco 19,8:1. El morado **no** sirve para texto pequeño sobre negro (3,7:1).

### Logo
- `public/img/logo-tinta.png` (346×64) y `public/img/logo-blanco.png` (378×70) se generaron desde `docs/marca/logo-original.jpg`, quitando el fondo negro. Están al doble del tamaño en pantalla, para que se vean nítidos en móviles.
- Si el estudio entrega el logo en SVG, sustituye los dos PNG por él: será más nítido y pesará menos.

### Scripts en línea y CSP
La política de seguridad (CSP) solo permite los scripts en línea cuyo hash se calcula **al arrancar el servidor**. Si cambias un `<script>` en línea, reinicia el servidor.

### Landing interactiva: lo que falta por rellenar
Todo está en `public/interactiva/index.html`; nada se inventa, así que lo pendiente está marcado `[PENDIENTE]` o `[EJEMPLO]`.
- **WhatsApp:** pon el número en `<body data-whatsapp="">`, solo cifras y con prefijo de país (por ejemplo `34` + el número). Con el número aparecen el botón flotante, el dato en Contacto y «Enviarlo por WhatsApp» en el resultado del selector, que manda el mismo mensaje que rellena el formulario. Vacío, no aparece nada.
- **Trabajo (casos):** en cada `<li class="caso">`, cambia cliente, sector y «qué hicimos»; sustituye el hueco por la captura (`<img>` con `alt`, `width` y `height`) y descomenta el enlace «Ver la web». Solo proyectos reales y con permiso del cliente.
- **Datos estructurados:** el bloque `application/ld+json` del `<head>` lleva nombre y servicios. Añade `url`, `logo`, `email` y `address` cuando sean los reales.
- **«Lo que todavía no necesitas»:** son los textos `noNecesitas` de `js/recomendador.js`, uno por servicio.

---

## 8. Qué revisar periódicamente

| Qué | Cada cuánto | Por qué |
|---|---|---|
| Versión de Node.js (en soporte, ≥ 22) | cada 6 meses | parches de seguridad |
| `data/solicitudes.jsonl`: borrar lo que supere el plazo de la política de privacidad | cada mes | RGPD: no guardar más tiempo del indicado |
| Copia de seguridad de `data/` | cada semana | es el único sitio donde están las solicitudes |
| Tamaño de `data/solicitudes.jsonl` | cada trimestre | todas las claves se cargan en memoria al arrancar |
| Política de privacidad y textos legales | cada año o al cambiar algo | normativa |
| `npm test` y una prueba manual del formulario | tras cada cambio | flujos críticos |
| Servicios y "Precio a consultar" | cuando cambie la oferta | |

---

## 9. Lista de comprobación de publicación

Antes de publicar en un dominio real:

- [ ] Dominio confirmado; descomentar `<link rel="canonical">` en `index.html` con la URL real
- [ ] `og:image` con URL absoluta (`https://<dominio>/share.jpg`) y comprobar la vista previa al compartir
- [ ] Responsable, email de contacto y plazo de conservación reales en `privacidad.html`; revisión legal
- [ ] Servir Geist desde el propio servidor (sin Google Fonts) o mantenerlo declarado en la política de privacidad
- [ ] HTTPS con un proxy (Caddy, Nginx) delante; `HOST` sigue en `127.0.0.1` detrás del proxy
- [ ] Detrás de un proxy, hacer que el limitador lea la IP real de `X-Forwarded-For` **solo** si viene del proxy de confianza
- [ ] Añadir `Strict-Transport-Security` en el proxy
- [ ] Aviso al equipo cuando llega una solicitud (email o similar): hoy solo se guarda en disco
- [ ] Copia de seguridad automática de `data/`
- [ ] `npm test` en verde en el servidor de destino
- [ ] Probar el formulario de punta a punta en el dominio real (éxito, error, sin conexión)
- [ ] PageSpeed Insights en el dominio real: LCP, INP y CLS en verde
- [ ] Logo en vector (SVG) y versión horizontal oficial del estudio, si existe (hoy: PNG derivados del JPG)
- [ ] `data/solicitudes.jsonl` sin solicitudes de prueba (tras cada prueba manual, borrar sus líneas)

---

## 10. Cómo se verificó

| Comprobación | Herramienta | Resultado real |
|---|---|---|
| Pruebas automáticas | `npm test` (node --test) | 74 de 74 pasan |
| Maquetación en 1440, 1024, 820, 768 y 390 px | `check.mjs` del sistema de diseño | sin hallazgos salvo `hero-lines`, exento (ver DECISIONES) |
| Coherencia visual, textos y formulario | `consistency.mjs` | solo quedan los 2 fallos exentos |
| Rendimiento | `perf.mjs` (Chrome headless, CPU) | 0 FAIL; LCP entre 248 y 496 ms según la anchura, CLS ≤ 0,001, 0 peticiones rotas. 1 aviso falso: toma el logo de la cabecera fija como "imagen bajo el pliegue" porque lo mide tras bajar hasta el final |
| Puerta final | `gate.mjs` | `GATE: PASS` con 3 exenciones |
| Formulario a mano | navegador, http://127.0.0.1:3000 | vacío: 5 errores y foco en el primero; válido: mensaje de éxito, se vacía y cambia la clave |

Los tiempos de `perf.mjs` son relativos (servidor local, CPU sin GPU). Las Core Web Vitals reales se miden en el dominio publicado.

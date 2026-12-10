# Decisiones, supuestos y riesgos

Cada decisión lleva la alternativa descartada y el motivo. Los **hechos** salen del encargo o de lo que se ha medido; los **supuestos** se marcan como tales y están pendientes de confirmar con Distrito Studio.

## 1. Hechos del encargo

- Empresa: **Distrito Studio**.
- Rubro: **desarrollo web y digital** (sitios web, tiendas online, producto digital).
- Acción principal: **pedir cotización**.
- País: **Colombia** (español de Colombia, pesos colombianos, normativa colombiana).
- Tono: **cercano y directo**, tuteando.
- Público: dueños de empresa.
- En español, que funcione en local y que parezca hecha por un estudio profesional.

## 2. Supuestos (pendientes de confirmar)

| Supuesto | Dónde aparece | Qué falta |
|---|---|---|
| Los tres servicios y lo que incluye cada uno (cuatro puntos por servicio) | Servicios | Confirmar nombres y alcance |
| «Cotización cerrada tras la primera conversación», sin precios publicados | Servicios, Proceso, Preguntas | Si se quieren publicar precios «desde», añadirlos |
| Los cuatro compromisos: diseño a medida, primero el celular, rápida y accesible, dominio y código a nombre del cliente | Lo que incluye, Preguntas | Que el estudio trabaje así de verdad. **Esta web sí cumple** lo de celular, accesibilidad y velocidad |
| Los cuatro pasos del proceso y lo que se recibe en cada uno | Proceso | El proceso real del estudio |
| Las seis respuestas de Preguntas frecuentes (plazos en la cotización, panel para editar, dominio a nombre del cliente, acompañamiento tras publicar, mantenimiento opcional) | Preguntas | Que sean ciertas para el estudio |
| Rangos de inversión del selector (5 y 20 millones de pesos) | ¿Qué necesitas? | Las tarifas reales |
| La respuesta se da por email | Formulario, Contacto | Canal real y plazo |
| Datos del titular | `aviso-legal.html` (se muestran como «Pendiente») | Nombre o razón social, NIT o cédula, domicilio, teléfono, email; revisión por un abogado |
| Pagos con tarjeta, PSE y Nequi en las tiendas | Servicios (Tiendas online) | Que el estudio integre esas pasarelas (p. ej. Wompi o Mercado Pago) |
| El nombre comercial es «Distrito Studio» | Títulos, textos y pie | El logo dice «DISTRITO®» con el lema «Soluciones empresariales» |

**No se ha inventado** ninguna cifra, cliente, testimonio, premio, dirección, teléfono, email ni dominio. Lo que depende de esos datos (email, WhatsApp, ciudad, redes, casos) no aparece hasta que se rellena (ver README, sección 2).

## 3. Decisiones de arquitectura y diseño

| # | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| D1 | Node.js sin dependencias (`node:http`, `node:test`) | Express + Jest | Pediste confirmar antes de instalar dependencias y no usar internet. Además, no hay nada que actualizar ni auditar en `node_modules`. Coste: algo más de código propio en el servidor. |
| D2 | HTML estático + JavaScript mínimo (scripts clásicos) | React / Next.js | Una landing de una página no necesita un framework: pesa menos, el LCP es más rápido y funciona sin JavaScript. Coste: los componentes no se reutilizan como en un framework. |
| D3 | Tipos con JSDoc y `// @ts-check` en `server/contrato.js` | TypeScript con compilación | Mismo contrato tipado sin paso de compilación ni dependencia de `typescript`. Coste: la comprobación de tipos la hace un editor con TypeScript, no `npm test`. |
| D4 | Una sola fuente de mensajes y límites (`contrato.js`), copiada al HTML y comprobada por prueba | Mensajes escritos a mano en dos sitios | El navegador y el servidor dicen exactamente lo mismo; si alguien cambia uno, `npm test` falla. |
| D5 | Guardado en archivo JSONL (`data/solicitudes.jsonl`, permisos 600) | SQLite o una base de datos | Sin dependencias, legible con cualquier editor y suficiente para el volumen de un formulario de presupuestos. Coste: no hay consultas ni índices, y crece sin límite (ver revisión periódica). |
| D6 | Idempotencia con clave UUID del navegador y huella SHA-256 como respaldo | Sin idempotencia | Un reintento tras un corte de red no crea una solicitud duplicada. Probado con 5 envíos simultáneos con la misma clave. |
| D7 | Cola de escritura serializada | Escrituras en paralelo | Dos envíos a la vez no intercalan líneas en el archivo. |
| D8 | Limitador en memoria (5 envíos / 10 min por IP) + campo trampa | Captcha | Un captcha de terceros pide internet y envía datos a un proveedor externo; para un formulario local bastan el campo trampa y el límite. Coste: el contador se pierde al reiniciar. |
| D9 | CSP con hashes de los scripts en línea, calculados al arrancar | `'unsafe-inline'` | Bloquea scripts inyectados. Coste: cambiar un script en línea exige reiniciar el servidor. `style-src` sí permite `'unsafe-inline'`, porque el sistema de diseño usa atributos `style` para variables CSS. |
| D10 | Respuesta HTML si el navegador no pide JSON | Solo JSON | El formulario funciona sin JavaScript (mejora progresiva). |
| D11 | Escucha en `127.0.0.1` por defecto | `0.0.0.0` | En local no se expone a la red. |
| D12 | Registros en JSON de una línea, sin datos personales | Registrar el cuerpo de la petición | Pediste no exponer datos personales en los registros: se registran el código de error y el id, nunca el nombre, el email ni el mensaje. |
| D13 | Ilustraciones en SVG dentro del HTML (portada en navegador y celular, un esquema por servicio) | Fotos de archivo o huecos marcados para fotos | No hay fotos reales del estudio y las de archivo restan credibilidad. Los SVG pesan poco, son nítidos a cualquier tamaño y usan los colores de la página. Se sustituirán por capturas reales cuando haya proyectos. |
| D14 | Geist y Geist Mono alojadas en `public/fonts/` (woff2, solo latín, 52 KB en total, licencia OFL) | Google Fonts | Sin peticiones a terceros (el navegador no envía datos del visitante a Google), una conexión menos y la CSP solo permite `'self'`. |
| D15 | Fondo negro con los colores del logo: tinta `#f4f2f8`, morado `#8039fb` para rellenos y letra grande, lila `#b08cff` para texto pequeño | Página clara con pie negro | El logo nace sobre negro; un estudio de diseño se recuerda mejor con una identidad fuerte. Contrastes AA comprobados (detalle en `css/estilos.css`). |
| D16 | Fechas en UTC (ISO 8601) | Hora local | No depende del huso horario del equipo ni del cambio de hora. No hay citas ni plazos que mostrar, así que no hace falta convertir. |
| D17 | Versión horizontal del logo (la D a la izquierda de "DISTRITO®") para cabecera y pie, sin el lema | El logo apilado original | Apilado, a la altura de una cabecera (32 px), "DISTRITO" mediría unos 9 px y el lema sería ilegible. Se ha recompuesto con las piezas del propio logo, sin redibujar letras. Pendiente: que el estudio confirme esta versión o entregue la suya. |
| D18 | Logos en PNG transparente generados del JPG; favicon redibujado en SVG | Usar el JPG con su fondo negro | El JPG solo sirve sobre negro. Al quitar el fondo, el mismo logo funciona sobre claro (negro y morado) y sobre oscuro (blanco y morado). La D del favicon se trazó con las medidas del logo para que se vea nítida a 16 px. |
| D19 | Una sola landing (la antigua «interactiva»), sin el sistema de diseño en `public/assets/` | Mantener dos landings y el kit de diseño | Había dos versiones publicadas y 37 MB de componentes, fotos de archivo, iconos de marcas ajenas y páginas de laboratorio accesibles en el dominio. Ahora `public/` ocupa unos 340 KB y solo contiene lo que se usa. |
| D20 | Datos de contacto en atributos `data-*` del `<body>`; vacíos, no aparecen | Datos de ejemplo marcados `[EJEMPLO]` | Una web profesional no puede enseñar marcadores. Así se rellenan en un solo sitio y nada inventado llega a publicarse; una prueba lo comprueba. |
| D21 | Aviso al estudio por email (Resend, por HTTP) o webhook, configurable por variables de entorno | SMTP con una librería (nodemailer) | Sin dependencias. El aviso se manda después de guardar y sin esperar: un fallo nunca cambia la respuesta al visitante ni pierde la solicitud. |
| D22 | Sección «Proceso» en lugar de «Trabajo» | Casos de ejemplo | Sin proyectos reales, unos casos inventados serían engañosos. El proceso explica qué recibe el cliente en cada paso, que es lo que más pregunta quien no conoce al estudio. La sección «Trabajo» se añade cuando haya casos. |
| D23 | Preguntas frecuentes también como datos estructurados `FAQPage` | Solo HTML | Google puede mostrarlas en los resultados. Una prueba comprueba que el texto es el mismo que en la página. |
| D25 | Localizada para Colombia: «cotización» en vez de «presupuesto» (que queda para el dinero del cliente), «celular», «computador», «hosting», trato de «ustedes» al estudio, precios en pesos, PSE y Nequi, `lang="es-CO"` y `areaServed` Colombia | Español neutro o de España | El público son empresas colombianas: el vocabulario y los precios en su moneda dan confianza. Las páginas legales siguen la Ley 1581 de 2012 (datos personales, autoridad: SIC) y la Ley 1480 de 2011; se mantiene el tuteo al visitante. |
| D24 | HTML, CSS y JS se sirven con `Cache-Control: no-cache`; imágenes y fuentes, una hora | Una hora para todo menos HTML | Los nombres de archivo no llevan huella: con caché, tras editar el CSS el navegador seguía mostrando el antiguo. |

**Instrucciones y datos para IA:** no aplica. La web no usa ningún modelo de IA ni procesa texto con uno.

## 4. Puntos únicos de fallo

| Punto | Qué pasa si falla | Mitigación actual | Pendiente |
|---|---|---|---|
| El proceso de Node | La web y el formulario dejan de responder | Ninguna en local | En producción: un gestor de procesos (systemd, pm2) que lo reinicie |
| El disco o `data/solicitudes.jsonl` | No se guardan solicitudes | Responde `503` con `Retry-After: 60`; el usuario conserva lo escrito y reintentar no duplica. Probado | Copias de seguridad |
| El aviso al estudio | Una solicitud llega pero nadie se entera | Se registra `aviso_fallo`; la solicitud queda guardada. Probado | Configurar los dos canales (email y webhook) para tener respaldo |
| Memoria con muchas solicitudes | Todas las claves se cargan al arrancar | Volumen bajo previsto | Rotar el archivo o pasar a SQLite |

## 5. Dos ejemplos (ilustrativos: personas y situaciones inventadas para explicar el uso)

**Ejemplo 1. Una tienda que quiere vender online.** María, dueña de una tienda de cerámica, entra desde el celular, responde las tres preguntas de «¿Qué necesitas?», que le recomiendan una tienda online y le rellenan el formulario, y escribe: "Vendo en la tienda física y quiero vender por internet antes de Navidad". Si olvida marcar la casilla de privacidad, el aviso le dice exactamente qué hacer, sin borrar lo que escribió. Al enviar ve "Tu solicitud de presupuesto ha llegado" y el estudio encuentra una línea nueva en `data/solicitudes.jsonl`, con la fecha en UTC.

**Ejemplo 2. Un corte de conexión al enviar.** Jorge, gerente de una asesoría, envía el formulario desde el tren y la conexión se corta antes de recibir respuesta. Ve el mensaje de fallo, con lo escrito intacto, y vuelve a pulsar el botón. El formulario reenvía la misma clave: si el primer envío sí había llegado, el servidor responde `200` (`duplicada: true`) sin guardarlo otra vez; si no había llegado, lo guarda ahora (`201`). En los dos casos el estudio recibe una sola solicitud.

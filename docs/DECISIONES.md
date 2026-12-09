# Decisiones, supuestos y riesgos

Cada decisión lleva la alternativa descartada y el motivo. Los **hechos** salen del encargo o de lo que se ha medido; los **supuestos** se marcan como tales y están pendientes de confirmar con Distrito Studio.

## 1. Hechos del encargo

- Empresa: **Distrito Studio**.
- Rubro: **desarrollo web y digital** (sitios web, tiendas online, producto digital).
- Secciones pedidas: **Inicio** y **Servicios**.
- Acción principal: **pedir presupuesto**.
- Tono: **cercano y directo**, tuteando.
- Público: dueños de empresa.
- Debe funcionar en **local**, en español, sin internet durante el desarrollo, y sin parecer hecha con IA.

## 2. Supuestos (pendientes de confirmar)

| Supuesto | Dónde aparece | Qué falta |
|---|---|---|
| Los tres servicios son "Sitios web", "Tiendas online" y "Producto digital", con las descripciones escritas | Servicios | Confirmar nombres y alcance |
| "Precio a consultar" en los tres | Servicios | Precios o rangos reales, si se quieren publicar |
| La frase de Enfoque (móvil primero, teclado y lector de pantalla, validación doble) | Enfoque | Que el estudio trabaje así de verdad. **Esta web sí lo cumple** (ver pruebas) |
| Los tres pasos del proceso (rellenas, te respondemos por email, presupuesto por escrito) | Presupuesto | El proceso real del estudio |
| La respuesta se da por email | Formulario y cierre | Canal real y plazo |
| Responsable, contacto y plazo de conservación en `privacidad.html` | Privacidad | Datos legales reales y revisión profesional |
| El nombre comercial es "Distrito Studio" | Títulos, textos y pie | El logo dice "DISTRITO®" con el lema "Soluciones empresariales": confirmar si el nombre que debe aparecer en la web es "Distrito Studio" o "Distrito" |
| Año del pie: 2026 | Pie | |

**No se ha inventado** ninguna cifra, cliente, testimonio, premio, dirección, teléfono, email ni dominio. Por eso el primer pantallazo no tiene un "dato duro" (ver exenciones).

## 3. Decisiones de arquitectura

| # | Decisión | Alternativa descartada | Motivo |
|---|---|---|---|
| D1 | Node.js sin dependencias (`node:http`, `node:test`) | Express + Jest | Pediste confirmar antes de instalar dependencias y no usar internet. Además, no hay nada que actualizar ni auditar en `node_modules`. Coste: algo más de código propio en el servidor. |
| D2 | HTML estático + JavaScript mínimo (módulos) | React / Next.js | Una landing de una página no necesita un framework: pesa menos, el LCP es más rápido y funciona sin JavaScript. Coste: los componentes no se reutilizan como en un framework. |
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
| D13 | Panel de código y esquemas en SVG en lugar de fotos | Fotos de archivo | No hay material real del estudio y pediste no generar imágenes. El código es real (resumen de `validarSolicitud()`), así que no es un adorno inventado. |
| D14 | Tipografía Geist desde Google Fonts | Fuente del sistema | Da carácter sin apenas peso (28,7 KB, una familia). Riesgo RGPD: el navegador contacta con Google; está declarado en `privacidad.html` y anotado como pendiente de alojarla en el propio servidor. |
| D15 | Colores del logo: blanco de fondo, negro `#0a0a0a` para el texto y el pie, morado `#8039fb` para botones y acentos | Página entera en negro, como el fondo del logo | La página clara se lee mejor en textos largos y formularios; el negro aparece en el pie para que el logo se vea igual que en el original. Morado medido en el archivo del logo. Contraste AA comprobado en todos los pares de texto. (Sustituye a la paleta piedra y ocre provisional, de antes de tener el logo). |
| D16 | Fechas en UTC (ISO 8601) | Hora local | No depende del huso horario del equipo ni del cambio de hora. No hay citas ni plazos que mostrar, así que no hace falta convertir. |
| D17 | Versión horizontal del logo (la D a la izquierda de "DISTRITO®") para cabecera y pie, sin el lema | El logo apilado original | Apilado, a la altura de una cabecera (32 px), "DISTRITO" mediría unos 9 px y el lema sería ilegible. Se ha recompuesto con las piezas del propio logo, sin redibujar letras. Pendiente: que el estudio confirme esta versión o entregue la suya. |
| D18 | Logos en PNG transparente generados del JPG; favicon redibujado en SVG | Usar el JPG con su fondo negro | El JPG solo sirve sobre negro. Al quitar el fondo, el mismo logo funciona sobre claro (negro y morado) y sobre oscuro (blanco y morado). La D del favicon se trazó con las medidas del logo para que se vea nítida a 16 px. |

**Instrucciones y datos para IA:** no aplica. La web no usa ningún modelo de IA ni procesa texto con uno.

## 4. Puntos únicos de fallo

| Punto | Qué pasa si falla | Mitigación actual | Pendiente |
|---|---|---|---|
| El proceso de Node | La web y el formulario dejan de responder | Ninguna en local | En producción: un gestor de procesos (systemd, pm2) que lo reinicie |
| El disco o `data/solicitudes.jsonl` | No se guardan solicitudes | Responde `503` con `Retry-After: 60`; el usuario conserva lo escrito y reintentar no duplica. Probado | Copias de seguridad |
| No hay aviso al equipo | Una solicitud puede quedarse sin leer | Ninguna | Aviso por email al llegar una solicitud |
| Google Fonts | Sin Geist se usa la fuente de respaldo; la web sigue funcionando | `display=swap` | Alojar la fuente en el propio servidor |
| Memoria con muchas solicitudes | Todas las claves se cargan al arrancar | Volumen bajo previsto | Rotar el archivo o pasar a SQLite |

## 5. Exenciones del verificador de diseño

El sistema de diseño se valida con `gate.mjs`, que da `GATE: PASS` con estas 3 exenciones (en `public/.taste-skill/waivers.json`):

1. **copy-fact** (el primer pantallazo no tiene cifra, precio, fecha ni lugar): el encargo no da ninguno y no se puede inventar. Se resuelve con un dato real del estudio (años, proyectos entregados, ciudad).
2. **no-visual** en `#presupuesto`: es la sección del formulario, que el sistema permite sin imagen; el verificador solo reconoce esa excepción con palabras en inglés.
3. **hero-lines**: la prueba de estrés rellena el titular hasta 45 caracteres; el real tiene 39 y ocupa tres líneas como mucho.

Avisos que se mantienen (no bloquean): `copy-headings` y `copy-buttons` buscan verbos y sustantivos en inglés y no reconocen el español; `section-gaps` en móvil, entre el inicio y Servicios, se debe a que el panel de código llega hasta el borde de la primera pantalla.

## 6. Dos ejemplos (ilustrativos: personas y situaciones inventadas para explicar el uso)

**Ejemplo 1. Una tienda que quiere vender online.** María, dueña de una tienda de cerámica, entra desde el móvil, toca "Pedir presupuesto" en la barra inferior, elige "Tienda online" y escribe: "Vendo en la tienda física y quiero vender por internet antes de Navidad". Si olvida marcar la casilla de privacidad, el aviso le dice exactamente qué hacer, sin borrar lo que escribió. Al enviar ve "Tu solicitud de presupuesto ha llegado" y el estudio encuentra una línea nueva en `data/solicitudes.jsonl`, con la fecha en UTC.

**Ejemplo 2. Un corte de conexión al enviar.** Jorge, gerente de una asesoría, envía el formulario desde el tren y la conexión se corta antes de recibir respuesta. Ve el mensaje de fallo, con lo escrito intacto, y vuelve a pulsar el botón. El formulario reenvía la misma clave: si el primer envío sí había llegado, el servidor responde `200` (`duplicada: true`) sin guardarlo otra vez; si no había llegado, lo guarda ahora (`201`). En los dos casos el estudio recibe una sola solicitud.

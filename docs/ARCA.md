# Facturación electrónica ARCA (Banderas)

La app emite **Factura A, Factura B, Nota de Crédito A y Nota de Crédito B** (y **Factura / Nota de Crédito M** si ARCA no habilitó al emisor para clase A) contra el web service de ARCA (WSFEv1) con un único emisor: el CUIT de Banderas. Además valida CUITs contra el **padrón de ARCA** (constancia de inscripción).

- Configuración: **Administración → Facturación ARCA** (`/publimar/administracion/arca`, solo admin).
- Emisión: botón **Facturar en ARCA** en el detalle de una orden o de una venta de Banderas, botón **Facturar** en cada venta sin facturar de la lista de ventas, y al **terminar una venta nueva** (Nueva Venta del panel y Punto de Venta): antes de guardarla se pregunta **Facturar / Facturar luego** (`FacturarVentaPrompt`). Facturando, la venta se guarda recién al confirmar la emisión (`registerDoc` de `EmitirFacturaDialog`) y enseguida se emite contra ella: ARCA factura contra el documento guardado. Si se cancela antes, no queda nada registrado; si la venta se guardó pero ARCA rechazó, queda registrada sin factura y se reintenta ahí o desde la lista. "Facturar luego" guarda la venta en el momento, sin factura, y se factura desde la lista.
- Quién: emiten los roles superuser, admin y banderas (`src/lib/arca/roles.ts`); a los demás no se les ofrece.
- Código: `src/lib/arca/` (servidor en `src/lib/arca/server/`), rutas en `src/app/api/arca/`, componentes en `src/components/arca/`.

## 1. Trámite en ARCA (titular del CUIT o contador)

Hace falta clave fiscal nivel 3 del CUIT de Banderas o, si es una sociedad, de quien la representa. Banderas tiene que ser **Responsable Inscripto** (es la condición que emite A y B). Confirmá también que no esté en el régimen de "A con leyenda" o "M" (RG 1575).

**De quién es el certificado.** Una persona jurídica no tiene clave fiscal propia: opera a través de su Administrador de Relaciones (una persona física), que entra con su clave fiscal y elige *actuar en representación de* la empresa.

- **Producción**: todo el trámite se hace **actuando como la empresa**, así que el certificado es de la empresa: el CSR lleva el CUIT del emisor (campo *CUIT del certificado*) y no hay delegación entre CUITs. ARCA identifica al dueño por el `serialNumber` del CSR.
- **Homologación (WSASS)**: el certificado sale a nombre de **quien entra con su clave fiscal** (en una SRL, el socio gerente — p. ej. MDQ Publishot SRL la valida Hugo Froilán Giardini con su CUIT personal). Por eso ahí el CSR se genera con el *CUIT de quien entra a ARCA* y se autoriza a la empresa como *CUIT representada*.

La app factura siempre con el CUIT del emisor (`Auth.Cuit`), así que el CUIT del certificado y el del emisor pueden ser distintos. En producción también se puede usar un certificado personal con delegación (la pantalla lo detecta y cambia las instrucciones), pero lo normal es el de la empresa.

### Homologación (pruebas, sin validez fiscal)
1. En la app: Administración → Facturación ARCA → cargar y **guardar** CUIT y razón social → en la tarjeta *Homologación*, cargar el **CUIT de quien entra a ARCA** y **Generar CSR** (se descarga un `.csr`). WSASS rechaza el CSR si ese CUIT no es el del usuario logueado.
2. En ARCA, adherir el servicio **WSASS – Autogestión Certificados Homologación** (Administrador de Relaciones de Clave Fiscal → Adherir servicio).
3. En WSASS: *Nuevo certificado* → pegar el CSR → copiar el certificado que devuelve.
4. En WSASS: *Crear autorización a servicio* para ese certificado con los servicios **wsfe** y **ws_sr_constancia_inscripcion**. Si el certificado es de una persona y factura una empresa, en *CUIT representada* va el CUIT de la empresa.
5. En la app: pegar el certificado en la tarjeta *Homologación* → **Guardar certificado** → **Probar**. Si WSASS no deja autorizar a la empresa como representada, tildar *Facturar las pruebas con el CUIT del certificado* (solo existe en homologación; en producción siempre factura el emisor).

### Producción
1. En la app: tarjeta *Producción* → dejar en *CUIT del certificado* el CUIT de la empresa → **Generar CSR**.
2. En ARCA, **actuando en representación de la empresa** → **Administración de Certificados Digitales** (si no aparece, adherirlo como la empresa) → agregar alias → subir el CSR → descargar el `.crt`.
3. En ARCA, como la empresa → **Administrador de Relaciones de Clave Fiscal** → *Nueva relación* → *Representado* = la empresa → ARCA → WebServices → el servicio → *Representante*: Buscar → el certificado (computador fiscal) con el alias creado → Confirmar. Hacerlo para **dos** servicios:
   - **Facturación Electrónica** (wsfe).
   - **Consulta de constancia de inscripción** (ws_sr_constancia_inscripcion).

   Sin este paso el login falla con `coe.notAuthorized: Computador no autorizado a acceder al servicio`. Tarda unos minutos en impactar.
4. En ARCA → **Administración de Puntos de Venta y Domicilios** → nuevo punto de venta con sistema **"Factura Electrónica – Monotributo / Responsable Inscripto – Web Services"**. Tiene que ser distinto del que se usa en *Comprobantes en línea* y **de uso exclusivo de la app**: ARCA numera por CUIT + punto de venta + tipo, y si otro sistema emite en el mismo, las numeraciones chocan.
5. En la app: pegar el `.crt` en la tarjeta *Producción*, cargar el punto de venta, elegir **Producción** como ambiente → **Guardar** → **Probar**.

Homologación y producción usan certificados distintos: uno cruzado falla con `cms.cert.untrusted`. El certificado vence (normalmente a los 2 años): la pantalla muestra la fecha y avisa 30 días antes. Para renovarlo se repite el paso de producción.

## 2. Variables de entorno

| Variable | Para qué |
|---|---|
| `ARCA_ENCRYPTION_KEY` | 32 bytes en base64 (`openssl rand -base64 32`). Cifra la clave privada del certificado y los tickets de acceso en Firestore. Si se pierde, hay que generar un CSR nuevo. |
| `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Ya existentes (firebase-admin). |
| `ARCA_CRON_SECRET` | Opcional. Secreto del barrido programado de comprobantes sin terminar (ver §5). |

## 3. Cómo factura la app

- **A quién**: por defecto se usan los datos del documento (CUIT y dirección de la orden/venta) o la ficha del cliente. También se puede elegir una de las **otras razones sociales** del cliente, **Consumidor final · Factura B** (sin identificar) o cargar **otro CUIT o DNI**. Si la venta no tiene cliente ni CUIT, arranca en consumidor final; para Factura A se **busca el cliente** en el mismo cuadro (o se tipea el CUIT) y, al emitir, el cliente elegido queda **vinculado a la venta** (`linkClientToSale`). Si el CUIT no se validó en ARCA en los últimos 30 días, se consulta solo.
- **Letra**: sale de la condición frente al IVA del receptor.

  | Condición | Comprobante | CondicionIVAReceptorId | Leyenda en el PDF |
  |---|---|---|---|
  | IVA Inscripto | A (o M) | 1 | — |
  | Monotributo | A (o M) | 6 | RG 5003: "El crédito fiscal discriminado en el presente comprobante, sólo podrá ser computado a efectos del Régimen de Sostenimiento e Inclusión Fiscal para Pequeños Contribuyentes de la Ley Nº 27.618" |
  | IVA Exento | B | 4 | Transparencia Fiscal (RG 5614) con IVA contenido |
  | IVA No Alcanzado | B | 15 | Transparencia Fiscal |
  | Consumidor Final | B | 5 | Transparencia Fiscal |

  **Factura M**: si ARCA rechaza una Factura A con el error 10000 (el CUIT no está habilitado para clase A), la app la reintenta como Factura M (tipo 51, con la leyenda "OPERACIÓN SUJETA A RETENCIÓN") y lo recuerda en el emisor: las siguientes salen M directamente. Cuando ARCA habilite la clase A, se vuelve desde el aviso de la pantalla de configuración. El receptor no puede tener el mismo CUIT que el emisor.
- **Cuánto**: un **pago registrado** de la orden (queda marcado como facturado y no se puede volver a facturar ni editar), **lo pendiente**, **el total con detalle de ítems** (solo si no hay nada facturado) o un **monto libre**. En el total, el detalle son los ítems de la venta; con **Cambiar el concepto** se reemplaza por una sola línea (cantidad 1, por el total) con el texto que escriba quien factura, hasta 1000 caracteres. El mismo cuadro de texto define la descripción en los otros alcances. Nunca más que lo pendiente: total − facturado + notas de crédito.
- Los montos se toman con **IVA incluido (21%)**; el neto y el IVA se calculan para que cierren al centavo.
- **Notas de crédito**: desde cada factura ARCA (botón ↶). Una factura no se anula: se emite una NC que la referencia (`CbtesAsoc`), del tipo que le corresponde (A → 3, B → 8, M → 53) y en el mismo punto de venta. Anular toda la factura libera los pagos que incluía para volver a facturarlos. También se puede acreditar un monto parcial. Una NC en curso bloquea emitir otra sobre la misma factura; solo una NC ya autorizada cuenta como factura anulada.
- La factura emitida se agrega a la orden **y** a la venta vinculada.

## 4. Padrón: qué devuelve ARCA

`getPersona_v2` devuelve razón social (o apellido y nombre), tipo de persona, estado de la clave fiscal, domicilio fiscal, impuestos y actividades, y la categoría de monotributo si corresponde. La **condición frente al IVA no viene directa**: se deduce de los impuestos (20 monotributo, 30 IVA, 32 IVA exento). Sin IVA ni monotributo se propone Consumidor Final (persona humana) o No Alcanzado (sociedad), marcado como "a confirmar".

## 5. Detalles técnicos

### Ticket de acceso (WSAA) — `server/ticket.ts`

ARCA emite **un solo ticket (TA) por certificado y servicio**, dura ~12 h y, mientras esté vigente, rechaza otro login con `coe.alreadyAuthenticated`.

- El TA se guarda cifrado en `arcaConfig/ticket_<ambiente>_<servicio>` (nunca en memoria: cada instancia serverless haría su propio login y chocarían).
- **Un solo login a la vez**: lock `arcaConfig/lock_wsaa_<ambiente>_<servicio>`; bajo el lock se relee el TA y solo entonces se pide uno nuevo.
- Se renueva **5 minutos antes** de vencer. Si el login responde `alreadyAuthenticated`, se reusa el guardado mientras le quede más de 1 minuto.
- **El TA guardado no se borra nunca** (ni al cambiar el certificado): borrarlo deja a la app sin facturar hasta que venza. Cada TA guarda la huella del certificado con el que se pidió; si el certificado cambió, se pide otro.
- El SDK (`@arcasdk/core` 2.x) no hace login por su cuenta: recibe un `ticketStorage` que siempre devuelve un TA vigente.
- `token` y `sign` no se loguean.

### Emisión — `server/emit.ts` y `server/authorize.ts`

1. **Reserva de la operación.** En una transacción sobre la orden/venta (o la factura, si es una NC) se valida el monto contando también los comprobantes sin terminar y se crea `arcaInvoices/{requestId}` en `pending`. Dos disparos simultáneos (doble clic, dos pestañas, un reintento) no obtienen dos CAE por lo mismo. El `requestId` lo genera el diálogo: reintentar con el mismo id retoma el comprobante.
2. **Numeración sin duplicados.** Con el lock `arcaConfig/lock_<ambiente>_<pv>_<tipo>`: `FECompUltimoAutorizado` + 1 → ese número se **guarda en el comprobante (`numeroReservado`) antes de enviar** → `FECAESolicitar` con el número explícito. En todo reintento primero se resuelve la reserva: si el último autorizado ya alcanzó ese número se consulta `FECompConsultar` y, si coincide fecha, importe y documento, **se adopta ese CAE** en vez de pedir otro. La reserva solo se borra con un rechazo definitivo.
3. **Lectura de la respuesta.** Es rechazo si `Resultado = R`, si no hay CAE o si hay errores; se miran los errores de cabecera y las observaciones del detalle (el 10000 llega solo ahí).
4. **Errores.**
   - Definitivos (no se reintentan): rechazos de negocio (10000, 10005, 10069…) y fallas de login `cms.*` / `LoginFault` / `notAuthorized` (certificado vencido, par certificado-clave incorrecto, ambiente cruzado).
   - Transitorios (se reintentan): timeouts, respuestas vacías o 5xx, 10016/10048 después de consultar el número, y `alreadyAuthenticated` (se resuelve reusando el TA).
5. **Reintentos.** Dentro del mismo request: hasta 2 reintentos (2 s y 5 s). Lo que siga fallando queda en estado `error` y **cuenta como facturado** para no emitir dos veces. Se retoma:
   - reintentando desde el mismo diálogo (mismo `requestId`);
   - al facturar otra vez el mismo documento (primero se consulta en ARCA: se adopta si ya salió, se descarta si no);
   - desde **Administración → Facturación ARCA**, que lista los comprobantes sin terminar con *Reintentar* y *Descartar*;
   - con el barrido `POST /api/arca/reconciliar`.
6. **Aplicación.** El comprobante autorizado se agrega a `facturas[]` de la orden y de la venta y se marcan los pagos. Es idempotente (`aplicado`): si la función muere después de que ARCA autorizó, el siguiente intento lo completa.

**Estados** de `arcaInvoices`: `pending` (emitiéndose), `authorized` (con CAE), `rejected` (rechazo definitivo, el número no se usó), `error` (sin respuesta clara; conserva `numeroReservado`).

**Fecha** del comprobante: hoy en hora de Argentina (no UTC), fijada al reservar el número.

### Barrido programado (opcional)

La emisión acá la dispara una persona y no un cobro automático, así que el barrido no es imprescindible: los comprobantes sin terminar se ven y se retoman desde la pantalla. Para que además se retomen solos, crear un job de **Cloud Scheduler** cada 10 minutos:

```
POST https://<dominio>/api/arca/reconciliar
Header: x-arca-cron-secret: <ARCA_CRON_SECRET>
```

Barre todos los comprobantes `pending`/`error` (saltea los que se están emitiendo y los que reintentar no arregla).

### Otros

- **Colecciones**: `arcaConfig` (emisor, certificados, tickets, locks) y `arcaInvoices` (comprobantes: copia de emisor y receptor al emitir, importes, CAE, estado). Solo las escribe el servidor (firebase-admin). El PDF se arma con la copia guardada, no con los datos actuales.
- **RG 5616**: desde el 01/12/2026 ARCA rechaza comprobantes sin `CondicionIVAReceptorId`. La app lo manda siempre.
- **Concepto**: siempre `1` (productos). Servicios (`2`) exigiría `FchServDesde`, `FchServHasta` y `FchVtoPago`: hay que agregarlo para facturar Vía Pública.
- **Pendiente de confirmar con el contador**: el texto exacto de la leyenda RG 5003, la leyenda de la Factura M, el umbral de Factura B a consumidor final sin identificar (configurable en la pantalla) y el código 32 (IVA exento) del padrón, que conviene verificar con una consulta real en homologación.

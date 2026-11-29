# Nómina — Express Session + PostgreSQL

API de autenticación y nómina con Express, Express Session y PostgreSQL. El
frontend es una SPA con Vite + React + React Router. React sirve `/login`, el
panel (`/`, `/dashboard`), todas las pantallas de gestión y `/mi-cuenta`. Ya no
hay frontend vanilla, rutas `/legacy` ni recuperación de contraseña: si no
existe build de React, las páginas responden 503 indicando cómo generarlo.

La autorización se resuelve siempre en servidor: la identidad sale de la cookie
`sid` HttpOnly y los perfiles/permisos se revalidan contra PostgreSQL en cada
petición. El cliente nunca envía `userId`, `profileId` ni banderas de permiso.

---

## 1. Requisitos y configuración

- Node.js 18+ y PostgreSQL.
- Copia `.env.example` a `.env` y completa `DB_PASSWORD`.

```bash
cp .env.example .env
npm install
```

Variables importantes:

| Variable | Uso |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión a PostgreSQL |
| `SESSION_SECRET` | Firma de la sesión (obligatoria en producción, mínimo 16 caracteres) |
| `JWT_SECRET` | Firma de refresh tokens HS256 (obligatoria en producción, mínimo 32 caracteres) |
| `NODE_ENV` | `development` para laboratorio; `production` activa la validación de secretos |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Política de cookies; en HTTP/LAN usar `false` / `lax` |
| `TRUST_PROXY` | `false` si el servidor está expuesto directamente; `1` detrás de un proxy |
| `CORS_ORIGIN` | Orígenes externos permitidos (separados por coma). Vacío = solo mismo origen |

---

## 2. Base de datos

### Base existente

Si la base ya tenía las tablas creadas manualmente, marca el estado actual para
que el runner no intente reaplicar migraciones ya ejecutadas:

```bash
npm run db:baseline
npm run db:migrate
```

### Base nueva

```bash
npm run db:migrate
```

`db:migrate` ejecuta los scripts en orden fijo y registra cada uno en
`schema_migrations`:

1. `database/schema.sql`
2. `database/security.sql`
3. `database/security_advanced.sql`
4. `database/payroll.sql`
5. `database/migrations/001_payment_model.sql`
6. `database/migrations/002_nomina_venezolana.sql`
7. `database/migrations/003_mail_outbox.sql`
8. `database/migrations/004_empleados_crear.sql`
9. `database/migrations/005_portal_empleado.sql`
10. `database/migrations/006_integridad_datos.sql`
11. `database/migrations/007_editar_empleado.sql`
12. `database/migrations/008_solicitudes_prestamo.sql`

Un script ya aplicado se omite. Si el archivo cambió después de aplicarse, el
runner se detiene con un error: las migraciones aplicadas no se modifican, se
crea una nueva.

### Cuenta inicial (sin datos demo)

```bash
SEED_ADMIN_EMAIL=tu@correo.com SEED_ADMIN_PASSWORD=tu-clave npm run db:bootstrap-admin
```

Ya no existen cuentas de demostración. El registro público crea únicamente el
perfil `empleado`; el comando anterior crea un administrador solo si se
proporcionan credenciales explícitas. `SEED_ADMIN_NAME` es opcional (por defecto
`Administrador`). El script **nunca** sobreescribe la contraseña de un usuario
existente y, con `NODE_ENV=production`, exige además `ALLOW_ADMIN_SEED=true`.

### Purga de datos demo históricos

```bash
node database/purgeDemo.js --dry-run   # solo informa
npm run db:purge-demo                  # elimina usuarios y empleados ficticios
```

Se conserva para limpiar bases antiguas. Borra credenciales conocidas, sesiones,
tokens y empleados `DEMO-001` a `DEMO-004` con sus cálculos; conserva catálogos,
perfiles y datos reales. También se ejecuta automáticamente al migrar, salvo
que se pase `--with-demo` explícitamente.

---

## 3. Arranque

```bash
npm start          # o: npm run dev (nodemon)
```

El servidor escucha en `0.0.0.0` y muestra un solo enlace al arrancar. Esa misma
URL sirve para todos: el personal administrativo entra al panel y los empleados
son redirigidos automáticamente a `/mi-cuenta`.

| Uso | URL |
|---|---|
| Acceso único (administrativos y empleados) | `http://192.168.31.74:3000/` |

Las rutas `/empleados`, `/prenomina`, `/nomina`, `/bonos`, etc. se alcanzan desde
la navegación del panel. El login es único y está en React (`/login`); no hay
opción de recuperación de contraseña. Desde la misma PC también funciona
`http://localhost:3000/`.

### Frontend React

```bash
npm run build:react   # genera frontend/dist (ignorado por Git)
npm run dev:react     # servidor Vite para trabajo local
```

Express sirve el build desde `frontend/dist` y monta sus assets en `/assets`.
El router usa `BrowserRouter`: `/login` es público; `/`, `/dashboard`,
`/empleados`, `/prenomina`, `/nomina`, `/bonos`, `/horas-extra`, `/tiempo`,
`/prestamos`, `/conceptos`, `/despidos`, `/reportes` y `/correos` exigen sesión
de gestión; `/mi-cuenta` exige el perfil `empleado`. El
sidebar, la topbar, la navegación inferior, el selector de periodo, el panel y
todas las pantallas son React. La hoja de estilos y la capa compartida de API e
iconos viven en `frontend/src` (`styles.css`, `apiCore.js`, `uiCore.js`). Las
preferencias de columnas, densidad y filas por
página de empleados se guardan en `localStorage`; el token de acceso y el CSRF
siguen en memoria/meta, nunca en `localStorage`.

El panel administrativo usa el mismo frontend en escritorio y móvil: el menú
lateral pasa a un cajón deslizante por debajo de 1024 px, las rejillas se
simplifican a una columna por debajo de 860 px y las tablas se convierten en
tarjetas etiquetadas por debajo de 600 px. El portal del empleado es mobile-first
y comparte la misma hoja de estilos.

`npm run start:prod` ya **no fuerza** `NODE_ENV=production`: el entorno se toma
de `.env`. Para un despliegue real HTTPS configura `NODE_ENV=production`,
`SESSION_SECRET`, `JWT_SECRET`, `DB_PASSWORD`, `TRUST_PROXY=1` y
`COOKIE_SECURE=true`.

---

## 4. Perfiles

| Perfil | Alcance |
|---|---|
| `admin` | Todo, incluido cerrar nómina y administrar empleados |
| `editor` | Todo excepto cerrar nómina |
| `viewer` | Solo consultas; `POST /api/payroll/despidos` devuelve 403 |
| `empleado` | Únicamente su propia información del portal móvil |

El registro público (`POST /api/auth/register`) **siempre** asigna `empleado`.
Enviar `profiles: ["admin"]` (o `editor`/`viewer`) devuelve `403`. Los perfiles
de gestión los asigna un administrador directamente en PostgreSQL.

Un usuario con perfil `empleado` es redirigido a `/mi-cuenta`; el personal de
gestión ve el panel en `/`. Las páginas privadas se entregan solo con sesión
válida y revalidada.

### Cómo entra un empleado

Registrar un empleado **no crea usuario**. Para habilitarlo, el administrador
abre **Correos → Correo y acceso del empleado**, elige la ficha, escribe el
correo y asigna la contraseña. Esa acción crea un `users` con la **misma
persona** del empleado y el perfil `empleado`, que es lo que valida
`/mi-cuenta`. El formulario de **Empleados** ya no gestiona ni el correo ni la
clave: solo corrige la ficha y el salario. El empleado entra después en
`/login` con el correo y la contraseña asignados desde Correos.

En esa misma pantalla se puede cambiar el correo y/o la contraseña cuando ya
existe acceso; dejar la contraseña vacía conserva la actual. Ambos valores se
guardan en una sola transacción, de modo que la ficha y la cuenta del portal
quedan siempre sincronizadas.

Un registro público con perfil `empleado` que no esté vinculado a una ficha
recibe `403` en `/mi-cuenta`; el administrador puede reutilizarlo desde
**Correos**, que lo vincula a la persona correcta y resetea su clave.

### Solicitudes de préstamo

Desde **Mi cuenta → Préstamos** el empleado envía monto, número de cuotas
(máximo 24) y un motivo opcional. La solicitud nace `PENDIENTE` y **llega a la
bandeja del panel** en **Préstamos → Solicitudes pendientes**; el contador del
menú también avisa de las solicitudes por revisar. `admin`/`editor` pueden
aprobar (eligen el periodo de inicio y se generan cuotas mensuales
consecutivas) o rechazar (con motivo). `viewer` solo puede consultar. El
empleado ve el estado final y la respuesta en su portal. El usuario del portal
nunca puede enviar una solicitud para otro empleado: la ficha se resuelve desde
la sesión.

---

## 5. Rutas principales

### Autenticación

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/auth/profiles` | Perfiles activos |
| POST | `/api/auth/register` | Registro público (perfil `empleado`) |
| POST | `/api/auth/login` | Iniciar sesión |
| GET | `/api/auth/session` | Sesión actual |
| POST | `/api/auth/logout` | Cerrar sesión |
| POST | `/api/auth/refresh` | Renovar access token JWT |
| GET | `/api/protected` | Ruta privada de ejemplo |

### Nómina y portal

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/api/dispatcher` | Operaciones de negocio por subsistema/clase/método (incluye `Empleados.actualizar`) |
| GET | `/api/payroll/pdf/recibo` | Recibo PDF del empleado |
| GET | `/api/payroll/pdf/reporte` | Reporte PDF del periodo |
| GET | `/api/payroll/periodos` | Listar periodos de nómina |
| POST | `/api/payroll/periodos` | Crear periodo mensual abierto (`admin`/`editor`) |
| POST | `/api/payroll/empleados/:id/acceso` | Crear/actualizar correo y acceso al portal (`admin`/`editor`) |
| POST | `/api/payroll/despidos` | Registrar despido (`admin`/`editor`) |
| GET | `/api/portal/mi-cuenta` | Datos del empleado en sesión |
| POST | `/api/portal/prestamos/solicitudes` | Empleado solicita su propio préstamo |
| GET | `/api/payroll/prestamos/solicitudes` | Bandeja de solicitudes pendientes (solo gestión) |
| POST | `/api/payroll/prestamos/solicitudes/:id/resolver` | Aprobar o rechazar (`admin`/`editor`) |
| GET | `/api/outbox` | Bandeja de correos (solo gestión) |

Todas las mutaciones requieren la cabecera `X-CSRF-Token`, que el frontend
obtiene de `GET /api` y de la respuesta de login.

En la pantalla de empleados, `admin`/`editor` pueden usar **Editar** para
corregir la ficha y asignar o cambiar el salario base; el registro anterior
queda como compensación `INACTIVA` en el historial. En el Panel pueden crear
el periodo mensual que falta antes de calcular la prenómina.

---

## 6. Seguridad

- CSP con `script-src 'self'`; no hay `onclick` inline. La SPA React usa
  manejadores declarativos (`onSubmit`, `onClick`), sin código inline en el HTML.
- CSRF con comparación en tiempo constante en las mutaciones.
- JWT con `algorithms: ['HS256']` y secreto obligatorio en producción.
- Revalidación de usuario, persona y perfiles contra PostgreSQL en cada petición.
- Bloqueo por intentos fallidos con contador atómico y reinicio tras expirar.
- Errores 500 genéricos: el detalle queda en el log del servidor.
- CORS restringido al mismo origen (incluida la IP de la LAN) o a `CORS_ORIGIN`.

---

## 7. Pruebas

```bash
npm test
```

`tests/runTests.js` ejecuta las suites:

- `Security.test.js` — mapas de permisos, denegación prevalente, revocaciones.
- `Dispatcher.test.js` — sesión, errores y operaciones reales.
- `BusinessLayer.test.js` — capa de negocio y validaciones.
- `PayrollCalculator.test.js` — percepciones, deducciones y neto.
- `EmployeePortal.test.js` — acceso del empleado a su propia información.
- `LoanRequests.test.js` — solicitud, validación, bandeja y decisión de préstamos.
- `DatabaseIntegrity.test.js` — integridad de tablas, secuencias y migraciones.
- `FrontendUX.test.js` — interfaz accesible sin manejadores inline.
- `ReactFrontend.test.js` — dependencias, router, shell, panel, login, CSRF,
  ausencia de recuperación y servir el build React sin el respaldo vanilla.
- `SecurityRegression.test.js` — registro seguro, revalidación y viewer sin
  mutaciones.

Estado actual: **124/124 pruebas en verde**. El Bloque 6A añade búsqueda
server-side, filtros compartibles en la URL, skeletons y contadores `aria-live`;
el Bloque 6B añade el stepper del flujo de nómina, la paleta `Ctrl/Cmd + K` y el
aviso de modo consulta; el Bloque 6C añade microcopies, errores junto al campo y
`caption` accesible en las tablas; el Bloque 6D añade aprobación en masa, el 6E
columnas/densidad/tamaño de página y orden por cabecera, y el 6F navegación
inferior en móvil. El ciclo de préstamos añade la solicitud del empleado, la
bandeja de aprobaciones y el seguimiento del estado en ambos frentes. El portal
del empleado usa navegación lateral y rejilla de contenido en escritorio; la
barra inferior queda reservada para móvil y tablet. El panel permite elegir el
periodo desde su tarjeta principal y sincroniza esa selección con el resto de
pantallas. La migración React añade pruebas que cubren dependencias, entry de
Vite, router protegido, shell, panel, login con CSRF, todas las rutas de gestión,
el cálculo y cierre de nómina, los catálogos, los reportes, el portal del
empleado y el servidor sirviendo solo el build React.

---

## 8. Estructura relevante

```text
server/
  app.js                    arranque, CSP, CSRF, CORS, sesión
  start.js                  arranque explicito (no fuerza NODE_ENV)
  routes/                   authRoutes, pageRoutes, payrollRoutes
  controllers/              authController
  services/                 Session, pdfService, EmployeePortalService
  config/                   database, session, environment
  src/
    security/               Security, perfiles, guardas, política de registro
    repositories/           SecurityRepository, PayrollRepository
    dispatcher/             Server, MethodRegistry, registerMethods
    middleware/             authMiddleware, requireSession
    business/               calculo y operaciones de nomina
frontend/                   SPA React (Vite, Router, login, shell)
  vite.config.mjs           proxy /api y /mi-cuenta, salida dist/
  index.html                entry Vite (sin CDN ni JS inline)
  src/                      App, LoginPage, AppShell, DashboardPage, session,
                            apiCore, uiCore, styles.css, pages/, portal/
  dist/                     build generado (ignorado por Git)
database/
  schema.sql, security.sql, security_advanced.sql, payroll.sql
  runSql.js, runMigrations.js, purgeDemo.js, seed.js
  migrations/001..008
tests/
```

---

## 9. Trabajo pendiente

Todos los bloques del plan original y del plan de UX están completos:

- ~~**BD:** idempotencia de la migración 002, secuencia de `method`, columnas
  legacy, periodos `SEMANAL` y el aporte `APORTE_PATRONAL_SSO`.~~ Resuelto en la
  migración `006_integridad_datos.sql`.
- ~~**UX móvil:** foco visible, objetivos táctiles de 44 px, fallos de logout y
  refresh visibles en pantalla.~~ Resuelto en el Bloque 4.
- ~~**Calidad:** tests de integración contra PostgreSQL, ARIA y paginación.~~
  Resuelto en el Bloque 5.
- ~~**Bloque 6A:** búsqueda server-side, filtros compartibles en `#/empleados?...`,
  skeletons y contadores accesibles.~~ Resuelto.
- ~~**Bloque 6B:** stepper `Periodo → Salarios → Prenómina → Aprobación → Cierre`,
  paleta `Ctrl/Cmd + K` y modo consulta visible.~~ Resuelto.
- ~~**Bloque 6C:** microcopies humanas, errores con `aria-invalid`/`aria-describedby`
  y `caption` en tablas.~~ Resuelto.

- ~~**Bloque 6D:** aprobación en masa de bonos, horas extra y tiempo con casillas
  y barra flotante accesible.~~ Resuelto.
- ~~**Bloque 6E:** columnas, densidad y tamaño de página guardados en el
  navegador; orden por cabecera validado en servidor.~~ Resuelto.
- ~~**Bloque 6F:** navegación inferior fija en móvil con acceso al menú.~~
  Resuelto.

No queda trabajo pendiente de la lista original. La migración React continúa
por fases: la fase 1 ya cubre login, shell, navegación y panel; las siguientes
trasladarán empleados, prenómina, nómina, bonos, horas extra, tiempo, préstamos,
reportes y correo. Los cambios están sin commitear a petición del usuario.

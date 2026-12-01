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

- Node.js `^20.19.0 || >=22.12.0` (requisito de Vite 8). Probado con Node 26.
- PostgreSQL 14+ (probado con PostgreSQL 18).
- Copia `.env.example` a `.env` y completa `DB_PASSWORD` y los secretos.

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
| `NODE_ENV` | `development` para laboratorio; `production` exige HTTPS, secretos fuertes y proxy |
| `COOKIE_SECURE`, `COOKIE_SAMESITE` | Cookies; HTTP/LAN: `false` / `lax`; producción: `true` / `lax` |
| `TRUST_PROXY` | `false` en HTTP directo; `1` detrás de un proxy HTTPS |
| `CORS_ORIGIN` | Orígenes externos permitidos (separados por coma). Vacío = solo mismo origen |

Con `NODE_ENV=production` el servidor **no arranca** si `COOKIE_SECURE` no es
`true` o si `TRUST_PROXY` está desactivado. Es una protección deliberada: la
cookie de sesión solo debe viajar por HTTPS.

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

El rol configurado en `DB_USER` debe existir y poder crear objetos en `public`.
Para producción, crea un rol dedicado sin superusuario y úsalo en `.env`; no
ejecutes la aplicación como `postgres`. Para una base local puedes usar tu
usuario administrador solo durante la creación inicial.

```sql
CREATE ROLE nomina_app LOGIN PASSWORD 'una-clave-larga';
GRANT CONNECT ON DATABASE login_session_db TO nomina_app;
GRANT USAGE, CREATE ON SCHEMA public TO nomina_app;
```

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
13. `database/migrations/009_remove_password_recovery.sql`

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
todas las pantallas son React. El código está separado por capas: `app/` (router
y shell), `application/` (operaciones de negocio del cliente), `infrastructure/`
(`api.js`, `apiCore.js`, `session.jsx`, `periods.js`) y `presentation/` (login,
panel, páginas y portal). La hoja de estilos vive en `frontend/src/styles.css`.
Las preferencias de columnas, densidad y filas por página de empleados se
guardan en `localStorage`; el token de acceso y el CSRF siguen en memoria/meta,
nunca en `localStorage`.

El panel administrativo usa el mismo frontend en escritorio y móvil: el menú
lateral pasa a un cajón deslizante por debajo de 1024 px, las rejillas se
simplifican a una columna por debajo de 860 px y las tablas se convierten en
tarjetas etiquetadas por debajo de 600 px. El portal del empleado es mobile-first
y comparte la misma hoja de estilos.

`npm run start:prod` ya **no fuerza** `NODE_ENV=production`: el entorno se toma
de `.env`. Para un despliegue real HTTPS, genera el build y arranca con la
configuración de producción:

```bash
npm ci                 # incluye devDependencies (Vite)
npm run build:react
NODE_ENV=production COOKIE_SECURE=true TRUST_PROXY=1 COOKIE_SAMESITE=lax npm start
```

El servidor rechaza el arranque en producción si faltan los secretos, si
`COOKIE_SECURE` no es `true` o si `TRUST_PROXY` está desactivado. Termina TLS en
un proxy inverso (Nginx, Caddy, etc.) y reenvía a `127.0.0.1:3000`; no expongas
ese puerto directamente a Internet.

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

Estado actual: **129/129 pruebas en verde**. Las suites cubren seguridad y
regresiones, dispatcher, capa de negocio, cálculo de nómina, portal del empleado,
préstamos, integridad de la base de datos, UX accesible y el frontend React
(router, shell, login con CSRF y ausencia de recuperación de contraseña).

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
    services/               portal, préstamos, correo, PDF y sesión
    utils/                  utilidades compartidas (dinero, etc.)
frontend/                   SPA React (Vite, Router, login, shell)
  vite.config.mjs           proxy /api y /mi-cuenta, salida dist/
  index.html                entry Vite (sin CDN ni JS inline)
  src/
    app/                    App, AppShell y navegación
    application/            operaciones de negocio del cliente
    infrastructure/         api, apiCore, sesión y periodos
    presentation/           login, panel, páginas y portal
    styles.css              hoja de estilos compartida
  dist/                     build generado (ignorado por Git)
database/
  schema.sql, security.sql, security_advanced.sql, payroll.sql
  runSql.js, runMigrations.js, purgeDemo.js, seed.js
  migrations/001..009
tests/
```

---

## 9. Despliegue

Checklist mínimo para publicar:

1. Crear un rol dedicado de PostgreSQL, sin superusuario, y transferirle la
   propiedad de tablas, vistas y secuencias. No uses `postgres` para la app.
2. Generar secretos nuevos y guardarlos solo en `.env`: `SESSION_SECRET`
   (mínimo 16 caracteres), `JWT_SECRET` (mínimo 32) y `DB_PASSWORD`. Rota
   cualquier secreto que haya estado en Git.
3. Configurar `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=1` y
   `COOKIE_SAMESITE=lax` (mismo origen) o `none` (orígenes distintos).
4. Ejecutar `npm ci`, `npm run build:react` y `npm run db:migrate` antes de
   arrancar. El build es obligatorio: sin `frontend/dist` las páginas responden
   503.
5. Terminar TLS en un proxy inverso (Nginx, Caddy, etc.), reenviar a
   `127.0.0.1:3000` y no exponer ese puerto directamente.
6. Verificar `/login`, `/api` y un login real contra HTTPS; revisar los logs del
   proxy y del servidor.

`frontend/dist`, `.env` y `node_modules` están ignorados por Git. El pipeline
debe instalar devDependencies para compilar Vite y conservar el build entre
despliegues.

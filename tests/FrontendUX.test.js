'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const frontendDir = path.join(__dirname, '..', 'frontend');
const reactDir = path.join(frontendDir, 'src');
const serverDir = path.join(__dirname, '..', 'server');

function frontend(...segments) {
    return fs.readFileSync(path.join(frontendDir, ...segments), 'utf8');
}

function src(...segments) {
    return fs.readFileSync(path.join(reactDir, ...segments), 'utf8');
}

function server(...segments) {
    return fs.readFileSync(path.join(serverDir, ...segments), 'utf8');
}

// Las aserciones de UX leen el código real desde las capas de frontend/src.
// Las rutas heredadas se conservan solo como puentes de compatibilidad.
function read(...segments) {
    const key = segments.join('/');
    if (key === 'css/style.css') return src('styles.css');
    if (key === 'js/api.js') return src('infrastructure', 'apiCore.js');
    if (key === 'js/ui.js') return src('presentation', 'uiCore.js');
    throw new Error(`Ruta sin equivalente React: ${key}`);
}

test('no hay manejadores inline en el HTML', () => {
    for (const file of ['index.html', 'dist/index.html']) {
        const markup = frontend(...file.split('/'));
        assert.equal(/\son[a-z]+\s*=/i.test(markup), false, `${file} contiene un manejador inline`);
    }
});

test('el foco de teclado es visible', () => {
    const css = read('css', 'style.css');
    assert.match(css, /:focus-visible\s*\{[^}]*outline:/);
    assert.match(css, /box-shadow:\s*0 0 0 3px var\(--primary-ring\)/);
});

test('los controles tactiles alcanzan 44 px', () => {
    const css = read('css', 'style.css');
    assert.match(css, /@media\s*\(hover:\s*none\),\s*\(pointer:\s*coarse\)/);
    assert.match(css, /min-height:\s*44px/);
    assert.match(css, /min-width:\s*44px/);
});

test('un refresh fallido se muestra antes de volver al login', () => {
    const api = read('js', 'api.js');
    assert.match(api, /setSessionErrorHandler/);
    assert.match(api, /handleSessionExpired/);
    assert.match(api, /session-error-banner/);
    assert.doesNotMatch(api, /setAccessToken\(null\);\s*if \(window\.location\.pathname/);
});

test('el logout no redirige cuando el servidor responde un error', () => {
    const session = src('infrastructure', 'session.jsx');
    assert.match(session, /!result \|\| \(!result\.ok && result\.status !== 401\)/);
    assert.match(session, /'Logout'/);
    assert.doesNotMatch(session, /finally\s*\{[\s\S]{0,120}window\.location\.replace\('\/login'\)/);

    const portal = src('presentation', 'pages', 'EmployeePortalPage.jsx');
    assert.match(portal, /await logout\(\);/);
    assert.match(portal, /setLoggingOut\(false\)/);
});

test('las tablas se convierten en tarjetas en pantallas estrechas', () => {
    const css = read('css', 'style.css');
    assert.match(css, /@media \(max-width: 600px\)/);
    assert.match(css, /content:\s*attr\(data-label\)/);
    assert.match(css, /\.table\s*\{\s*display:\s*block;\s*min-width:\s*0;/);

    const ui = read('js', 'ui.js');
    assert.match(ui, /export function labelTableCells/);
    assert.match(ui, /labelTableCells\(overlay\)/);
});

test('el menu lateral se contrae y se expande con animacion visible', () => {
    const css = read('css', 'style.css');

    assert.match(css, /\.app-shell\s*\{[\s\S]{0,300}transition:\s*grid-template-columns 160ms/);
    assert.doesNotMatch(css, /grid-template-columns 280ms/);
    assert.match(css, /\.app-shell\.is-collapsed\s*\{[\s\S]{0,120}grid-template-columns:\s*76px/);
    assert.match(css, /\.app-shell\.is-collapsed \.sidebar-toggle svg\s*\{[\s\S]{0,120}rotate\(180deg\)/);
    assert.match(css, /max-width:\s*0;[\s\S]{0,200}opacity:\s*0/);
    assert.match(css, /@media \(max-width: 1024px\)[\s\S]*is-collapsed \.nav-item span/);
});

test('el sidebar no muestra la marca ni el subtitulo del sistema', () => {
    const shell = src('app', 'AppShell.jsx');

    assert.doesNotMatch(shell, /sidebar-brand/);
    assert.doesNotMatch(shell, /brand-mark/);
    assert.doesNotMatch(shell, /Gestión de personal/);
});

test('los encabezados de gestion no muestran titulo ni subtitulo', () => {
    const pages = [
        'PrenominaPage.jsx',
        'NominaPage.jsx',
        'ReportesPage.jsx',
        'BonosPage.jsx',
        'OvertimePage.jsx',
        'TiempoPage.jsx',
        'PrestamosPage.jsx',
        'EmployeesPage.jsx',
        'DespidosPage.jsx',
        'ConceptosPage.jsx'
    ];

    for (const page of pages) {
        const source = src('presentation', 'pages', page);
        assert.doesNotMatch(source, /<PageHeader\s+title=/);
        assert.doesNotMatch(source, /<PageHeader\s+title="[^"]+"\s+subtitle=/);
    }

    assert.doesNotMatch(src('presentation', 'pages', 'CorreosPage.jsx'), /<PageHeader\s+title="[^"]+"\s+subtitle=/);

    const components = src('presentation', 'components.jsx');
    assert.match(components, /\{title && <h2>\{title\}<\/h2>\}/);
});

test('la navegacion y los tabs exponen estado accesible', () => {
    const shell = src('app', 'AppShell.jsx');
    assert.match(shell, /aria-expanded=\{!collapsed\}/);
    assert.match(shell, /aria-expanded=\{mobileOpen\}/);
    assert.match(shell, /aria-current=\{active \? 'page' : undefined\}/);

    const tabs = src('presentation', 'portal', 'PortalTabs.jsx');
    assert.match(tabs, /role="tablist"/);
    assert.match(tabs, /aria-selected=\{selected\}/);
    assert.match(tabs, /data-tab=\{tab\.id\}/);

    const panel = src('presentation', 'portal', 'PortalPanel.jsx');
    assert.match(panel, /role="tabpanel"/);
});

test('las listas grandes se paginan en el cliente y en el servidor', () => {
    const components = src('presentation', 'components.jsx');
    assert.match(components, /aria-label="Paginación de resultados"/);
    assert.match(components, /className="pagination-size"/);

    const employees = src('presentation', 'pages', 'EmployeesPage.jsx');
    assert.match(employees, /useSearchParams\(\)/);
    assert.match(employees, /<Pagination/);

    const repository = server('src', 'repositories', 'PayrollRepository.js');
    assert.match(repository, /getEmployeesPage/);

    const service = server('src', 'services', 'MailOutboxService.js');
    assert.match(service, /paginado/);
});

test('el portal no anuncia exito cuando la actualizacion fallo', () => {
    const source = src('presentation', 'pages', 'EmployeePortalPage.jsx');
    assert.match(source, /const updated = await loadAccount\(\{ silent: true \}\)/);
    assert.match(source, /if \(updated\) toast\('Datos actualizados\.'/);
});

test('la busqueda de empleados viaja al servidor y se refleja en la URL', () => {
    const api = read('js', 'api.js');
    assert.match(api, /busqueda = ''/);
    assert.match(api, /estado, limite, offset, paginado, busqueda, orden, direccion/);

    const employees = src('presentation', 'pages', 'EmployeesPage.jsx');
    assert.match(employees, /useSearchParams\(\)/);
    assert.match(employees, /id="employee-search"/);
    assert.match(employees, /setParams\(next\)/);
    assert.match(employees, /busqueda: search/);

    const methods = server('src', 'dispatcher', 'registerMethods.js');
    assert.match(methods, /optionalTextParam\(data, 'busqueda'\)/);

    const business = server('src', 'business', 'Empleados.js');
    assert.match(business, /busqueda = null/);
});

test('la carga usa skeletons y los contadores anuncian cambios', () => {
    const uiJsx = src('presentation', 'ui.jsx');
    assert.match(uiJsx, /export function SkeletonBlock/);

    const ui = read('js', 'ui.js');
    assert.match(ui, /export function skeletonBlock/);
    assert.match(ui, /role="status" aria-live="polite"/);

    const dashboard = src('presentation', 'DashboardPage.jsx');
    assert.match(dashboard, /<SkeletonBlock rows=\{7\} \/>/);

    const employees = src('presentation', 'pages', 'EmployeesPage.jsx');
    assert.match(employees, /id="employee-count" aria-live="polite"/);

    const css = read('css', 'style.css');
    assert.match(css, /\.skeleton-card/);
    assert.match(css, /\.skeleton-row/);
});

test('el movil evita el auto-zoom y respeta el area segura', () => {
    const css = read('css', 'style.css');
    assert.match(css, /@media \(max-width: 600px\)[\s\S]{0,600}font-size:\s*16px/);
    assert.match(
        css,
        /padding:\s*16px 12px calc\(36px \+ env\(safe-area-inset-bottom\)\)/
    );
});

test('el panel guia el flujo de nomina con pasos accesibles', () => {
    const dashboard = src('presentation', 'DashboardPage.jsx');
    assert.match(dashboard, /function buildFlowSteps/);
    assert.match(dashboard, /aria-current=\{current \? 'step' : undefined\}/);
    assert.match(dashboard, /className="stepper"/);
    assert.match(dashboard, /aria-disabled="true"/);

    const css = read('css', 'style.css');
    assert.match(css, /\.stepper\s*\{/);
    assert.match(css, /\.stepper-item\.is-current/);
});

test('los errores de formulario se asocian al campo', () => {
    const dashboard = src('presentation', 'DashboardPage.jsx');
    assert.match(dashboard, /htmlFor="period-code"/);
    assert.match(dashboard, /aria-invalid=\{Boolean\(periodErrors\.periodo\)\}/);
    assert.match(
        dashboard,
        /aria-describedby=\{periodErrors\.periodo \? 'period-code-error' : undefined\}/
    );

    const dialogs = src('presentation', 'pages', 'employeeDialogs.jsx');
    assert.match(dialogs, /aria-invalid=\{Boolean\(form\.errors\.codigo\)\}/);

    const components = src('presentation', 'components.jsx');
    assert.match(components, /id=\{`\$\{htmlFor\}-error`\}/);

    const css = read('css', 'style.css');
    assert.match(css, /\[aria-invalid="true"\]/);

    const ui = read('js', 'ui.js');
    assert.match(ui, /role="\$\{type === 'error' \? 'alert' : 'status'\}"/);
});

test('las tablas reciben un caption accesible', () => {
    const ui = read('js', 'ui.js');
    assert.match(ui, /document\.createElement\('caption'\)/);
    assert.match(ui, /caption\.className = 'sr-only'/);
    assert.match(ui, /table\.prepend\(caption\)/);
});

test('los codigos y estados se muestran con texto humano', () => {
    const ui = read('js', 'ui.js');
    assert.match(ui, /APORTE_PATRONAL_SSO: 'Aporte patronal SSO'/);
    assert.match(ui, /PENDIENTE: 'Esperando aprobación'/);
    assert.match(ui, /export function formatPeriodCode/);
    assert.match(ui, /Semana \$\{part\.slice\(1\)\}/);

    const dashboard = src('presentation', 'DashboardPage.jsx');
    assert.match(dashboard, /periodLabel\(period\)/);
});

test('la paleta de comandos se abre con Ctrl/Cmd+K sin JS inline', () => {
    const shell = src('app', 'AppShell.jsx');
    assert.match(shell, /aria-keyshortcuts="Control\+K Meta\+K"/);
    assert.match(shell, /event\.ctrlKey \|\| event\.metaKey/);
    assert.match(shell, /role="listbox"/);
    assert.match(shell, /className="command-option"/);
    assert.match(shell, /className="readonly-chip"/);
    assert.equal(/\son[a-z]+\s*=/i.test(frontend('index.html')), false);

    const css = read('css', 'style.css');
    assert.match(css, /\.command-list\s*\{/);
    assert.match(css, /\.readonly-chip\s*\{/);
});

test('las aprobaciones en masa usan casillas y una barra accesible', () => {
    const bulk = src('presentation', 'pages', 'BulkApprovalTable.jsx');
    assert.match(bulk, /export function useBulkSelection/);
    assert.match(bulk, /className="bulk-bar"/);
    assert.match(bulk, /id="bulk-count" aria-live="polite"/);
    assert.match(bulk, /data-bulk-approve=\{kind\}/);
    assert.match(bulk, /onClear/);

    const css = read('css', 'style.css');
    assert.match(css, /\.bulk-bar\s*\{/);
    assert.match(css, /\.bulk-bar\[hidden\]/);
});

test('la tabla admite orden, columnas, densidad y tamano de pagina', () => {
    const employees = src('presentation', 'pages', 'EmployeesPage.jsx');
    assert.match(employees, /const PREFS_KEY = 'nomina\.ui\.prefs'/);
    assert.match(employees, /density-\$\{prefs\.density\}/);
    assert.match(employees, /aria-sort=\{active \? \(direction === 'ASC' \? 'ascending' : 'descending'\) : 'none'\}/);
    assert.match(employees, /className="th-sort"/);
    assert.match(employees, /aria-label="Configurar columnas, densidad y tamaño de pagina"/);
    assert.match(employees, /id="pref-density"/);

    const css = read('css', 'style.css');
    assert.match(css, /\.th-sort\s*\{/);
    assert.match(css, /\.density-compact \.table th/);

    const repository = server('src', 'repositories', 'PayrollRepository.js');
    assert.match(repository, /EMPLOYEE_SORT_COLUMNS/);
    assert.match(repository, /employeeOrderClause\(orden, direccion\)/);
    assert.doesNotMatch(repository, /\$\{orden\}/);
});

test('el servidor sirve el build React sin depender de la carpeta client', () => {
    const app = server('app.js');
    assert.match(app, /path\.join\(__dirname, '\.\.', 'frontend', 'dist'\)/);
    assert.match(app, /app\.use\('\/assets', express\.static\(path\.join\(REACT_DIST, 'assets'\)/);
    assert.doesNotMatch(app, /CLIENT_DIR|PUBLIC_DIR/);

    const routes = server('routes', 'pageRoutes.js');
    assert.match(routes, /REACT_INDEX/);
    assert.match(routes, /router\.get\(MANAGEMENT_PATHS, managementPage\)/);
    assert.doesNotMatch(routes, /CLIENT_DIR|PUBLIC_DIR|\/legacy/);
});

test('el movil tiene navegacion inferior con acceso al menu', () => {
    const shell = src('app', 'AppShell.jsx');
    assert.match(shell, /className="bottom-nav"/);
    assert.match(shell, /className="bottom-nav-item"/);
    assert.match(shell, /aria-label="Ver más secciones"/);

    const css = read('css', 'style.css');
    assert.match(css, /\.bottom-nav\s*\{/);
    assert.match(
        css,
        /@media \(max-width: 720px\)[\s\S]{0,1200}grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/
    );
});

test('la pantalla de login ya no ofrece cuentas demo', () => {
    const files = [
        'index.html',
        'src/app/App.jsx',
        'src/presentation/LoginPage.jsx',
        'src/presentation/pages/EmployeePortalPage.jsx'
    ];

    for (const file of files) {
        const source = frontend(...file.split('/'));
        assert.doesNotMatch(source, /ana@example\.com|empleado@example\.com|password123/i, file);
    }
    assert.match(src('presentation', 'LoginPage.jsx'), /¿Eres empleado\?/);
});

test('el administrador corrige empleados y gestiona correo y acceso desde Correos', () => {
    const dialogs = src('presentation', 'pages', 'employeeDialogs.jsx');
    assert.match(dialogs, /PayrollApi\.updateEmployee\(\{ empleadoId: employee\.id, \.\.\.data \}\)/);
    assert.match(dialogs, /if \(edit\) data\.correo = employee && employee\.correo/);
    assert.doesNotMatch(dialogs, /EmployeeAccessDialog|grantEmployeeAccess|Correo \(opcional\)/);

    const correos = src('presentation', 'pages', 'CorreosPage.jsx');
    assert.match(correos, /Correo y acceso del empleado/);
    assert.match(correos, /id="employee-access-email-form"/);
    assert.match(correos, /PayrollApi\.saveEmployeeAccess\(\{/);

    const dashboard = src('presentation', 'DashboardPage.jsx');
    assert.match(dashboard, /id="create-period-form"/);
    assert.match(dashboard, /Api\.createPeriod\(/);
    assert.match(dashboard, /onSubmit=\{createPeriod\}/);

    const api = read('js', 'api.js');
    assert.match(api, /operation\(1, 48, data\)/);
    assert.match(api, /request\('\/payroll\/periodos', \{[\s\S]{0,160}method: 'POST'/);
    assert.match(api, /saveEmployeeAccess/);
    assert.doesNotMatch(api, /grantEmployeeAccess/);

    const routes = server('routes', 'payrollRoutes.js');
    assert.match(
        routes,
        /router\.post\('\/api\/payroll\/periodos', requireSession, requireWrite/
    );
    assert.match(
        routes,
        /router\.post\('\/api\/payroll\/empleados\/:empleadoId\/acceso', requireSession, requireWrite/
    );

    const repository = server('src', 'repositories', 'PayrollRepository.js');
    assert.match(repository, /async upsertEmployeeUser\(\{ empleadoId, passwordHash = null, correo = null \}\)/);
    assert.match(repository, /correoActualizado/);
    assert.match(repository, /accesoCreado/);
});

test('el ciclo de solicitud de prestamos no usa manejadores inline', () => {
    const tabs = src('presentation', 'portal', 'PortalTabs.jsx');
    assert.match(tabs, /data-tab=\{tab\.id\}/);

    const loans = src('presentation', 'portal', 'LoansPanel.jsx');
    assert.match(loans, /id="loan-request-form"/);
    assert.match(loans, /onSubmit=\{handleSubmit\}/);
    assert.match(loans, /Api\.requestLoan\(/);
    assert.match(loans, /loans\.solicitudes/);

    const page = src('presentation', 'pages', 'PrestamosPage.jsx');
    assert.match(page, /data-approve-loan=\{item\.id\}/);
    assert.match(page, /data-reject-loan=\{item\.id\}/);
    assert.match(page, /data-reject-note=\{item\.id\}/);
    assert.match(page, /Api\.resolveLoanRequest\(/);

    const api = read('js', 'api.js');
    assert.match(api, /requestLoan\(\{ monto, cuotas, motivo/);
    assert.match(api, /listLoanRequests\(\)/);
    assert.match(api, /resolveLoanRequest\(loanId/);

    const routes = server('routes', 'payrollRoutes.js');
    assert.match(
        routes,
        /router\.post\('\/api\/portal\/prestamos\/solicitudes', requireSession/
    );
    assert.match(
        routes,
        /router\.get\('\/api\/payroll\/prestamos\/solicitudes', requireSession, requirePrivileged/
    );
    assert.match(
        routes,
        /router\.post\('\/api\/payroll\/prestamos\/solicitudes\/:id\/resolver', requireSession, requireWrite/
    );
});

test('el portal del empleado tiene una estructura de escritorio', () => {
    const css = read('css', 'style.css');
    assert.match(css, /@media \(min-width: 960px\)/);
    assert.match(css, /grid-template-areas:\s*"header header"\s*"nav main"/);
    assert.match(css, /grid-template-columns:\s*248px minmax\(0, 1fr\)/);
    assert.match(css, /\.portal-tabs\s*\{[\s\S]{0,500}grid-area: nav/);
    assert.match(css, /\[data-panel="prestamos"\]/);
    assert.match(css, /grid-template-columns: repeat\(4, minmax\(0, 1fr\)\)/);

    const tabs = src('presentation', 'portal', 'PortalTabs.jsx');
    assert.equal((tabs.match(/id: '(resumen|recibos|movimientos|prestamos)'/g) || []).length, 4);
});

test('el panel usa un selector de periodo y no muestra titulo ni accesos rapidos', () => {
    const dashboard = src('presentation', 'DashboardPage.jsx');
    const css = read('css', 'style.css');

    assert.doesNotMatch(dashboard, /Vista general de la nomina, pendientes y accesos rapidos/);
    assert.doesNotMatch(dashboard, /Periodo destacado/);
    assert.doesNotMatch(dashboard, /Accesos rapidos/);
    assert.doesNotMatch(dashboard, /quick-actions/);
    assert.match(dashboard, /className="dashboard-actions"/);
    assert.match(dashboard, /id="dashboard-period"/);
    assert.match(dashboard, /const changePeriod = async code =>/);
    assert.match(css, /\.dashboard-actions/);
    assert.match(css, /\.period-spotlight select/);
    assert.doesNotMatch(css, /\.quick-action/);
});

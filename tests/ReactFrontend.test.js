'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');

function read(...segments) {
    return fs.readFileSync(path.join(root, ...segments), 'utf8');
}

test('el frontend React declara Vite, React Router y estilos compartidos', () => {
    const pkg = JSON.parse(read('package.json'));

    assert.ok(pkg.dependencies.react);
    assert.ok(pkg.dependencies['react-dom']);
    assert.ok(pkg.dependencies['react-router-dom']);
    assert.ok(pkg.devDependencies.vite);
    assert.ok(pkg.devDependencies['@vitejs/plugin-react']);
    assert.match(pkg.scripts['build:react'], /vite build/);
    assert.match(pkg.scripts['dev:react'], /vite/);

    const vite = read('frontend', 'vite.config.mjs');
    assert.match(vite, /@vitejs\/plugin-react/);
    assert.match(vite, /outDir:\s*'dist'/);
    assert.match(vite, /'\/api'/);
    assert.doesNotMatch(vite, /\/legacy/);

    const main = read('frontend', 'src', 'main.jsx');
    assert.match(main, /'\.\/styles\.css'/);
    assert.match(main, /createRoot/);
    assert.match(main, /<App\s*\/>/);

    const api = read('frontend', 'src', 'infrastructure', 'api.js');
    const ui = read('frontend', 'src', 'presentation', 'ui.jsx');
    assert.match(api, /from '\.\/apiCore\.js'/);
    assert.match(ui, /from '\.\/uiCore\.js'/);
});

test('el entry de Vite usa un root local y no depende de CDN', () => {
    const html = read('frontend', 'index.html');

    assert.match(html, /<div id="root"><\/div>/);
    assert.match(html, /src="\/src\/main\.jsx"/);
    assert.equal(/\son[a-z]+\s*=/i.test(html), false);
    assert.doesNotMatch(html, /https?:\/\//i);
});

test('el router React protege el panel y conserva /login', () => {
    const app = read('frontend', 'src', 'app', 'App.jsx');

    assert.match(app, /BrowserRouter/);
    assert.match(app, /<Route path="\/login" element=\{<LoginPage \/>\}/);
    assert.match(app, /<Route index element=\{<DashboardPage \/>\}/);
    assert.match(app, /<Route path="dashboard" element=\{<DashboardPage \/>\}/);
    assert.match(app, /RequireSession/);
    assert.match(app, /<Navigate to="\/" replace \/>/);

    const session = read('frontend', 'src', 'infrastructure', 'session.jsx');
    assert.match(session, /SessionProvider/);
    assert.match(session, /Api\.getSession\(\)/);
    assert.match(session, /initCsrfToken\(\)/);
    assert.match(session, /window\.location\.replace\('\/mi-cuenta'\)/);
    assert.match(session, /window\.location\.replace\('\/login'\)/);
    assert.match(session, /toast\(/);
});

test('el shell React replica sidebar, topbar y navegacion movil', () => {
    const shell = read('frontend', 'src', 'app', 'AppShell.jsx');
    const nav = read('frontend', 'src', 'app', 'navigation.js');

    assert.match(shell, /className=\{`sidebar/);
    assert.match(shell, /className="topbar"/);
    assert.match(shell, /className="bottom-nav"/);
    assert.match(shell, /aria-keyshortcuts="Control\+K Meta\+K"/);
    assert.match(shell, /readonly-chip/);
    assert.match(shell, /topbar-period/);
    assert.match(shell, /routePath\(/);
    assert.match(shell, /localStorage\.getItem/);

    assert.match(nav, /export const NAV/);
    assert.match(nav, /export const BOTTOM_NAV/);
    assert.match(nav, /export function routePath/);
    assert.match(nav, /return route === 'dashboard' \? '\/' : `\/\$\{route\}`/);
});

test('el panel React conserva periodo, flujo, aprobaciones y reporte', () => {
    const dashboard = read('frontend', 'src', 'presentation', 'DashboardPage.jsx');

    assert.match(dashboard, /id="dashboard-period"/);
    assert.match(dashboard, /PayrollApi\.getNominalStatus/);
    assert.match(dashboard, /PayrollApi\.approveBonus/);
    assert.match(dashboard, /PayrollApi\.approveOvertime/);
    assert.match(dashboard, /PayrollApi\.approveTimeEntry/);
    assert.match(dashboard, /Api\.downloadPayrollReport/);
    assert.match(dashboard, /function FlowStepper/);
    assert.match(dashboard, /routePath\('bonos'\)/);
    assert.match(dashboard, /routePath\('nomina'\)/);
});

test('el login React usa la API real y prepara el CSRF', () => {
    const login = read('frontend', 'src', 'presentation', 'LoginPage.jsx');

    assert.match(login, /Api\.login\(/);
    assert.match(login, /initCsrfToken\(\)/);
    assert.match(login, /setCsrfToken\(/);
    assert.match(login, /setAccessToken\(/);
    assert.match(login, /landingPath\(/);
    assert.match(login, /auth-body/);
    assert.doesNotMatch(login, /\/recuperar/);
    assert.doesNotMatch(login, /\/legacy\/login/);
});

test('la capa API resincroniza el CSRF y reintenta una mutacion', () => {
    const api = read('frontend', 'src', 'infrastructure', 'apiCore.js');

    assert.match(api, /async function request\(path, options = \{\}, _retry = false, _csrfRetry = false\)/);
    assert.match(api, /const \{ _noAuth, _noRefresh, \.\.\.fetchOptions \} = options;/);
    assert.match(api, /response\.status === 403 && !_csrfRetry && \/csrf\/i/);
    assert.match(
        api,
        /await initCsrfToken\(\);\s*return request\(path, options, _retry, true\)/
    );
    assert.match(api, /async dispatch\(operation\) \{/);
    assert.match(api, /if \(!getCsrfToken\(\)\) await initCsrfToken\(\);/);
});

test('ya no existe la opcion de recuperar contraseña', () => {
    const app = read('frontend', 'src', 'app', 'App.jsx');
    const login = read('frontend', 'src', 'presentation', 'LoginPage.jsx');
    const api = read('frontend', 'src', 'infrastructure', 'apiCore.js');
    const authRoutes = read('server', 'routes', 'authRoutes.js');
    const pages = read('server', 'routes', 'pageRoutes.js');

    assert.doesNotMatch(app, /recuperar|RecoverPage/);
    assert.doesNotMatch(login, /recuperar/);
    assert.doesNotMatch(api, /auth\/(recover|verify|reset)|recoverPassword|verifyRecovery|resetPassword/);
    assert.doesNotMatch(authRoutes, /auth\/(recover|verify|reset)/);
    assert.doesNotMatch(pages, /\/recuperar/);
});

test('Express sirve el build React y no conserva el frontend vanilla', () => {
    const app = read('server', 'app.js');
    const routes = read('server', 'routes', 'pageRoutes.js');

    assert.match(app, /frontend', 'dist'/);
    assert.match(app, /app\.use\('\/assets', express\.static\(path\.join\(REACT_DIST, 'assets'\)/);
    assert.doesNotMatch(app, /CLIENT_DIR|client[\\/]/);

    assert.match(routes, /REACT_DIST/);
    assert.match(routes, /REACT_INDEX/);
    assert.match(routes, /sendReactIndex/);
    assert.match(routes, /router\.get\(MANAGEMENT_PATHS, managementPage\)/);
    assert.match(routes, /reactIndexAvailable\(\)/);
    assert.doesNotMatch(routes, /CLIENT_DIR|\/legacy|\/recuperar/);
});

test('ningun modulo React depende de la carpeta client', () => {
    function collect(directory) {
        return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
            const full = path.join(directory, entry.name);
            return entry.isDirectory() ? collect(full) : [full];
        });
    }

    const files = collect(path.join(root, 'frontend', 'src'));
    assert.ok(files.length > 0);

    for (const file of files) {
        const source = fs.readFileSync(file, 'utf8');
        assert.doesNotMatch(source, /client[\\/](js|css)/, file);
    }

    const index = read('frontend', 'index.html');
    assert.match(index, /<div id="root"><\/div>/);
});

test('React cubre todas las pantallas de gestion y el portal del empleado', () => {
    const app = read('frontend', 'src', 'app', 'App.jsx');
    const routes = read('server', 'routes', 'pageRoutes.js');

    [
        'empleados',
        'prenomina',
        'nomina',
        'bonos',
        'horas-extra',
        'tiempo',
        'prestamos',
        'conceptos',
        'despidos',
        'reportes',
        'correos'
    ].forEach(route => {
        assert.match(app, new RegExp(`path="${route}"\\s+element=\\{<`));
        assert.match(routes, new RegExp(`'/${route}'`));
    });

    assert.match(app, /path="\/mi-cuenta"/);
    assert.match(app, /RequireEmployeePortal/);
    assert.match(routes, /async function employeePortalPage/);
    assert.match(routes, /\['\/mi-cuenta', '\/mi-cuenta\.html'\]/);
});

test('las pantallas React de catalogos, calculo y reportes usan la API real', () => {
    const employees = read('frontend', 'src', 'presentation', 'pages', 'EmployeesPage.jsx');
    const employeeDialogs = read('frontend', 'src', 'presentation', 'pages', 'employeeDialogs.jsx');
    const prenomina = read('frontend', 'src', 'presentation', 'pages', 'PrenominaPage.jsx');
    const nomina = read('frontend', 'src', 'presentation', 'pages', 'NominaPage.jsx');
    const conceptos = read('frontend', 'src', 'presentation', 'pages', 'ConceptosPage.jsx');
    const despidos = read('frontend', 'src', 'presentation', 'pages', 'DespidosPage.jsx');
    const reportes = read('frontend', 'src', 'presentation', 'pages', 'ReportesPage.jsx');
    const correos = read('frontend', 'src', 'presentation', 'pages', 'CorreosPage.jsx');

    assert.match(employees, /PayrollApi\.listEmployees/);
    assert.match(employees, /useSearchParams/);
    assert.match(employeeDialogs, /PayrollApi\.createEmployee/);
    assert.match(employeeDialogs, /PayrollApi\.updateEmployee/);
    assert.doesNotMatch(employeeDialogs, /grantEmployeeAccess|EmployeeAccessDialog/);
    assert.match(correos, /PayrollApi\.saveEmployeeAccess/);

    assert.match(prenomina, /PayrollApi\.getPayroll/);
    assert.match(prenomina, /PayrollApi\.calculatePayroll/);
    assert.match(prenomina, /Api\.downloadPayrollReport/);
    assert.match(prenomina, /Api\.downloadReceipt/);

    assert.match(nomina, /PayrollApi\.getNominalStatus/);
    assert.match(nomina, /PayrollApi\.closePayroll/);
    assert.match(nomina, /requireCheckbox|checkboxLabel/);

    const bonos = read('frontend', 'src', 'presentation', 'pages', 'BonosPage.jsx');
    const horasExtra = read('frontend', 'src', 'presentation', 'pages', 'OvertimePage.jsx');
    const tiempo = read('frontend', 'src', 'presentation', 'pages', 'TiempoPage.jsx');
    const prestamos = read('frontend', 'src', 'presentation', 'pages', 'PrestamosPage.jsx');

    const recordsApi = read('frontend', 'src', 'application', 'recordsApi.js');

    assert.match(bonos, /PayrollApi\.createBonus/);
    assert.match(bonos, /kind="bonus"/);
    assert.match(horasExtra, /kind="overtime"/);
    assert.match(tiempo, /kind="time"/);
    assert.match(recordsApi, /PayrollApi\.approveBonus/);
    assert.match(recordsApi, /PayrollApi\.approveOvertime/);
    assert.match(recordsApi, /PayrollApi\.approveTimeEntry/);
    assert.match(prestamos, /Api\.resolveLoanRequest/);

    assert.match(conceptos, /Api\.listConcepts/);
    assert.match(conceptos, /Api\.listAportesLey/);
    assert.match(despidos, /Api\.listDespidos/);
    assert.match(despidos, /Api\.createDespido/);
    assert.match(reportes, /Api\.downloadPayrollReport/);
    assert.match(reportes, /Api\.downloadReceipt/);
    assert.doesNotMatch(correos, /listMailOutbox|outbox|Cola de correos/);
    assert.match(correos, /Correo y acceso del empleado/);
});

test('el portal React conserva pestañas, formulario de prestamo y recibos', () => {
    const page = read('frontend', 'src', 'presentation', 'pages', 'EmployeePortalPage.jsx');
    const tabs = read('frontend', 'src', 'presentation', 'portal', 'PortalTabs.jsx');
    const loans = read('frontend', 'src', 'presentation', 'portal', 'LoansPanel.jsx');
    const summary = read('frontend', 'src', 'presentation', 'portal', 'SummaryPanel.jsx');
    const styles = read('frontend', 'src', 'styles.css');

    assert.match(page, /Api\.getPortalAccount/);
    assert.match(page, /initCsrfToken/);
    assert.match(page, /portal-body/);
    assert.match(page, /account\.empleado\.nombre/);
    assert.match(page, /Bienvenido, \$\{employeeName\}/);
    assert.doesNotMatch(page, /Mi nómina|Sistema de nómina/);
    assert.doesNotMatch(page, /portal-brand[\s\S]{0,80}brand-mark/);
    assert.match(page, /documentElement\.classList\.add\('portal-view'\)/);
    assert.match(page, /window\.scrollTo\(\{ top: 0, left: 0, behavior: 'smooth' \}\)/);
    assert.match(styles, /html\.portal-view\s*\{[\s\S]*?scrollbar-gutter:\s*stable/);
    assert.match(tabs, /data-tab/);
    assert.match(tabs, /aria-selected/);
    assert.match(loans, /Api\.requestLoan/);
    assert.match(loans, /loan-estimate/);
    assert.match(loans, /data-submit-loan/);
    assert.match(summary, /Api\.downloadReceipt|onDownload/);
    assert.match(summary, /const totals = data\.totalesPeriodo \|\| \{\};/);
    assert.doesNotMatch(summary, /\btotales\./);
});

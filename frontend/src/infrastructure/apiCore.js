// Cliente HTTP: token, CSRF, reintentos y catálogo de llamadas al API.
// =========================================
// Capa de acceso al API - Sistema de Nomina
// =========================================

// Prefijo base de todas las peticiones.
const BASE = '/api';

// El access token vive solo en memoria. La sesion real viaja por cookie
// HttpOnly y el refresh token se renueva automaticamente al recibir un 401.
let accessToken = null;
let csrfToken = null;
let sessionErrorHandler = null;

// Mensaje mostrado cuando vence la sesión.
const SESSION_EXPIRED_MESSAGE =
    'Tu sesión venció o no se pudo renovar. Inicia sesión de nuevo.';

// Registra el manejador de errores de sesión.
export function setSessionErrorHandler(handler) {
    sessionErrorHandler = typeof handler === 'function' ? handler : null;
}

// Muestra el aviso de error de sesión en pantalla.
function notifySessionError(message) {
    if (sessionErrorHandler) {
        try {
            sessionErrorHandler(message);
            return;
        } catch (error) {
            console.warn('[Sesion]', error);
        }
    }

    let banner = document.getElementById('session-error-banner');
    if (!banner) {
        banner = document.createElement('div');
        banner.id = 'session-error-banner';
        banner.className = 'session-error-banner';
        banner.setAttribute('role', 'alert');
        document.body.appendChild(banner);
    }
    banner.textContent = message;
}

// Avisa y redirige al login cuando vence la sesión.
function handleSessionExpired() {
    notifySessionError(SESSION_EXPIRED_MESSAGE);
    if (!['/login', '/login.html'].includes(window.location.pathname)) {
        setTimeout(() => window.location.replace('/login'), 1200);
    }
}

// Guarda el token de acceso en memoria.
export function setAccessToken(token) {
    accessToken = token || null;
}

// Guarda el token CSRF y actualiza la meta etiqueta.
export function setCsrfToken(token) {
    csrfToken = token || null;
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta) meta.content = csrfToken || '';
}

// Obtiene el token CSRF vigente.
export function getCsrfToken() {
    if (csrfToken) return csrfToken;
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.content : '';
}

// Solicita el token CSRF al servidor.
export async function initCsrfToken() {
    try {
        const { ok, data } = await request('', { _noAuth: true, _noRefresh: true });
        if (ok && data && data.csrfToken) {
            setCsrfToken(data.csrfToken);
        }
        return data;
    } catch (error) {
        // Sin sesion todavia: el token se obtiene al iniciar sesion.
        return null;
    }
}

// Renueva el token de acceso con el refresh token.
async function refreshAccessToken() {
    try {
        const { ok, data } = await request('/auth/refresh', {
            method: 'POST',
            _noAuth: true,
            _noRefresh: true
        });
        if (ok && data && data.accessToken) {
            setAccessToken(data.accessToken);
            return true;
        }
        return false;
    } catch (error) {
        return false;
    }
}

// Ejecuta peticiones con autenticación, CSRF y reintentos.
async function request(path, options = {}, _retry = false, _csrfRetry = false) {
    // No mutar el objeto del llamador: el reintento debe conservar las mismas
    // opciones (incluidas las banderas internas) que la peticion original.
    const { _noAuth, _noRefresh, ...fetchOptions } = options;
    const skipAuth = _noAuth || path === '/auth/refresh';
    const noRefresh = _noRefresh;

    const headers = { ...(fetchOptions.headers || {}) };
    const hasBody = fetchOptions.body !== undefined && fetchOptions.body !== null;

    if (hasBody) {
        headers['Content-Type'] = 'application/json';
    }

    if (!skipAuth && accessToken) {
        headers.Authorization = `Bearer ${accessToken}`;
    }

    const method = fetchOptions.method || 'GET';
    if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
        const token = getCsrfToken();
        if (token) headers['X-CSRF-Token'] = token;
    }

    let response;
    try {
        response = await fetch(BASE + path, {
            ...fetchOptions,
            method,
            headers,
            credentials: 'same-origin',
            body: hasBody ? JSON.stringify(fetchOptions.body) : undefined
        });
    } catch (networkError) {
        return {
            ok: false,
            status: 0,
            data: {
                success: false,
                message: 'No se pudo conectar con el servidor. Verifica tu conexion.'
            },
            headers: {}
        };
    }

    const headersOut = Object.fromEntries(response.headers.entries());

    // El servidor rota/entrega el token CSRF en cada respuesta; mantenerlo
    // sincronizado permite que las mutaciones posteriores pasen la validacion.
    const csrfHeader = response.headers.get('x-csrf-token');
    if (csrfHeader) setCsrfToken(csrfHeader);

    let data = null;
    if (response.status !== 204) {
        try {
            data = await response.json();
        } catch (error) {
            data = null;
        }
    }

    // Un login en otra pestaña (o una sesión regenerada) rota el token CSRF.
    // La respuesta 403 ya trae el token vigente en la cabecera; se sincroniza
    // explícitamente y se reintenta una sola vez para no mostrar un error
    // espurio en operaciones como calcular/cerrar nómina.
    if (response.status === 403 && !_csrfRetry && /csrf/i.test((data && data.message) || '')) {
        await initCsrfToken();
        return request(path, options, _retry, true);
    }

    // Renovar el access token una vez y reintentar la peticion original.
    if (response.status === 401 && !_retry && !skipAuth && !noRefresh) {
        const refreshed = await refreshAccessToken();
        if (refreshed) {
            return request(path, options, true);
        }

        setAccessToken(null);
        handleSessionExpired();
    }

    return { ok: response.ok, status: response.status, data, headers: headersOut };
}

// Pide archivos binarios con renovación de token.
async function requestBlob(path, _retry = false) {
    const headers = {};
    if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

    let response;
    try {
        response = await fetch(BASE + path, { headers, credentials: 'same-origin' });
    } catch (error) {
        return {
            ok: false,
            status: 0,
            data: { message: 'No se pudo conectar con el servidor.' }
        };
    }

    if (response.status === 401 && !_retry) {
        const refreshed = await refreshAccessToken();
        if (refreshed) return requestBlob(path, true);

        setAccessToken(null);
        handleSessionExpired();
    }

    const contentType = response.headers.get('content-type') || '';
    if (!response.ok || !contentType.includes('application/pdf')) {
        let data = null;
        try {
            data = await response.json();
        } catch (error) {
            data = null;
        }
        return {
            ok: false,
            status: response.status,
            data: data || { message: 'No se pudo generar el documento.' }
        };
    }

    return { ok: true, status: response.status, blob: await response.blob() };
}

// Descarga un PDF como archivo del navegador.
async function downloadPdf(path, filename) {
    const result = await requestBlob(path);
    if (!result.ok) {
        return {
            ok: false,
            message: (result.data && result.data.message) || 'No se pudo descargar el PDF.'
        };
    }

    const url = URL.createObjectURL(result.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    return { ok: true };
}

// Rutas REST de autenticación y servicios auxiliares.
export const Api = {
    // Sesion y autenticacion
    getSession() {
        return request('/auth/session', { _noRefresh: true });
    },
    login(userName, password) {
        return request('/auth/login', {
            method: 'POST',
            body: { userName, password },
            _noAuth: true,
            _noRefresh: true
        });
    },
    logout() {
        return request('/auth/logout', {
            method: 'POST',
            _noRefresh: true
        });
    },
    refreshToken() {
        return request('/auth/refresh', {
            method: 'POST',
            _noAuth: true,
            _noRefresh: true
        });
    },

    // Dispatcher de operaciones de nomina
    async dispatch(operation) {
        if (!getCsrfToken()) await initCsrfToken();
        return request('/dispatcher', { method: 'POST', body: operation });
    },

    // Rutas auxiliares del modulo de nomina
    listPeriods() {
        return request('/payroll/periodos');
    },
    createPeriod({ periodo, fechaInicio, fechaFin, fechaPago = null }) {
        return request('/payroll/periodos', {
            method: 'POST',
            body: { periodo, fechaInicio, fechaFin, fechaPago }
        });
    },
    listConcepts({ categoria = null, tipo = null, active = true } = {}) {
        const params = new URLSearchParams();
        if (categoria) params.set('categoria', categoria);
        if (tipo) params.set('tipo', tipo);
        if (active !== null && active !== undefined) params.set('active', String(active));
        const query = params.toString();
        return request(`/payroll/conceptos${query ? `?${query}` : ''}`);
    },
    listAportesLey() {
        return request('/payroll/aportes-ley');
    },
    listDespidos({ employeeId = null, periodo = null } = {}) {
        const params = new URLSearchParams();
        if (employeeId) params.set('employeeId', String(employeeId));
        if (periodo) params.set('periodo', periodo);
        const query = params.toString();
        return request(`/payroll/despidos${query ? `?${query}` : ''}`);
    },
    createDespido(payload) {
        return request('/payroll/despidos', { method: 'POST', body: payload });
    },
    listTimeEntries({ empleadoId = null, estado = null } = {}) {
        const params = new URLSearchParams();
        if (empleadoId) params.set('employeeId', String(empleadoId));
        if (estado) params.set('estado', estado);
        const query = params.toString();
        return request(`/payroll/tiempos${query ? `?${query}` : ''}`);
    },
    // Portal del empleado (la identidad se toma de la sesion)
    getPortalAccount() {
        return request('/portal/mi-cuenta', { _noRefresh: true });
    },
    requestLoan({ monto, cuotas, motivo = '' }) {
        return request('/portal/prestamos/solicitudes', {
            method: 'POST',
            body: { monto, cuotas, motivo }
        });
    },
    listLoanRequests() {
        return request('/payroll/prestamos/solicitudes');
    },
    resolveLoanRequest(loanId, { accion, periodoInicio = null, motivo = null } = {}) {
        return request(`/payroll/prestamos/solicitudes/${encodeURIComponent(loanId)}/resolver`, {
            method: 'POST',
            body: { accion, periodoInicio, motivo }
        });
    },

    // Documentos PDF (se descargan como blob, manteniendo el JWT)
    downloadReceipt({ periodo, empleadoId }) {
        return downloadPdf(
            `/payroll/pdf/recibo?periodo=${encodeURIComponent(periodo)}&empleadoId=${encodeURIComponent(empleadoId)}`,
            `recibo_${periodo}_${empleadoId}.pdf`
        );
    },
    downloadPayrollReport({ periodo }) {
        return downloadPdf(
            `/payroll/pdf/reporte?periodo=${encodeURIComponent(periodo)}`,
            `reporte_nomina_${periodo}.pdf`
        );
    }
};

// IDs de operaciones registrados en PostgreSQL (subsistema 'Nomina')
const SUBSYSTEM_ID = 1;

// Construye la estructura de una operación de nómina.
function operation(classId, methodId, params = {}) {
    return {
        subsystemId: SUBSYSTEM_ID,
        classId,
        methodId,
        params
    };
}

// Operaciones de nómina enviadas por el dispatcher.
export const PayrollApi = {
    // Empleados
    listEmployees({
        estado = 'ACTIVO',
        limite = 200,
        offset = 0,
        paginado = false,
        busqueda = '',
        orden = '',
        direccion = 'ASC'
    } = {}) {
        return Api.dispatch(operation(1, 2, {
            estado, limite, offset, paginado, busqueda, orden, direccion
        }));
    },
    getEmployee(employeeId) {
        return Api.dispatch(operation(1, 3, { empleadoId: employeeId }));
    },
    createEmployee(data) {
        return Api.dispatch(operation(1, 47, data));
    },
    // La operacion 48 se creo en la migracion 007_editar_empleado.sql.
    updateEmployee(data) {
        return Api.dispatch(operation(1, 48, data));
    },
    saveEmployeeAccess({ empleadoId, correo = null, password = '' }) {
        return request(`/payroll/empleados/${encodeURIComponent(empleadoId)}/acceso`, {
            method: 'POST',
            body: { correo, password }
        });
    },

    // Salarios
    getSalary(employeeId) {
        return Api.dispatch(operation(2, 10, { empleadoId: employeeId }));
    },

    // Bonos
    listBonuses({ empleadoId = null, periodo = null } = {}) {
        return Api.dispatch(operation(3, 1, { empleadoId, periodo }));
    },
    createBonus({ empleadoId, periodo, conceptoId, monto, motivo }) {
        return Api.dispatch(operation(3, 32, {
            empleadoId,
            periodo,
            conceptoId,
            monto,
            motivo
        }));
    },
    approveBonus(bonoId) {
        return Api.dispatch(operation(3, 33, { bonoId }));
    },

    // Horas extra
    listOvertime({ empleadoId = null, periodo = null } = {}) {
        return Api.dispatch(operation(4, 4, { empleadoId, periodo }));
    },
    createOvertime({ empleadoId, periodo, fecha, horas, tarifaHora, factor, conceptoId }) {
        return Api.dispatch(operation(4, 37, {
            empleadoId,
            periodo,
            fecha,
            horas,
            tarifaHora,
            factor,
            conceptoId
        }));
    },
    approveOvertime(horasExtraId) {
        return Api.dispatch(operation(4, 38, { horasExtraId }));
    },

    // Tiempo (horas normales)
    createTimeEntry({ empleadoId, fecha, horas, tarifaHora, notas }) {
        return Api.dispatch(operation(27, 45, {
            empleadoId,
            fecha,
            horas,
            tarifaHora,
            notas
        }));
    },
    approveTimeEntry(tiempoId) {
        return Api.dispatch(operation(27, 46, { tiempoId }));
    },

    // Prestamos
    listLoans({ empleadoId = null } = {}) {
        return Api.dispatch(operation(5, 9, { empleadoId }));
    },

    // Prenomina
    calculatePayroll({ periodo, empleadoIds = null } = {}) {
        const params = { periodo };
        if (empleadoIds) params.empleadoIds = empleadoIds;
        return Api.dispatch(operation(6, 7, params));
    },
    getPayroll({ periodo }) {
        return Api.dispatch(operation(6, 8, { periodo }));
    },

    // Nomina definitiva
    getNominalStatus({ periodo }) {
        return Api.dispatch(operation(7, 5, { periodo }));
    },
    closePayroll({ periodo }) {
        return Api.dispatch(operation(7, 6, { periodo, confirmar: true }));
    }
};

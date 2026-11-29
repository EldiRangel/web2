const express = require('express');
const bcrypt = require('bcrypt');
const router = express.Router();
const PayrollPdfService = require('../src/services/PayrollPdfService');
const MailOutboxService = require('../src/services/MailOutboxService');
const EmployeePortalService = require('../src/services/EmployeePortalService');
const LoanRequestService = require('../src/services/LoanRequestService');
const PayrollRepository = require('../src/repositories/PayrollRepository');
const requireSession = require('../middleware/requireSession');
const createProfileGuards = require('../src/security/profileGuards');

const pdfService = new PayrollPdfService();
const mailService = new MailOutboxService();
const repository = new PayrollRepository();
const portalService = new EmployeePortalService(repository);
const loanRequestService = new LoanRequestService(repository);

const guards = createProfileGuards();
const requirePrivileged = guards.requireManagement;
const { requireWrite } = guards;

const PERIODO_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

function isValidPeriodo(periodo) {
    return typeof periodo === 'string' && PERIODO_REGEX.test(periodo);
}

function sendPortalError(res, error) {
    const status = Number(error && error.status) || 500;
    if (status >= 500) console.error('[Portal Empleado]', error);
    return res.status(status).json({
        success: false,
        message: status >= 500
            ? 'No se pudo cargar tu cuenta. Intenta de nuevo.'
            : (error && error.message) || 'No se pudo completar la solicitud.',
        ...(error && error.code ? { code: error.code } : {})
    });
}

function sendRouteError(res, error, context, fallback) {
    const status = Number(error && error.status) || 500;
    if (status >= 500) console.error(`[${context}]`, error);
    return res.status(status).json({
        success: false,
        message: status >= 500 ? fallback : (error && error.message) || fallback,
        ...(error && error.code ? { code: error.code } : {})
    });
}

// ----------------------------------------------------------------------------
// Portal del empleado: solo datos del usuario autenticado
// ----------------------------------------------------------------------------
router.get('/api/portal/mi-cuenta', requireSession, async (req, res) => {
    try {
        const account = await portalService.getAccount(req.securityContext.userId);
        return res.json({ success: true, data: account });
    } catch (error) {
        return sendPortalError(res, error);
    }
});

// El empleado solo puede solicitar para la ficha vinculada a su usuario: el
// servicio resuelve al empleado desde la sesion, nunca desde el cuerpo.
router.post('/api/portal/prestamos/solicitudes', requireSession, async (req, res) => {
    try {
        const { monto, cuotas, motivo } = req.body || {};
        const solicitud = await loanRequestService.solicitar({
            userId: req.securityContext.userId,
            monto,
            cuotas,
            motivo
        });
        return res.status(201).json({
            success: true,
            message: 'Solicitud enviada. Nomina la revisara y te notificara el resultado.',
            data: solicitud
        });
    } catch (error) {
        return sendRouteError(
            res,
            error,
            'Solicitud Prestamo',
            'No se pudo enviar la solicitud. Intenta de nuevo.'
        );
    }
});

// Bandeja de nomina: las solicitudes PENDIENTE llegan aqui para su decision.
router.get('/api/payroll/prestamos/solicitudes', requireSession, requirePrivileged, async (req, res) => {
    try {
        const solicitudes = await loanRequestService.listarPendientes();
        return res.json({ success: true, data: solicitudes });
    } catch (error) {
        return sendRouteError(
            res,
            error,
            'Solicitudes Prestamo',
            'No se pudieron cargar las solicitudes.'
        );
    }
});

router.post('/api/payroll/prestamos/solicitudes/:id/resolver', requireSession, requireWrite, async (req, res) => {
    try {
        const { accion, periodoInicio, motivo } = req.body || {};
        const resuelta = await loanRequestService.resolver({
            loanId: req.params.id,
            accion,
            periodoInicio,
            motivo,
            userId: req.securityContext.userId
        });
        return res.json({
            success: true,
            message: resuelta.estado === 'ACTIVO'
                ? 'Prestamo aprobado. Las cuotas quedaron programadas.'
                : 'Solicitud rechazada. El empleado conserva el registro de la decision.',
            data: resuelta
        });
    } catch (error) {
        return sendRouteError(
            res,
            error,
            'Resolver Solicitud',
            'No se pudo resolver la solicitud. Intenta de nuevo.'
        );
    }
});

// ----------------------------------------------------------------------------
// PDF de recibo individual (Bloque 5)
// ----------------------------------------------------------------------------
router.get('/api/payroll/pdf/recibo', requireSession, async (req, res) => {
    try {
        const { periodo, empleadoId } = req.query;
        if (!isValidPeriodo(periodo) || !empleadoId) {
            return res.status(400).json({
                success: false,
                message: 'periodo debe tener formato YYYY-MM y empleadoId es requerido'
            });
        }

        const requestedEmployeeId = Number(empleadoId);
        if (!Number.isSafeInteger(requestedEmployeeId) || requestedEmployeeId <= 0) {
            return res.status(400).json({
                success: false,
                message: 'empleadoId no es valido'
            });
        }

        if (!guards.hasManagementProfile(req)) {
            const ownEmployee = await portalService.resolveEmployee(req.securityContext.userId);
            if (ownEmployee.id !== requestedEmployeeId) {
                return res.status(403).json({
                    success: false,
                    message: 'Solo puedes descargar tus propios recibos.'
                });
            }
        }

        const pdfBuffer = await pdfService.generarReciboPDF({
            periodo,
            empleadoId: requestedEmployeeId
        });

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="recibo_${periodo}_${empleadoId}.pdf"`,
            'Content-Length': pdfBuffer.length
        });
        res.send(pdfBuffer);
    } catch (error) {
        console.error('[PDF Recibo]', error);
        res.status(500).json({
            success: false,
            message: 'No se pudo generar el recibo. Intenta de nuevo.'
        });
    }
});

// ----------------------------------------------------------------------------
// PDF de reporte de nomina por periodo (Bloque 5)
// ----------------------------------------------------------------------------
router.get('/api/payroll/pdf/reporte', requireSession, requirePrivileged, async (req, res) => {
    try {
        const { periodo } = req.query;
        if (!isValidPeriodo(periodo)) {
            return res.status(400).json({
                success: false,
                message: 'periodo debe tener formato YYYY-MM'
            });
        }

        const pdfBuffer = await pdfService.generarReporteNominaPDF({ periodo });

        res.set({
            'Content-Type': 'application/pdf',
            'Content-Disposition': `attachment; filename="reporte_nomina_${periodo}.pdf"`,
            'Content-Length': pdfBuffer.length
        });
        res.send(pdfBuffer);
    } catch (error) {
        console.error('[PDF Reporte]', error);
        res.status(500).json({
            success: false,
            message: 'No se pudo generar el reporte. Intenta de nuevo.'
        });
    }
});

// ----------------------------------------------------------------------------
// Correos outbox (Bloque 6)
// ----------------------------------------------------------------------------
router.get('/api/mail/outbox', requireSession, requirePrivileged, async (req, res) => {
    try {
        const { estado, limite, offset, paginado } = req.query;
        const correos = await mailService.listar({
            estado,
            limite: limite ? Number(limite) : 100,
            offset: offset ? Number(offset) : 0,
            paginado: paginado === 'true' || paginado === '1'
        });
        return res.json({ success: true, data: correos });
    } catch (error) {
        console.error('[Mail Outbox]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar la cola de correos'
        });
    }
});

router.get('/api/mail/outbox/:id', requireSession, requirePrivileged, async (req, res) => {
    try {
        // TODO: implementar obtener un correo por id con cuerpo completo
        return res.status(501).json({
            success: false,
            message: 'Endpoint no implementado'
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: 'Error al obtener el correo'
        });
    }
});

// ----------------------------------------------------------------------------
// Conceptos de nomina (Bloque 3)
// ----------------------------------------------------------------------------
router.get('/api/payroll/conceptos', requireSession, async (req, res) => {
    try {
        const { categoria, tipo, active } = req.query;
        const conceptos = await repository.listConcepts({
            categoria,
            tipo,
            active: active !== undefined ? active === 'true' : true
        });
        return res.json({ success: true, data: conceptos });
    } catch (error) {
        console.error('[Conceptos]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar conceptos de nomina'
        });
    }
});

router.get('/api/payroll/aportes-ley', requireSession, async (req, res) => {
    try {
        const aportes = await repository.listAportesLey({ active: true });
        return res.json({ success: true, data: aportes });
    } catch (error) {
        console.error('[Aportes Ley]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar aportes de ley'
        });
    }
});

// ----------------------------------------------------------------------------
// Periodos de nomina (soporte de selectores del frontend)
// ----------------------------------------------------------------------------
router.get('/api/payroll/periodos', requireSession, async (req, res) => {
    try {
        const periodos = await repository.listPeriods();
        return res.json({ success: true, data: periodos });
    } catch (error) {
        console.error('[Periodos]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar los periodos de nomina'
        });
    }
});

// viewer y el portal del empleado pueden consultar periodos, pero no crearlos.
router.post('/api/payroll/periodos', requireSession, requireWrite, async (req, res) => {
    try {
        const { periodo, fechaInicio, fechaFin, fechaPago } = req.body || {};
        const creado = await repository.createPeriod({
            periodo,
            fechaInicio,
            fechaFin,
            fechaPago: fechaPago || null
        });

        return res.status(201).json({
            success: true,
            message: `Periodo ${creado.code} creado correctamente`,
            data: creado
        });
    } catch (error) {
        const status = Number(error && error.status) || 500;
        if (status >= 500) console.error('[Crear Periodo]', error);
        return res.status(status).json({
            success: false,
            message: status >= 500
                ? 'No se pudo crear el periodo. Intenta de nuevo.'
                : error.message,
            ...(error && error.code ? { code: error.code } : {})
        });
    }
});

// Correo y acceso al portal del empleado. El usuario se vincula a la misma
// persona del empleado, que es lo que EmployeePortalService valida en /mi-cuenta.
router.post('/api/payroll/empleados/:empleadoId/acceso', requireSession, requireWrite, async (req, res) => {
    const empleadoId = Number(req.params.empleadoId);
    if (!Number.isSafeInteger(empleadoId) || empleadoId <= 0) {
        return res.status(400).json({
            success: false,
            message: 'empleadoId no es valido'
        });
    }

    const { correo, password } = req.body || {};
    const cleanCorreo = correo === undefined || correo === null ? null : String(correo).trim();
    if (cleanCorreo !== null
        && (cleanCorreo.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanCorreo))) {
        return res.status(400).json({
            success: false,
            message: 'El correo electronico del acceso no es valido'
        });
    }
    if (password !== undefined && password !== null && password !== ''
        && (typeof password !== 'string' || password.length < 6 || password.length > 128)) {
        return res.status(400).json({
            success: false,
            message: 'La contraseña debe tener entre 6 y 128 caracteres'
        });
    }

    try {
        const passwordHash = password ? await bcrypt.hash(password, 12) : null;
        const acceso = await repository.upsertEmployeeUser({
            empleadoId,
            correo: cleanCorreo,
            passwordHash
        });

        let message = 'Correo actualizado. El empleado entrara con la nueva direccion.';
        if (acceso.accesoCreado) {
            message = 'Acceso creado. El empleado ya puede iniciar sesion con su correo.';
        } else if (acceso.claveActualizada && acceso.correoActualizado) {
            message = 'Correo y contraseña actualizados. El empleado ya puede iniciar sesion.';
        } else if (acceso.claveActualizada) {
            message = 'Contraseña actualizada. El empleado ya puede iniciar sesion con su correo.';
        }

        return res.status(201).json({
            success: true,
            message,
            data: acceso
        });
    } catch (error) {
        const status = Number(error && error.status) || 500;
        if (status >= 500) console.error('[Acceso Empleado]', error);
        return res.status(status).json({
            success: false,
            message: status >= 500
                ? 'No se pudo guardar el acceso. Intenta de nuevo.'
                : error.message,
            ...(error && error.code ? { code: error.code } : {})
        });
    }
});

// ----------------------------------------------------------------------------
// Registros de tiempo (listado para la bandeja de aprobacion)
// ----------------------------------------------------------------------------
router.get('/api/payroll/tiempos', requireSession, requirePrivileged, async (req, res) => {
    try {
        const { employeeId, estado, limite } = req.query;
        const tiempos = await repository.listTimeEntries({
            empleadoId: employeeId ? Number(employeeId) : null,
            estado: estado || null,
            limit: limite ? Number(limite) : 200
        });
        return res.json({ success: true, data: tiempos });
    } catch (error) {
        console.error('[Tiempos]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar los registros de tiempo'
        });
    }
});

// ----------------------------------------------------------------------------
// Despidos (Bloque 4)
// ----------------------------------------------------------------------------
router.get('/api/payroll/despidos', requireSession, requirePrivileged, async (req, res) => {
    try {
        const { employeeId, periodo } = req.query;
        const despidos = await repository.listDespidos({
            employeeId: employeeId ? Number(employeeId) : null,
            periodo
        });
        return res.json({ success: true, data: despidos });
    } catch (error) {
        console.error('[Despidos]', error);
        return res.status(500).json({
            success: false,
            message: 'Error al consultar despidos'
        });
    }
});

// Mutacion: viewer puede consultar despidos, pero no puede registrarlos.
router.post('/api/payroll/despidos', requireSession, requireWrite, async (req, res) => {
    try {
        const { employeeId, fechaEfecto, motivo, tipoContrato } = req.body || {};
        if (!employeeId || !fechaEfecto || !motivo) {
            return res.status(400).json({
                success: false,
                message: 'employeeId, fechaEfecto y motivo son obligatorios'
            });
        }

        const despido = await repository.createDespido({
            employeeId: Number(employeeId),
            fechaEfecto,
            motivo,
            tipoContrato: tipoContrato || 'FINALIZADO'
        });

        return res.status(201).json({
            success: true,
            message: 'Despido registrado correctamente',
            data: despido
        });
    } catch (error) {
        console.error('[Crear Despido]', error);
        return res.status(500).json({
            success: false,
            message: 'No se pudo registrar el despido. Intenta de nuevo.'
        });
    }
});

module.exports = router;

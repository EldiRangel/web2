'use strict';

const pool = require('../../config/database');
const {
    AppError,
    DatabaseError,
    NotFoundError,
    ConflictError,
    ValidationError
} = require('../errors/AppError');

function toNumber(value) {
    if (value === null || value === undefined) return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
}

function normalizeSearch(value) {
    const text = String(value || '').trim().slice(0, 100);
    if (!text) return null;
    // Escapar comodines para que la busqueda sea literal.
    return text.replace(/[\\%_]/g, char => `\\${char}`);
}

// Solo estas columnas pueden usarse en ORDER BY: nunca se interpola texto del
// cliente directamente en la consulta.
const EMPLOYEE_SORT_COLUMNS = {
    nombre: 'p.name',
    codigo: 'e.employee_code',
    puesto: 'e.position',
    departamento: 'e.department',
    fechaIngreso: 'e.hire_date',
    estado: 'e.status'
};

function employeeOrderClause(orden, direccion) {
    const column = EMPLOYEE_SORT_COLUMNS[orden] || EMPLOYEE_SORT_COLUMNS.codigo;
    const direction = String(direccion || '').toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    return `ORDER BY ${column} ${direction}, e.id ASC`;
}

function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

function sum(values) {
    return values.reduce((total, value) => total + Number(value || 0), 0);
}

function toIso(value) {
    if (!value) return null;
    return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

const LOAN_REQUEST_SELECT = `
    SELECT l.id,
           l.employee_id,
           e.employee_code,
           p.name AS employee_name,
           l.principal,
           l.balance,
           l.installment_amount,
           l.requested_installments,
           l.request_note,
           l.decision_note,
           l.status,
           l.start_period_id,
           spp.code AS start_period_code,
           TO_CHAR(l.created_at, 'YYYY-MM-DD') AS created_on
      FROM employee_loans l
      INNER JOIN employees e ON e.id = l.employee_id
      INNER JOIN person p ON p.id = e.person_id
      LEFT JOIN pay_periods spp ON spp.id = l.start_period_id`;

function mapLoanRequest(row) {
    if (!row) return null;
    return {
        id: row.id,
        employeeId: row.employee_id,
        employeeCode: row.employee_code,
        employeeName: row.employee_name,
        principal: toNumber(row.principal),
        balance: toNumber(row.balance),
        installmentAmount: toNumber(row.installment_amount),
        requestedInstallments: row.requested_installments === null
            ? null
            : Number(row.requested_installments),
        requestNote: row.request_note,
        decisionNote: row.decision_note,
        status: row.status,
        startPeriodId: row.start_period_id,
        startPeriodCode: row.start_period_code,
        createdOn: row.created_on
    };
}

/**
 * Acceso a datos del modelo de nomina definido en database/payroll.sql.
 *
 * Todos los metodos usan consultas parametrizadas. Las operaciones que
 * modifican varias tablas se ejecutan dentro de una transaccion con bloqueo
 * del periodo para evitar calculos o cierres concurrentes.
 */
class PayrollRepository {
    constructor({ db = pool } = {}) {
        this.db = db;
    }

    async _query(sql, params = []) {
        try {
            return await this.db.query(sql, params);
        } catch (error) {
            throw new DatabaseError(error);
        }
    }

    async _withTransaction(callback) {
        let client;

        try {
            client = await this.db.connect();
        } catch (error) {
            throw new DatabaseError(error);
        }

        try {
            await client.query('BEGIN');
            const result = await callback(client);
            await client.query('COMMIT');
            return result;
        } catch (error) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                // La transaccion pudo no haber iniciado.
            }

            if (error instanceof AppError) {
                throw error;
            }
            throw new DatabaseError(error);
        } finally {
            client.release();
        }
    }

    async getPeriodByCode(code) {
        const result = await this._query(
            `SELECT id,
                    code,
                    period_type,
                    TO_CHAR(start_date, 'YYYY-MM-DD')   AS start_date,
                    TO_CHAR(end_date, 'YYYY-MM-DD')     AS end_date,
                    TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date,
                    status
             FROM pay_periods
             WHERE code = $1`,
            [code]
        );

        const row = result.rows[0];
        if (!row) return null;

        return {
            id: row.id,
            code: row.code,
            periodType: row.period_type,
            startDate: row.start_date,
            endDate: row.end_date,
            paymentDate: row.payment_date,
            status: row.status
        };
    }

    async listPeriods() {
        const result = await this._query(
            `SELECT id,
                    code,
                    period_type,
                    TO_CHAR(start_date, 'YYYY-MM-DD')   AS start_date,
                    TO_CHAR(end_date, 'YYYY-MM-DD')     AS end_date,
                    TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date,
                    status
             FROM pay_periods
             ORDER BY code`
        );

        return result.rows.map(row => ({
            id: row.id,
            code: row.code,
            periodType: row.period_type,
            startDate: row.start_date,
            endDate: row.end_date,
            paymentDate: row.payment_date,
            status: row.status
        }));
    }

    /**
     * Alta de periodos mensuales. El codigo queda sincronizado con las fechas
     * para que el calculo de prenomina encuentre siempre el rango correcto.
     */
    async createPeriod({ periodo, fechaInicio, fechaFin, fechaPago = null }) {
        const code = typeof periodo === 'string' ? periodo.trim() : '';
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(code)) {
            throw new ValidationError('El periodo debe tener formato YYYY-MM.');
        }

        const datePattern = /^\d{4}-\d{2}-\d{2}$/;
        if (!datePattern.test(fechaInicio || '') || !datePattern.test(fechaFin || '')) {
            throw new ValidationError('Las fechas de inicio y fin son obligatorias (YYYY-MM-DD).');
        }
        if (fechaPago && !datePattern.test(fechaPago)) {
            throw new ValidationError('La fecha de pago no es valida.');
        }

        const year = Number(code.slice(0, 4));
        const month = Number(code.slice(5, 7));
        const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
        const expectedStart = `${code}-01`;
        const expectedEnd = `${code}-${String(daysInMonth).padStart(2, '0')}`;

        if (fechaInicio !== expectedStart || fechaFin !== expectedEnd) {
            throw new ValidationError(
                `El periodo ${code} debe ir del ${expectedStart} al ${expectedEnd}.`
            );
        }

        try {
            const result = await this.db.query(
                `INSERT INTO pay_periods
                     (code, period_type, start_date, end_date, payment_date, status)
                 VALUES ($1, 'MENSUAL', $2::date, $3::date, $4::date, 'ABIERTO')
                 RETURNING id, code, period_type,
                           TO_CHAR(start_date, 'YYYY-MM-DD') AS start_date,
                           TO_CHAR(end_date, 'YYYY-MM-DD') AS end_date,
                           TO_CHAR(payment_date, 'YYYY-MM-DD') AS payment_date,
                           status`,
                [code, fechaInicio, fechaFin, fechaPago || null]
            );

            const row = result.rows[0];
            return {
                id: row.id,
                code: row.code,
                periodType: row.period_type,
                startDate: row.start_date,
                endDate: row.end_date,
                paymentDate: row.payment_date,
                status: row.status
            };
        } catch (error) {
            if (error && error.code === '23505') {
                throw new ConflictError(`Ya existe el periodo ${code}.`);
            }
            throw error;
        }
    }

    async getEmployees({ employeeIds = null, status = null, limit = 200, busqueda = null } = {}) {
        const page = await this.getEmployeesPage({
            employeeIds,
            status,
            limit,
            offset: 0,
            busqueda
        });
        return page.rows;
    }

    async countEmployees({ employeeIds = null, status = null, busqueda = null } = {}) {
        const conditions = [];
        const params = [];
        const search = normalizeSearch(busqueda);

        if (Array.isArray(employeeIds) && employeeIds.length > 0) {
            params.push(employeeIds);
            conditions.push(`e.id = ANY($${params.length}::int[])`);
        } else if (Array.isArray(employeeIds)) {
            return 0;
        }

        if (status) {
            params.push(status);
            conditions.push(`e.status = $${params.length}`);
        }

        if (search) {
            params.push(`%${search}%`);
            conditions.push(`(
                p.name ILIKE $${params.length}
                OR e.employee_code ILIKE $${params.length}
                OR p.email ILIKE $${params.length}
                OR e.position ILIKE $${params.length}
                OR e.department ILIKE $${params.length}
            )`);
        }

        const where = conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')}`
            : '';

        const result = await this._query(
            `SELECT COUNT(*)::int AS total
               FROM employees e
              INNER JOIN person p ON p.id = e.person_id
              ${where}`,
            params
        );

        return result.rows[0] ? Number(result.rows[0].total) : 0;
    }

    async getEmployeesPage({
        employeeIds = null,
        status = null,
        limit = 200,
        offset = 0,
        busqueda = null,
        orden = '',
        direccion = 'ASC'
    } = {}) {
        if (Array.isArray(employeeIds) && employeeIds.length === 0) {
            return { rows: [], total: 0 };
        }

        const conditions = [];
        const params = [];
        const search = normalizeSearch(busqueda);

        if (Array.isArray(employeeIds)) {
            params.push(employeeIds);
            conditions.push(`e.id = ANY($${params.length}::int[])`);
        }

        if (status) {
            params.push(status);
            conditions.push(`e.status = $${params.length}`);
        }

        if (search) {
            params.push(`%${search}%`);
            conditions.push(`(
                p.name ILIKE $${params.length}
                OR e.employee_code ILIKE $${params.length}
                OR p.email ILIKE $${params.length}
                OR e.position ILIKE $${params.length}
                OR e.department ILIKE $${params.length}
            )`);
        }

        const safeLimit = Math.max(1, Math.min(Number(limit) || 200, 500));
        const safeOffset = Math.max(0, Math.floor(Number(offset) || 0));
        params.push(safeLimit, safeOffset);

        const where = conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')}`
            : '';

        const result = await this._query(
            `SELECT e.id,
                    e.employee_code,
                    e.position,
                    e.department,
                    TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS hire_date,
                    e.status,
                    e.payment_type,
                    e.pay_frequency,
                    e.hourly_rate,
                    e.monthly_hours,
                    p.name,
                    p.email,
                    u.id AS access_user_id,
                    u.email AS access_email,
                    u.active AS access_active
             FROM employees e
             INNER JOIN person p ON p.id = e.person_id
             LEFT JOIN LATERAL (
                 SELECT id, email, active
                   FROM users
                  WHERE person_id = p.id
                  ORDER BY id
                  LIMIT 1
             ) u ON TRUE
             ${where}
             ${employeeOrderClause(orden, direccion)}
             LIMIT $${params.length - 1} OFFSET $${params.length}`,
            params
        );

        const rows = result.rows.map(row => ({
            id: row.id,
            employeeCode: row.employee_code,
            position: row.position,
            department: row.department,
            hireDate: row.hire_date,
            status: row.status,
            paymentType: row.payment_type,
            payFrequency: row.pay_frequency,
            hourlyRate: toNumber(row.hourly_rate),
            monthlyHours: toNumber(row.monthly_hours),
            name: row.name,
            email: row.email,
            acceso: row.access_user_id
                ? {
                    userId: row.access_user_id,
                    email: row.access_email,
                    active: row.access_active
                }
                : null
        }));

        return {
            rows,
            total: await this.countEmployees({ employeeIds, status, busqueda })
        };
    }

    async createEmployee({
        codigo,
        nombre,
        correo = null,
        puesto = null,
        departamento = null,
        fechaIngreso,
        paymentType = 'FIJO',
        payFrequency = 'MENSUAL',
        hourlyRate = null,
        monthlyHours = 160,
        salarioBase = null,
        createdBy = null
    }) {
        return this._withTransaction(async client => {
            let personResult;
            try {
                personResult = await client.query(
                    `INSERT INTO person (name, email, active)
                     VALUES ($1, $2, TRUE)
                     RETURNING id, name, email`,
                    [nombre, correo]
                );
            } catch (error) {
                if (error && error.code === '23505') {
                    throw new ConflictError('Ya existe una persona registrada con este correo.');
                }
                throw error;
            }

            const person = personResult.rows[0];
            let employeeResult;

            try {
                employeeResult = await client.query(
                    `INSERT INTO employees
                         (person_id, employee_code, position, department, hire_date,
                          status, payment_type, pay_frequency, hourly_rate, monthly_hours)
                     VALUES ($1, $2, $3, $4, $5::date, 'ACTIVO', $6, $7, $8, $9)
                     RETURNING id, employee_code, position, department,
                               TO_CHAR(hire_date, 'YYYY-MM-DD') AS hire_date,
                               status, payment_type, pay_frequency, hourly_rate, monthly_hours`,
                    [
                        person.id,
                        codigo,
                        puesto,
                        departamento,
                        fechaIngreso,
                        paymentType,
                        payFrequency,
                        paymentType === 'POR_HORA' ? hourlyRate : null,
                        monthlyHours
                    ]
                );
            } catch (error) {
                if (error && error.code === '23505') {
                    throw new ConflictError('Ya existe un empleado registrado con este codigo.');
                }
                throw error;
            }

            const employee = employeeResult.rows[0];

            if (paymentType === 'FIJO' && salarioBase !== null && salarioBase > 0) {
                const concept = await client.query(
                    `SELECT id FROM payroll_concepts WHERE code = 'SALARIO_BASE' AND active = TRUE LIMIT 1`
                );

                if (concept.rows[0]) {
                    await client.query(
                        `INSERT INTO employee_compensations
                             (employee_id, concept_id, amount, effective_from, status, created_by)
                         VALUES ($1, $2, $3, $4::date, 'ACTIVA', $5)`,
                        [employee.id, concept.rows[0].id, salarioBase, fechaIngreso, createdBy]
                    );
                }
            }

            return {
                id: employee.id,
                employeeCode: employee.employee_code,
                name: person.name,
                email: person.email,
                position: employee.position,
                department: employee.department,
                hireDate: employee.hire_date,
                status: employee.status,
                paymentType: employee.payment_type,
                payFrequency: employee.pay_frequency,
                hourlyRate: toNumber(employee.hourly_rate),
                monthlyHours: toNumber(employee.monthly_hours),
                salarioBase: salarioBase !== null && salarioBase > 0 ? round2(salarioBase) : null
            };
        });
    }

    /**
     * Actualiza la ficha del empleado y, cuando se indica un salario base,
     * cierra la compensacion vigente y abre una nueva dentro de la misma
     * transaccion. El historial se conserva como registros INACTIVA.
     */
    async updateEmployee({
        empleadoId,
        codigo,
        nombre,
        correo = null,
        puesto = null,
        departamento = null,
        fechaIngreso,
        paymentType = 'FIJO',
        payFrequency = 'MENSUAL',
        hourlyRate = null,
        monthlyHours = 160,
        salarioBase = null,
        salarioDesde = null,
        actualizadoPor = null
    }) {
        const id = Number(empleadoId);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new ValidationError('El identificador del empleado no es valido.');
        }

        return this._withTransaction(async client => {
            const current = (await client.query(
                'SELECT id, person_id FROM employees WHERE id = $1', [id]
            )).rows[0];
            if (!current) {
                throw new NotFoundError('Empleado no encontrado.');
            }

            try {
                await client.query(
                    `UPDATE person SET name = $1, email = $2, active = TRUE WHERE id = $3`,
                    [nombre, correo, current.person_id]
                );
            } catch (error) {
                if (error && error.code === '23505') {
                    throw new ConflictError('Ya existe una persona registrada con este correo.');
                }
                throw error;
            }

            let employeeResult;
            try {
                employeeResult = await client.query(
                    `UPDATE employees
                        SET employee_code = $1, position = $2, department = $3,
                            hire_date = $4::date, payment_type = $5,
                            pay_frequency = $6, hourly_rate = $7, monthly_hours = $8
                      WHERE id = $9
                      RETURNING id, employee_code, position, department,
                                TO_CHAR(hire_date, 'YYYY-MM-DD') AS hire_date,
                                status, payment_type, pay_frequency, hourly_rate, monthly_hours`,
                    [
                        codigo,
                        puesto,
                        departamento,
                        fechaIngreso,
                        paymentType,
                        payFrequency,
                        paymentType === 'POR_HORA' ? hourlyRate : null,
                        monthlyHours,
                        id
                    ]
                );
            } catch (error) {
                if (error && error.code === '23505') {
                    throw new ConflictError('Ya existe un empleado registrado con este codigo.');
                }
                throw error;
            }

            const employee = employeeResult.rows[0];
            let finalSalary = null;

            if (paymentType === 'FIJO' && salarioBase !== null && salarioBase > 0) {
                const concept = await client.query(
                    `SELECT id FROM payroll_concepts WHERE code = 'SALARIO_BASE' AND active = TRUE LIMIT 1`
                );
                if (!concept.rows[0]) {
                    throw new NotFoundError('No existe el concepto SALARIO_BASE.');
                }

                const desde = /^\d{4}-\d{2}-\d{2}$/.test(salarioDesde || '')
                    ? salarioDesde
                    : new Date().toISOString().slice(0, 10);

                // No se cambia effective_to: marcar como INACTIVA basta para que
                // las consultas de salario vigente ignoren el registro anterior
                // y evita fechas fin anteriores al inicio del propio registro.
                await client.query(
                    `UPDATE employee_compensations ec
                        SET status = 'INACTIVA'
                      WHERE ec.employee_id = $1
                        AND ec.status = 'ACTIVA'
                        AND ec.concept_id = $2`,
                    [id, concept.rows[0].id]
                );

                await client.query(
                    `INSERT INTO employee_compensations
                         (employee_id, concept_id, amount, effective_from, status, created_by)
                     VALUES ($1, $2, $3, $4::date, 'ACTIVA', $5)`,
                    [id, concept.rows[0].id, salarioBase, desde, actualizadoPor]
                );
                finalSalary = round2(salarioBase);
            } else {
                const vigente = (await client.query(
                    `SELECT ec.amount
                       FROM employee_compensations ec
                       INNER JOIN payroll_concepts pc
                           ON pc.id = ec.concept_id AND pc.code = 'SALARIO_BASE' AND pc.active = TRUE
                      WHERE ec.employee_id = $1 AND ec.status = 'ACTIVA'
                      ORDER BY ec.effective_from DESC, ec.id DESC
                      LIMIT 1`,
                    [id]
                )).rows[0];
                finalSalary = vigente ? toNumber(vigente.amount) : null;
            }

            return {
                id: employee.id,
                employeeCode: employee.employee_code,
                name: nombre,
                email: correo,
                position: employee.position,
                department: employee.department,
                hireDate: employee.hire_date,
                status: employee.status,
                paymentType: employee.payment_type,
                payFrequency: employee.pay_frequency,
                hourlyRate: toNumber(employee.hourly_rate),
                monthlyHours: toNumber(employee.monthly_hours),
                salarioBase: finalSalary
            };
        });
    }

    async getEmployeeById(employeeId) {
        const employees = await this.getEmployees({
            employeeIds: [employeeId],
            status: null,
            limit: 1
        });
        const employee = employees[0];
        if (!employee) return null;

        const access = await this._query(
            `SELECT u.id, u.email, u.active
               FROM users u
              INNER JOIN employees e ON e.person_id = u.person_id
             WHERE e.id = $1
             ORDER BY u.id
             LIMIT 1`,
            [employeeId]
        );
        const row = access.rows[0];

        return {
            ...employee,
            acceso: row
                ? { userId: row.id, email: row.email, active: row.active }
                : null
        };
    }

    /**
     * Crea (o rehabilita) el usuario del portal usando la MISMA persona del
     * empleado. Tambien permite actualizar el correo en la misma transaccion,
     * de modo que person.email y users.email nunca queden descuadrados.
     * getEmployeeByUserId valida este vinculo al resolver /mi-cuenta.
     */
    async upsertEmployeeUser({ empleadoId, passwordHash = null, correo = null }) {
        const id = Number(empleadoId);
        if (!Number.isSafeInteger(id) || id <= 0) {
            throw new ValidationError('El identificador del empleado no es valido.');
        }

        const hasPassword = typeof passwordHash === 'string' && passwordHash.length > 0;
        const cleanEmail = correo === null || correo === undefined
            ? null
            : String(correo).trim();
        if (cleanEmail !== null
            && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || cleanEmail.length > 150)) {
            throw new ValidationError('El correo electronico del acceso no es valido.');
        }

        return this._withTransaction(async client => {
            const employee = (await client.query(
                `SELECT e.id, e.person_id, e.status, p.name, p.email
                   FROM employees e
                  INNER JOIN person p ON p.id = e.person_id
                 WHERE e.id = $1`,
                [id]
            )).rows[0];

            if (!employee) {
                throw new NotFoundError('Empleado no encontrado.');
            }
            if (employee.status !== 'ACTIVO') {
                throw new ConflictError('Solo se puede dar acceso a un empleado activo.');
            }

            let correoActualizado = false;
            if (cleanEmail !== null && cleanEmail !== employee.email) {
                try {
                    await client.query(
                        `UPDATE person SET email = $1 WHERE id = $2`,
                        [cleanEmail, employee.person_id]
                    );
                } catch (error) {
                    if (error && error.code === '23505') {
                        throw new ConflictError('Ya existe una persona registrada con ese correo.');
                    }
                    throw error;
                }
                employee.email = cleanEmail;
                correoActualizado = true;
            }
            if (!employee.email) {
                throw new ValidationError('Indica el correo con el que entrara el empleado.');
            }

            const profile = (await client.query(
                `SELECT id FROM profiles WHERE LOWER(name) = 'empleado' AND active = TRUE LIMIT 1`
            )).rows[0];
            if (!profile) {
                throw new NotFoundError('No existe el perfil empleado.');
            }

            const existing = (await client.query(
                `SELECT id, person_id FROM users
                  WHERE person_id = $1 OR LOWER(email) = LOWER($2)
                  ORDER BY id
                  LIMIT 1`,
                [employee.person_id, employee.email]
            )).rows[0];

            // Un correo ya vinculado a otra persona no se puede reasignar.
            if (existing && existing.person_id && existing.person_id !== employee.person_id) {
                throw new ConflictError('Ese correo ya pertenece a otro usuario.');
            }

            let userId;
            let accion;
            let claveActualizada = false;

            if (existing) {
                // Reutiliza el usuario (por ejemplo, uno creado por registro
                // publico con el mismo correo) y lo vincula a la persona real.
                if (hasPassword) {
                    await client.query(
                        `UPDATE users
                            SET name = $1, email = $2, password = $3,
                                person_id = $4, active = TRUE,
                                failed_login_attempts = 0, locked_until = NULL
                          WHERE id = $5`,
                        [employee.name, employee.email, passwordHash, employee.person_id, existing.id]
                    );
                    claveActualizada = true;
                } else {
                    await client.query(
                        `UPDATE users
                            SET name = $1, email = $2, person_id = $3, active = TRUE,
                                failed_login_attempts = 0, locked_until = NULL
                          WHERE id = $4`,
                        [employee.name, employee.email, employee.person_id, existing.id]
                    );
                }
                userId = existing.id;
                accion = 'actualizado';
            } else {
                if (!hasPassword) {
                    throw new ValidationError(
                        'Indica la contraseña para crear el acceso del empleado.'
                    );
                }
                const inserted = (await client.query(
                    `INSERT INTO users (name, email, password, person_id, active)
                     VALUES ($1, $2, $3, $4, TRUE)
                     RETURNING id`,
                    [employee.name, employee.email, passwordHash, employee.person_id]
                )).rows[0];
                userId = inserted.id;
                accion = 'creado';
                claveActualizada = true;
            }

            await client.query(
                `INSERT INTO user_profiles (user_id, profile_id, active)
                 VALUES ($1, $2, TRUE)
                 ON CONFLICT (user_id, profile_id) DO UPDATE SET active = TRUE`,
                [userId, profile.id]
            );

            return {
                empleadoId: id,
                userId,
                email: employee.email,
                accion,
                correoActualizado,
                claveActualizada,
                accesoCreado: accion === 'creado'
            };
        });
    }

    async getEmployeeByUserId(userId) {
        const result = await this._query(
            `SELECT e.id,
                    e.employee_code,
                    p.name,
                    p.email,
                    e.position,
                    e.department,
                    TO_CHAR(e.hire_date, 'YYYY-MM-DD') AS hire_date,
                    e.status,
                    e.payment_type,
                    e.pay_frequency,
                    e.hourly_rate,
                    e.monthly_hours
             FROM users u
             INNER JOIN person p ON p.id = u.person_id AND p.active = TRUE
             INNER JOIN employees e ON e.person_id = p.id
             WHERE u.id = $1
               AND u.active = TRUE
               AND e.status = 'ACTIVO'
             LIMIT 1`,
            [userId]
        );

        const row = result.rows[0];
        if (!row) return null;

        return {
            id: row.id,
            codigo: row.employee_code,
            nombre: row.name,
            correo: row.email,
            puesto: row.position,
            departamento: row.department,
            fechaIngreso: row.hire_date,
            estado: row.status,
            tipoPago: row.payment_type,
            frecuenciaPago: row.pay_frequency,
            tarifaHora: toNumber(row.hourly_rate),
            horasMensuales: toNumber(row.monthly_hours)
        };
    }

    async getSalary(employeeId) {
        const result = await this._query(
            `SELECT e.id,
                    e.employee_code,
                    p.name,
                    e.status,
                    latest.amount,
                    latest.effective_from,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM employees e
             INNER JOIN person p ON p.id = e.person_id
             LEFT JOIN LATERAL (
                 SELECT ec.amount,
                        ec.concept_id,
                        TO_CHAR(ec.effective_from, 'YYYY-MM-DD') AS effective_from
                 FROM employee_compensations ec
                 INNER JOIN payroll_concepts c2
                     ON c2.id = ec.concept_id
                    AND c2.code = 'SALARIO_BASE'
                    AND c2.active = TRUE
                 WHERE ec.employee_id = e.id
                   AND ec.status = 'ACTIVA'
                   AND ec.effective_from <= CURRENT_DATE
                   AND (ec.effective_to IS NULL OR ec.effective_to >= CURRENT_DATE)
                 ORDER BY ec.effective_from DESC, ec.id DESC
                 LIMIT 1
             ) latest ON TRUE
             LEFT JOIN payroll_concepts pc ON pc.id = latest.concept_id
             WHERE e.id = $1`,
            [employeeId]
        );

        const row = result.rows[0];
        if (!row) return null;

        return {
            id: row.id,
            employeeCode: row.employee_code,
            name: row.name,
            status: row.status,
            amount: toNumber(row.amount),
            effectiveFrom: row.effective_from,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        };
    }

    async listBonuses({ empleadoId = null, periodo = null } = {}) {
        const result = await this._query(
            `SELECT b.id,
                    b.employee_id,
                    e.employee_code,
                    p.name AS employee_name,
                    pp.code AS period_code,
                    pc.code AS concept_code,
                    pc.name AS concept_name,
                    b.amount,
                    b.reason,
                    b.status
             FROM bonus_entries b
             INNER JOIN employees e ON e.id = b.employee_id
             INNER JOIN person p ON p.id = e.person_id
             INNER JOIN payroll_concepts pc ON pc.id = b.concept_id
             INNER JOIN pay_periods pp ON pp.id = b.period_id
             WHERE ($1::int IS NULL OR b.employee_id = $1)
               AND ($2::text IS NULL OR pp.code = $2)
             ORDER BY b.id DESC
             LIMIT 200`,
            [empleadoId, periodo]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            employeeCode: row.employee_code,
            employeeName: row.employee_name,
            periodCode: row.period_code,
            conceptCode: row.concept_code,
            conceptName: row.concept_name,
            amount: toNumber(row.amount),
            reason: row.reason,
            status: row.status
        }));
    }

    async createBonus({ employeeId, periodId, conceptId, amount, reason = null, createdBy = null }) {
        const result = await this._query(
            `INSERT INTO bonus_entries
                 (employee_id, concept_id, period_id, amount, reason, status, created_by)
             VALUES ($1, $2, $3, $4, $5, 'PENDIENTE', $6)
             RETURNING id, employee_id, concept_id, amount, reason, status`,
            [employeeId, conceptId, periodId, amount, reason, createdBy]
        );

        const row = result.rows[0];
        return {
            ...row,
            amount: toNumber(row.amount)
        };
    }

    async approveBonus(bonoId) {
        return this._withTransaction(async client => {
            const current = await client.query(
                `SELECT id, status
                 FROM bonus_entries
                 WHERE id = $1
                 FOR UPDATE`,
                [bonoId]
            );

            const row = current.rows[0];
            if (!row) {
                throw new NotFoundError('Bono no encontrado.');
            }
            if (row.status === 'APROBADO') {
                return row;
            }
            if (row.status !== 'PENDIENTE') {
                throw new ConflictError(
                    `El bono esta ${row.status.toLowerCase()}; no se puede aprobar.`
                );
            }

            const result = await client.query(
                `UPDATE bonus_entries
                 SET status = 'APROBADO'
                 WHERE id = $1
                 RETURNING id, status`,
                [bonoId]
            );

            return result.rows[0];
        });
    }

    async listOvertime({ empleadoId = null, periodo = null } = {}) {
        const result = await this._query(
            `SELECT o.id,
                    o.employee_id,
                    e.employee_code,
                    p.name AS employee_name,
                    pp.code AS period_code,
                    pc.code AS concept_code,
                    pc.name AS concept_name,
                    TO_CHAR(o.work_date, 'YYYY-MM-DD') AS work_date,
                    o.hours,
                    o.rate_multiplier,
                    o.hourly_rate,
                    o.amount,
                    o.status
             FROM overtime_entries o
             INNER JOIN employees e ON e.id = o.employee_id
             INNER JOIN person p ON p.id = e.person_id
             INNER JOIN payroll_concepts pc ON pc.id = o.concept_id
             INNER JOIN pay_periods pp ON pp.id = o.period_id
             WHERE ($1::int IS NULL OR o.employee_id = $1)
               AND ($2::text IS NULL OR pp.code = $2)
             ORDER BY o.work_date DESC, o.id DESC
             LIMIT 200`,
            [empleadoId, periodo]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            employeeCode: row.employee_code,
            employeeName: row.employee_name,
            periodCode: row.period_code,
            conceptCode: row.concept_code,
            conceptName: row.concept_name,
            workDate: row.work_date,
            hours: toNumber(row.hours),
            rateMultiplier: toNumber(row.rate_multiplier),
            hourlyRate: toNumber(row.hourly_rate),
            amount: toNumber(row.amount),
            status: row.status
        }));
    }

    async createOvertime({
        employeeId,
        periodId,
        conceptId,
        workDate,
        hours,
        rateMultiplier,
        hourlyRate,
        amount,
        createdBy = null
    }) {
        const result = await this._query(
            `INSERT INTO overtime_entries
                 (employee_id, concept_id, period_id, work_date, hours,
                  rate_multiplier, hourly_rate, amount, status, created_by)
             VALUES ($1, $2, $3, $4::date, $5, $6, $7, $8, 'PENDIENTE', $9)
             RETURNING id, employee_id, concept_id, period_id, work_date,
                       hours, rate_multiplier, hourly_rate, amount, status`,
            [
                employeeId,
                conceptId,
                periodId,
                workDate,
                hours,
                rateMultiplier,
                hourlyRate,
                amount,
                createdBy
            ]
        );

        const row = result.rows[0];
        return {
            ...row,
            hours: toNumber(row.hours),
            rate_multiplier: toNumber(row.rate_multiplier),
            hourly_rate: toNumber(row.hourly_rate),
            amount: toNumber(row.amount)
        };
    }

    async approveOvertime(horasExtraId, approvedBy = null) {
        return this._withTransaction(async client => {
            const current = await client.query(
                `SELECT id, status
                 FROM overtime_entries
                 WHERE id = $1
                 FOR UPDATE`,
                [horasExtraId]
            );

            const row = current.rows[0];
            if (!row) {
                throw new NotFoundError('Registro de horas extra no encontrado.');
            }
            if (row.status === 'APROBADO') {
                return row;
            }
            if (row.status !== 'PENDIENTE') {
                throw new ConflictError(
                    `El registro de horas extra esta ${row.status.toLowerCase()}; no se puede aprobar.`
                );
            }

            const result = await client.query(
                `UPDATE overtime_entries
                 SET status = 'APROBADO',
                     approved_by = $2
                 WHERE id = $1
                 RETURNING id, status`,
                [horasExtraId, approvedBy]
            );

            return result.rows[0];
        });
    }

    async listTimeEntries({ empleadoId = null, estado = null, limit = 200 } = {}) {
        const safeLimit = Math.max(1, Math.min(Number(limit) || 200, 500));
        const result = await this._query(
            `SELECT t.id,
                    t.employee_id,
                    e.employee_code,
                    p.name AS employee_name,
                    TO_CHAR(t.work_date, 'YYYY-MM-DD') AS work_date,
                    t.hours,
                    t.hourly_rate,
                    t.notes,
                    t.status
             FROM time_entries t
             INNER JOIN employees e ON e.id = t.employee_id
             INNER JOIN person p ON p.id = e.person_id
             WHERE ($1::int IS NULL OR t.employee_id = $1)
               AND ($2::text IS NULL OR t.status = $2)
             ORDER BY t.work_date DESC, t.id DESC
             LIMIT $3`,
            [empleadoId, estado, safeLimit]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            employeeCode: row.employee_code,
            employeeName: row.employee_name,
            workDate: row.work_date,
            hours: toNumber(row.hours),
            hourlyRate: toNumber(row.hourly_rate),
            amount: toNumber(row.hours) * toNumber(row.hourly_rate),
            notes: row.notes,
            status: row.status
        }));
    }

    async createTimeEntry({ employeeId, workDate, hours, hourlyRate, notes = null, createdBy = null }) {
        const existing = await this._query(
            `SELECT id
             FROM time_entries
             WHERE employee_id = $1
               AND work_date = $2::date`,
            [employeeId, workDate]
        );

        if (existing.rows[0]) {
            throw new ConflictError(
                'Ya existe un registro de tiempo para este empleado en la fecha indicada.'
            );
        }

        const result = await this._query(
            `INSERT INTO time_entries
                 (employee_id, work_date, hours, hourly_rate, notes, status, created_by)
             VALUES ($1, $2::date, $3, $4, $5, 'PENDIENTE', $6)
             RETURNING id, employee_id, work_date, hours, hourly_rate, notes, status`,
            [employeeId, workDate, hours, hourlyRate, notes, createdBy]
        );

        const row = result.rows[0];
        return {
            ...row,
            hours: toNumber(row.hours),
            hourly_rate: toNumber(row.hourly_rate)
        };
    }

    async approveTimeEntry(tiempoId, approvedBy = null) {
        return this._withTransaction(async client => {
            const current = await client.query(
                `SELECT id, status
                 FROM time_entries
                 WHERE id = $1
                 FOR UPDATE`,
                [tiempoId]
            );

            const row = current.rows[0];
            if (!row) {
                throw new NotFoundError('Registro de tiempo no encontrado.');
            }
            if (row.status === 'APROBADO') {
                return row;
            }
            if (row.status !== 'PENDIENTE') {
                throw new ConflictError(
                    `El registro de tiempo esta ${row.status.toLowerCase()}; no se puede aprobar.`
                );
            }

            const result = await client.query(
                `UPDATE time_entries
                 SET status = 'APROBADO',
                     approved_by = $2,
                     approved_at = CURRENT_TIMESTAMP
                 WHERE id = $1
                 RETURNING id, status`,
                [tiempoId, approvedBy]
            );

            return result.rows[0];
        });
    }

    async listLoans({ empleadoId = null } = {}) {
        const result = await this._query(
            `SELECT l.id,
                    l.employee_id,
                    e.employee_code,
                    p.name AS employee_name,
                    l.principal,
                    l.balance,
                    l.installment_amount,
                    l.status,
                    l.requested_installments,
                    l.request_note,
                    l.decision_note,
                    TO_CHAR(l.created_at, 'YYYY-MM-DD') AS created_on,
                    spp.code AS start_period_code,
                    COALESCE(
                        JSON_AGG(
                            JSON_BUILD_OBJECT(
                                'periodo', pp.code,
                                'numero', li.installment_number,
                                'monto', li.amount,
                                'estado', li.status
                            )
                            ORDER BY pp.code
                        ) FILTER (WHERE li.id IS NOT NULL),
                        '[]'::json
                    ) AS installments
             FROM employee_loans l
             INNER JOIN employees e ON e.id = l.employee_id
             INNER JOIN person p ON p.id = e.person_id
             LEFT JOIN pay_periods spp ON spp.id = l.start_period_id
             LEFT JOIN loan_installments li ON li.loan_id = l.id
             LEFT JOIN pay_periods pp ON pp.id = li.period_id
             WHERE ($1::int IS NULL OR l.employee_id = $1)
             GROUP BY l.id, e.employee_code, p.name, spp.code
             ORDER BY l.id`,
            [empleadoId]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            employeeCode: row.employee_code,
            employeeName: row.employee_name,
            principal: toNumber(row.principal),
            balance: toNumber(row.balance),
            installmentAmount: toNumber(row.installment_amount),
            status: row.status,
            requestedInstallments: row.requested_installments === null
                ? null
                : Number(row.requested_installments),
            requestNote: row.request_note,
            decisionNote: row.decision_note,
            createdOn: row.created_on,
            startPeriodCode: row.start_period_code,
            installments: (row.installments || []).map(item => ({
                ...item,
                monto: toNumber(item.monto)
            }))
        }));
    }

    // ------------------------------------------------------------------
    // Solicitudes de prestamo (portal del empleado / bandeja de nomina)
    // ------------------------------------------------------------------
    async getPayrollConceptByCode(codigo) {
        const result = await this._query(
            `SELECT id, code, name
               FROM payroll_concepts
              WHERE code = $1 AND active = TRUE
              LIMIT 1`,
            [codigo]
        );
        const row = result.rows[0];
        if (!row) return null;
        return { id: row.id, code: row.code, name: row.name };
    }

    async getLoanRequest(loanId) {
        const result = await this._query(
            `${LOAN_REQUEST_SELECT} WHERE l.id = $1`,
            [loanId]
        );
        return mapLoanRequest(result.rows[0]);
    }

    async listPendingLoanRequests() {
        const result = await this._query(
            `${LOAN_REQUEST_SELECT}
              WHERE l.status = 'PENDIENTE'
              ORDER BY l.created_at, l.id`
        );
        return result.rows.map(mapLoanRequest);
    }

    async createLoanRequest({
        employeeId,
        conceptId,
        principal,
        installmentAmount,
        requestedInstallments,
        requestNote = null,
        userId = null
    }) {
        const result = await this._query(
            `INSERT INTO employee_loans
                 (employee_id, concept_id, principal, balance,
                  installment_amount, requested_installments,
                  request_note, status, created_by)
             VALUES ($1, $2, $3, $3, $4, $5, $6, 'PENDIENTE', $7)
             RETURNING id`,
            [
                employeeId,
                conceptId,
                principal,
                installmentAmount,
                requestedInstallments,
                requestNote,
                userId
            ]
        );

        return this.getLoanRequest(result.rows[0].id);
    }

    async resolveLoanRequest({ loanId, accion, periodIds = [], decisionNote = null, userId = null }) {
        return this._withTransaction(async client => {
            const locked = await client.query(
                `SELECT id, principal, requested_installments, status
                   FROM employee_loans
                  WHERE id = $1
                    FOR UPDATE`,
                [loanId]
            );
            const loan = locked.rows[0];
            if (!loan) {
                throw new NotFoundError('La solicitud de prestamo no existe.');
            }
            if (loan.status !== 'PENDIENTE') {
                throw new ConflictError(
                    `La solicitud ya fue ${String(loan.status).toLowerCase()}; no se puede resolver de nuevo.`
                );
            }

            if (accion === 'RECHAZAR') {
                await client.query(
                    `UPDATE employee_loans
                        SET status = 'CANCELADO',
                            decision_note = $2,
                            approved_by = $3,
                            approved_at = CURRENT_TIMESTAMP
                      WHERE id = $1`,
                    [loanId, decisionNote, userId]
                );
            } else {
                const requested = Number(loan.requested_installments) || 1;
                const chosen = periodIds.slice(0, requested);
                if (chosen.length < requested) {
                    throw new ValidationError(
                        `Faltan periodos para programar ${requested} cuota(s). Crea los periodos necesarios antes de aprobar.`
                    );
                }

                const periods = await client.query(
                    `SELECT id, code FROM pay_periods WHERE id = ANY($1::int[]) ORDER BY code`,
                    [chosen]
                );
                if (periods.rows.length !== chosen.length) {
                    throw new ValidationError('Uno de los periodos seleccionados no existe.');
                }

                const orderedIds = periods.rows.map(row => row.id);
                const totalCents = Math.round(Number(loan.principal) * 100);
                const baseCents = Math.floor(totalCents / requested);
                const lastCents = totalCents - baseCents * (requested - 1);

                for (let index = 0; index < requested; index += 1) {
                    const amountCents = index === requested - 1 ? lastCents : baseCents;
                    await client.query(
                        `INSERT INTO loan_installments
                             (loan_id, period_id, installment_number, amount)
                         VALUES ($1, $2, $3, $4)`,
                        [loanId, orderedIds[index], index + 1, amountCents / 100]
                    );
                }

                await client.query(
                    `UPDATE employee_loans
                        SET status = 'ACTIVO',
                            start_period_id = $2,
                            approved_by = $3,
                            approved_at = CURRENT_TIMESTAMP,
                            decision_note = NULL
                      WHERE id = $1`,
                    [loanId, orderedIds[0], userId]
                );
            }

            const updated = await client.query(
                `${LOAN_REQUEST_SELECT} WHERE l.id = $1`,
                [loanId]
            );
            return mapLoanRequest(updated.rows[0]);
        });
    }

    async getBaseSalaries(employeeIds, referenceDate) {
        const result = await this._query(
            `SELECT DISTINCT ON (ec.employee_id)
                    ec.id,
                    ec.employee_id,
                    ec.amount,
                    ec.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM employee_compensations ec
             INNER JOIN payroll_concepts pc
                 ON pc.id = ec.concept_id
                AND pc.code = 'SALARIO_BASE'
                AND pc.active = TRUE
             WHERE ec.employee_id = ANY($1::int[])
               AND ec.status = 'ACTIVA'
               AND ec.effective_from <= $2::date
               AND (ec.effective_to IS NULL OR ec.effective_to >= $2::date)
             ORDER BY ec.employee_id, ec.effective_from DESC, ec.id DESC`,
            [employeeIds, referenceDate]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        }));
    }

    async getRecurringPerceptions(periodId, employeeIds) {
        const result = await this._query(
            `SELECT ec.id,
                    ec.employee_id,
                    ec.amount,
                    ec.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM employee_compensations ec
             INNER JOIN payroll_concepts pc
                 ON pc.id = ec.concept_id
                AND pc.active = TRUE
                AND pc.concept_type = 'PERCEPCION'
                AND pc.code <> 'SALARIO_BASE'
             INNER JOIN pay_periods pp ON pp.id = $1
             WHERE ec.employee_id = ANY($2::int[])
               AND ec.status = 'ACTIVA'
               AND ec.effective_from <= pp.end_date
               AND (ec.effective_to IS NULL OR ec.effective_to >= pp.start_date)
             ORDER BY ec.employee_id, ec.id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        }));
    }

    async getRecurringDeductions(periodId, employeeIds) {
        const result = await this._query(
            `SELECT d.id,
                    d.employee_id,
                    d.amount,
                    d.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM employee_deductions d
             INNER JOIN payroll_concepts pc
                 ON pc.id = d.concept_id
                AND pc.active = TRUE
                AND pc.concept_type <> 'PERCEPCION'
             INNER JOIN pay_periods pp ON pp.id = $1
             WHERE d.employee_id = ANY($2::int[])
               AND d.status = 'ACTIVA'
               AND d.start_date <= pp.end_date
               AND (d.end_date IS NULL OR d.end_date >= pp.start_date)
             ORDER BY d.employee_id, d.id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        }));
    }

    async getApprovedBonuses(periodId, employeeIds) {
        const result = await this._query(
            `SELECT b.id,
                    b.employee_id,
                    b.amount,
                    b.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM bonus_entries b
             INNER JOIN payroll_concepts pc ON pc.id = b.concept_id
             WHERE b.period_id = $1
               AND b.status = 'APROBADO'
               AND b.employee_id = ANY($2::int[])
             ORDER BY b.employee_id, b.id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        }));
    }

    async getApprovedOvertime(periodId, employeeIds) {
        const result = await this._query(
            `SELECT o.id,
                    o.employee_id,
                    o.amount,
                    o.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name,
                    o.hours,
                    o.rate_multiplier,
                    o.hourly_rate
             FROM overtime_entries o
             INNER JOIN payroll_concepts pc ON pc.id = o.concept_id
             WHERE o.period_id = $1
               AND o.status = 'APROBADO'
               AND o.employee_id = ANY($2::int[])
             ORDER BY o.employee_id, o.id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name,
            hours: toNumber(row.hours),
            rateMultiplier: toNumber(row.rate_multiplier),
            hourlyRate: toNumber(row.hourly_rate)
        }));
    }

    async getScheduledLoanInstallments(periodId, employeeIds) {
        const result = await this._query(
            `SELECT li.id,
                    li.loan_id,
                    li.amount,
                    l.employee_id,
                    l.concept_id,
                    pc.code AS concept_code,
                    pc.name AS concept_name
             FROM loan_installments li
             INNER JOIN employee_loans l
                 ON l.id = li.loan_id
                AND l.status = 'ACTIVO'
             INNER JOIN payroll_concepts pc ON pc.id = l.concept_id
             WHERE li.period_id = $1
               AND li.status = 'PROGRAMADA'
               AND l.employee_id = ANY($2::int[])
             ORDER BY l.employee_id, li.id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            id: row.id,
            loanId: row.loan_id,
            employeeId: row.employee_id,
            amount: toNumber(row.amount),
            conceptId: row.concept_id,
            conceptCode: row.concept_code,
            conceptName: row.concept_name
        }));
    }

    async savePrenomina({ periodCode, userId = null, results, totals }) {
        return this._withTransaction(async client => {
            const periodResult = await client.query(
                `SELECT id, code, status
                 FROM pay_periods
                 WHERE code = $1
                 FOR UPDATE`,
                [periodCode]
            );

            const period = periodResult.rows[0];
            if (!period) {
                throw new NotFoundError('Periodo no encontrado.');
            }
            if (period.status === 'CERRADO') {
                throw new ConflictError(
                    'La nomina definitiva de este periodo ya esta cerrada; no se puede recalcular.'
                );
            }
            if (period.status === 'CANCELADO') {
                throw new ConflictError('El periodo indicado esta cancelado.');
            }

            const existingResult = await client.query(
                `SELECT id, status, run_number
                 FROM payroll_runs
                 WHERE period_id = $1
                   AND run_type = 'PRENOMINA'
                   AND status <> 'CANCELADA'
                 ORDER BY id DESC
                 LIMIT 1
                 FOR UPDATE`,
                [period.id]
            );

            const existing = existingResult.rows[0];
            if (existing && existing.status === 'CERRADA') {
                throw new ConflictError(
                    'La nomina definitiva de este periodo ya esta cerrada; no se puede recalcular.'
                );
            }

            let runResult;
            const recalculated = Boolean(existing);

            if (existing) {
                runResult = await client.query(
                    `UPDATE payroll_runs
                     SET status = 'CALCULADA',
                         calculated_by = $2::int,
                         calculated_at = CURRENT_TIMESTAMP,
                         total_earnings = $3,
                         total_deductions = $4,
                         total_net = $5
                     WHERE id = $1
                     RETURNING id, run_number, calculated_at`,
                    [
                        existing.id,
                        userId,
                        totals.percepciones,
                        totals.deducciones,
                        totals.neto
                    ]
                );
            } else {
                const numberResult = await client.query(
                    `SELECT COALESCE(MAX(run_number), 0) + 1 AS next_number
                     FROM payroll_runs
                     WHERE period_id = $1`,
                    [period.id]
                );

                runResult = await client.query(
                    `INSERT INTO payroll_runs
                         (period_id, run_number, run_type, status, calculated_by,
                          calculated_at, total_earnings, total_deductions, total_net)
                     VALUES ($1, $2, 'PRENOMINA', 'CALCULADA', $3::int,
                             CURRENT_TIMESTAMP, $4, $5, $6)
                     RETURNING id, run_number, calculated_at`,
                    [
                        period.id,
                        numberResult.rows[0].next_number,
                        userId,
                        totals.percepciones,
                        totals.deducciones,
                        totals.neto
                    ]
                );
            }

            const run = runResult.rows[0];

            // Cada recalculo reemplaza el snapshot anterior; no duplica filas.
            await client.query('DELETE FROM payroll_results WHERE run_id = $1', [run.id]);

            for (const employeeResult of results) {
                const resultInsert = await client.query(
                    `INSERT INTO payroll_results
                         (run_id, employee_id, base_salary, regular_hours,
                          hourly_rate, payment_type, pay_frequency,
                          total_earnings, total_deductions, net_amount, status)
                     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'CALCULADO')
                     RETURNING id`,
                    [
                        run.id,
                        employeeResult.employee.id,
                        employeeResult.baseSalary,
                        employeeResult.regularHours,
                        employeeResult.hourlyRate,
                        employeeResult.paymentType,
                        employeeResult.payFrequency,
                        employeeResult.totalEarnings,
                        employeeResult.totalDeductions,
                        employeeResult.netAmount
                    ]
                );

                const payrollResultId = resultInsert.rows[0].id;

                for (const line of employeeResult.lines) {
                    await client.query(
                        `INSERT INTO payroll_lines
                             (result_id, concept_id, line_type, quantity, rate,
                              amount, source_type, source_id)
                         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
                        [
                            payrollResultId,
                            line.conceptId,
                            line.lineType,
                            line.quantity,
                            line.rate,
                            line.amount,
                            line.sourceType,
                            line.sourceId
                        ]
                    );
                }
            }

            await client.query(
                `UPDATE pay_periods
                 SET status = 'CALCULADO'
                 WHERE id = $1
                   AND status = 'ABIERTO'`,
                [period.id]
            );

            return {
                runId: run.id,
                runNumber: run.run_number,
                recalculated,
                calculatedAt: toIso(run.calculated_at)
            };
        });
    }

    async _getPeriodWithRun(periodCode) {
        const result = await this._query(
            `SELECT p.id AS period_id,
                    p.code,
                    p.period_type,
                    TO_CHAR(p.start_date, 'YYYY-MM-DD') AS start_date,
                    TO_CHAR(p.end_date, 'YYYY-MM-DD') AS end_date,
                    TO_CHAR(p.payment_date, 'YYYY-MM-DD') AS payment_date,
                    p.status AS period_status,
                    r.id AS run_id,
                    r.run_number,
                    r.run_type,
                    r.status AS run_status,
                    r.calculated_at,
                    r.closed_at,
                    r.closed_by,
                    r.total_earnings,
                    r.total_deductions,
                    r.total_net
             FROM pay_periods p
             LEFT JOIN LATERAL (
                 SELECT r2.*
                 FROM payroll_runs r2
                 WHERE r2.period_id = p.id
                   AND r2.status <> 'CANCELADA'
                 ORDER BY r2.id DESC
                 LIMIT 1
             ) r ON TRUE
             WHERE p.code = $1`,
            [periodCode]
        );

        const row = result.rows[0];
        if (!row) {
            throw new NotFoundError('Periodo no encontrado.');
        }
        return row;
    }

    async getPrenomina(periodCode) {
        const period = await this._getPeriodWithRun(periodCode);

        if (!period.run_id) {
            throw new NotFoundError(
                'No hay una prenomina calculada para el periodo indicado.'
            );
        }

        const resultsQuery = await this._query(
            `SELECT pr.id,
                    pr.employee_id,
                    e.employee_code,
                    p.name AS employee_name,
                    pr.base_salary,
                    pr.total_earnings,
                    pr.total_deductions,
                    pr.net_amount
             FROM payroll_results pr
             INNER JOIN employees e ON e.id = pr.employee_id
             INNER JOIN person p ON p.id = e.person_id
             WHERE pr.run_id = $1
             ORDER BY e.employee_code`,
            [period.run_id]
        );

        const resultIds = resultsQuery.rows.map(row => row.id);
        let linesRows = [];

        if (resultIds.length > 0) {
            const linesQuery = await this._query(
                `SELECT pl.id,
                        pl.result_id,
                        pl.concept_id,
                        pc.code AS concept_code,
                        pc.name AS concept_name,
                        pl.line_type,
                        pl.quantity,
                        pl.rate,
                        pl.amount,
                        pl.source_type,
                        pl.source_id
                 FROM payroll_lines pl
                 INNER JOIN payroll_concepts pc ON pc.id = pl.concept_id
                 WHERE pl.result_id = ANY($1::int[])
                 ORDER BY pl.id`,
                [resultIds]
            );
            linesRows = linesQuery.rows;
        }

        const linesByResult = new Map();
        for (const line of linesRows) {
            if (!linesByResult.has(line.result_id)) {
                linesByResult.set(line.result_id, []);
            }
            linesByResult.get(line.result_id).push({
                id: line.id,
                conceptoId: line.concept_id,
                codigoConcepto: line.concept_code,
                concepto: line.concept_name,
                tipo: line.line_type,
                cantidad: toNumber(line.quantity),
                tarifa: toNumber(line.rate),
                importe: toNumber(line.amount),
                origenTipo: line.source_type,
                origenId: line.source_id
            });
        }

        const resultados = resultsQuery.rows.map(row => ({
            empleadoId: row.employee_id,
            codigo: row.employee_code,
            nombre: row.employee_name,
            salarioBase: toNumber(row.base_salary),
            percepciones: toNumber(row.total_earnings),
            deducciones: toNumber(row.total_deductions),
            neto: toNumber(row.net_amount),
            lineas: linesByResult.get(row.id) || []
        }));

        const salarioBase = round2(sum(resultados.map(row => row.salarioBase)));
        const bonos = round2(sum(
            resultados.flatMap(row => row.lineas)
                .filter(line => line.codigoConcepto === 'BONO')
                .map(line => line.importe)
        ));
        const horasExtras = round2(sum(
            resultados.flatMap(row => row.lineas)
                .filter(line => line.codigoConcepto === 'HORAS_EXTRA')
                .map(line => line.importe)
        ));
        const percepciones = toNumber(period.total_earnings) ?? 0;
        const deducciones = toNumber(period.total_deductions) ?? 0;
        const neto = toNumber(period.total_net) ?? 0;

        const totales = {
            salarioBase,
            bonos,
            horasExtras,
            otrasPercepciones: round2(percepciones - salarioBase - bonos - horasExtras),
            percepciones,
            bruto: percepciones,
            deducciones,
            neto
        };

        const resumen = resultados.map(row => ({
            empleadoId: row.empleadoId,
            codigo: row.codigo,
            nombre: row.nombre,
            salarioBase: row.salarioBase,
            bonos: round2(sum(row.lineas.filter(line => line.codigoConcepto === 'BONO').map(line => line.importe))),
            horasExtras: round2(sum(row.lineas.filter(line => line.codigoConcepto === 'HORAS_EXTRA').map(line => line.importe))),
            bruto: row.percepciones,
            deducciones: row.deducciones,
            neto: row.neto
        }));

        return {
            periodo: period.code,
            periodoInfo: {
                codigo: period.code,
                tipo: period.period_type,
                inicio: period.start_date,
                fin: period.end_date,
                fechaPago: period.payment_date,
                estado: period.period_status
            },
            moneda: 'MXN',
            run: {
                id: period.run_id,
                numero: period.run_number,
                tipo: period.run_type,
                estado: period.run_status,
                calculadaEn: toIso(period.calculated_at),
                cerradaEn: toIso(period.closed_at)
            },
            resultados,
            lineas: resumen,
            totales
        };
    }

    async getNominaStatus(periodCode) {
        const period = await this._getPeriodWithRun(periodCode);

        if (!period.run_id) {
            const closed = period.period_status === 'CERRADO';
            const cancelled = period.period_status === 'CANCELADO';

            return {
                periodo: period.code,
                periodoInfo: {
                    codigo: period.code,
                    tipo: period.period_type,
                    inicio: period.start_date,
                    fin: period.end_date,
                    fechaPago: period.payment_date,
                    estado: period.period_status
                },
                estado: cancelled ? 'CANCELADA' : (closed ? 'CERRADA' : 'ABIERTA'),
                estadoRun: null,
                calculada: false,
                totales: null,
                calculadaEn: null,
                cerradaEn: null,
                cerradaPor: null,
                moneda: 'MXN',
                pagosGenerados: 0,
                run: null
            };
        }

        const detail = await this.getPrenomina(periodCode);
        const paymentsResult = await this._query(
            `SELECT COUNT(*)::int AS count
             FROM payroll_payments
             WHERE run_id = $1`,
            [period.run_id]
        );

        return {
            periodo: period.code,
            periodoInfo: detail.periodoInfo,
            estado: period.run_status === 'CERRADA' ? 'CERRADA' : 'ABIERTA',
            estadoRun: period.run_status,
            calculada: ['CALCULADA', 'CERRADA'].includes(period.run_status),
            totales: detail.totales,
            calculadaEn: toIso(period.calculated_at),
            cerradaEn: toIso(period.closed_at),
            cerradaPor: period.closed_by,
            moneda: 'MXN',
            pagosGenerados: paymentsResult.rows[0].count,
            run: detail.run
        };
    }

    async closeNomina(periodCode, userId = null) {
        return this._withTransaction(async client => {
            const periodResult = await client.query(
                `SELECT id, code, status
                 FROM pay_periods
                 WHERE code = $1
                 FOR UPDATE`,
                [periodCode]
            );

            const period = periodResult.rows[0];
            if (!period) {
                throw new NotFoundError('Periodo no encontrado.');
            }
            if (period.status === 'CERRADO') {
                throw new ConflictError(
                    'La nomina definitiva de este periodo ya fue cerrada.'
                );
            }
            if (period.status === 'CANCELADO') {
                throw new ConflictError('El periodo indicado esta cancelado.');
            }

            const runResult = await client.query(
                `SELECT id, run_number, status,
                        total_earnings, total_deductions, total_net
                 FROM payroll_runs
                 WHERE period_id = $1
                   AND status <> 'CANCELADA'
                 ORDER BY id DESC
                 LIMIT 1
                 FOR UPDATE`,
                [period.id]
            );

            const run = runResult.rows[0];
            if (!run) {
                throw new ConflictError(
                    'Debe calcular la prenomina del periodo antes de cerrar la nomina definitiva.'
                );
            }
            if (run.status === 'CERRADA') {
                throw new ConflictError(
                    'La nomina definitiva de este periodo ya fue cerrada.'
                );
            }
            if (run.status !== 'CALCULADA') {
                throw new ConflictError(
                    'La prenomina del periodo debe estar calculada antes de cerrar la nomina definitiva.'
                );
            }

            // Solo se aplican las cuotas que realmente formaron parte de este run.
            await client.query(
                `WITH aplicadas AS (
                     UPDATE loan_installments li
                     SET status = 'APLICADA',
                         applied_at = CURRENT_TIMESTAMP
                     WHERE li.period_id = $1
                       AND li.status = 'PROGRAMADA'
                       AND EXISTS (
                           SELECT 1
                           FROM payroll_lines pl
                           INNER JOIN payroll_results pr ON pr.id = pl.result_id
                           WHERE pr.run_id = $2
                             AND pl.source_type = 'PRESTAMO'
                             AND pl.source_id = li.id
                       )
                     RETURNING li.loan_id, li.amount
                 )
                 UPDATE employee_loans el
                 SET balance = GREATEST(el.balance - a.total, 0),
                     status = CASE
                         WHEN GREATEST(el.balance - a.total, 0) = 0 THEN 'PAGADO'
                         ELSE el.status
                     END
                 FROM (
                     SELECT loan_id, SUM(amount) AS total
                     FROM aplicadas
                     GROUP BY loan_id
                 ) a
                 WHERE el.id = a.loan_id`,
                [period.id, run.id]
            );

            await client.query(
                `UPDATE bonus_entries
                 SET status = 'APLICADO',
                     applied_at = CURRENT_TIMESTAMP
                 WHERE period_id = $1
                   AND status = 'APROBADO'
                   AND id IN (
                       SELECT pl.source_id
                       FROM payroll_lines pl
                       INNER JOIN payroll_results pr ON pr.id = pl.result_id
                       WHERE pr.run_id = $2
                         AND pl.source_type = 'BONO'
                   )`,
                [period.id, run.id]
            );

            await client.query(
                `UPDATE overtime_entries
                 SET status = 'APLICADO',
                     applied_at = CURRENT_TIMESTAMP
                 WHERE period_id = $1
                   AND status = 'APROBADO'
                   AND id IN (
                       SELECT pl.source_id
                       FROM payroll_lines pl
                       INNER JOIN payroll_results pr ON pr.id = pl.result_id
                       WHERE pr.run_id = $2
                         AND pl.source_type = 'HORAS_EXTRA'
                   )`,
                [period.id, run.id]
            );

            const paymentsResult = await client.query(
                `INSERT INTO payroll_payments
                     (run_id, result_id, employee_id, payment_date, amount, status)
                 SELECT $1,
                        pr.id,
                        pr.employee_id,
                        COALESCE(pp.payment_date, pp.end_date),
                        pr.net_amount,
                        'PENDIENTE'
                 FROM payroll_results pr
                 INNER JOIN pay_periods pp ON pp.id = $2
                 WHERE pr.run_id = $1
                 ON CONFLICT (result_id) DO NOTHING`,
                [run.id, period.id]
            );

            const closedResult = await client.query(
                `UPDATE payroll_runs
                 SET status = 'CERRADA',
                     closed_by = $2::int,
                     closed_at = CURRENT_TIMESTAMP
                 WHERE id = $1
                 RETURNING closed_at, total_earnings, total_deductions, total_net`,
                [run.id, userId]
            );

            await client.query(
                `UPDATE pay_periods
                 SET status = 'CERRADO'
                 WHERE id = $1`,
                [period.id]
            );

            const closed = closedResult.rows[0];

            const breakdownResult = await client.query(
                `SELECT
                     COALESCE((
                         SELECT SUM(pr.base_salary)
                         FROM payroll_results pr
                         WHERE pr.run_id = $1
                     ), 0) AS salario_base,
                     COALESCE((
                         SELECT SUM(pl.amount)
                         FROM payroll_lines pl
                         INNER JOIN payroll_results pr ON pr.id = pl.result_id
                         INNER JOIN payroll_concepts pc ON pc.id = pl.concept_id
                         WHERE pr.run_id = $1
                           AND pc.code = 'BONO'
                     ), 0) AS bonos,
                     COALESCE((
                         SELECT SUM(pl.amount)
                         FROM payroll_lines pl
                         INNER JOIN payroll_results pr ON pr.id = pl.result_id
                         INNER JOIN payroll_concepts pc ON pc.id = pl.concept_id
                         WHERE pr.run_id = $1
                           AND pc.code = 'HORAS_EXTRA'
                     ), 0) AS horas_extras`,
                [run.id]
            );

            const breakdown = breakdownResult.rows[0];
            const percepciones = toNumber(closed.total_earnings) ?? 0;
            const deducciones = toNumber(closed.total_deductions) ?? 0;
            const salarioBase = toNumber(breakdown.salario_base) ?? 0;
            const bonos = toNumber(breakdown.bonos) ?? 0;
            const horasExtras = toNumber(breakdown.horas_extras) ?? 0;

            return {
                periodo: period.code,
                estado: 'CERRADA',
                moneda: 'MXN',
                runId: run.id,
                totales: {
                    salarioBase,
                    bonos,
                    horasExtras,
                    otrasPercepciones: round2(percepciones - salarioBase - bonos - horasExtras),
                    percepciones,
                    bruto: percepciones,
                    deducciones,
                    neto: toNumber(closed.total_net) ?? 0
                },
                cerradaEn: toIso(closed.closed_at),
                cerradaPor: userId,
                pagosGenerados: paymentsResult.rowCount
            };
        });
    }

    async getApprovedTimeEntries(periodId, employeeIds) {
        const result = await this._query(
            `SELECT t.employee_id,
                    SUM(t.hours) AS total_hours,
                    MAX(t.hourly_rate) AS hourly_rate
             FROM time_entries t
             INNER JOIN pay_periods pp
                 ON t.work_date BETWEEN pp.start_date AND pp.end_date
             WHERE pp.id = $1
               AND t.status = 'APROBADO'
               AND t.employee_id = ANY($2::int[])
             GROUP BY t.employee_id`,
            [periodId, employeeIds]
        );

        return result.rows.map(row => ({
            employeeId: row.employee_id,
            hours: toNumber(row.total_hours),
            hourlyRate: toNumber(row.hourlyRate)
        }));
    }

    // ------------------------------------------------------------------
    // Conceptos de nomina (Bloque 3: nomina venezolana)
    // ------------------------------------------------------------------
    async listConcepts({ categoria = null, tipo = null, active = true } = {}) {
        const conditions = [];
        const params = [];

        if (active !== null && active !== undefined) {
            params.push(active);
            conditions.push(`c.active = $${params.length}`);
        }
        if (categoria) {
            params.push(categoria);
            conditions.push(`c.categoria = $${params.length}`);
        }
        if (tipo) {
            params.push(tipo);
            conditions.push(`c.tipo = $${params.length}`);
        }

        const where = conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')}`
            : '';

        const result = await this._query(
            `SELECT id, codigo, nombre, tipo, categoria, unidad, calculo,
                    porcentaje, tope_base, piso_base, active
             FROM concepto c
             ${where}
             ORDER BY c.codigo`,
            params
        );

        return result.rows.map(row => ({
            id: row.id,
            codigo: row.codigo,
            nombre: row.nombre,
            tipo: row.tipo,
            categoria: row.categoria,
            unidad: row.unidad,
            calculo: row.calculo,
            porcentaje: toNumber(row.porcentaje),
            topeBase: toNumber(row.tope_base),
            pisoBase: toNumber(row.piso_base),
            active: row.active
        }));
    }

    async getConceptByCode(codigo) {
        const result = await this._query(
            `SELECT id, codigo, nombre, tipo, categoria, unidad, calculo,
                    porcentaje, tope_base, piso_base, active
             FROM concepto
             WHERE codigo = $1
             LIMIT 1`,
            [codigo]
        );
        return result.rows[0] || null;
    }

    async listAportesLey({ active = true } = {}) {
        const result = await this._query(
            `SELECT tal.id, tal.concepto_id, c.codigo, c.nombre, tal.nombre AS aporte_nombre,
                    tal.porcentaje, tal.tope_salario, tal.active
             FROM tipo_aporte_ley tal
             INNER JOIN concepto c ON c.id = tal.concepto_id
             WHERE tal.active = $1
             ORDER BY c.codigo`,
            [active]
        );

        return result.rows.map(row => ({
            id: row.id,
            conceptoId: row.concepto_id,
            codigo: row.codigo,
            nombre: row.aporte_nombre || row.nombre,
            conceptoNombre: row.nombre,
            porcentaje: toNumber(row.porcentaje),
            topeSalario: toNumber(row.tope_salario),
            active: row.active
        }));
    }

    // ------------------------------------------------------------------
    // Despidos (Bloque 4: prorrateo por dias)
    // ------------------------------------------------------------------
    async listDespidos({ employeeId = null, periodo = null } = {}) {
        const conditions = [];
        const params = [];

        if (employeeId) {
            params.push(employeeId);
            conditions.push(`d.employee_id = $${params.length}`);
        }
        if (periodo) {
            params.push(periodo);
            conditions.push(`pp.code = $${params.length}`);
        }

        const where = conditions.length > 0
            ? `WHERE ${conditions.join(' AND ')}`
            : '';

        const result = await this._query(
            `SELECT d.id, d.employee_id, e.employee_code, p.name AS employee_name,
                    d.fecha_efecto, d.motivo, d.tipo_contrato, d.liquidacion_pagada,
                    pp.code AS periodo_code
             FROM despido d
             INNER JOIN employees e ON e.id = d.employee_id
             INNER JOIN person p ON p.id = e.person_id
             LEFT JOIN pay_periods pp
                 ON d.fecha_efecto BETWEEN pp.start_date AND pp.end_date
             ${where}
             ORDER BY d.fecha_efecto DESC, d.id DESC
             LIMIT 200`,
            params
        );

        return result.rows.map(row => ({
            id: row.id,
            employeeId: row.employee_id,
            employeeCode: row.employee_code,
            employeeName: row.employee_name,
            fechaEfecto: row.fecha_efecto,
            motivo: row.motivo,
            tipoContrato: row.tipo_contrato,
            liquidacionPagada: row.liquidacion_pagada,
            periodoCode: row.periodo_code
        }));
    }

    async getDespidoByEmployee(employeeId) {
        const result = await this._query(
            `SELECT d.id, d.employee_id, d.fecha_efecto, d.motivo,
                    d.tipo_contrato, d.liquidacion_pagada
             FROM despido d
             WHERE d.employee_id = $1
             ORDER BY d.fecha_efecto DESC
             LIMIT 1`,
            [employeeId]
        );
        return result.rows[0] || null;
    }

    async createDespido({ employeeId, fechaEfecto, motivo, tipoContrato }) {
        return this._withTransaction(async client => {
            // Marcar al empleado como cesado
            await client.query(
                `UPDATE employees
                 SET fecha_cese = $2::date,
                     status = 'BAJA'
                 WHERE id = $1`,
                [employeeId, fechaEfecto]
            );

            const result = await client.query(
                `INSERT INTO despido
                     (employee_id, fecha_efecto, motivo, tipo_contrato, liquidacion_pagada)
                 VALUES ($1, $2::date, $3, $4, FALSE)
                 RETURNING id, employee_id, fecha_efecto, motivo, tipo_contrato, liquidacion_pagada`,
                [employeeId, fechaEfecto, motivo, tipoContrato]
            );
            return result.rows[0];
        });
    }
}

module.exports = PayrollRepository;


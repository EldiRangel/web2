'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const pool = require('../server/config/database');
const PayrollRepository = require('../server/src/repositories/PayrollRepository');
const MailOutboxService = require('../server/src/services/MailOutboxService');

// Los tests ya no dependen de empleados demo: crean sus propios fixtures.
const TEST_CODES = ['TEST-UX-001', 'TEST-UX-002'];
const TEST_EMAILS = ['test-ux-1@example.invalid', 'test-ux-2@example.invalid'];
const TEST_NAMES = ['AAA Prueba UX', 'ZZZ Prueba UX'];

async function clearEmployeeFixtures() {
    await pool.query('DELETE FROM employees WHERE employee_code = ANY($1)', [TEST_CODES]);
    await pool.query('DELETE FROM person WHERE email = ANY($1)', [TEST_EMAILS]);
}

before(async () => {
    await clearEmployeeFixtures();
    for (let index = 0; index < TEST_CODES.length; index += 1) {
        const person = await pool.query(
            `INSERT INTO person (name, email, active) VALUES ($1, $2, TRUE) RETURNING id`,
            [TEST_NAMES[index], TEST_EMAILS[index]]
        );
        await pool.query(
            `INSERT INTO employees
                (person_id, employee_code, position, hire_date, status)
             VALUES ($1, $2, 'Prueba UX', DATE '2026-01-01', 'ACTIVO')`,
            [person.rows[0].id, TEST_CODES[index]]
        );
    }
});

after(async () => {
    await clearEmployeeFixtures();
    await pool.end();
});

test('employees conserva una sola columna para fecha, forma de pago y jornada', async () => {
    const result = await pool.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'employees'`
    );
    const columns = result.rows.map(row => row.column_name);

    for (const legacy of ['fecha_ingreso', 'tipo_pago', 'horas_mensuales']) {
        assert.equal(columns.includes(legacy), false, `Queda la columna legacy ${legacy}`);
    }
    for (const canonical of ['hire_date', 'payment_type', 'monthly_hours', 'fecha_cese']) {
        assert.equal(columns.includes(canonical), true, `Falta la columna ${canonical}`);
    }
});

test('la secuencia de method no puede repetir el id 47', async () => {
    const sequence = await pool.query('SELECT last_value FROM method_id_seq');
    const maximum = await pool.query('SELECT COALESCE(MAX(id), 0)::int AS max_id FROM method');
    assert.ok(Number(sequence.rows[0].last_value) >= Number(maximum.rows[0].max_id));
});

test('un periodo SEMANAL exige el formato YYYY-MM-Wnn', async () => {
    const client = await pool.connect();

    try {
        await client.query('BEGIN');
        await client.query(
            `INSERT INTO pay_periods (code, period_type, start_date, end_date)
             VALUES ('2099-01-W01', 'SEMANAL', DATE '2099-01-04', DATE '2099-01-10')`
        );
        await client.query('ROLLBACK');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }

    let rejected = false;
    try {
        await client.query('BEGIN');
        await client.query(
            `INSERT INTO pay_periods (code, period_type, start_date, end_date)
             VALUES ('2099-W01', 'SEMANAL', DATE '2099-01-04', DATE '2099-01-10')`
        );
    } catch (error) {
        rejected = true;
    } finally {
        await client.query('ROLLBACK');
        client.release();
    }

    assert.equal(rejected, true, 'El formato antiguo YYYY-Wnn todavia se acepta');
});

test('la paginacion de empleados respeta limite, offset y total', async () => {
    const repository = new PayrollRepository();
    const first = await repository.getEmployeesPage({
        busqueda: 'TEST-UX', limit: 1, offset: 0
    });
    const second = await repository.getEmployeesPage({
        busqueda: 'TEST-UX', limit: 1, offset: 1
    });

    assert.equal(first.total, 2);
    assert.equal(first.rows.length, 1);
    assert.equal(second.rows.length, 1);
    assert.equal(first.rows[0].id === second.rows[0].id, false);
});

test('la busqueda de empleados se resuelve en servidor y escapa comodines', async () => {
    const repository = new PayrollRepository();

    const byCode = await repository.getEmployeesPage({
        status: null,
        busqueda: 'TEST-UX',
        limit: 10
    });
    assert.equal(byCode.total, 2, 'La busqueda por codigo no encontro los fixtures');

    const byName = await repository.getEmployeesPage({
        status: null,
        busqueda: 'test-ux',
        limit: 10
    });
    assert.equal(byName.total, byCode.total, 'La busqueda debe ser insensible a mayusculas');

    const missing = await repository.getEmployeesPage({
        status: null,
        busqueda: 'NO-EXISTE-123',
        limit: 10
    });
    assert.equal(missing.total, 0);

    const literalPercent = await repository.getEmployeesPage({
        status: null,
        busqueda: '%',
        limit: 10
    });
    assert.equal(literalPercent.total, 0, 'El comodin % debe buscarse como texto literal');
});

test('el orden de empleados se aplica en servidor y no interpola texto del cliente', async () => {
    const repository = new PayrollRepository();
    const base = { busqueda: 'TEST-UX', limit: 10 };
    const ascending = await repository.getEmployeesPage({
        ...base, orden: 'nombre', direccion: 'ASC'
    });
    const descending = await repository.getEmployeesPage({
        ...base, orden: 'nombre', direccion: 'DESC'
    });

    assert.equal(ascending.total, 2);
    assert.equal(descending.total, 2);
    assert.equal(ascending.rows[0].employeeCode, 'TEST-UX-001');
    assert.equal(descending.rows[0].employeeCode, 'TEST-UX-002');

    const injected = await repository.getEmployeesPage({
        ...base, orden: 'nombre; DROP TABLE person', direccion: 'ASC', limit: 1
    });
    assert.equal(injected.total, 2, 'Un orden invalido no debe filtrar filas');
    assert.equal(injected.rows[0].employeeCode, 'TEST-UX-001');
});

test('la cola de correos pagina con total y sin solapar resultados', async () => {
    const service = new MailOutboxService();
    const first = await service.listar({ limite: 2, offset: 0, paginado: true });
    const second = await service.listar({ limite: 2, offset: 2, paginado: true });

    assert.ok(first.rows.length <= 2);
    assert.ok(second.rows.length <= 2);
    assert.equal(first.rows.length + second.rows.length, Math.min(first.total, 4));

    const firstIds = first.rows.map(row => row.id);
    const secondIds = second.rows.map(row => row.id);
    assert.equal(firstIds.some(id => secondIds.includes(id)), false);
});

test('APORTE_PATRONAL_SSO tiene un solo porcentaje y un solo registro', async () => {
    const concept = await pool.query(
        `SELECT porcentaje FROM concepto WHERE codigo = 'APORTE_PATRONAL_SSO'`
    );
    assert.equal(Number(concept.rows[0].porcentaje), 0.1725);

    const aporte = await pool.query(
        `SELECT porcentaje FROM tipo_aporte_ley
          WHERE concepto_id = (SELECT id FROM concepto WHERE codigo = 'APORTE_PATRONAL_SSO')`
    );
    assert.equal(aporte.rowCount, 1);
    assert.equal(Number(aporte.rows[0].porcentaje), 0.1725);

    const duplicates = await pool.query(
        `SELECT COUNT(*)::int AS total
           FROM (SELECT concepto_id, nombre FROM tipo_aporte_ley
                  GROUP BY concepto_id, nombre HAVING COUNT(*) > 1) d`
    );
    assert.equal(duplicates.rows[0].total, 0);
});

test('employee_loans admite solicitudes PENDIENTE con motivo y decision', async () => {
    const columns = await pool.query(
        `SELECT column_name FROM information_schema.columns
          WHERE table_schema = CURRENT_SCHEMA() AND table_name = 'employee_loans'`
    );
    const names = columns.rows.map(row => row.column_name);

    for (const column of [
        'requested_installments', 'request_note', 'decision_note', 'approved_by', 'approved_at'
    ]) {
        assert.equal(names.includes(column), true, `Falta la columna ${column}`);
    }

    const constraint = await pool.query(
        `SELECT pg_get_constraintdef(oid) AS definition
           FROM pg_constraint
          WHERE conrelid = 'employee_loans'::regclass
            AND conname = 'employee_loans_status_check'`
    );
    assert.equal(constraint.rowCount, 1);
    assert.match(constraint.rows[0].definition, /PENDIENTE/);
});

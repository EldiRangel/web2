'use strict';

/**
 * Purga de datos de demostracion.
 *
 * Quita credenciales conocidas y empleados ficticios sin tocar Catalagos,
 * empleados reales ni calculos que no pertenezcan a la demo. Se ejecuta
 * automaticamente al migrar en produccion y puede ejecutarse a mano:
 *
 *   node database/purgeDemo.js           elimina los datos demo
 *   node database/purgeDemo.js --dry-run solo informa cuantos habria
 */
require('dotenv').config();

const pool = require('../server/config/database');

const DEMO_EMAILS = Object.freeze([
    'ana@example.com',
    'bruno@example.com',
    'carla@example.com',
    'empleado@example.com'
]);

const DEMO_EMPLOYEE_CODES = Object.freeze([
    'DEMO-001', 'DEMO-002', 'DEMO-003', 'DEMO-004'
]);

async function tableExists(client, name) {
    const result = await client.query('SELECT to_regclass($1) IS NOT NULL AS exists', [name]);
    return result.rows[0].exists === true;
}

async function count(client, sql, params) {
    const result = await client.query(sql, params);
    return Number(result.rows[0].total) || 0;
}

async function deleteRows(client, table, where, params, removed) {
    if (!(await tableExists(client, table))) return;
    const result = await client.query(`DELETE FROM ${table} WHERE ${where}`, params);
    removed[table] = (removed[table] || 0) + (result.rowCount || 0);
}

function summarize(removed) {
    const active = Object.entries(removed).filter(([, count]) => count > 0);
    return active.length
        ? active.map(([table, count]) => `${table}:${count}`).join(', ')
        : 'sin cambios';
}

/**
 * @param {{query: Function}} client cliente de PostgreSQL con transaccion libre
 * @param {{dryRun?: boolean}} options
 */
async function purgeDemo(client, { dryRun = false } = {}) {
    const removed = {};

    const userIds = (await client.query(
        'SELECT id FROM users WHERE email = ANY($1)',
        [DEMO_EMAILS]
    )).rows.map(row => row.id);

    const employeeRows = (await client.query(
        `SELECT id FROM employees
          WHERE employee_code = ANY($1)
             OR person_id IN (SELECT id FROM person WHERE email = ANY($2))`,
        [DEMO_EMPLOYEE_CODES, DEMO_EMAILS]
    )).rows;
    const employeeIds = employeeRows.map(row => row.id);

    const runIds = employeeIds.length ? (await client.query(
        `SELECT DISTINCT run_id FROM payroll_results WHERE employee_id = ANY($1)`,
        [employeeIds]
    )).rows.map(row => row.run_id) : [];

    if (dryRun) {
        removed.usuarios_demo = userIds.length;
        removed.empleados_demo = employeeIds.length;
        removed.runs_demo = runIds.length;
        return { removed, resumen: summarize(removed) };
    }

    await client.query('BEGIN');
    try {
        await deleteRows(client, '"session"', "sess->'user'->>'UserID' = ANY($1)",
            [userIds.map(String)], removed);
        await deleteRows(client, 'login_attempts', 'email = ANY($1)', [DEMO_EMAILS], removed);
        await deleteRows(client, 'password_recovery', 'user_id = ANY($1)', [userIds], removed);
        await deleteRows(client, 'refresh_tokens', 'user_id = ANY($1)', [userIds], removed);
        await deleteRows(client, 'mail_outbox', 'to_email = ANY($1)', [DEMO_EMAILS], removed);
        await deleteRows(client, 'user_profiles', 'user_id = ANY($1)', [userIds], removed);
        await deleteRows(client, 'users', 'id = ANY($1)', [userIds], removed);

        await deleteRows(client, 'payroll_lines',
            'result_id IN (SELECT id FROM payroll_results WHERE employee_id = ANY($1))',
            [employeeIds], removed);
        await deleteRows(client, 'payroll_results', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'payroll_payments', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'bonus_entries', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'overtime_entries', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'time_entries', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'employee_compensations', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'employee_deductions', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'loan_installments',
            'loan_id IN (SELECT id FROM employee_loans WHERE employee_id = ANY($1))',
            [employeeIds], removed);
        await deleteRows(client, 'employee_loans', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'despido', 'employee_id = ANY($1)',
            [employeeIds], removed);
        await deleteRows(client, 'payroll_runs', 'id = ANY($1)', [runIds], removed);
        await deleteRows(client, 'employees', 'id = ANY($1)', [employeeIds], removed);

        await deleteRows(client, 'person',
            `email = ANY($1)
               AND id NOT IN (SELECT person_id FROM users WHERE person_id IS NOT NULL)
               AND id NOT IN (SELECT person_id FROM employees WHERE person_id IS NOT NULL)`,
            [DEMO_EMAILS], removed);

        await deleteRows(client, 'pay_periods',
            `code IN ('2026-09','2026-10','2026-11','2026-12','2027-01')
               AND NOT EXISTS (SELECT 1 FROM payroll_runs WHERE payroll_runs.period_id = pay_periods.id)`,
            [], removed);

        await client.query('COMMIT');
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    }

    return { removed, resumen: summarize(removed) };
}

module.exports = { purgeDemo, DEMO_EMAILS, DEMO_EMPLOYEE_CODES };

if (require.main === module) {
    const dryRun = process.argv.includes('--dry-run');

    (async () => {
        const client = await pool.connect();
        try {
            const result = await purgeDemo(client, { dryRun });
            console.log(
                dryRun
                    ? `Purga demo (simulacion): ${result.resumen}`
                    : `Purga demo completada: ${result.resumen}`
            );
        } finally {
            client.release();
            await pool.end();
        }
    })().catch(error => {
        console.error('[Purga demo]', error.message);
        process.exitCode = 1;
    });
}

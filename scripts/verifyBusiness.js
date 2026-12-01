'use strict';

// Verifica la capa de negocio de nómina contra la base de datos.
/**
 * Diagnostico de la capa de negocio de nomina contra PostgreSQL.
 *
 * Uso:
 *   node scripts/verifyBusiness.js
 *   node scripts/verifyBusiness.js --periodo=2026-11
 *   node scripts/verifyBusiness.js --empleado=1
 *   node scripts/verifyBusiness.js --periodo=2026-11 --calcular
 *
 * Por defecto solo lee datos. Con --calcular ejecuta la prenomina del periodo
 * indicado, que es una operacion de escritura pero repetible mientras el
 * periodo no este cerrado. El cierre definitivo nunca se ejecuta aqui.
 */

// Carga entorno y conexión a la BD.
require('dotenv').config();

const pool = require('../server/config/database');
// Importa repositorio y reglas de negocio.
const PayrollRepository = require('../server/src/repositories/PayrollRepository');
const Empleados = require('../server/src/business/Empleados');
const Salarios = require('../server/src/business/Salarios');
const Bonos = require('../server/src/business/Bonos');
const HorasExtras = require('../server/src/business/HorasExtras');
const Prestamos = require('../server/src/business/Prestamos');
const Prenomina = require('../server/src/business/Prenomina');
const NominaDefinitiva = require('../server/src/business/NominaDefinitiva');

// Convierte los argumentos en opciones.
function parseArgs(argv) {
    const args = {};

    // Recorre cada argumento --clave=valor.
    for (const arg of argv) {
        if (!arg.startsWith('--')) continue;
        const [key, value] = arg.slice(2).split('=');
        args[key] = value === undefined ? true : value;
    }

    return args;
}

// Resume un resultado para mostrarlo.
function describe(value) {
    if (Array.isArray(value)) return `${value.length} registro(s)`;
    if (value === null) return 'sin datos';
    if (value && typeof value === 'object') {
        const keys = Object.keys(value);
        return keys.length > 0 ? keys.slice(0, 5).join(', ') : 'objeto vacio';
    }
    return String(value);
}

// Ejecuta las verificaciones de negocio.
async function main() {
    // Lee las opciones indicadas.
    const args = parseArgs(process.argv.slice(2));
    // Crea el repositorio y los servicios.
    const repository = new PayrollRepository();
    const empleados = new Empleados(repository);
    const salarios = new Salarios(repository);
    const bonos = new Bonos(repository);
    const horasExtras = new HorasExtras(repository);
    const prestamos = new Prestamos(repository);
    const prenomina = new Prenomina(repository);
    const definitiva = new NominaDefinitiva(repository);

    // Contabiliza ejecuciones y fallos.
    let failures = 0;
    let executed = 0;

    // Ejecuta una operación y registra el resultado.
    const run = async (name, operation, { optional = false } = {}) => {
        try {
            const result = await operation();
            executed += 1;
            console.log(`OK    ${name.padEnd(38)} ${describe(result)}`);
            return result;
        } catch (error) {
            const missing = error && (error.status === 404 || error.code === 'NOT_FOUND');

            if (optional && missing) {
                console.log(`VACIO ${name.padEnd(38)} sin datos para el periodo`);
                return null;
            }

            failures += 1;
            console.error(`FALLO ${name.padEnd(38)} ${error.message}`);
            return null;
        }
    };

    // Busca el periodo a verificar.
    try {
        // Consulta un periodo abierto.
        const periodResult = await pool.query(
            `SELECT code
             FROM pay_periods
             WHERE ($1::text IS NULL OR code = $1)
               AND status IN ('ABIERTO', 'CALCULADO')
             ORDER BY code
             LIMIT 1`,
            [args.periodo || null]
        );

        // Toma el código del periodo.
        const periodCode = periodResult.rows[0] && periodResult.rows[0].code;

        // Detiene si no hay periodo válido.
        if (!periodCode) {
            console.error(
                args.periodo
                    ? `No existe un periodo abierto con codigo ${args.periodo}.`
                    : 'No hay periodos abiertos. Ejecuta npm run db:payroll.'
            );
            process.exitCode = 1;
            return;
        }

        // Muestra el periodo seleccionado.
        console.log(`Periodo: ${periodCode}`);

        // Lista los empleados activos.
        const activeEmployees = await run(
            'Empleados.listar',
            () => empleados.listar({ estado: 'ACTIVO', limite: 100 })
        );

        // Requiere al menos un empleado activo.
        if (!activeEmployees || activeEmployees.length === 0) {
            console.error('No hay empleados activos para verificar.');
            process.exitCode = 1;
            return;
        }

        // Elige el empleado a verificar.
        const requestedId = args.empleado ? Number(args.empleado) : activeEmployees[0].id;
        // Valida el id del empleado.
        if (!Number.isSafeInteger(requestedId) || requestedId <= 0) {
            console.error('El argumento --empleado debe ser un entero positivo.');
            process.exitCode = 1;
            return;
        }

        // Consulta el empleado elegido.
        const employee = await run(
            'Empleados.consultar',
            () => empleados.consultar({ empleadoId: requestedId })
        );

        // Detiene si el empleado no existe.
        if (!employee) {
            process.exitCode = 1;
            return;
        }

        // Verifica el salario.
        await run(
            'Salarios.consultar',
            () => salarios.consultar({ empleadoId: employee.id })
        );

        // Verifica los bonos del periodo.
        await run(
            'Bonos.listar',
            () => bonos.listar({ empleadoId: employee.id, periodo: periodCode })
        );

        // Verifica las horas extras.
        await run(
            'HorasExtras.listar',
            () => horasExtras.listar({ empleadoId: employee.id, periodo: periodCode })
        );

        // Verifica los préstamos.
        await run(
            'Prestamos.listar',
            () => prestamos.listar({ empleadoId: employee.id })
        );

        // Calcula la prenómina si se pide.
        if (args.calcular) {
            const calculation = await run(
                'Prenomina.calcular',
                () => prenomina.calcular({ periodo: periodCode }, {})
            );

            // Muestra los totales calculados.
            if (calculation) {
                console.log(`      Totales: ${JSON.stringify(calculation.totales)}`);
            }
        // Indica cómo activar el cálculo.
        } else {
            console.log('OMIT  Prenomina.calcular                     usa --calcular para ejecutar');
        }

        // Consulta la prenómina.
        await run(
            'Prenomina.consultar',
            () => prenomina.consultar({ periodo: periodCode }),
            { optional: true }
        );

        // Consulta la nómina definitiva.
        await run(
            'NominaDefinitiva.consultar',
            () => definitiva.consultar({ periodo: periodCode }),
            { optional: true }
        );

        // Avisa que no cierra la nómina.
        console.log(
            'OMIT  NominaDefinitiva.cerrar                operacion irreversible; no se ejecuta en el diagnostico'
        );

        // Muestra el resumen final.
        console.log(`\nOperaciones ejecutadas: ${executed}. Fallos: ${failures}.`);
        if (failures > 0) process.exitCode = 1;
    // Cierra el pool de conexiones.
    } finally {
        await pool.end();
    }
}

// Arranca el diagnóstico y captura fallos.
main().catch(error => {
    console.error('Error inesperado:', error.message);
    process.exitCode = 1;
});

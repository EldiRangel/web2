'use strict';

const { NotFoundError, ValidationError } = require('../errors/AppError');
const PayrollRepository = require('../repositories/PayrollRepository');

function mapEmployee(employee) {
    return {
        id: employee.id,
        codigo: employee.employeeCode,
        nombre: employee.name,
        correo: employee.email,
        puesto: employee.position,
        departamento: employee.department,
        fechaIngreso: employee.hireDate,
        estado: employee.status,
        acceso: employee.acceso || null,
        paymentType: employee.paymentType || null,
        payFrequency: employee.payFrequency || null,
        hourlyRate: employee.hourlyRate ?? null,
        monthlyHours: employee.monthlyHours ?? null,
        salarioBase: employee.salarioBase ?? null
    };
}

class Empleados {
    constructor(repository = new PayrollRepository()) {
        this.repository = repository;
    }

    // Lista empleados 
    async listar({
        estado = 'ACTIVO',
        limite = 100,
        paginado = false,
        offset = 0,
        busqueda = null,
        orden = '',
        direccion = 'ASC'
    } = {}) {
        const params = {
            status: estado === 'TODOS' ? null : estado,
            limit: limite
        };

        if (busqueda) params.busqueda = busqueda;
        if (orden) {
            params.orden = orden;
            params.direccion = direccion;
        }

        if (!paginado) {
            const employees = await this.repository.getEmployees(params);
            return employees.map(mapEmployee);
        }

        const page = await this.repository.getEmployeesPage({ ...params, offset });
        return {
            rows: page.rows.map(mapEmployee),
            total: page.total,
            offset,
            limit: limite,
            busqueda: busqueda || ''
        };
    }

    // Valida y crea un empleado
    async crear({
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
        creadoPor = null
    }) {
        const cleanCode = typeof codigo === 'string' ? codigo.trim() : '';
        const cleanName = typeof nombre === 'string' ? nombre.trim() : '';

        if (!cleanCode) {
            throw new ValidationError('El codigo del empleado es obligatorio.');
        }
        if (cleanCode.length > 30) {
            throw new ValidationError('El codigo del empleado no puede superar 30 caracteres.');
        }
        if (!cleanName) {
            throw new ValidationError('El nombre del empleado es obligatorio.');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIngreso || '')) {
            throw new ValidationError('La fecha de ingreso debe tener formato YYYY-MM-DD.');
        }
        if (!['FIJO', 'POR_HORA'].includes(paymentType)) {
            throw new ValidationError('El tipo de pago debe ser FIJO o POR_HORA.');
        }
        if (!['MENSUAL', 'QUINCENAL', 'SEMANAL'].includes(payFrequency)) {
            throw new ValidationError('La frecuencia de pago no es valida.');
        }

        let cleanSalary = null;
        let cleanHourlyRate = null;
        let cleanMonthlyHours = Number(monthlyHours) || 160;

        if (paymentType === 'POR_HORA') {
            cleanHourlyRate = Number(hourlyRate);
            if (!Number.isFinite(cleanHourlyRate) || cleanHourlyRate <= 0) {
                throw new ValidationError('La tarifa por hora debe ser mayor que cero.');
            }
        } else {
            cleanSalary = Number(salarioBase);
            if (!Number.isFinite(cleanSalary) || cleanSalary <= 0) {
                throw new ValidationError('El salario base debe ser mayor que cero.');
            }
        }

        if (!Number.isFinite(cleanMonthlyHours) || cleanMonthlyHours <= 0) {
            throw new ValidationError('Las horas mensuales deben ser mayor que cero.');
        }

        const employee = await this.repository.createEmployee({
            codigo: cleanCode,
            nombre: cleanName,
            correo: correo && String(correo).trim() ? String(correo).trim() : null,
            puesto: puesto && String(puesto).trim() ? String(puesto).trim() : null,
            departamento: departamento && String(departamento).trim() ? String(departamento).trim() : null,
            fechaIngreso,
            paymentType,
            payFrequency,
            hourlyRate: cleanHourlyRate,
            monthlyHours: cleanMonthlyHours,
            salarioBase: cleanSalary,
            createdBy: creadoPor
        });

        return mapEmployee(employee);
    }

    // Valida y actualiza un empleado
    async actualizar({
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
            throw new ValidationError('El identificador del empleado es obligatorio.');
        }

        const cleanCode = typeof codigo === 'string' ? codigo.trim() : '';
        const cleanName = typeof nombre === 'string' ? nombre.trim() : '';

        if (!cleanCode) {
            throw new ValidationError('El codigo del empleado es obligatorio.');
        }
        if (cleanCode.length > 30) {
            throw new ValidationError('El codigo del empleado no puede superar 30 caracteres.');
        }
        if (!cleanName) {
            throw new ValidationError('El nombre del empleado es obligatorio.');
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaIngreso || '')) {
            throw new ValidationError('La fecha de ingreso debe tener formato YYYY-MM-DD.');
        }
        if (!['FIJO', 'POR_HORA'].includes(paymentType)) {
            throw new ValidationError('El tipo de pago debe ser FIJO o POR_HORA.');
        }
        if (!['MENSUAL', 'QUINCENAL', 'SEMANAL'].includes(payFrequency)) {
            throw new ValidationError('La frecuencia de pago no es valida.');
        }

        let cleanSalary = null;
        let cleanHourlyRate = null;
        let cleanMonthlyHours = Number(monthlyHours) || 160;

        if (paymentType === 'POR_HORA') {
            cleanHourlyRate = Number(hourlyRate);
            if (!Number.isFinite(cleanHourlyRate) || cleanHourlyRate <= 0) {
                throw new ValidationError('La tarifa por hora debe ser mayor que cero.');
            }
        } else if (salarioBase !== null && salarioBase !== '' && salarioBase !== undefined) {
            cleanSalary = Number(salarioBase);
            if (!Number.isFinite(cleanSalary) || cleanSalary <= 0) {
                throw new ValidationError('El salario base debe ser mayor que cero.');
            }
        }

        if (!Number.isFinite(cleanMonthlyHours) || cleanMonthlyHours <= 0) {
            throw new ValidationError('Las horas mensuales deben ser mayor que cero.');
        }

        const employee = await this.repository.updateEmployee({
            empleadoId: id,
            codigo: cleanCode,
            nombre: cleanName,
            correo: correo && String(correo).trim() ? String(correo).trim() : null,
            puesto: puesto && String(puesto).trim() ? String(puesto).trim() : null,
            departamento: departamento && String(departamento).trim()
                ? String(departamento).trim()
                : null,
            fechaIngreso,
            paymentType,
            payFrequency,
            hourlyRate: cleanHourlyRate,
            monthlyHours: cleanMonthlyHours,
            salarioBase: cleanSalary,
            salarioDesde,
            actualizadoPor
        });

        return mapEmployee(employee);
    }

    // Devuelve un empleado por identificador
    async consultar({ empleadoId }) {
        const employee = await this.repository.getEmployeeById(empleadoId);
        if (!employee) {
            throw new NotFoundError('Empleado no encontrado.');
        }
        return mapEmployee(employee);
    }
}

module.exports = Empleados;

'use strict';

const PayrollRepository = require('../repositories/PayrollRepository');

class NominaDefinitiva {
    constructor(repository = new PayrollRepository()) {
        this.repository = repository;
    }

    // Devuelve el estado de la nomina
    async consultar({ periodo }) {
        return this.repository.getNominaStatus(periodo);
    }

    // Cierra la nomina del periodo
    async cerrar({ periodo }, context = {}) {
        return this.repository.closeNomina(
            periodo,
            context && context.userId ? context.userId : null
        );
    }
}

module.exports = NominaDefinitiva;

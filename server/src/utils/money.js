// Utilidades compartidas para importes de nomina.
'use strict';

// Redondea a dos decimales.
function round2(value) {
    return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

// Suma una lista de importes.
function sum(values) {
    return values.reduce((total, value) => total + Number(value || 0), 0);
}

module.exports = { round2, sum };

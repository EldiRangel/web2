// Define los menús de navegación y las etiquetas de cada ruta.
export const NAV = [
    {
        label: 'General',
        items: [
            { route: 'dashboard', label: 'Panel', icon: 'dashboard' }
        ]
    },
    {
        label: 'Nomina',
        items: [
            { route: 'prenomina', label: 'Prenomina', icon: 'calculator' },
            { route: 'nomina', label: 'Nomina definitiva', icon: 'checkCircle' },
            { route: 'reportes', label: 'Reportes PDF', icon: 'receipt' }
        ]
    },
    {
        label: 'Registros',
        items: [
            { route: 'bonos', label: 'Bonos', icon: 'banknote' },
            { route: 'horas-extra', label: 'Horas extra', icon: 'clock' },
            { route: 'tiempo', label: 'Control de tiempo', icon: 'calendar' },
            { route: 'prestamos', label: 'Prestamos', icon: 'creditCard' }
        ]
    },
    {
        label: 'Personal',
        items: [
            { route: 'empleados', label: 'Empleados', icon: 'users' },
            { route: 'despidos', label: 'Despidos', icon: 'briefcase' }
        ]
    },
    {
        label: 'Sistema',
        items: [
            { route: 'conceptos', label: 'Conceptos y aportes', icon: 'sliders' },
            { route: 'correos', label: 'Correos', icon: 'mail' }
        ]
    }
];

// Accesos rápidos de la navegación inferior.
export const BOTTOM_NAV = [
    { route: 'dashboard', label: 'Panel', icon: 'dashboard' },
    { route: 'empleados', label: 'Empleados', icon: 'users' },
    { route: 'prenomina', label: 'Prenómina', icon: 'calculator' },
    { route: 'bonos', label: 'Bonos', icon: 'banknote' }
];

// Convierte una ruta lógica en su URL pública.
export function routePath(route) {
    return route === 'dashboard' ? '/' : `/${route}`;
}

// Devuelve la etiqueta visible de una ruta.
export function routeLabel(route) {
    for (const group of NAV) {
        const item = group.items.find(entry => entry.route === route);
        if (item) return item.label;
    }
    return 'Panel';
}

// Devuelve el subtítulo descriptivo de una ruta.
export function routeSubtitle(route) {
    const subtitles = {
        dashboard: 'Resumen general de la nomina',
        empleados: 'Personal registrado y salarios vigentes',
        prenomina: 'Calculo y revision de la prenomina',
        nomina: 'Cierre definitivo de la nomina',
        reportes: 'Recibos y reportes en PDF',
        bonos: 'Ingresos variables y aprobaciones',
        'horas-extra': 'Horas trabajadas fuera de jornada',
        tiempo: 'Registro de asistencia y horas',
        prestamos: 'Solicitudes, saldos y cuotas',
        conceptos: 'Conceptos, deducciones y aportes',
        despidos: 'Personal egresado',
        correos: 'Cola de correos del sistema'
    };
    return subtitles[route] || 'Sistema de nomina';
}

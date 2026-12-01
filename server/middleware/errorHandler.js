// Maneja y formatea los errores de la API

module.exports = function errorHandler(err, req, res, next) {
    // Delega el error si ya se enviaron las cabeceras
    if (res.headersSent) {
        return next(err);
    }

    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({
            success: false,
            message: 'El cuerpo de la solicitud no es un JSON valido.'
        });
    }

    console.error('[Server (Dispatcher)] Error:', err);
    return res.status(500).json({
        success: false,
        message: 'Error interno del servidor'
    });
};

// Reexporta el cliente API y ayudas para interpretar sus respuestas.
// Expone las funciones del núcleo del API.
export {
    Api,
    PayrollApi,
    setAccessToken,
    setCsrfToken,
    getCsrfToken,
    initCsrfToken,
    setSessionErrorHandler
} from './apiCore.js';

// Devuelve los datos de la respuesta o lanza su error.
export function unwrap(response, fallback = 'No se pudo completar la operación.') {
    const data = response && response.data;
    if (!response || !response.ok || !data || data.success !== true) {
        const message = data && data.message ? data.message : fallback;
        throw new Error(message);
    }
    return data.data === undefined ? null : data.data;
}

// Extrae datos de un resultado de Promise.allSettled con valor por defecto.
export function settleValue(result, fallback) {
    if (!result || result.status !== 'fulfilled') return fallback;
    const response = result.value;
    if (!response || !response.ok || !response.data || response.data.success !== true) {
        return fallback;
    }
    return response.data.data === undefined ? fallback : response.data.data;
}

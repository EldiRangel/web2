export {
    Api,
    PayrollApi,
    setAccessToken,
    getAccessToken,
    setCsrfToken,
    getCsrfToken,
    initCsrfToken,
    setSessionErrorHandler
} from './apiCore.js';

export function unwrap(response, fallback = 'No se pudo completar la operación.') {
    const data = response && response.data;
    if (!response || !response.ok || !data || data.success !== true) {
        const message = data && data.message ? data.message : fallback;
        throw new Error(message);
    }
    return data.data === undefined ? null : data.data;
}

export function settleValue(result, fallback) {
    if (!result || result.status !== 'fulfilled') return fallback;
    const response = result.value;
    if (!response || !response.ok || !response.data || response.data.success !== true) {
        return fallback;
    }
    return response.data.data === undefined ? fallback : response.data.data;
}

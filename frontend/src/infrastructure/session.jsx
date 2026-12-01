// Contexto de sesión, permisos derivados y protección de rutas.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Api, getCsrfToken, initCsrfToken, setAccessToken } from './api.js';
import { SkeletonBlock, toast } from '../presentation/ui.jsx';

// Contexto compartido de la sesión del usuario.
const SessionContext = createContext(null);

// Perfiles con permisos de gestión.
export const MANAGEMENT_PROFILES = ['admin', 'editor', 'viewer'];

// Extrae los nombres de perfil en minúsculas.
export function profileNames(session) {
    const profiles = session && Array.isArray(session.Profile) ? session.Profile : [];
    return profiles
        .map(profile => String((profile && profile.name) || profile || '').toLowerCase())
        .filter(Boolean);
}

// Indica si el usuario solo tiene perfil de empleado.
function isEmployeeOnly(session) {
    const names = profileNames(session);
    return names.includes('empleado') && !names.some(name => MANAGEMENT_PROFILES.includes(name));
}

// Ruta de inicio según el tipo de usuario.
export function landingPath(session) {
    return isEmployeeOnly(session) ? '/mi-cuenta' : '/';
}

// Provee sesión, permisos y acciones al árbol React.
export function SessionProvider({ children }) {
    // Estado de la sesión, carga y errores.
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    // Consulta la sesión actual y renueva el token CSRF.
    const refresh = useCallback(async () => {
        setLoading(true);
        setError(null);

        try {
            const response = await Api.getSession();

            if (response.ok && response.data && response.data.session) {
                setSession(response.data.session);
                await initCsrfToken();
            } else if (response.status === 401) {
                setSession(null);
            } else {
                setSession(null);
                setError(
                    (response.data && response.data.message)
                    || 'No se pudo verificar la sesión.'
                );
            }
        } catch (requestError) {
            setSession(null);
            setError(requestError.message || 'No se pudo verificar la sesión.');
        } finally {
            setLoading(false);
        }
    }, []);

    // Carga la sesión al montar el proveedor.
    useEffect(() => {
        refresh();
    }, [refresh]);

    // Cierra la sesión y vuelve al login.
    const logout = useCallback(async () => {
        try {
            if (!getCsrfToken()) {
                await initCsrfToken();
            }

            // La capa API ya resincroniza y reintenta un 403 por CSRF.
            const result = await Api.logout();

            if (!result || (!result.ok && result.status !== 401)) {
                toast(
                    (result && result.data && result.data.message)
                        || 'No se pudo cerrar la sesión. Revisa tu conexión e inténtalo de nuevo.',
                    'error',
                    'Logout'
                );
                return;
            }

            setAccessToken(null);
            setSession(null);
            window.location.replace('/login');
        } catch (logoutError) {
            console.warn('[Logout]', logoutError);
            toast('No se pudo cerrar la sesión. Inténtalo de nuevo.', 'error', 'Logout');
        }
    }, []);

    // Calcula los permisos según los perfiles del usuario.
    const value = useMemo(() => {
        const profiles = profileNames(session);
        return {
            session,
            profiles,
            loading,
            error,
            refresh,
            logout,
            admin: profiles.includes('admin'),
            write: profiles.includes('admin') || profiles.includes('editor'),
            manage: profiles.includes('admin') || profiles.includes('editor'),
            canClose: profiles.includes('admin'),
            employeeOnly: isEmployeeOnly(session)
        };
    }, [session, loading, error, refresh, logout]);

    // Envuelve la app con el contexto de sesión.
    return (
        <SessionContext.Provider value={value}>
            {children}
        </SessionContext.Provider>
    );
}

// Hook para consumir el contexto de sesión.
export function useSession() {
    const context = useContext(SessionContext);
    if (!context) throw new Error('useSession debe usarse dentro de SessionProvider.');
    return context;
}

// Protege las rutas de gestión.
export function RequireSession({ children }) {
    const { session, loading, error, employeeOnly } = useSession();

    // Redirige a los empleados a su propio portal.
    useEffect(() => {
        if (!loading && employeeOnly) {
            window.location.replace('/mi-cuenta');
        }
    }, [loading, employeeOnly]);

    if (loading) {
        return (
            <main className="content">
                <SkeletonBlock rows={6} />
            </main>
        );
    }

    if (error) {
        return (
            <main className="content">
                <div className="card">
                    <div className="card-body">
                        <p>{error}</p>
                        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                            Reintentar
                        </button>
                    </div>
                </div>
            </main>
        );
    }

    if (!session || employeeOnly) {
        return <Navigate to="/login" replace />;
    }

    return children;
}

// Protege el portal del empleado.
export function RequireEmployeePortal({ children }) {
    const { session, loading, employeeOnly } = useSession();

    if (loading) {
        return (
            <main className="content">
                <SkeletonBlock rows={6} />
            </main>
        );
    }

    if (!session) return <Navigate to="/login" replace />;
    if (!employeeOnly) return <Navigate to="/" replace />;

    return children;
}

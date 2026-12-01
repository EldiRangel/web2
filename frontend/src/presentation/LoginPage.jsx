// Pantalla de inicio de sesión y preparación del token CSRF.
import { useEffect, useState } from 'react';
import { Api, initCsrfToken, setAccessToken, setCsrfToken } from '../infrastructure/api.js';
import { landingPath, useSession } from '../infrastructure/session.jsx';
import { AlertBox, Icon } from './ui.jsx';

// Icono de ojo para mostrar u ocultar la contraseña.
function EyeIcon({ off = false }) {
    return <Icon name={off ? 'eyeOff' : 'eye'} size={18} />;
}

// Formulario de acceso al sistema.
export default function LoginPage() {
    const { session, loading: sessionLoading } = useSession();
    // Campos del formulario y estado de envío.
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    // Prepara la página de acceso al montar.
    useEffect(() => {
        document.title = 'Iniciar sesión · Sistema de Nómina';
        document.body.classList.add('auth-body');
        initCsrfToken();
        return () => document.body.classList.remove('auth-body');
    }, []);

    // Redirige al usuario que ya tiene sesión activa.
    useEffect(() => {
        if (!sessionLoading && session) {
            window.location.replace(landingPath(session));
        }
    }, [session, sessionLoading]);

    // Valida credenciales e inicia la sesión.
    const handleSubmit = async event => {
        event.preventDefault();
        setError('');

        const userName = email.trim();
        if (!userName || !password) {
            setError('Ingresa tu correo y tu contraseña para continuar.');
            return;
        }

        setSubmitting(true);
        try {
            const { ok, status, data, headers } = await Api.login(userName, password);
            const csrfHeader = headers && headers['x-csrf-token'];
            if (csrfHeader) setCsrfToken(csrfHeader);

            if (!ok || !data || !data.success) {
                let message = (data && data.message) || 'No se pudo iniciar sesión.';
                if (status === 429) {
                    message = 'Demasiados intentos en poco tiempo. Espera un minuto y vuelve a intentar.';
                } else if (status === 403 && /bloqueada/i.test(message)) {
                    message = `${message} Puedes restablecer tu contraseña o esperar 15 minutos.`;
                } else if (status === 401) {
                    message = 'Correo o contraseña incorrectos. Verifica tus datos e inténtalo de nuevo.';
                } else if (status === 0) {
                    message = (data && data.message) || 'No hay conexión con el servidor.';
                }
                setError(message);
                return;
            }

            if (data.accessToken) setAccessToken(data.accessToken);
            window.location.replace(landingPath(data.session));
        } catch (requestError) {
            console.error('[Login]', requestError);
            setError('Ocurrió un error inesperado. Inténtalo de nuevo.');
        } finally {
            setSubmitting(false);
        }
    };

    // Renderiza la presentación y el formulario de acceso.
    return (
        <main className="auth-shell">
            <section className="auth-showcase" aria-label="Presentación del sistema">
                <div className="auth-hero">
                    <h1>Bienvenido al Sistema</h1>
                    <p>
                        Registro de empleados, cálculo de conceptos y cierre del periodo.
                        Después descargas los recibos y el reporte en PDF.
                    </p>
                </div>

                <footer className="auth-showcase-footer">
                    <span>© 2026 Sistema de Nómina</span>
                    <span className="auth-security">
                        <Icon name="shield" size={14} />
                        Entorno protegido
                    </span>
                </footer>
            </section>

            <section className="auth-panel">
                <div className="auth-panel-inner">
                    <div className="auth-mobile-brand">
                        <span className="brand-mark">N</span>
                        <strong>Sistema de Nómina</strong>
                    </div>

                    <div>
                        <div className="auth-head">
                            <h2>Inicia sesión</h2>
                            <p>Ingresa con tu cuenta para acceder al panel de nómina.</p>
                        </div>

                        <form className="auth-form" onSubmit={handleSubmit} noValidate>
                            <div className="auth-error-slot" aria-live="polite">
                                {error && <AlertBox message={error} />}
                            </div>

                            <div className="field">
                                <label htmlFor="login-email">Correo electrónico</label>
                                <div className="input-shell">
                                    <span className="input-icon" aria-hidden="true">
                                        <Icon name="mail" size={18} />
                                    </span>
                                    <input
                                        id="login-email"
                                        name="userName"
                                        type="email"
                                        placeholder="nombre@empresa.com"
                                        autoComplete="username"
                                        inputMode="email"
                                        required
                                        value={email}
                                        onChange={event => setEmail(event.target.value)}
                                    />
                                </div>
                            </div>

                            <div className="field">
                                <label htmlFor="login-password">Contraseña</label>
                                <div className="input-shell has-action">
                                    <span className="input-icon" aria-hidden="true">
                                        <Icon name="lock" size={18} />
                                    </span>
                                    <input
                                        id="login-password"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        placeholder="Tu contraseña"
                                        autoComplete="current-password"
                                        required
                                        value={password}
                                        onChange={event => setPassword(event.target.value)}
                                    />
                                    <button
                                        type="button"
                                        className="input-action"
                                        onClick={() => setShowPassword(value => !value)}
                                        aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                                    >
                                        <EyeIcon off={showPassword} />
                                    </button>
                                </div>
                            </div>

                            <button type="submit" className="btn btn-primary" disabled={submitting}>
                                {submitting ? 'Verificando credenciales...' : 'Ingresar al sistema'}
                            </button>
                        </form>

                        <p className="auth-hint">
                            ¿Eres empleado? Usa el correo y la contraseña que te entregó
                            el área de nómina. Si no los tienes, contacta al administrador.
                        </p>
                    </div>
                </div>
            </section>
        </main>
    );
}

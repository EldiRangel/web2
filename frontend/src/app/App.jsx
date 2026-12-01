import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import AppShell from './AppShell.jsx';
import DashboardPage from '../presentation/DashboardPage.jsx';
import LoginPage from '../presentation/LoginPage.jsx';
import BonosPage from '../presentation/pages/BonosPage.jsx';
import ConceptosPage from '../presentation/pages/ConceptosPage.jsx';
import CorreosPage from '../presentation/pages/CorreosPage.jsx';
import DespidosPage from '../presentation/pages/DespidosPage.jsx';
import EmployeePortalPage from '../presentation/pages/EmployeePortalPage.jsx';
import EmployeesPage from '../presentation/pages/EmployeesPage.jsx';
import NominaPage from '../presentation/pages/NominaPage.jsx';
import OvertimePage from '../presentation/pages/OvertimePage.jsx';
import PrestamosPage from '../presentation/pages/PrestamosPage.jsx';
import PrenominaPage from '../presentation/pages/PrenominaPage.jsx';
import ReportesPage from '../presentation/pages/ReportesPage.jsx';
import TiempoPage from '../presentation/pages/TiempoPage.jsx';
import { RequireEmployeePortal, RequireSession, SessionProvider } from '../infrastructure/session.jsx';

// Envuelve las rutas privadas con la sesión obligatoria.
function ProtectedApp() {
    return (
        <RequireSession>
            <AppShell />
        </RequireSession>
    );
}

// Configura el proveedor de sesión y el enrutador.
export default function App() {
    // Declara las rutas pública, privadas y del portal del empleado.
    return (
        <SessionProvider>
            <BrowserRouter>
                <Routes>
                    <Route path="/login" element={<LoginPage />} />
                    <Route element={<ProtectedApp />}>
                        <Route index element={<DashboardPage />} />
                        <Route path="dashboard" element={<DashboardPage />} />
                        <Route path="empleados" element={<EmployeesPage />} />
                        <Route path="prenomina" element={<PrenominaPage />} />
                        <Route path="nomina" element={<NominaPage />} />
                        <Route path="bonos" element={<BonosPage />} />
                        <Route path="horas-extra" element={<OvertimePage />} />
                        <Route path="tiempo" element={<TiempoPage />} />
                        <Route path="prestamos" element={<PrestamosPage />} />
                        <Route path="conceptos" element={<ConceptosPage />} />
                        <Route path="despidos" element={<DespidosPage />} />
                        <Route path="reportes" element={<ReportesPage />} />
                        <Route path="correos" element={<CorreosPage />} />
                    </Route>
                    <Route
                        path="/mi-cuenta"
                        element={(
                            <RequireEmployeePortal>
                                <EmployeePortalPage />
                            </RequireEmployeePortal>
                        )}
                    />
                    <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
            </BrowserRouter>
        </SessionProvider>
    );
}

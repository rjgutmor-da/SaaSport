/**
 * App.tsx — Punto de entrada principal de SaaSport.
 *
 * Cambios de integración:
 * - Usa AuthProviderSaaSport para control de roles
 * - Bloquea entrenadores con pantalla de acceso denegado
 * - Navbar: icono Settings → /configuraciones, botón LogOut separado
 * - Rutas: agregado /configuraciones/panel-escuela
 */
import React, { useEffect, useState, Suspense } from 'react';
import { BrowserRouter, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import {
  Settings, Sun, Moon, Monitor, LogOut,
  HandCoins, PieChart, Landmark, BookOpen,
  School, Activity, BarChart2, Users, Camera, FileText, Bell, GraduationCap
} from 'lucide-react';
import { supabase } from './lib/supabaseClient';
import { AuthProviderSaaSport, useAuthSaaSport } from './lib/authHelper';
import { getAsisportUrl } from './lib/navegacion';
import { useIsMobile } from './hooks/useIsMobile';
import { useNotasAutomaticasPendientes } from './hooks/useNotasAutomaticasPendientes';
import { usePlanEscuela } from './hooks/usePlanEscuela';
import { obtenerCapacidadesPlan } from './lib/capacidadesPlan';
import { MobileNav } from './components/MobileNav';
import { MobileHeader } from './components/MobileHeader';
import { can } from './config/roles';
import type { Permission } from './config/roles';

// Estáticos — siempre en el bundle (móvil los necesita)
import Dashboard       from './pages/Dashboard';
import Login           from './pages/Login';
import CuentasCobrar   from './pages/cxc/CuentasCobrar';
import RegistroAlumnos from './pages/alumnos/RegistroAlumnos';
import CajasBancos     from './pages/cajas-bancos/CajasBancos';

// Lazy — solo se descargan cuando el usuario navega a esa ruta
const CuentasPagar      = React.lazy(() => import('./pages/cxp/CuentasPagar'));
const Cuentas           = React.lazy(() => import('./pages/cuentas/Cuentas'));
const Configuraciones   = React.lazy(() => import('./pages/config/Configuraciones'));
const AuditLog          = React.lazy(() => import('./pages/config/AuditLog'));
const PanelEscuela      = React.lazy(() => import('./pages/config/PanelEscuela'));
const Estadisticas      = React.lazy(() => import('./pages/finanzas/estadisticas/Estadisticas'));
const RegistroActividad = React.lazy(() => import('./pages/finanzas/RegistroActividad'));
const GestorSucursales  = React.lazy(() => import('./pages/config/GestorSucursales'));
const AdminUsuarios     = React.lazy(() => import('./pages/config/AdminUsuarios'));
const ConfiguracionGrupos = React.lazy(() => import('./pages/config/ConfiguracionGrupos'));
const GestionAnual = React.lazy(() => import('./pages/config/GestionAnual'));
const FotosAsistencia      = React.lazy(() => import('./pages/config/FotosAsistencia'));
const HistorialFacturacionAutomatica = React.lazy(() => import('./pages/finanzas/historial-facturacion/HistorialFacturacionAutomatica'));
const NotasAutomaticas = React.lazy(() => import('./pages/finanzas/NotasAutomaticas'));


import LogoPorDefecto from './assets/LogoPorDefecto.png';



// ─── Sidebar Context ─────────────────────────────────────────────────────────

export const SidebarContext = React.createContext<{
  setExtra: (content: React.ReactNode) => void;
}>({ setExtra: () => {} });

// ─── Sidebar ────────────────────────────────────────────────────────────────

interface SidebarProps {
  onLogout: () => void;
  theme: string;
  onCycleTheme: () => void;
  extra?: React.ReactNode;
}

const Sidebar: React.FC<SidebarProps> = ({ onLogout, theme, onCycleTheme, extra }) => {
  const { esSuperAdmin, escuela, escuelaId, perfil } = useAuthSaaSport();
  const hayNotasPendientes = useNotasAutomaticasPendientes();
  const { data: estadoPlanSidebar } = usePlanEscuela(escuelaId, Boolean(escuelaId));
  const capsPlan = obtenerCapacidadesPlan(estadoPlanSidebar);
  const hayAlertaPlan = Boolean(esSuperAdmin && estadoPlanSidebar?.alerta?.requiere_atencion);
  const puedeVerCuentasSidebar = capsPlan.permiteInventario
    ? (can(perfil?.rol, 'finance.manageAccounts') || can(perfil?.rol, 'finance.inventory.manage'))
    : can(perfil?.rol, 'finance.manageAccounts');

  const getThemeIcon = () => {
    if (theme === 'light') return <Sun size={18} />;
    if (theme === 'dark') return <Moon size={18} />;
    return <Monitor size={18} />;
  };

  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        SaaSport
        <img src="/saasport-app-icon-v3.png" alt="Logo" style={{ width: '42px', height: '42px' }} />
      </div>
      
      <nav className="sidebar-nav">
        {can(perfil?.rol, 'finance.cxc.view') && <div className="sidebar-item-group">
          <NavLink to="/cxc" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <HandCoins size={20} strokeWidth={1.5} />
            <span>Cuentas por Cobrar</span>
          </NavLink>
        </div>}

        {can(perfil?.rol, 'asisport.editStudents') && <div className="sidebar-item-group">
          <NavLink to="/alumnos" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <GraduationCap size={20} strokeWidth={1.5} />
            <span>Alumnos</span>
          </NavLink>
        </div>}

        {can(perfil?.rol, 'finance.boxes.view') && <div className="sidebar-item-group">
          <NavLink to="/cajas-bancos" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <Landmark size={20} strokeWidth={1.5} />
            <span>Cajas y Bancos</span>
          </NavLink>
        </div>}
        
        {capsPlan.permiteCxP && can(perfil?.rol, 'finance.cxp.view') && <div className="sidebar-item-group">
          <NavLink to="/cxp" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <PieChart size={20} strokeWidth={1.5} />
            <span>Cuentas por Pagar</span>
          </NavLink>
        </div>}

        {capsPlan.permiteEstadisticas && can(perfil?.rol, 'finance.statistics.view') && <div className="sidebar-item-group">
          <NavLink to="/estadisticas" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <BarChart2 size={20} strokeWidth={1.5} />
            <span>Estadísticas</span>
          </NavLink>
        </div>}

        {can(perfil?.rol, 'finance.cxc.view') && (
          <div className="sidebar-item-group">
            <NavLink to="/finanzas/notas-automaticas" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
              <FileText size={20} strokeWidth={1.5} />
              <span>Mensualidades Por Aprobar</span>
              {hayNotasPendientes && (
                <span className="sidebar-notas-aviso" role="img"
                  aria-label="Hay mensualidades por aprobar"
                  title="Hay mensualidades por aprobar">
                  <Bell size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span className="sidebar-notas-aviso-punto" aria-hidden="true" />
                </span>
              )}
            </NavLink>
          </div>
        )}

        {puedeVerCuentasSidebar && <div className="sidebar-item-group">
          <NavLink to="/cuentas" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
            <BookOpen size={20} strokeWidth={1.5} />
            <span>Cuentas</span>
          </NavLink>
        </div>}

        {esSuperAdmin && (
          <div className="sidebar-item-group">
            <NavLink to="/panel-escuela" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
              <School size={20} strokeWidth={1.5} />
              <span>Panel de Escuela</span>
              {hayAlertaPlan && (
                <span className="sidebar-notas-aviso" role="img"
                  aria-label="Cupos del plan excedidos"
                  title="Cupos del plan excedidos: revisa tu plan en Panel de Escuela">
                  <Bell size={16} strokeWidth={1.8} aria-hidden="true" />
                  <span className="sidebar-notas-aviso-punto" aria-hidden="true" />
                </span>
              )}
            </NavLink>
          </div>
        )}

        {capsPlan.permiteFotosAsistencia && can(perfil?.rol, 'attendancePhotos.view') && !esSuperAdmin && (
          <div className="sidebar-item-group">
            <NavLink to="/panel-escuela/fotos-asistencia" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
              <Camera size={20} strokeWidth={1.5} />
              <span>Fotos de Asistencia</span>
            </NavLink>
          </div>
        )}

        {/* Botón AsiSport Estético (oculto cuando el plan no incluye AsiSport) */}
        {capsPlan.incluyeAsisport && (
          <div className="sidebar-asisport-container">
            <button
              onClick={() => window.open(getAsisportUrl(), 'EcosistemaSaaSport')}
              className="sidebar-asisport-btn"
            >
              <Users size={24} className="asisport-icon" />
              <span className="asisport-text">AsiSport</span>
            </button>
          </div>
        )}

        {/* Sección de filtros/stats imbuidos */}
        {extra && (
          <div className="sidebar-extra">
            {extra}
          </div>
        )}
        <div className="sidebar-branding">
          <img 
            src={escuela?.logo_url || LogoPorDefecto} 
            alt={escuela?.nombre || "Logo Escuela"} 
            className="sidebar-school-logo"
          />
        </div>
      </nav>

      <div className="sidebar-footer">
        <button className="sidebar-link" onClick={onCycleTheme} title="Cambiar tema">
          {getThemeIcon()}
          <span>Tema: {theme === 'system' ? 'Sistema' : theme === 'light' ? 'Claro' : 'Oscuro'}</span>
        </button>

        <NavLink to="/configuraciones" className={({ isActive }) => (isActive ? 'sidebar-link active' : 'sidebar-link')}>
          <Settings size={20} strokeWidth={1.5} />
          <span>Configuraciones</span>
        </NavLink>

        <button className="sidebar-link" onClick={onLogout} style={{ color: 'var(--danger)' }}>
          <LogOut size={20} strokeWidth={1.5} />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    </aside>
  );
};

// ─── Layout ─────────────────────────────────────────────────────────────────

interface LayoutProps {
  children: React.ReactNode;
  onLogout: () => void;
  theme: string;
  onCycleTheme: () => void;
}

const Layout: React.FC<LayoutProps> = ({ children, onLogout, theme, onCycleTheme }) => {
  const [extra, setExtra] = useState<React.ReactNode>(null);
  const isMobile = useIsMobile();

  return (
    <SidebarContext.Provider value={{ setExtra }}>
      <div className="app-container">
        {!isMobile && <Sidebar onLogout={onLogout} theme={theme} onCycleTheme={onCycleTheme} extra={extra} />}
        {isMobile && <MobileHeader />}
        <div className="main-wrapper">
          {children}
        </div>
        {isMobile && <MobileNav />}
      </div>
    </SidebarContext.Provider>
  );
};

// ─── Pantalla de acceso denegado por rol ─────────────────────────────────────

const AccesoDenegado: React.FC<{ rol: string; onLogout: () => void }> = ({ rol, onLogout }) => (
  <div className="login-container">
    <div className="login-card" style={{ textAlign: 'center', gap: '1.5rem' }}>
      <div style={{ fontSize: '3rem' }}>🚫</div>
      <div className="login-brand">
        <h1 className="login-titulo" style={{ color: 'var(--error)' }}>Acceso Restringido</h1>
        <p className="login-subtitulo">
          Tu rol de <strong style={{ color: 'var(--text-primary)' }}>{rol}</strong> no tiene acceso a SaaSport.
        </p>
      </div>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: '1.7' }}>
        SaaSport es el módulo financiero exclusivo para Administradores y SuperAdministradores.
        <br />Como <strong>{rol}</strong>, tu aplicación es <strong style={{ color: 'var(--primary)' }}>AsiSport</strong>.
      </p>
      <button
        onClick={() => window.open(getAsisportUrl(), 'EcosistemaSaaSport')}
        className="login-btn"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
      >
        Ir a AsiSport →
      </button>
      <button onClick={onLogout} style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', cursor: 'pointer' }}>
        Cerrar sesión
      </button>
    </div>
  </div>
);

// ─── Pantalla de acceso restringido para escuelas Solo AsiSport ───────────────

const PlanSoloAsisport: React.FC<{ nombreEscuela?: string | null; onLogout: () => void }> = ({ nombreEscuela, onLogout }) => (
  <div className="login-container">
    <div className="login-card" style={{ textAlign: 'center', gap: '1.5rem' }}>
      <div style={{ fontSize: '3rem' }}>⚽</div>
      <div className="login-brand">
        <h1 className="login-titulo">Plan Exclusivo de AsiSport</h1>
        <p className="login-subtitulo">
          {nombreEscuela
            ? <>El plan contratado de <strong style={{ color: 'var(--text-primary)' }}>{nombreEscuela}</strong> no incluye el módulo financiero SaaSport.</>
            : 'Tu escuela tiene contratado únicamente el plan de control de asistencias en cancha (AsiSport).'}
        </p>
      </div>
      <p style={{ color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: '1.7' }}>
        Para continuar operando con tus alumnos, grupos y asistencias, ingresa directamente a{' '}
        <strong style={{ color: 'var(--primary)' }}>AsiSport</strong>. Si deseas activar el módulo financiero, solicita el cambio de plan a soporte.
      </p>
      <button
        onClick={() => window.location.assign(getAsisportUrl())}
        className="login-btn"
        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
      >
        Ir a AsiSport →
      </button>
      <button onClick={onLogout} style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', cursor: 'pointer' }}>
        Cerrar sesión
      </button>
    </div>
  </div>
);

// ─── Router interno con control de acceso ────────────────────────────────────

interface AppRouterProps {
  onLogout: () => void;
  theme: string;
  onCycleTheme: () => void;
}

const RequirePermission: React.FC<{ permission: Permission; children: React.ReactNode }> = ({ permission, children }) => {
  const { perfil } = useAuthSaaSport();
  return can(perfil?.rol, permission) ? <>{children}</> : <Navigate to="/" replace />;
};

const RequirePlanFlag: React.FC<{ permitido: boolean; children: React.ReactNode }> = ({ permitido, children }) => {
  return permitido ? <>{children}</> : <Navigate to="/" replace />;
};

const RequireAccountsOrInventory: React.FC<{ permiteInventario: boolean; children: React.ReactNode }> = ({ permiteInventario, children }) => {
  const { perfil } = useAuthSaaSport();
  const permitido = permiteInventario
    ? (can(perfil?.rol, 'finance.manageAccounts') || can(perfil?.rol, 'finance.inventory.manage'))
    : can(perfil?.rol, 'finance.manageAccounts');
  return permitido ? <>{children}</> : <Navigate to="/" replace />;
};

const AppRouter: React.FC<AppRouterProps> = ({ onLogout, theme, onCycleTheme }) => {
  const { tieneAcceso, perfil, cargando, escuela, escuelaId } = useAuthSaaSport();
  const { data: estadoPlan, isLoading: cargandoPlan } = usePlanEscuela(escuelaId, Boolean(escuelaId && tieneAcceso));
  const capsPlan = obtenerCapacidadesPlan(estadoPlan);
  const isMobile = useIsMobile();

  if (cargando || (tieneAcceso && Boolean(escuelaId) && cargandoPlan && !estadoPlan)) {
    return (
      <div className="login-container">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <h1 className="login-titulo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1.5rem' }}>
            SaaSport
            <img src="/saasport-app-icon-v3.png" alt="Logo" style={{ width: '72px', height: '72px' }} />
          </h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: '1rem' }}>Verificando permisos...</p>
        </div>
      </div>
    );
  }

  // Bloquear roles no permitidos (entrenadores, etc.)
  if (perfil && !tieneAcceso) {
    return <AccesoDenegado rol={perfil.rol} onLogout={onLogout} />;
  }

  // Bloquear escuelas con plan Solo AsiSport
  if (perfil && estadoPlan && capsPlan.esSoloAsisport) {
    return <PlanSoloAsisport nombreEscuela={escuela?.nombre} onLogout={onLogout} />;
  }

  // Si no hay perfil pero cargando es false, algo falló al obtener los datos del usuario
  if (!perfil && !cargando) {
    return (
      <div className="login-container">
        <div className="login-card" style={{ textAlign: 'center', gap: '1.5rem' }}>
          <div style={{ fontSize: '3rem' }}>⚠️</div>
          <h1 className="login-titulo">Error de Perfil</h1>
          <p style={{ color: 'var(--text-secondary)' }}>
            No pudimos cargar tu información de usuario. Esto puede deberse a un problema de conexión o a que tu cuenta no está configurada correctamente.
          </p>
          <button onClick={onLogout} className="login-btn">
            Intentar de nuevo (Cerrar Sesión)
          </button>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Layout onLogout={onLogout} theme={theme} onCycleTheme={onCycleTheme}>
        <Suspense fallback={
          <div style={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)' }}>
            Cargando módulo...
          </div>
        }>
          <Routes>
            {/* Rutas siempre disponibles (móvil y desktop) */}
            <Route path="/"              element={<CuentasCobrar />} />
            <Route path="/cxc"           element={<CuentasCobrar />} />
            <Route path="/alumnos"       element={<RequirePermission permission="asisport.editStudents"><RegistroAlumnos /></RequirePermission>} />
            <Route path="/cxp"           element={<RequirePlanFlag permitido={capsPlan.permiteCxP}><RequirePermission permission="finance.cxp.view"><CuentasPagar /></RequirePermission></RequirePlanFlag>} />
            <Route path="/cajas-bancos"  element={<RequirePermission permission="finance.boxes.view"><CajasBancos /></RequirePermission>} />

            {/* Rutas solo para desktop — el celular nunca descarga estos módulos */}
            {!isMobile && (
              <>
                <Route path="/cuentas"            element={<RequireAccountsOrInventory permiteInventario={capsPlan.permiteInventario}><Cuentas /></RequireAccountsOrInventory>} />
                <Route path="/estadisticas"       element={<RequirePlanFlag permitido={capsPlan.permiteEstadisticas}><RequirePermission permission="finance.statistics.view"><Estadisticas /></RequirePermission></RequirePlanFlag>} />
                <Route path="/finanzas/registro-actividad" element={<RegistroActividad />} />
                <Route path="/configuraciones"    element={<Configuraciones />} />
                <Route path="/configuraciones/auditoria" element={<AuditLog />} />
                <Route path="/panel-escuela"      element={<PanelEscuela />} />
                <Route path="/configuraciones/panel-escuela" element={<PanelEscuela />} />
                <Route path="/panel-escuela/sucursales" element={<GestorSucursales />} />
                <Route path="/panel-escuela/usuarios" element={<AdminUsuarios />} />
                <Route path="/panel-escuela/grupos-horarios" element={<RequirePlanFlag permitido={capsPlan.permiteGruposYHorarios}><ConfiguracionGrupos /></RequirePlanFlag>} />
                <Route path="/panel-escuela/gestion-anual" element={<RequirePlanFlag permitido={capsPlan.permiteGruposYHorarios}><GestionAnual /></RequirePlanFlag>} />
                <Route path="/configuraciones/panel-escuela/gestion-anual" element={<RequirePlanFlag permitido={capsPlan.permiteGruposYHorarios}><GestionAnual /></RequirePlanFlag>} />
                <Route path="/panel-escuela/fotos-asistencia" element={<RequirePlanFlag permitido={capsPlan.permiteFotosAsistencia}><RequirePermission permission="attendancePhotos.view"><FotosAsistencia /></RequirePermission></RequirePlanFlag>} />
                <Route path="/finanzas/historial-facturacion" element={<HistorialFacturacionAutomatica />} />
                <Route path="/finanzas/notas-automaticas" element={<RequirePermission permission="finance.cxc.view"><NotasAutomaticas /></RequirePermission>} />
              </>
            )}

            {/* Si un móvil intenta acceder a una ruta de desktop, redirigir al inicio */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </Layout>
    </BrowserRouter>
  );
};

// ─── Componente raíz ─────────────────────────────────────────────────────────

function AppInterna() {
  const { session, cargando, cerrarSesion } = useAuthSaaSport();

  const [theme, setTheme] = useState<'light' | 'dark' | 'system'>(() =>
    (localStorage.getItem('theme') as any) || 'system'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  const cycleTheme = () => {
    if (theme === 'system') setTheme('light');
    else if (theme === 'light') setTheme('dark');
    else setTheme('system');
  };

  // Carga inicial
  if (cargando) {
    return (
      <div className="login-container">
        <div className="login-card" style={{ textAlign: 'center' }}>
          <h1 className="login-titulo" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '1.5rem' }}>
            SaaSport
            <img src="/saasport-app-icon-v3.png" alt="Logo" style={{ width: '72px', height: '72px' }} />
          </h1>
          <p style={{ color: 'var(--text-secondary)', marginTop: '1rem' }}>Verificando sesión...</p>
        </div>
      </div>
    );
  }

  // Sin sesión → login
  if (!session) {
    const isLocal = window.location.hostname === 'localhost'
      || window.location.hostname === '127.0.0.1'
      || /^\d{1,3}(\.\d{1,3}){3}$/.test(window.location.hostname);
    const loginUrl = import.meta.env.VITE_URL_LOGIN
      || (isLocal ? `https://${window.location.hostname}:5174` : 'https://login.saasport.pro');
    let resolvedLoginUrl = loginUrl;
    if (window.location.hostname !== 'finanzas.saasport.pro' && window.location.hostname !== 'saasport.pro') {
      if (loginUrl.includes('localhost') || loginUrl.includes('127.0.0.1') || /https?:\/\/\d+\.\d+\.\d+\.\d+/.test(loginUrl)) {
        const currentHostname = window.location.hostname;
        resolvedLoginUrl = loginUrl.replace(/(https?:\/\/)([^:/]+)(:\d+)?/, `$1${currentHostname}$3`);
      }
    }
    const params = new URLSearchParams({ redirect: 'finanzas' });
    if (isLocal) params.set('returnTo', window.location.origin);
    window.location.href = `${resolvedLoginUrl}?${params.toString()}`;
    return null;
  }

  // Con sesión → app completa
  return <AppRouter onLogout={cerrarSesion} theme={theme} onCycleTheme={cycleTheme} />;
}

// ─── Export con provider ──────────────────────────────────────────────────────

function App() {
  return (
    <AuthProviderSaaSport>
      <AppInterna />
    </AuthProviderSaaSport>
  );
}

export default App;

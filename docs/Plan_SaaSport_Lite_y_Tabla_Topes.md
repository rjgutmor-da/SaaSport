# Plan Comercial y Técnico: SaaSport Lite, Módulo de Alumnos y Tabla de Topes

> Documento guardado el 2026-11-26 para retomar implementación por fases.

---

## 1. Matriz Comercial y Tabla de Precios Acordada

| Detalle | Básico | Crecimiento | Profesional | Completa |
| :--- | :---: | :---: | :---: | :---: |
| **SaaSport Lite** — *Registro de alumnos, mensualidades y cargos básicos (sin cajas ni egresos)* | | | | |
| Usuarios | 2 | 3 | 4 | 5 |
| Alumnos activos | 100 | 250 | 400 | 600 |
| Sucursales | 1 | 2 | 3 | 4 |
| **TOTAL** | **USD 6,00** | **USD 10,00** | **USD 15,00** | **USD 20,00** |
| **SaaSport** — *Todo Lite + egresos, cajas/bancos, inventario y estadísticas financieras* | | | | |
| Usuarios | 2 | 3 | 4 | 5 |
| Alumnos activos | 100 | 250 | 400 | 600 |
| Sucursales | 2 | 4 | 6 | 8 |
| **TOTAL** | **USD 15,00** | **USD 20,00** | **USD 25,00** | **USD 35,00** |
| **AsiSport** — *Control de asistencias por grupos en cancha* | | | | |
| Usuarios | 3 | 6 | 10 | 15 |
| Alumnos activos | 100 | 250 | 400 | 600 |
| Sucursales | 2 | 4 | 6 | 8 |
| **TOTAL** | **USD 15,00** | **USD 20,00** | **USD 30,00** | **USD 35,00** |
| **AsiSport + SaaSport** — *Gestión integral: cancha + finanzas + cobro según asistencias* | | | | |
| Usuarios | 5 | 12 | 20 | 30 |
| Alumnos activos | 100 | 250 | 400 | 600 |
| Sucursales | 3 | 5 | 7 | 9 |
| **TOTAL** | **USD 25,00** | **USD 35,00** | **USD 50,00** | **USD 65,00** |

### Servicios Adicionales (Mensuales)

| Servicio Adicional | Aplica a | Básico | Crecimiento | Profesional | Completa |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Usuarios Adicionales** *(c/u)* | Todos los planes | USD 2,00 | USD 2,00 | USD 2,00 | USD 2,00 |
| **Cobranza Automática por WhatsApp** | SaaSport Lite / SaaSport | USD 10,00 | USD 15,00 | USD 20,00 | USD 25,00 |
| **Fotos de Asistencia Grupal** | Planes con AsiSport | USD 5,00 | USD 5,00 | USD 7,00 | USD 7,00 |
| **Perfil Médico** | Planes con AsiSport | USD 5,00 | USD 5,00 | USD 7,00 | USD 7,00 |
| **Ficha Deportiva** | Planes con AsiSport | USD 5,00 | USD 5,00 | USD 7,00 | USD 7,00 |

- **15% de descuento** en suscripciones anuales.
- El cupo de alumnos cuenta únicamente **alumnos activos** (`archivado = false`).
- **Escuelas de +600 alumnos activos:** consultar plan a medida o paquetes adicionales.

---

## 2. Plan de Implementación por Fases

### Fase 1: Tabla de Topes y Control de Planes en Base de Datos (Supabase)
1. **Migración SQL (`catalogo_planes` + `escuelas_plan`):**
   - `catalogo_planes`: las 16 combinaciones oficiales (`saasport_lite`, `saasport`, `asisport`, `combo` × `basico`, `crecimiento`, `profesional`, `completa`) con topes base y flags de acceso por app.
   - `escuelas_plan`: asignación 1:1 por escuela con campos para extras (`usuarios_adicionales`, `alumnos_adicionales`, `sucursales_adicionales`, `addon_fotos_asistencia`, `addon_perfil_medico`, `addon_ficha_deportiva`, `addon_cobranza_automatica`, `suscripcion_anual`).
   - **Backfill automático sin interrupciones:** auto-asignar a cada escuela actual el tramo `combo` que cubra su operación actual (más cupo adicional si alguna excede 600 alumnos / 30 usuarios / 6 sucursales, conservando Ficha Médica y Fotos de Asistencia en Fundación Inter Stars).
2. **Triggers SQL de Topes:**
   - Validación automática en `public.alumnos` (`archivado = false`), `public.usuarios` (`activo = true` + roles permitidos por plan) y `public.sucursales`.
3. **RPC `rpc_obtener_plan_y_cupos_escuela`:**
   - Devuelve en una sola llamada el plan, módulos, topes efectivos y conteos precalculados en PostgreSQL (reemplazando también la descarga masiva de alumnos detectada en `PanelEscuela.tsx`).

### Fase 2: Módulo de Registro, Edición y Archivo de Alumnos en SaaSport
> *(Decisiones alineadas el 2026-11-27)*

1. **Alcance y Navegación (`Cuentas por Cobrar` + `Alumnos`):**
   - Disponible en **todos los planes con acceso a SaaSport** (`SaaSport Lite`, `SaaSport` normal y `Combo AsiSport + SaaSport`), operando sobre la misma tabla `public.alumnos`.
   - **Orden en menú lateral (PC):** `Cuentas por Cobrar` (`/` y `/cxc`, renombrado desde *Alumnos (CxC)* y **sin** enlace de `+ Nuevo Alumno` adentro) → `Alumnos` (`/alumnos`) → `Caja y Bancos` (`/cajas-bancos`).
   - **Barra inferior móvil (`MobileNav`):**
     - *SaaSport Lite:* `CXC` + `Alumnos` + `Cajas` (ocultando módulos bloqueados para no saturar).
     - *SaaSport normal y Combo:* `CXC` + `Alumnos` + `CxP` + `Cajas`.
   - Listado paginado estrictamente en servidor (`30` por página) con buscador con *debounce*, filtro `Activos` / `Archivados`, filtro por sucursal/sub y filtro por grupo (solo en *SaaSport normal* y *Combo*; oculto en *SaaSport Lite*).

2. **Formulario de Alumno (`ModalFormularioAlumno.tsx`) y Regla de Grupos / Cancha por Plan:**
   - *Datos del Alumno:* `Nombres *`, `Apellidos *`, `Fecha de Nacimiento *`, `Carnet de Identidad (Opcional)` + validación de duplicados (`AdvertenciaAlumnoDuplicado`).
   - *Foto del Alumno y Arquero (exclusivo Combo con AsiSport):* cuando el plan incluye *AsiSport* (`Combo`), se habilita en el formulario **`Foto del Alumno`** (subir imagen o tomar foto con cámara, comprimida a JPEG <100 KB en `avatars/fotos_alumnos/`) y el checkbox **`Es Arquero`**, además de mostrar la miniatura de foto en el listado de `Alumnos`. En *SaaSport Lite* y *SaaSport normal* (sin AsiSport) se omiten.
   - *Representantes Legales:* Padre y Madre (al menos uno con nombre requerido según regla vigente en BD; teléfonos formateados para WhatsApp), radio de primer contacto, `Colegio` y `Dirección del Domicilio`.
   - *Información Interna:* `Mensualidad`, `Sucursal` (selector visible si tiene >1 sucursal; autoasignada si tiene 1), `Observaciones para Ficha Financiera` (máx. 30 caracteres) y **`Grupo` escalonado por plan**:
     - **SaaSport Lite:** **no maneja Grupos** (se oculta `Grupo` en formulario/filtros y se clasifica solo por Sucursal y Categoría `Sub` automática por fecha de nacimiento; `Grupos y Horarios` queda bloqueado con candado `🔒` en Panel de Escuela).
     - **SaaSport normal (sin AsiSport):** se habilita `Grupos y Horarios` en Panel de Escuela (simplificado sin requerir profesor titular) y `Grupo` aparece como **Opcional** en el formulario de alumno.
     - **Combo (AsiSport + SaaSport):** `Grupos y Horarios` completo (con profesor y horario) y `Grupo *` **Obligatorio** en el formulario de alumno.

3. **Flujo Post-Inscripción y Archivo:**
   - **Al inscribir alumno nuevo en SaaSport:** si tiene `mensualidad > 0`, abre inmediatamente el modal **`Nota de Cargo` (`NotaServicios`)** rellenado con la mensualidad de ingreso listo para guardar (y cobrar si se desea); si el administrador cierra sin guardar, el borrador permanece en `Mensualidades Por Aprobar` como respaldo. Si la mensualidad es `0` o vacía (becado), no se abre la Nota de Cargo.
   - **Al archivar un alumno:** si tiene deuda pendiente en CxC, muestra advertencia informando el monto (aclarando que sigue cobrable en `CxC → Archivados`), libera el cupo activo y elimina automáticamente cualquier borrador automático aún no aprobado.

### Fase 3: Modo `SaaSport Lite`, Recorte Limpio por Plan y Transición a `SaaSport`
> *(Decisiones alineadas el 2026-11-30)*

1. **Bloqueo de planes `Solo AsiSport`:**
   - Si la escuela tiene contratado únicamente el plan `AsiSport` (`incluye_saasport_lite = false` e `incluye_saasport_full = false`), se muestra una pantalla de acceso restringido informando que el plan contratado es exclusivo de cancha, con botón directo **`Ir a AsiSport →`** y opción de cerrar sesión *(la migración del Panel de Escuela hacia AsiSport se abordará más adelante)*.

2. **Filosofía general de Interfaz (PC y Celular):**
   - **Sin candados ni elementos atenuados:** todo módulo, botón, columna o filtro no incluido en el plan contratado se **oculta por completo** tanto en PC como en Celular, y sus rutas se protegen redirigiendo a `/`.

3. **Cajas precargadas (`Efectivo` y `Banca`) y `Caja y Bancos`:**
   - **Precarga universal:** todas las escuelas nuevas (en todos los planes) se crean automáticamente con 2 cuentas por defecto: **`Efectivo`** (`caja_chica`, predeterminada) y **`Banca`** (`cuenta_bancaria`), editables en todos los planes excepto en `SaaSport Lite`.
   - **En `SaaSport Lite` (interfaz):**
     - Las 2 cajas (`Efectivo` y `Banca`) no son editables ni renombrables y se oculta `Nueva Caja`; al subir a *SaaSport normal* se desbloquea editarlas y crear más cuentas conservando todo el historial.
     - Se ocultan por completo **`Ingreso Directo`**, **`Egresos`** (`Pago CxP` y `Gasto Directo`) y **`Nueva Caja`** tanto en PC como en Celular.
     - Permanecen activos **Cobro a Alumno (CxC)**, **Transferencia (`Efectivo ↔ Banca`)**, consulta de movimientos, recibos WhatsApp, copia a Excel y conciliación.

4. **`Cuentas`, Notas CxC y Tabla/Filtros de `Cuentas por Cobrar`:**
   - **`Mensualidades Por Aprobar`** permanece habilitado en `SaaSport Lite`.
   - **`Cuentas` en `SaaSport Lite`:** se ocultan las categorías `Producto` y `Gasto`, los tipos `Egreso`/`Ambos`, la columna `Costo`, la columna `Inventario` y el módulo inferior `<InventarioProductos />` (dejando solo conceptos de servicio/ingreso y Torneos).
   - **Notas de Cargo (`NotaServicios` y `ModalNotaMasiva`) en `SaaSport Lite`:** ofrecen solo conceptos de servicio (excluyendo productos). El botón **`Anticipo`** dentro de la ficha del alumno se mantiene habilitado.
   - **Tabla y filtros de `Cuentas por Cobrar`:** sin *AsiSport* se ocultan las 2 columnas de asistencias y el filtro `Entrenador`; en *SaaSport Lite* se ocultan también los filtros `Grupo` y `Horario`.

5. **`Panel de Escuela`, `Grupos y Horarios`, `Gestión Anual` y `Usuarios`:**
   - Sin *AsiSport*: se ocultan el botón `AsiSport` del menú lateral, la tarjeta estadística `Entrenadores`, `Fotos Asistencia`, la opción de facturación **`Según asistencia`**, los roles de cancha (`Entrenador`, `Entrenador de Arqueros`, `Médico`) en `Usuarios`, y el campo/columna `Profesor titular` en `Grupos y Horarios` y `Gestión Anual`.
   - En `SaaSport Lite`: se ocultan por completo `Grupos y Horarios` y `Gestión Anual` (y se protegen sus rutas).
   - **Panel de Escuela (`TarjetaPlanCupos.tsx`):** ya implementado con desglose de plan, barra de cupos y alertas de margen/exceso.

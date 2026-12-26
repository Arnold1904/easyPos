/**
 * MESAS CONTROLLER (mesas.js)
 * Gestión y CRUD de Mesas, Plano interactivo con Drag & Drop,
 * y Control de Roles y Permisos (Administrador, Mesero, Cajero, Cocina).
 */

let mesasData = [];
let mesaSeleccionada = null;
let filtroEstadoActual = 'todas';
let dragMesa = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Proteger vista (Admin, Mesero y Cajero pueden entrar; Cocina se redirige a cocina.html)
    if (!Auth.protegerVista(['admin', 'mesero', 'cajero'])) return;

    // 2. Renderizar navegación lateral y título de página
    UI.renderSidebar('mesas');
    const titleEl = document.getElementById('paginaTituloDisplay');
    if (titleEl) titleEl.textContent = 'Mesas';

    // 3. Aplicar visibilidad de botones según Rol
    configurarPermisosVisuales();

    // 4. Cargar mesas desde la base de datos
    await cargarMesas();

    // 5. Inicializar Drag & Drop en el plano (Solo si es Administrador)
    if (Auth.esAdmin()) {
        initDragAndDrop();
    }

    // 6. Suscripción en Tiempo Real para cambios de mesas
    if (typeof subscribeRealtime === 'function') {
        subscribeRealtime('cambios_mesas_channel', 'mesas', (payload) => {
            console.log('[Realtime Mesas]', payload);
            cargarMesas(false);
        });
    }
});

/**
 * Ajusta la interfaz según el rol del usuario autenticado:
 * - Admin: Acceso total al CRUD de mesas y configuración de plano.
 * - Mesero: Puede tomar comandas, ver pedidos y gestionar reservas (sin crear/editar/eliminar mesas ni cobrar).
 * - Cajero: Puede ver mesas, tomar comandas y cobrar mesas ocupadas (sin crear/editar/eliminar mesas ni mover plano).
 */
function configurarPermisosVisuales() {
    const esAdmin = Auth.esAdmin();
    const btnNueva = document.getElementById('btnNuevaMesa');
    const btnConfig = document.getElementById('btnToggleConfigPlano');
    const btnGuardarPlano = document.getElementById('btnGuardarPlanoSubmit');

    if (esAdmin) {
        if (btnNueva) {
            btnNueva.classList.remove('d-none');
            btnNueva.classList.add('d-flex');
        }
        if (btnConfig) {
            btnConfig.classList.remove('d-none');
            btnConfig.classList.add('d-flex');
        }
        if (btnGuardarPlano) {
            btnGuardarPlano.classList.remove('d-none');
        }
    } else {
        if (btnNueva) {
            btnNueva.classList.add('d-none');
            btnNueva.classList.remove('d-flex');
        }
        if (btnConfig) {
            btnConfig.classList.add('d-none');
            btnConfig.classList.remove('d-flex');
        }
        if (btnGuardarPlano) {
            btnGuardarPlano.classList.add('d-none');
        }
    }
}

// ==========================================
// 1. CARGA DE MESAS Y MÉTRICAS
// ==========================================
async function cargarMesas(showLoading = true) {
    const grid = document.getElementById('gridMesasCuadricula');
    if (showLoading && grid && mesasData.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5 text-muted">
                <span class="spinner-border spinner-border-sm me-2"></span>
                <span>Cargando salón y mesas...</span>
            </div>
        `;
    }

    mesasData = await DB.obtenerMesasConPedidosActivos();
    actualizarContadoresMesas();
    renderCuadriculaMesas(mesasData);
    renderPlanoMesas(mesasData);
}

function actualizarContadoresMesas() {
    const total = mesasData.length;
    const disp = mesasData.filter(m => m.estado === 'disponible').length;
    const ocup = mesasData.filter(m => m.estado === 'ocupada').length;
    const res = mesasData.filter(m => m.estado === 'reservada').length;

    const elTotal = document.getElementById('cntTotalMesas');
    const elDisp = document.getElementById('cntMesasDisp');
    const elOcup = document.getElementById('cntMesasOcup');
    const elRes = document.getElementById('cntMesasRes');

    if (elTotal) elTotal.textContent = total;
    if (elDisp) elDisp.textContent = disp;
    if (elOcup) elOcup.textContent = ocup;
    if (elRes) elRes.textContent = res;
}

// ==========================================
// 2. VISTA CUADRÍCULA DE MESAS
// ==========================================
function renderCuadriculaMesas(mesas) {
    const grid = document.getElementById('gridMesasCuadricula');
    if (!grid) return;

    const filtradas = mesas.filter(m => {
        if (filtroEstadoActual === 'todas') return true;
        return m.estado === filtroEstadoActual;
    });

    if (!filtradas || filtradas.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5 text-muted">
                <i class="fa-solid fa-chair display-4 mb-2 text-secondary opacity-50"></i>
                <p class="mb-0 fw-semibold">No se encontraron mesas para el filtro seleccionado.</p>
                ${Auth.esAdmin() ? '<button type="button" class="btn btn-sm btn-pos-primary mt-3" onclick="abrirModalCrearMesa()"><i class="fa-solid fa-plus me-1"></i> Crear Primera Mesa</button>' : ''}
            </div>
        `;
        return;
    }

    const esAdmin = Auth.esAdmin();
    const esMesero = Auth.esMesero();

    let html = '';
    filtradas.forEach(m => {
        const esReservada = (m.estado === 'reservada');
        const esOcupada = (m.estado === 'ocupada');

        let badgeClass = 'table-badge-disp';
        let badgeText = 'Disponible';
        if (esOcupada) {
            badgeClass = 'table-badge-ocup';
            badgeText = 'Ocupada';
        } else if (esReservada) {
            badgeClass = 'table-badge-resv';
            badgeText = 'Reservada';
        }

        const bookmarkClass = esReservada ? 'text-warning' : 'text-secondary opacity-50';

        // Botón de edición rápida en la esquina superior izquierda (Solo Admin)
        const btnEditHtml = esAdmin ? `
            <button type="button" class="table-edit-btn" title="Editar ${escapeHtml(m.numero)}" onclick="event.stopPropagation(); abrirModalEditarMesaPorId(${m.id})">
                <i class="fa-solid fa-pen-to-square"></i>
            </button>
        ` : '';

        // Botón bookmark para reservar/liberar (Admin y Mesero)
        const btnReservaHtml = (esAdmin || esMesero) ? `
            <button type="button" class="table-bookmark-btn ${esReservada ? 'reservada' : ''}" 
                    title="${esReservada ? 'Liberar reserva' : 'Marcar como reservada'}" 
                    onclick="event.stopPropagation(); alternarReservaDirecta(${m.id})">
                <i class="fa-solid fa-bookmark ${bookmarkClass}"></i>
            </button>
        ` : '';

        html += `
            <div class="col-6 col-sm-4 col-md-3 col-xl-2">
                <div class="card h-100 table-card-item shadow-sm" onclick="abrirModalMesaPorId(${m.id})">
                    ${btnEditHtml}
                    ${btnReservaHtml}

                    <!-- Icono representativo de la mesa -->
                    <div class="table-square-box">
                        <i class="fa-solid ${obtenerIconoTipoMesa(m.tipo)}"></i>
                    </div>

                    <!-- Título y Capacidad -->
                    <div class="table-title text-truncate w-100 px-1" title="${escapeHtml(m.numero)}">${escapeHtml(m.numero)}</div>
                    <div class="table-capacity">
                        <i class="fa-solid fa-user-group text-muted"></i>
                        <span>${m.capacidad || 4} pers.</span>
                    </div>

                    <!-- Badge de Estado y Consumo -->
                    <div>
                        <span class="badge ${badgeClass}">${badgeText}</span>
                        ${esOcupada ? `
                            <div class="mt-1 d-flex flex-column align-items-center">
                                <span class="badge bg-danger-subtle text-danger border border-danger-subtle" style="font-size: 0.68rem;" title="Tiempo transcurrido">
                                    <i class="fa-regular fa-clock me-1"></i>Hace ${m.pedido_activo_minutos || 0} min
                                </span>
                                <span class="fw-bold text-dark mt-1" style="font-size: 0.88rem;" title="Consumo acumulado">
                                    ${MONEDA} ${numberFormat(m.pedido_activo_total || 0)}
                                </span>
                            </div>
                        ` : ''}
                    </div>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

function obtenerIconoTipoMesa(tipo) {
    switch (tipo) {
        case 'redonda': return 'fa-circle-dot';
        case 'barra': return 'fa-martini-glass';
        case 'vip': return 'fa-crown';
        case 'rectangular': return 'fa-table';
        case 'cuadrada':
        default: return 'fa-chair';
    }
}

// ==========================================
// 3. VISTA PLANO 2D (SALÓN GRÁFICO)
// ==========================================
function renderPlanoMesas(mesas) {
    const contenedor = document.getElementById('floorplanArea');
    if (!contenedor) return;

    contenedor.innerHTML = '';
    const esAdmin = Auth.esAdmin();

    mesas.forEach(m => {
        const item = document.createElement('div');
        item.className = `mesa-item ${m.tipo} estado-${m.estado}`;
        item.id = `mesa_item_${m.id}`;
        item.style.left = `${m.pos_x || 20}px`;
        item.style.top = `${m.pos_y || 20}px`;
        item.setAttribute('data-id', m.id);
        item.setAttribute('data-estado', m.estado);
        if (!esAdmin) {
            item.style.cursor = 'pointer';
        }

        const iconTipo = obtenerIconoTipoMesa(m.tipo);

        if (m.estado === 'ocupada') {
            item.innerHTML = `
                <i class="fa-solid ${iconTipo} mb-1 fs-5"></i>
                <strong class="d-block text-truncate w-100">${escapeHtml(m.numero)}</strong>
                <small class="d-block text-danger fw-bold" style="font-size: 0.68rem;"><i class="fa-regular fa-clock"></i> ${m.pedido_activo_minutos || 0}m</small>
                <strong class="d-block text-dark" style="font-size: 0.75rem;">${MONEDA} ${numberFormat(m.pedido_activo_total || 0)}</strong>
            `;
        } else {
            item.innerHTML = `
                <i class="fa-solid ${iconTipo} mb-1 fs-5"></i>
                <strong class="d-block text-truncate w-100">${escapeHtml(m.numero)}</strong>
                <small class="opacity-75" style="font-size: 0.7rem;">Cap: ${m.capacidad} | ${m.estado}</small>
            `;
        }

        item.addEventListener('click', (e) => {
            if (item.classList.contains('was-dragged')) {
                item.classList.remove('was-dragged');
                return;
            }
            abrirModalMesa(m);
        });

        contenedor.appendChild(item);
    });
}

function cambiarVista(tipo) {
    const cuadriculaCont = document.getElementById('vistaCuadriculaContainer');
    const planoCont = document.getElementById('vistaPlanoContainer');
    const btnCuadricula = document.getElementById('btnVistaCuadricula');
    const btnPlano = document.getElementById('btnVistaPlano');

    if (tipo === 'cuadricula') {
        cuadriculaCont?.classList.remove('d-none');
        planoCont?.classList.add('d-none');
        btnCuadricula?.classList.add('active', 'text-white');
        btnCuadricula?.classList.remove('text-secondary');
        if (btnCuadricula) btnCuadricula.style.backgroundColor = '#475569';
        btnPlano?.classList.remove('active', 'text-white');
        btnPlano?.classList.add('text-secondary');
        if (btnPlano) btnPlano.style.backgroundColor = 'transparent';
    } else {
        cuadriculaCont?.classList.add('d-none');
        planoCont?.classList.remove('d-none');
        btnPlano?.classList.add('active', 'text-white');
        btnPlano?.classList.remove('text-secondary');
        if (btnPlano) btnPlano.style.backgroundColor = '#475569';
        btnCuadricula?.classList.remove('active', 'text-white');
        btnCuadricula?.classList.add('text-secondary');
        if (btnCuadricula) btnCuadricula.style.backgroundColor = 'transparent';
    }
}

function toggleModoConfigPlano() {
    cambiarVista('plano');
    posToast('Modo de organización activado. Arrastra las mesas y pulsa "Guardar Distribución".', 'info');
}

function filtrarMesasPorEstado(filtro, elem) {
    filtroEstadoActual = filtro;
    document.querySelectorAll('.filter-pill-card').forEach(c => c.classList.remove('active-filter'));
    if (elem) elem.classList.add('active-filter');
    renderCuadriculaMesas(mesasData);
}

// ==========================================
// 4. MODAL DE ACCIONES EN MESA (SEGÚN ROL)
// ==========================================
function abrirModalMesaPorId(id) {
    const m = mesasData.find(mesa => mesa.id === id);
    if (m) abrirModalMesa(m);
}

function abrirModalMesa(m) {
    mesaSeleccionada = m;
    const modalEl = document.getElementById('modalAccionMesa');
    if (!modalEl) return;

    const esAdmin = Auth.esAdmin();
    const esMesero = Auth.esMesero();
    const esCajero = Auth.esCajero();

    // Título y detalles
    document.getElementById('modalMesaTitulo').innerHTML = `
        <i class="fa-solid ${obtenerIconoTipoMesa(m.tipo)} text-primary me-2"></i>
        <span>${escapeHtml(m.numero)}</span>
    `;

    const badgeEstado = document.getElementById('modalMesaEstadoBadge');
    badgeEstado.textContent = m.estado.toUpperCase();
    badgeEstado.className = `badge px-3 py-2 fs-6 rounded-pill ${
        m.estado === 'disponible' ? 'bg-success' : (m.estado === 'ocupada' ? 'bg-danger' : 'bg-warning text-dark')
    }`;

    document.getElementById('modalMesaSubtexto').textContent = `Capacidad: ${m.capacidad} personas | Formato: ${m.tipo.toUpperCase()}`;

    // Resumen de Cuenta Activa si la mesa está ocupada
    const boxCuenta = document.getElementById('modalMesaCuentaActivaBox');
    const grupoImpresion = document.getElementById('grupoImpresionMesa');
    const btnCancelarPed = document.getElementById('btnModalCancelarPedido');

    if (m.estado === 'ocupada' && m.pedido_activo_id) {
        if (boxCuenta) {
            boxCuenta.classList.remove('d-none');
            const txtId = document.getElementById('txtModalCuentaId');
            const txtTiempo = document.getElementById('txtModalCuentaTiempo');
            const txtTotal = document.getElementById('txtModalCuentaTotal');

            if (txtId) txtId.innerHTML = `<i class="fa-solid fa-receipt me-1 text-primary"></i> Cuenta Activa #${m.pedido_activo_id}`;
            if (txtTiempo) txtTiempo.innerHTML = `<i class="fa-regular fa-clock me-1"></i> Hace ${m.pedido_activo_minutos || 0} min`;
            if (txtTotal) txtTotal.textContent = `${MONEDA} ${numberFormat(m.pedido_activo_total || 0)}`;
        }
        if (grupoImpresion) {
            grupoImpresion.classList.remove('d-none');
            grupoImpresion.classList.add('d-flex');
        }
        if (btnCancelarPed) {
            btnCancelarPed.classList.remove('d-none');
            btnCancelarPed.classList.add('d-flex');
        }
    } else {
        if (boxCuenta) boxCuenta.classList.add('d-none');
        if (grupoImpresion) {
            grupoImpresion.classList.add('d-none');
            grupoImpresion.classList.remove('d-flex');
        }
        if (btnCancelarPed) {
            btnCancelarPed.classList.add('d-none');
            btnCancelarPed.classList.remove('d-flex');
        }
    }

    // 1. Botón Abrir / Ver Comanda (Admin, Mesero, Cajero)
    const btnComandar = document.getElementById('btnModalComandar');
    const txtComandar = document.getElementById('btnModalComandarTexto');
    btnComandar.href = `/pages/pedidos.html?mesa_id=${m.id}&mesa_num=${encodeURIComponent(m.numero)}`;

    if (m.estado === 'ocupada') {
        txtComandar.textContent = 'Ver Pedido / Añadir Platos';
    } else {
        txtComandar.textContent = 'Abrir / Tomar Comanda';
    }

    // 2. Botón Cobrar en Caja (Para Admin, Cajero y Mesero cuando la mesa está ocupada)
    const btnCobrar = document.getElementById('btnModalCobrar');
    if (m.estado === 'ocupada' && (esAdmin || esCajero || esMesero)) {
        btnCobrar.classList.remove('d-none');
        btnCobrar.classList.add('d-flex');
        btnCobrar.href = `/pages/caja.html?mesa_id=${m.id}${m.pedido_activo_id ? '&pedido_id=' + m.pedido_activo_id : ''}`;
    } else {
        btnCobrar.classList.add('d-none');
        btnCobrar.classList.remove('d-flex');
    }

    // 3. Botón de Reserva (Admin y Mesero; oculto si la mesa ya está ocupada o si es cajero)
    const btnReserva = document.getElementById('btnModalToggleReserva');
    const txtReserva = document.getElementById('btnModalToggleReservaTexto');
    if (m.estado !== 'ocupada' && (esAdmin || esMesero)) {
        btnReserva.classList.remove('d-none');
        btnReserva.classList.add('d-flex');
        txtReserva.textContent = (m.estado === 'reservada') ? 'Liberar Reserva' : 'Marcar como Reservada';
    } else {
        btnReserva.classList.add('d-none');
        btnReserva.classList.remove('d-flex');
    }

    // 4. Acciones Administrativas CRUD (Solo Admin)
    const seccionAdmin = document.getElementById('seccionAdminMesa');
    if (esAdmin) {
        seccionAdmin.classList.remove('d-none');
    } else {
        seccionAdmin.classList.add('d-none');
    }

    const modal = new bootstrap.Modal(modalEl);
    modal.show();
}

function imprimirPrecuentaDesdeModal() {
    if (!mesaSeleccionada || !mesaSeleccionada.pedido_activo_id) {
        posAlert('Esta mesa no tiene una orden activa para generar la precuenta.');
        return;
    }
    UI.imprimirPrecuentaPedido(mesaSeleccionada.pedido_activo_id);
}

function reimprimirComandaDesdeModal() {
    if (!mesaSeleccionada || !mesaSeleccionada.pedido_activo_id) {
        posAlert('Esta mesa no tiene una orden activa para reimprimir comanda.');
        return;
    }
    UI.reimprimirComandaInteractiva(mesaSeleccionada.pedido_activo_id);
}

async function cancelarPedidoDesdeModalMesa() {
    if (!mesaSeleccionada || !mesaSeleccionada.pedido_activo_id) {
        posAlert('Esta mesa no tiene una cuenta activa para eliminar.');
        return;
    }

    const pedido = {
        id: mesaSeleccionada.pedido_activo_id,
        tipo_pedido: 'mesa',
        mesa_numero: mesaSeleccionada.numero,
        total: mesaSeleccionada.pedido_activo_total || 0
    };

    bootstrap.Modal.getInstance(document.getElementById('modalAccionMesa'))?.hide();

    await UI.confirmarYCancelarPedido(pedido, async () => {
        await cargarMesas(false);
    });
}

async function alternarReservaDirecta(id) {
    const res = await DB.toggleReservaMesa(id);
    if (res.success) {
        posToast(`Mesa actualizada: ${res.nuevo_estado}`);
        await cargarMesas(false);
    } else {
        posAlert(res.error || 'No se pudo cambiar el estado de la reserva');
    }
}

async function alternarReservaDesdeModal() {
    if (!mesaSeleccionada) return;
    const res = await DB.toggleReservaMesa(mesaSeleccionada.id);
    if (res.success) {
        posToast(`Mesa marcada como ${res.nuevo_estado}`);
        bootstrap.Modal.getInstance(document.getElementById('modalAccionMesa'))?.hide();
        await cargarMesas(false);
    } else {
        posAlert(res.error || 'Error al cambiar reserva');
    }
}

// ==========================================
// 5. CRUD DE MESAS (SOLO ADMINISTRADOR)
// ==========================================
function abrirModalCrearMesa() {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden crear mesas.', 'warning');
        return;
    }

    document.getElementById('formMesaModal').reset();
    document.getElementById('mesaFormId').value = '';
    document.getElementById('modalFormMesaTitulo').innerHTML = '<i class="fa-solid fa-plus text-primary me-2"></i> Nueva Mesa';
    
    // Asignar sugerencia de número
    const nuevoNumero = `Mesa ${mesasData.length + 1}`;
    document.getElementById('mesaFormNumero').value = nuevoNumero;
    document.getElementById('mesaFormCapacidad').value = 4;
    document.getElementById('mesaFormTipo').value = 'cuadrada';
    document.getElementById('mesaFormEstado').value = 'disponible';

    const modal = new bootstrap.Modal(document.getElementById('modalFormMesa'));
    modal.show();
}

function abrirModalEditarMesaPorId(id) {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden editar mesas.', 'warning');
        return;
    }

    const m = mesasData.find(mesa => mesa.id === id);
    if (!m) return;

    document.getElementById('mesaFormId').value = m.id;
    document.getElementById('modalFormMesaTitulo').innerHTML = `<i class="fa-solid fa-pen-to-square text-primary me-2"></i> Editar ${escapeHtml(m.numero)}`;
    document.getElementById('mesaFormNumero').value = m.numero;
    document.getElementById('mesaFormCapacidad').value = m.capacidad || 4;
    document.getElementById('mesaFormTipo').value = m.tipo || 'cuadrada';
    document.getElementById('mesaFormEstado').value = m.estado || 'disponible';

    const modal = new bootstrap.Modal(document.getElementById('modalFormMesa'));
    modal.show();
}

function editarMesaDesdeModal() {
    if (!mesaSeleccionada) return;
    bootstrap.Modal.getInstance(document.getElementById('modalAccionMesa'))?.hide();
    setTimeout(() => {
        abrirModalEditarMesaPorId(mesaSeleccionada.id);
    }, 350);
}

async function guardarMesaFormulario(e) {
    e.preventDefault();
    if (!Auth.esAdmin()) {
        posAlert('No tienes permisos de administrador para realizar esta acción.');
        return;
    }

    const btn = document.getElementById('btnGuardarMesaSubmit');
    const id = document.getElementById('mesaFormId').value;
    const numero = document.getElementById('mesaFormNumero').value.trim();
    const capacidad = parseInt(document.getElementById('mesaFormCapacidad').value) || 4;
    const tipo = document.getElementById('mesaFormTipo').value;
    const estado = document.getElementById('mesaFormEstado').value;

    if (!numero) {
        posAlert('El nombre o número de la mesa es requerido.');
        return;
    }

    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Guardando...';

    try {
        let res;
        if (id) {
            // Actualizar mesa existente
            res = await DB.actualizarMesa(id, { numero, capacidad, tipo, estado });
        } else {
            // Crear nueva mesa
            res = await DB.crearMesa({ numero, capacidad, tipo, estado });
        }

        if (res.success) {
            posToast(id ? '¡Mesa actualizada correctamente!' : '¡Mesa creada con éxito!', 'success');
            bootstrap.Modal.getInstance(document.getElementById('modalFormMesa'))?.hide();
            await cargarMesas(false);
        } else {
            posAlert(res.error || 'Error al guardar la mesa');
        }
    } catch (err) {
        console.error(err);
        posAlert('Error inesperado al guardar');
    } finally {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Mesa';
    }
}

async function eliminarMesaDesdeModal() {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden eliminar mesas.');
        return;
    }

    if (!mesaSeleccionada) return;
    const mesaId = mesaSeleccionada.id;
    const mesaNombre = mesaSeleccionada.numero;

    bootstrap.Modal.getInstance(document.getElementById('modalAccionMesa'))?.hide();

    // Confirmación con SweetAlert2
    let confirmado = false;
    if (window.Swal) {
        const result = await Swal.fire({
            title: `¿Eliminar "${mesaNombre}"?`,
            text: 'Esta mesa se retirará del salón y del plano.',
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#ef4444',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Sí, eliminar',
            cancelButtonText: 'Cancelar'
        });
        confirmado = result.isConfirmed;
    } else {
        confirmado = confirm(`¿Estás seguro de eliminar la ${mesaNombre}?`);
    }

    if (!confirmado) return;

    const res = await DB.eliminarMesa(mesaId);
    if (res.success) {
        posToast(`"${mesaNombre}" eliminada correctamente`, 'success');
        await cargarMesas(false);
    } else {
        posAlert(res.error || 'No se pudo eliminar la mesa');
    }
}

// ==========================================
// 6. DISTRIBUCIÓN DEL PLANO (GUARDAR Y DRAG)
// ==========================================
async function guardarDistribucionPlano() {
    if (!Auth.esAdmin()) {
        posAlert('Solo los administradores pueden guardar la distribución del plano.');
        return;
    }

    const contenedor = document.getElementById('floorplanArea');
    const items = contenedor.querySelectorAll('.mesa-item');
    const coords = [];

    items.forEach(it => {
        coords.push({
            id: parseInt(it.getAttribute('data-id')),
            pos_x: parseInt(it.style.left) || 20,
            pos_y: parseInt(it.style.top) || 20
        });
    });

    const btn = document.getElementById('btnGuardarPlanoSubmit');
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Guardando...';
    }

    const res = await DB.guardarPosicionesMesas(coords);
    if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Distribución';
    }

    if (res.success) {
        posToast('¡Distribución del plano guardada con éxito!', 'success');
    } else {
        posAlert(res.error || 'No se pudo guardar la distribución');
    }
}

function initDragAndDrop() {
    const contenedor = document.getElementById('floorplanArea');
    if (!contenedor) return;

    contenedor.addEventListener('mousedown', (e) => {
        if (!Auth.esAdmin()) return;
        const item = e.target.closest('.mesa-item');
        if (!item) return;

        dragMesa = item;
        const rect = item.getBoundingClientRect();
        dragOffsetX = e.clientX - rect.left;
        dragOffsetY = e.clientY - rect.top;
        item.style.zIndex = 1000;
    });

    document.addEventListener('mousemove', (e) => {
        if (!dragMesa) return;

        const contRect = contenedor.getBoundingClientRect();
        let newX = e.clientX - contRect.left - dragOffsetX;
        let newY = e.clientY - contRect.top - dragOffsetY;

        newX = Math.max(5, Math.min(newX, contRect.width - dragMesa.offsetWidth - 5));
        newY = Math.max(5, Math.min(newY, contRect.height - dragMesa.offsetHeight - 5));

        dragMesa.style.left = `${newX}px`;
        dragMesa.style.top = `${newY}px`;
        dragMesa.classList.add('was-dragged');
    });

    document.addEventListener('mouseup', () => {
        if (dragMesa) {
            dragMesa.style.zIndex = 1;
            dragMesa = null;
        }
    });
}

/**
 * CAJA Y COBROS CONTROLLER (caja.js)
 * Control de turnos, arqueos, KPIs y panel lateral de cobro multipagos en tiempo real
 */

let turnoActivo = null;
let resumenCaja = null;
let pedidosPorCobrar = [];
let pedidoCobroActual = null;
let filtroActual = 'todos';
let textoBusqueda = '';
let procesandoPago = false;
let procesandoTurno = false;

function puedeGestionarTurnoCaja() {
    return Auth.esAdmin() || Auth.esCajero();
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero', 'mesero'])) return;

    UI.renderSidebar('caja');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');
    if (tituloDisplay) tituloDisplay.textContent = 'Caja y Cobro';

    await cargarEstadoCaja();
    await cargarPedidosPendientes();

    // Suscripción Realtime para actualizar pedidos de cobro, turnos y gastos
    subscribeRealtime('caja_pedidos', 'pedidos', () => {
        cargarPedidosPendientes(false);
        cargarEstadoCaja();
    });

    subscribeRealtime('caja_turnos', 'turnos_caja', () => {
        cargarEstadoCaja();
    });

    subscribeRealtime('caja_gastos', 'gastos_caja', () => {
        cargarEstadoCaja();
    });
});

// -----------------------------------------------------------------
// 1. ESTADO DE CAJA Y CONTROLES
// -----------------------------------------------------------------
async function cargarEstadoCaja() {
    resumenCaja = await DB.obtenerResumenCaja();
    turnoActivo = resumenCaja?.turno || null;

    const badgeTurno = document.getElementById('badgeEstadoTurnoCaja');
    const headerActions = document.getElementById('cajaHeaderActions');
    const banner = document.getElementById('bannerEstadoTurno');
    const resumenBar = document.getElementById('resumenTurnoBar');
    const puedeTurno = puedeGestionarTurnoCaja();

    if (banner) banner.innerHTML = '';

    if (turnoActivo) {
        if (badgeTurno) {
            badgeTurno.className = 'badge bg-success-subtle text-success border border-success fw-bold px-2.5 py-1.5';
            badgeTurno.innerHTML = `<i class="fa-solid fa-circle text-success me-1 fa-2xs"></i> Turno #${turnoActivo.id} Abierto`;
        }

        if (headerActions) {
            const botonesTurno = puedeTurno ? `
                <button type="button" class="btn btn-outline-danger btn-sm px-3 py-1.5 rounded-3 fw-semibold bg-white shadow-xs d-flex align-items-center gap-1.5" onclick="abrirModalGasto()">
                    <i class="fa-solid fa-minus-circle"></i>
                    <span>+ Gasto</span>
                </button>
                <button type="button" class="btn btn-warning btn-sm px-3 py-1.5 rounded-3 fw-semibold shadow-xs d-flex align-items-center gap-1.5" onclick="abrirModalCierreCaja()">
                    <i class="fa-solid fa-lock"></i>
                    <span>Cerrar Turno</span>
                </button>
                <a href="/pages/turnos.html" class="btn btn-outline-secondary btn-sm px-3 py-1.5 rounded-3 fw-semibold bg-white shadow-xs d-flex align-items-center gap-1.5">
                    <i class="fa-solid fa-clock-rotate-left"></i>
                    <span>Turnos</span>
                </a>
            ` : '';

            headerActions.innerHTML = `
                ${botonesTurno}
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 py-1.5 rounded-3 fw-semibold bg-white shadow-xs d-flex align-items-center gap-1.5" onclick="cargarPedidosPendientes(); cargarEstadoCaja();">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Actualizar</span>
                </button>
            `;
        }

        // Mostrar barra de resumen en vivo (Arqueo Asistido)
        if (resumenBar && resumenCaja) {
            resumenBar.classList.remove('d-none');
            const elBase = document.getElementById('kpiTurnoBase');
            const elEf = document.getElementById('kpiTurnoEfectivo');
            const elGas = document.getElementById('kpiTurnoGastos');
            const elEsp = document.getElementById('kpiTurnoEsperado');
            const elDig = document.getElementById('kpiTurnoDigital');
            const elDigDet = document.getElementById('kpiTurnoDigitalDetalle');
            const elTot = document.getElementById('kpiTurnoTotalVentas');
            const elCant = document.getElementById('kpiTurnoCantPedidos');

            const digital = DB.roundMoney((resumenCaja.ventasTar || 0) + (resumenCaja.ventasTrf || 0));
            const cantGastos = (resumenCaja.gastos || []).length;

            if (elBase) elBase.textContent = `${MONEDA} ${numberFormat(resumenCaja.montoBase)}`;
            if (elEf) elEf.textContent = `${MONEDA} ${numberFormat(resumenCaja.ventasEf)}`;
            if (elGas) elGas.textContent = `${MONEDA} ${numberFormat(resumenCaja.gastosTotal)}${cantGastos > 0 ? ` (${cantGastos})` : ''}`;
            if (elEsp) elEsp.textContent = `${MONEDA} ${numberFormat(resumenCaja.efectivoEnCaja)}`;
            if (elDig) elDig.textContent = `${MONEDA} ${numberFormat(digital)}`;
            if (elDigDet) elDigDet.textContent = `Tar: ${MONEDA}${numberFormat(resumenCaja.ventasTar)} | QR: ${MONEDA}${numberFormat(resumenCaja.ventasTrf)}`;
            if (elTot) elTot.textContent = `${MONEDA} ${numberFormat(resumenCaja.ventasTotal)}`;
            if (elCant) elCant.textContent = `${resumenCaja.cantidadPedidos || 0} ${(resumenCaja.cantidadPedidos || 0) === 1 ? 'cobro' : 'cobros'}`;
        }
    } else {
        if (resumenBar) resumenBar.classList.add('d-none');

        if (badgeTurno) {
            badgeTurno.className = 'badge bg-warning-subtle text-warning-emphasis border border-warning fw-bold px-2.5 py-1.5';
            badgeTurno.innerHTML = `<i class="fa-solid fa-lock me-1"></i> Caja Cerrada`;
        }

        if (headerActions) {
            const btnAbrir = puedeTurno ? `
                <button type="button" class="btn btn-pos-primary btn-sm px-3.5 py-1.5 rounded-3 fw-bold shadow-xs d-flex align-items-center gap-1.5" onclick="abrirModalApertura()">
                    <i class="fa-solid fa-key"></i>
                    <span>Abrir Turno</span>
                </button>
                <a href="/pages/turnos.html" class="btn btn-outline-secondary btn-sm px-3 py-1.5 rounded-3 fw-semibold bg-white shadow-xs d-flex align-items-center gap-1.5">
                    <i class="fa-solid fa-clock-rotate-left"></i>
                    <span>Turnos</span>
                </a>
            ` : '';

            headerActions.innerHTML = `
                ${btnAbrir}
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 py-1.5 rounded-3 fw-semibold bg-white shadow-xs d-flex align-items-center gap-1.5" onclick="cargarPedidosPendientes(); cargarEstadoCaja();">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Actualizar</span>
                </button>
            `;
        }

        if (banner) {
            banner.innerHTML = `
                <div class="alert alert-warning border-warning d-flex align-items-center justify-content-between gap-2 py-2.5 px-3 rounded-4 mb-0">
                    <div class="small fw-semibold">
                        <i class="fa-solid fa-triangle-exclamation me-2"></i>
                        ${puedeTurno
                            ? 'La caja se encuentra cerrada. Debes abrir un turno para poder registrar cobros.'
                            : 'La caja se encuentra cerrada. Solicita a un Administrador o Cajero que abra el turno para registrar cobros.'}
                    </div>
                </div>
            `;
        }
    }
}

// -----------------------------------------------------------------
// 2. CARGA Y FILTRADO DE COMANDAS ACTIVAS
// -----------------------------------------------------------------
async function cargarPedidosPendientes(showLoading = true) {
    const grid = document.getElementById('gridPedidosCobro');
    if (showLoading && grid) {
        grid.innerHTML = '<div class="col-12 text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Buscando pedidos por cobrar...</div>';
    }

    const stamp = revisionAcceso;
    const activos = await DB.obtenerPedidosActivos();
    if (stamp !== revisionAcceso) return;
    pedidosPorCobrar = activos.filter(AgloVerona.ventaVisible);

    // Actualizar KPIs de pendientes
    const totalPorCobrar = pedidosPorCobrar.reduce((acc, p) => acc + parseFloat(p.total || 0), 0);
    const kpiCant = document.getElementById('kpiCantCuentas');
    const kpiTot = document.getElementById('kpiTotalPorCobrar');
    if (kpiCant) kpiCant.textContent = pedidosPorCobrar.length;
    if (kpiTot) kpiTot.textContent = `${MONEDA} ${numberFormat(totalPorCobrar)}`;

    // Verificar si viene una mesa o pedido específico por parámetro de URL
    const urlParams = new URLSearchParams(window.location.search);
    const urlMesaId = urlParams.get('mesa_id');
    const urlPedidoId = urlParams.get('pedido_id');

    let pedidoPorSeleccionar = null;

    if (urlPedidoId) {
        pedidoPorSeleccionar = pedidosPorCobrar.find(p => String(p.id) === String(urlPedidoId));
    }
    if (!pedidoPorSeleccionar && urlMesaId) {
        pedidoPorSeleccionar = pedidosPorCobrar.find(p => String(p.mesa_id) === String(urlMesaId));
    }

    // Si viene por URL, asegurar traer los cambios más recientes directamente de la base de datos
    if (urlPedidoId || urlMesaId) {
        const idAConsultar = urlPedidoId || pedidoPorSeleccionar?.id;
        if (idAConsultar) {
            const pedidoFresco = await DB.obtenerPedidoPorId(idAConsultar);
            if (stamp !== revisionAcceso) return;
            if (pedidoFresco && AgloVerona.ventaVisible(pedidoFresco) && !['pagado', 'cancelado'].includes(pedidoFresco.estado)) {
                const idx = pedidosPorCobrar.findIndex(x => x.id === pedidoFresco.id);
                if (idx !== -1) {
                    pedidosPorCobrar[idx] = pedidoFresco;
                } else if (pedidoFresco.estado !== 'pagado' && pedidoFresco.estado !== 'cancelado') {
                    pedidosPorCobrar.unshift(pedidoFresco);
                }
                pedidoPorSeleccionar = pedidoFresco;
            }
        }
    }

    renderPedidosCobro();

    // Priorizar pedido seleccionado por URL, luego el previo activo, o el primero
    if (pedidoPorSeleccionar) {
        seleccionarPedidoParaCobro(pedidoPorSeleccionar.id, true);
    } else if (pedidoCobroActual) {
        const existe = pedidosPorCobrar.find(p => p.id === pedidoCobroActual.id);
        if (existe) {
            seleccionarPedidoParaCobro(existe.id, false);
        } else if (pedidosPorCobrar.length > 0) {
            seleccionarPedidoParaCobro(pedidosPorCobrar[0].id, false);
        } else {
            if (window.PrintStation && typeof window.PrintStation.limpiarUltimoAnexo === 'function') {
                window.PrintStation.limpiarUltimoAnexo(pedidoCobroActual.id);
            }

            limpiarPanelCobro();
        }
    } else if (pedidosPorCobrar.length > 0) {
        seleccionarPedidoParaCobro(pedidosPorCobrar[0].id, false);
    } else {
        limpiarPanelCobro();
    }
}

function filtrarCuentas(tipo, btnEl) {
    filtroActual = tipo;

    document.querySelectorAll('.filtro-caja-pill').forEach(btn => {
        btn.classList.remove('btn-dark', 'active');
        btn.classList.add('btn-outline-secondary');
    });

    if (btnEl) {
        btnEl.classList.remove('btn-outline-secondary');
        btnEl.classList.add('btn-dark', 'active');
    }

    renderPedidosCobro();
}

function buscarCuentas() {
    const input = document.getElementById('inputBuscarCuenta');
    textoBusqueda = (input?.value || '').toLowerCase().trim();
    renderPedidosCobro();
}

function renderPedidosCobro() {
    const grid = document.getElementById('gridPedidosCobro');
    if (!grid) return;

    // Conteo por tipo de comanda
    let countTodos = pedidosPorCobrar.length;
    let countMesas = pedidosPorCobrar.filter(p => p.tipo_pedido === 'mesa').length;
    let countLlevar = pedidosPorCobrar.filter(p => p.tipo_pedido === 'llevar').length;
    let countDom = pedidosPorCobrar.filter(p => p.tipo_pedido === 'domicilio').length;

    const bTodos = document.getElementById('badgeFiltroTodos');
    const bMesas = document.getElementById('badgeFiltroMesas');
    const bLlevar = document.getElementById('badgeFiltroLlevar');
    const bDom = document.getElementById('badgeFiltroDom');
    if (bTodos) bTodos.textContent = countTodos;
    if (bMesas) bMesas.textContent = countMesas;
    if (bLlevar) bLlevar.textContent = countLlevar;
    if (bDom) bDom.textContent = countDom;

    // Filtrar la lista
    let pedidosFiltrados = pedidosPorCobrar.filter(p => {
        // 1. Filtro por tipo
        if (filtroActual !== 'todos' && p.tipo_pedido !== filtroActual) return false;

        // 2. Filtro por búsqueda
        if (textoBusqueda) {
            const numMesa = (p.mesas?.numero || p.mesa_numero || '').toString().toLowerCase();
            const cliente = (p.cliente_nombre || '').toLowerCase();
            const id = (p.id || '').toString();
            return numMesa.includes(textoBusqueda) || cliente.includes(textoBusqueda) || id.includes(textoBusqueda);
        }

        return true;
    });

    if (pedidosFiltrados.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fa-solid fa-circle-check fs-1 text-success opacity-50 mb-3 d-block"></i>
                <h5 class="fw-bold text-muted">No hay comandas pendientes de cobro</h5>
                <p class="text-muted small">Todas las órdenes activas han sido saldadas o no coinciden con el filtro.</p>
            </div>
        `;
        return;
    }

    let html = '';
    pedidosFiltrados.forEach(p => {
        let badgeTipo = '';
        let tituloDestino = '';

        if (p.tipo_pedido === 'mesa') {
            const numMesa = p.mesas?.numero || p.mesa_numero || '--';
            badgeTipo = `<span class="badge bg-primary px-2.5 py-1 fw-bold">MESA ${numMesa}</span>`;
            tituloDestino = `Mesa ${numMesa}`;
        } else if (p.tipo_pedido === 'llevar') {
            badgeTipo = `<span class="badge bg-warning text-dark px-2.5 py-1 fw-bold">PARA LLEVAR</span>`;
            tituloDestino = escapeHtml(p.cliente_nombre || 'Para Llevar');
        } else {
            badgeTipo = `<span class="badge bg-info text-white px-2.5 py-1 fw-bold">DOMICILIO</span>`;
            tituloDestino = escapeHtml(p.cliente_nombre || 'Domicilio');
        }

        // Cálculo de minutos transcurridos
        const fechaIni = p.creado_en || p.fecha_hora;
        const minutosTranscurridos = fechaIni ? Math.max(0, Math.floor((Date.now() - new Date(fechaIni).getTime()) / 60000)) : 0;
        const tiempoTexto = minutosTranscurridos < 60 ? `⏱️ Hace ${minutosTranscurridos}m` : `⏱️ Hace ${Math.floor(minutosTranscurridos / 60)}h ${minutosTranscurridos % 60}m`;

        const mesero = p.usuarios?.nombre || p.atendido_por || 'Mesero General';
        const detalles = p.pedido_detalles || p.items || [];
        const isSelected = pedidoCobroActual && pedidoCobroActual.id === p.id;

        html += `
            <div class="col-12 col-md-6">
                <div class="card h-100 shadow-sm rounded-4 overflow-hidden d-flex flex-column bg-white cobro-card-item ${isSelected ? 'selected' : ''}" id="cardPedidoCobro_${p.id}" onclick="seleccionarPedidoParaCobro(${p.id})">
                    <!-- Cabecera de la Tarjeta -->
                    <div class="card-header bg-light border-bottom p-3 d-flex justify-content-between align-items-center">
                        <div class="d-flex align-items-center gap-2">
                            ${badgeTipo}
                            <span class="fw-bold text-dark small">#${p.id}</span>
                        </div>
                        <span class="badge bg-white text-secondary border px-2 py-1 small fw-semibold" style="font-size: 0.75rem;">${tiempoTexto}</span>
                    </div>

                    <!-- Datos del Pedido -->
                    <div class="card-body p-3 d-flex flex-column">
                        ${AgloVerona.estadoHtml(p)}
                        <div class="d-flex justify-content-between align-items-center text-secondary small mb-2">
                            <span class="text-truncate" style="max-width: 140px;"><i class="fa-solid fa-user me-1 text-primary"></i>${escapeHtml(mesero)}</span>
                            ${p.cliente_nombre ? `<span class="text-truncate fw-semibold" style="max-width: 130px;"><i class="fa-solid fa-tag me-1"></i>${escapeHtml(p.cliente_nombre)}</span>` : ''}
                        </div>

                        <div class="text-muted small mb-2">
                            <i class="fa-solid fa-box-open me-1"></i>${detalles.length} producto(s) ordenado(s)
                        </div>

                        <!-- Total en Grande -->
                        <div class="mt-auto pt-2 border-top d-flex justify-content-between align-items-center">
                            <span class="small text-secondary fw-semibold">Total:</span>
                            <strong class="fs-5 fw-bold text-success">${MONEDA} ${numberFormat(p.total)}</strong>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

// -----------------------------------------------------------------
// 3. SELECCIÓN DE COMANDA Y ACTUALIZACIÓN DINÁMICA DEL PANEL DERECHO
// -----------------------------------------------------------------
function seleccionarPedidoParaCobro(pedidoId, smoothScroll = true) {
    const p = pedidosPorCobrar.find(x => x.id === pedidoId);
    if (!p) return;

    if (!AgloVerona.ventaVisible(p)) return;
    pedidoCobroActual = p;
    const remoto = AgloVerona.integrado(p) && p.aglo_origen === 'aglo';
    document.querySelectorAll('.btn-quick-pay').forEach(b => {
        b.disabled = !!remoto;
    });

    // Resaltar tarjeta seleccionada en la grilla izquierda
    document.querySelectorAll('.cobro-card-item').forEach(card => card.classList.remove('selected'));
    const selectedCard = document.getElementById(`cardPedidoCobro_${p.id}`);
    if (selectedCard) selectedCard.classList.add('selected');

    // Mostrar panel activo y ocultar empty state
    const emptyState = document.getElementById('cobroEmptyState');
    const activeContent = document.getElementById('cobroActiveContent');
    if (emptyState) {
        emptyState.classList.add('d-none');
        emptyState.classList.remove('d-flex');
    }
    if (activeContent) {
        activeContent.classList.remove('d-none');
        activeContent.classList.add('d-flex');
    }

    // Badge de destino en cabecera
    const badgeDest = document.getElementById('panelCobroDestinoBadge');
    if (badgeDest) {
        if (p.tipo_pedido === 'mesa') {
            const num = p.mesas?.numero || p.mesa_numero || '--';
            badgeDest.textContent = `MESA ${num}`;
            badgeDest.className = 'badge bg-primary px-2.5 py-1.5 fs-6 fw-bold';
        } else if (p.tipo_pedido === 'llevar') {
            badgeDest.textContent = 'PARA LLEVAR';
            badgeDest.className = 'badge bg-warning text-dark px-2.5 py-1.5 fs-6 fw-bold';
        } else {
            badgeDest.textContent = 'DOMICILIO';
            badgeDest.className = 'badge bg-info text-white px-2.5 py-1.5 fs-6 fw-bold';
        }
    }

    document.getElementById('panelCobroPedidoId').textContent = `#${p.id}`;
    const mesero = p.usuarios?.nombre || p.atendido_por || 'Mesero General';
    const cli = p.cliente_nombre ? ` | Cliente: ${p.cliente_nombre}` : '';
    document.getElementById('panelCobroSubheader').textContent = `Atendido por: ${mesero}${cli}`;

    // Total a cobrar
    const totalNum = parseFloat(p.total || 0);
    const lblTotal = document.getElementById('panelCobroTotal');
    lblTotal.textContent = `${MONEDA} ${numberFormat(totalNum)}`;
    lblTotal.setAttribute('data-total', totalNum);

    // Detalle de productos de la orden seleccionada
    const detalles = p.pedido_detalles || p.items || [];
    const lblCant = document.getElementById('lblCantItemsPanel');
    if (lblCant) lblCant.textContent = detalles.length;

    const containerItems = document.getElementById('panelItemsListContainer');
    const imprimir = document.querySelector('[onclick="reimprimirComandaDesdePanel()"]');
    if (imprimir) imprimir.disabled = !!AgloVerona.bloqueaComanda(p);
    const anular = document.querySelector('[onclick="cancelarPedidoDesdePanel()"]');
    if (anular) anular.disabled = !!AgloVerona.bloqueaAnular(p);
    if (containerItems) {
        containerItems.hidden = !AgloVerona.integrado(p);
        let htmlItems = '';
        detalles.forEach(it => {
            const cant = it.cantidad || 1;
            const sub = it.subtotal || (cant * (it.precio_unitario || it.productos?.precio || 0));
            const prodNombre = it.productos?.nombre || it.nombre || 'Producto';
            let extras = '';
            if (it.sabores) extras += `<div class="text-muted" style="font-size: 0.7rem;">• Sabores: ${escapeHtml(Array.isArray(it.sabores) ? it.sabores.join(', ') : it.sabores)}</div>`;
            if (it.notas) extras += `<div class="text-secondary fst-italic" style="font-size: 0.7rem;">• Nota: ${escapeHtml(it.notas)}</div>`;

            htmlItems += `
                <div class="py-1 border-bottom d-flex justify-content-between align-items-start gap-2" style="font-size: 0.8rem;">
                    <div class="flex-grow-1">
                        <strong class="text-dark">[${cant}] ${escapeHtml(prodNombre)}</strong>
                        ${extras}
                    </div>
                    <span class="fw-bold text-dark text-nowrap">$ ${numberFormat(sub)}</span>
                </div>
            `;
        });
        containerItems.innerHTML = AgloVerona.estadoHtml(p,true) + (htmlItems || '<div class="text-muted small text-center py-2">Sin productos</div>');
    }

    // Sugiere el medio de pago del pedido.
    const porTransferencia = AgloVerona.integrado(p) && p.aglo_origen === 'aglo'
        && ['transfer', 'nequi', 'daviplata'].includes(p.aglo_medio);
    seleccionarMetodoRapido(porTransferencia ? 'transferencia' : 'efectivo');

    // En pantallas móviles / tablets (< 992px), deslizar hacia el panel
    if (smoothScroll && window.innerWidth < 992) {
        document.getElementById('panelCobroActivo')?.scrollIntoView({ behavior: 'smooth' });
    }
}

function limpiarPanelCobro() {
    pedidoCobroActual = null;
    document.querySelectorAll('.cobro-card-item').forEach(card => card.classList.remove('selected'));
    const emptyState = document.getElementById('cobroEmptyState');
    const activeContent = document.getElementById('cobroActiveContent');
    if (emptyState) {
        emptyState.classList.remove('d-none');
        emptyState.classList.add('d-flex');
    }
    if (activeContent) {
        activeContent.classList.add('d-none');
        activeContent.classList.remove('d-flex');
    }
}

function imprimirPrecuentaDesdePanel() {
    if (pedidoCobroActual) {
        UI.imprimirPrecuentaPedido(pedidoCobroActual.id);
    }
}

function reimprimirComandaDesdePanel() {
    if (pedidoCobroActual) {
        if (AgloVerona.bloqueaComanda(pedidoCobroActual)) return posAlert('Revisa el estado del pedido antes de reimprimir.');
        UI.reimprimirComandaInteractiva(pedidoCobroActual.id);
    }
}

async function cancelarPedidoDesdePanel() {
    if (!pedidoCobroActual) return;
    if (AgloVerona.bloqueaAnular(pedidoCobroActual)) return posAlert(AgloVerona.conflicto);
    await UI.confirmarYCancelarPedido(pedidoCobroActual, async () => {
        limpiarPanelCobro();
        await cargarPedidosPendientes(false);
        await cargarEstadoCaja();
    });
}

// -----------------------------------------------------------------
// -----------------------------------------------------------------
// 4. MÉTODOS DE PAGO Y CÁLCULO EN TIEMPO REAL
// -----------------------------------------------------------------
let metodoCobroActivo = 'efectivo';

function seleccionarMetodoRapido(metodo) {
    metodoCobroActivo = metodo;
    const total = parseFloat(document.getElementById('panelCobroTotal')?.getAttribute('data-total') || 0);

    const vistaEf = document.getElementById('vistaPagoEfectivo');
    const vistaTar = document.getElementById('vistaPagoTarjeta');
    const vistaTrf = document.getElementById('vistaPagoTransferencia');
    const vistaMix = document.getElementById('vistaPagoMixto');

    const inputEf = document.getElementById('pagoEfectivoInput');
    const inputTar = document.getElementById('pagoTarjetaInput');
    const inputTrf = document.getElementById('pagoTransferenciaInput');
    const inputRecibidoSimple = document.getElementById('efectivoRecibidoSimpleInput');
    const btn = document.getElementById('btnConfirmarCobro');

    // Desactivar botones de método
    document.querySelectorAll('.btn-quick-pay').forEach(b => b.classList.remove('active'));

    // Ocultar todas las vistas
    if (vistaEf) vistaEf.classList.add('d-none');
    if (vistaTar) vistaTar.classList.add('d-none');
    if (vistaTrf) vistaTrf.classList.add('d-none');
    if (vistaMix) vistaMix.classList.add('d-none');

    if (metodo === 'efectivo') {
        document.getElementById('btnQuickEf')?.classList.add('active');
        if (vistaEf) vistaEf.classList.remove('d-none');
        if (inputRecibidoSimple) inputRecibidoSimple.value = total;
        calcularCambioEfectivoSimple();
    } else if (metodo === 'tarjeta') {
        document.getElementById('btnQuickTar')?.classList.add('active');
        if (vistaTar) vistaTar.classList.remove('d-none');
        const lblTar = document.getElementById('lblTotalTarjetaView');
        if (lblTar) lblTar.textContent = `${MONEDA} ${numberFormat(total)}`;
        if (btn) btn.disabled = AgloVerona.bloqueaCobro(pedidoCobroActual);
    } else if (metodo === 'transferencia') {
        document.getElementById('btnQuickTrf')?.classList.add('active');
        if (vistaTrf) vistaTrf.classList.remove('d-none');
        const lblTrf = document.getElementById('lblTotalTransferenciaView');
        if (lblTrf) lblTrf.textContent = `${MONEDA} ${numberFormat(total)}`;
        if (btn) btn.disabled = AgloVerona.bloqueaCobro(pedidoCobroActual);
    } else if (metodo === 'mixto') {
        document.getElementById('btnQuickMix')?.classList.add('active');
        if (vistaMix) vistaMix.classList.remove('d-none');
        // Los 3 campos aparecen completamente en blanco como solicitó el usuario
        if (inputEf) inputEf.value = '';
        if (inputTrf) inputTrf.value = '';
        if (inputTar) inputTar.value = '';
        calcularBalanceMultipago();
    }
}

function calcularCambioEfectivoSimple() {
    const total = parseFloat(document.getElementById('panelCobroTotal')?.getAttribute('data-total') || 0);
    const inputRecibido = document.getElementById('efectivoRecibidoSimpleInput');
    const lblCambio = document.getElementById('lblCambioSimple');
    const valorRecibido = parseFloat(inputRecibido?.value || 0);

    const cambio = Math.max(0, valorRecibido - total);
    if (lblCambio) lblCambio.textContent = `${MONEDA} ${numberFormat(cambio)}`;

    const btn = document.getElementById('btnConfirmarCobro');
    if (btn) {
        btn.disabled = AgloVerona.bloqueaCobro(pedidoCobroActual) || valorRecibido < total;
    }
}

function ponerEfectivoRecibido(monto) {
    const total = parseFloat(document.getElementById('panelCobroTotal')?.getAttribute('data-total') || 0);
    const inputRecibidoSimple = document.getElementById('efectivoRecibidoSimpleInput');
    const valorAsignar = (monto === 'exacto') ? total : monto;

    if (inputRecibidoSimple) {
        inputRecibidoSimple.value = valorAsignar;
        calcularCambioEfectivoSimple();
    }
}

function calcularBalanceMultipago() {
    const total = parseFloat(document.getElementById('panelCobroTotal')?.getAttribute('data-total') || 0);
    const ef = parseFloat(document.getElementById('pagoEfectivoInput')?.value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput')?.value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput')?.value || 0);

    const lblTexto = document.getElementById('lblTextoEstadoMixto');
    const lblFaltante = document.getElementById('lblFaltanteMixto');
    const secBalance = document.getElementById('secBalanceMixto');
    const btn = document.getElementById('btnConfirmarCobro');

    // Bloquear montos negativos o inválidos
    if (ef < 0 || trf < 0 || tar < 0 || !Number.isFinite(ef) || !Number.isFinite(trf) || !Number.isFinite(tar)) {
        if (lblTexto) lblTexto.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-danger me-1"></i> Valores inválidos:';
        if (lblFaltante) {
            lblFaltante.textContent = 'No se permiten negativos';
            lblFaltante.className = 'fs-6 fw-bold text-danger';
        }
        if (secBalance) secBalance.className = 'p-2.5 rounded-3 bg-danger bg-opacity-10 border border-danger d-flex justify-content-between align-items-center';
        if (btn) btn.disabled = true;
        return;
    }

    const totalAsignado = DB.roundMoney(ef + trf + tar);
    const diferencia = DB.roundMoney(total - totalAsignado);

    if (Math.abs(diferencia) < 0.01 && totalAsignado > 0) {
        // Cubierto 100%
        if (lblTexto) lblTexto.innerHTML = '<i class="fa-solid fa-circle-check text-success me-1"></i> Total cubierto:';
        if (lblFaltante) {
            lblFaltante.textContent = `${MONEDA} ${numberFormat(totalAsignado)}`;
            lblFaltante.className = 'fs-6 fw-bold text-success';
        }
        if (secBalance) secBalance.className = 'p-2.5 rounded-3 bg-success bg-opacity-10 border border-success d-flex justify-content-between align-items-center';
        if (btn) btn.disabled = AgloVerona.bloqueaCobro(pedidoCobroActual);
    } else if (diferencia > 0) {
        // Falta dinero
        if (lblTexto) lblTexto.innerHTML = '<i class="fa-solid fa-clock text-secondary me-1"></i> Falta por cubrir:';
        if (lblFaltante) {
            lblFaltante.textContent = `${MONEDA} ${numberFormat(diferencia)}`;
            lblFaltante.className = 'fs-6 fw-bold text-danger';
        }
        if (secBalance) secBalance.className = 'p-2.5 rounded-3 bg-light border border-warning d-flex justify-content-between align-items-center';
        if (btn) btn.disabled = true;
    } else {
        // Excedido
        if (lblTexto) lblTexto.innerHTML = '<i class="fa-solid fa-triangle-exclamation text-danger me-1"></i> Excedido por:';
        if (lblFaltante) {
            lblFaltante.textContent = `${MONEDA} ${numberFormat(Math.abs(diferencia))}`;
            lblFaltante.className = 'fs-6 fw-bold text-danger';
        }
        if (secBalance) secBalance.className = 'p-2.5 rounded-3 bg-danger bg-opacity-10 border border-danger d-flex justify-content-between align-items-center';
        if (btn) btn.disabled = true;
    }
}

// -----------------------------------------------------------------
// 5. PROCESAR COBRO Y LIBERAR MESA
// -----------------------------------------------------------------
async function procesarPagoPedido() {
    if (procesandoPago) return;

    if (!turnoActivo) {
        posAlert('Debes abrir un turno de caja antes de registrar cobros');
        return;
    }

    if (!pedidoCobroActual) {
        posAlert('Selecciona una comanda para cobrar');
        return;
    }

    if (AgloVerona.bloqueaCobro(pedidoCobroActual)) return posAlert(AgloVerona.motivoCobro(pedidoCobroActual));
    const cobroId = pedidoCobroActual.id;
    const cobroTotal = DB.roundMoney(document.getElementById('panelCobroTotal')?.getAttribute('data-total') || pedidoCobroActual.total || 0);

    let ef = 0;
    let tar = 0;
    let trf = 0;
    let metodo = metodoCobroActivo;

    if (metodoCobroActivo === 'efectivo') {
        const valorRecibido = parseFloat(document.getElementById('efectivoRecibidoSimpleInput')?.value || 0);
        if (!Number.isFinite(valorRecibido) || valorRecibido < cobroTotal) {
            posAlert('El dinero recibido en efectivo es menor al total a cobrar.');
            return;
        }
        ef = cobroTotal;
    } else if (metodoCobroActivo === 'tarjeta') {
        tar = cobroTotal;
    } else if (metodoCobroActivo === 'transferencia') {
        trf = cobroTotal;
    } else {
        // Mixto / Multipago
        ef = DB.roundMoney(document.getElementById('pagoEfectivoInput')?.value || 0);
        tar = DB.roundMoney(document.getElementById('pagoTarjetaInput')?.value || 0);
        trf = DB.roundMoney(document.getElementById('pagoTransferenciaInput')?.value || 0);

        if (ef < 0 || tar < 0 || trf < 0) {
            posAlert('Los montos del pago mixto no pueden ser negativos.');
            return;
        }
        if (Math.abs(DB.roundMoney(ef + tar + trf) - cobroTotal) >= 0.01) {
            posAlert('La suma del pago mixto debe coincidir exactamente con el total a cobrar.');
            return;
        }

        if (tar > 0 && ef === 0 && trf === 0) metodo = 'tarjeta';
        else if (trf > 0 && ef === 0 && tar === 0) metodo = 'transferencia';
        else if (ef > 0 && tar === 0 && trf === 0) metodo = 'efectivo';
        else metodo = 'mixto';
    }

    const payload = {
        metodo_pago: metodo,
        pago_efectivo: ef,
        pago_tarjeta: tar,
        pago_transferencia: trf
    };

    const btn = document.getElementById('btnConfirmarCobro');
    const htmlOriginalBtn = btn ? btn.innerHTML : '';
    procesandoPago = true;
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Procesando cobro...';
    }

    try {
        const res = await DB.registrarPagoPedido(cobroId, payload);
        if (res.success) {
            // Guardar datos en sessionStorage para impresión térmica instantánea (0ms)
            const reciboData = {
                id: cobroId,
                tipo_pedido: pedidoCobroActual.tipo_pedido,
                mesa_numero: pedidoCobroActual.mesa_numero || pedidoCobroActual.mesas?.numero || null,
                cliente_nombre: pedidoCobroActual.cliente_nombre,
                telefono_cliente: pedidoCobroActual.telefono_cliente,
                direccion_entrega: pedidoCobroActual.direccion_entrega,
                atendido_por: Auth.obtenerUsuarioActual()?.nombre || 'Cajero',
                fecha_hora: new Date().toISOString(),
                total: cobroTotal,
                subtotal: pedidoCobroActual.subtotal || cobroTotal,
                metodo_pago: metodo,
                pago_efectivo: ef,
                pago_tarjeta: tar,
                pago_transferencia: trf,
                items: (pedidoCobroActual.pedido_detalles || []).map(d => ({
                    cantidad: d.cantidad,
                    nombre: d.productos?.nombre || d.nombre || 'Producto',
                    precio_unitario: d.precio_unitario || d.productos?.precio || 0,
                    subtotal: d.subtotal || (d.cantidad * (d.precio_unitario || d.productos?.precio || 0)),
                    sabores: d.sabores || '',
                    notas: d.notas || ''
                }))
            };

            try {
                sessionStorage.setItem('recibo_pago_' + cobroId, JSON.stringify(reciboData));
            } catch (e) {
                console.warn('[Recibo] Error guardando en sessionStorage:', e);
            }

            if (window.PrintStation && typeof window.PrintStation.limpiarUltimoAnexo === 'function') {
                window.PrintStation.limpiarUltimoAnexo(cobroId);
            }

            limpiarPanelCobro();

            Swal.fire({
                title: '¡Cobro Exitoso!',
                html: `Pedido #${cobroId} saldado exitosamente.<br><b>Total Cobrado: ${MONEDA} ${numberFormat(cobroTotal)}</b>`,
                icon: 'success',
                showCancelButton: true,
                confirmButtonColor: '#10b981',
                cancelButtonColor: '#64748b',
                confirmButtonText: '<i class="fa-solid fa-print me-1"></i> Imprimir Recibo',
                cancelButtonText: 'Cerrar'
            }).then(r => {
                if (r.isConfirmed) {
                    window.open(`/print/recibo.html?id=${cobroId}&auto=true`, `recibo_${cobroId}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
                }
            });

            await cargarPedidosPendientes(false);
            await cargarEstadoCaja();
        } else {
            posAlert(res.error || 'Error al procesar el pago', res.code === 'TOTAL_MISMATCH' ? 'warning' : 'error');
            if (res.code === 'TOTAL_MISMATCH') {
                await cargarPedidosPendientes(false);
                seleccionarPedidoParaCobro(cobroId, false);
            } else {
                await cargarEstadoCaja();
            }
        }
    } finally {
        procesandoPago = false;
        if (btn) {
            btn.innerHTML = htmlOriginalBtn;
            if (metodoCobroActivo === 'efectivo') {
                calcularCambioEfectivoSimple();
            } else if (metodoCobroActivo === 'mixto') {
                calcularBalanceMultipago();
            } else {
                btn.disabled = AgloVerona.bloqueaCobro(pedidoCobroActual);
            }
        }
    }
}

// -----------------------------------------------------------------
// 6. MODALES APERTURA, CIERRE Y GASTOS
// -----------------------------------------------------------------
function abrirModalApertura() {
    if (!puedeGestionarTurnoCaja()) {
        posAlert('Solo Administradores o Cajeros pueden abrir un turno de caja.', 'warning');
        return;
    }
    document.getElementById('montoInicialInput').value = '50000';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalAbrirCaja')).show();
}

async function confirmarAperturaCaja() {
    if (procesandoTurno) return;
    if (!puedeGestionarTurnoCaja()) {
        posAlert('No tienes permisos para abrir un turno de caja.', 'warning');
        return;
    }

    const rawVal = document.getElementById('montoInicialInput')?.value?.trim();
    if (rawVal === '' || rawVal === undefined) {
        posAlert('Ingresa el monto base inicial (puede ser 0).');
        return;
    }

    const monto = parseFloat(rawVal);
    if (!Number.isFinite(monto) || monto < 0) {
        posAlert('El monto base inicial debe ser un número mayor o igual a 0.');
        return;
    }

    const btn = document.getElementById('btnConfirmarApertura');
    procesandoTurno = true;
    if (btn) btn.disabled = true;

    try {
        const res = await DB.abrirTurno(monto, Auth.obtenerUsuarioActual()?.id);
        if (res.success) {
            posToast('¡Turno de caja abierto exitosamente!', 'success');
            bootstrap.Modal.getInstance(document.getElementById('modalAbrirCaja'))?.hide();
            await cargarEstadoCaja();
            await cargarPedidosPendientes(false);
        } else {
            posAlert(res.error || 'Error al abrir caja');
        }
    } finally {
        procesandoTurno = false;
        if (btn) btn.disabled = false;
    }
}

function abrirModalGasto() {
    if (!puedeGestionarTurnoCaja()) {
        posAlert('Solo Administradores o Cajeros pueden registrar gastos de caja.', 'warning');
        return;
    }
    if (!turnoActivo) {
        posAlert('No hay un turno de caja abierto.');
        return;
    }
    document.getElementById('gastoMontoInput').value = '';
    document.getElementById('gastoDescInput').value = '';
    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalRegistrarGasto')).show();
}

async function confirmarGastoCaja() {
    if (procesandoTurno || !turnoActivo) return;
    if (!puedeGestionarTurnoCaja()) {
        posAlert('No tienes permisos para registrar gastos de caja.', 'warning');
        return;
    }

    const monto = parseFloat(document.getElementById('gastoMontoInput').value || 0);
    const desc = document.getElementById('gastoDescInput').value.trim();

    if (!Number.isFinite(monto) || monto <= 0 || !desc) {
        posAlert('Monto mayor a 0 y descripción son obligatorios.');
        return;
    }

    const btn = document.getElementById('btnConfirmarGasto');
    procesandoTurno = true;
    if (btn) btn.disabled = true;

    try {
        const res = await DB.registrarGasto(monto, desc, turnoActivo.id);
        if (res.success) {
            posToast('Gasto registrado con éxito', 'success');
            bootstrap.Modal.getInstance(document.getElementById('modalRegistrarGasto'))?.hide();
            await cargarEstadoCaja();
        } else {
            posAlert(res.error || 'Error al registrar gasto');
        }
    } finally {
        procesandoTurno = false;
        if (btn) btn.disabled = false;
    }
}

async function abrirModalListaGastos() {
    if (!turnoActivo) return;
    await cargarEstadoCaja();

    const body = document.getElementById('listaGastosTurnoBody');
    const lblTot = document.getElementById('lblTotalGastosModal');
    const gastos = resumenCaja?.gastos || [];

    if (lblTot) lblTot.textContent = `${MONEDA} ${numberFormat(resumenCaja?.gastosTotal || 0)}`;

    if (body) {
        if (gastos.length === 0) {
            body.innerHTML = '<p class="text-muted text-center py-4 mb-0"><i class="fa-regular fa-face-smile me-1"></i> No hay gastos registrados en este turno.</p>';
        } else {
            let html = '<div class="list-group list-group-flush">';
            gastos.forEach(g => {
                const fechaGasto = g.creado_en || g.fecha || g.fecha_hora || g.created_at;
                const hora = fechaGasto
                    ? new Date(fechaGasto).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })
                    : '--:--';
                html += `
                    <div class="list-group-item px-1 py-2 d-flex justify-content-between align-items-center gap-2">
                        <div>
                            <div class="fw-semibold text-dark small">${escapeHtml(g.descripcion || 'Gasto menor')}</div>
                            <small class="text-muted" style="font-size: 0.72rem;"><i class="fa-regular fa-clock me-1"></i>${hora}</small>
                        </div>
                        <span class="badge bg-danger-subtle text-danger fw-bold fs-6">-${MONEDA} ${numberFormat(g.monto)}</span>
                    </div>
                `;
            });
            html += '</div>';
            body.innerHTML = html;
        }
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalListaGastos')).show();
}

async function abrirModalCierreCaja() {
    if (!puedeGestionarTurnoCaja()) {
        posAlert('Solo Administradores o Cajeros pueden cerrar el turno de caja.', 'warning');
        return;
    }
    if (!turnoActivo) {
        posAlert('No hay un turno de caja abierto.');
        return;
    }

    // Refrescar resumen y cuentas abiertas antes de mostrar el modal de arqueo
    await cargarEstadoCaja();
    const stamp = revisionAcceso;
    const activos = await DB.obtenerPedidosActivos();
    if (stamp !== revisionAcceso) return;
    pedidosPorCobrar = activos.filter(AgloVerona.ventaVisible);

    if (!turnoActivo || !resumenCaja) {
        posAlert('El turno de caja ya no se encuentra abierto.');
        return;
    }

    document.getElementById('montoDeclaradoInput').value = '';
    document.getElementById('previewDiferenciaCierre')?.classList.add('d-none');

    // Poblar resumen de Arqueo Asistido en el modal
    const setTxt = (id, val) => {
        const el = document.getElementById(id);
        if (el) el.textContent = val;
    };

    setTxt('cierreCantPedidosBadge', `${resumenCaja.cantidadPedidos || 0} ${(resumenCaja.cantidadPedidos || 0) === 1 ? 'cobro' : 'cobros'}`);
    setTxt('cierreResumenBase', `${MONEDA} ${numberFormat(resumenCaja.montoBase)}`);
    setTxt('cierreResumenEf', `${MONEDA} ${numberFormat(resumenCaja.ventasEf)}`);
    setTxt('cierreResumenGastos', `${MONEDA} ${numberFormat(resumenCaja.gastosTotal)}`);
    setTxt('cierreResumenEsperado', `${MONEDA} ${numberFormat(resumenCaja.efectivoEnCaja)}`);
    setTxt('cierreResumenTar', `${MONEDA} ${numberFormat(resumenCaja.ventasTar)}`);
    setTxt('cierreResumenTrf', `${MONEDA} ${numberFormat(resumenCaja.ventasTrf)}`);
    setTxt('cierreResumenTotalVentas', `${MONEDA} ${numberFormat(resumenCaja.ventasTotal)}`);

    // Advertencia si hay cuentas/mesas abiertas sin cobrar
    const alertaAbiertas = document.getElementById('alertaCuentasAbiertasCierre');
    if (alertaAbiertas) {
        if (pedidosPorCobrar.length > 0) {
            const totalAbiertas = pedidosPorCobrar.reduce((acc, p) => acc + parseFloat(p.total || 0), 0);
            alertaAbiertas.innerHTML = `
                <i class="fa-solid fa-triangle-exclamation me-1"></i>
                <strong>Atención:</strong> Hay <b>${pedidosPorCobrar.length}</b> cuenta(s) activa(s) sin cobrar por un total de <b>${MONEDA} ${numberFormat(totalAbiertas)}</b>.
                Si cierras ahora, esos pedidos quedarán pendientes para el próximo turno.
            `;
            alertaAbiertas.classList.remove('d-none');
        } else {
            alertaAbiertas.classList.add('d-none');
        }
    }

    bootstrap.Modal.getOrCreateInstance(document.getElementById('modalCerrarCaja')).show();
}

function actualizarPrevisualizacionCierre() {
    const input = document.getElementById('montoDeclaradoInput');
    const box = document.getElementById('previewDiferenciaCierre');
    const lbl = document.getElementById('lblPreviewDiferenciaCierre');
    if (!input || !box || !lbl || !resumenCaja) return;

    const raw = input.value.trim();
    if (raw === '') {
        box.classList.add('d-none');
        return;
    }

    const decl = parseFloat(raw);
    if (!Number.isFinite(decl) || decl < 0) {
        box.classList.remove('d-none');
        box.className = 'p-2.5 rounded-3 bg-danger bg-opacity-10 border border-danger d-flex justify-content-between align-items-center small';
        lbl.textContent = 'Valor inválido';
        lbl.className = 'fw-bold text-danger';
        return;
    }

    const dif = DB.roundMoney(decl - (resumenCaja.efectivoEnCaja || 0));
    box.classList.remove('d-none');

    if (Math.abs(dif) < 0.01) {
        box.className = 'p-2.5 rounded-3 bg-success bg-opacity-10 border border-success d-flex justify-content-between align-items-center small';
        lbl.textContent = 'Cuadre exacto ($ 0)';
        lbl.className = 'fw-bold text-success';
    } else if (dif > 0) {
        box.className = 'p-2.5 rounded-3 bg-success bg-opacity-10 border border-success d-flex justify-content-between align-items-center small';
        lbl.textContent = `Sobrante: +${MONEDA} ${numberFormat(dif)}`;
        lbl.className = 'fw-bold text-success';
    } else {
        box.className = 'p-2.5 rounded-3 bg-danger bg-opacity-10 border border-danger d-flex justify-content-between align-items-center small';
        lbl.textContent = `Faltante: -${MONEDA} ${numberFormat(Math.abs(dif))}`;
        lbl.className = 'fw-bold text-danger';
    }
}

async function confirmarCierreCaja() {
    if (procesandoTurno || !turnoActivo) return;
    if (!puedeGestionarTurnoCaja()) {
        posAlert('No tienes permisos para cerrar el turno de caja.', 'warning');
        return;
    }

    const rawVal = document.getElementById('montoDeclaradoInput')?.value?.trim();
    if (rawVal === '' || rawVal === undefined) {
        posAlert('Debes ingresar el efectivo total contado en la gaveta (ingresa 0 si está vacía).');
        return;
    }

    const decl = parseFloat(rawVal);
    if (!Number.isFinite(decl) || decl < 0) {
        posAlert('El monto declarado debe ser un número válido mayor o igual a 0.');
        return;
    }

    // Revalidar pedidos abiertos justo antes de cerrar
    const cuentasAbiertas = await DB.obtenerPedidosActivos();
    if (cuentasAbiertas.length > 0) {
        const totalAbiertas = cuentasAbiertas.reduce((acc, p) => acc + parseFloat(p.total || 0), 0);
        const confirmacion = await Swal.fire({
            title: '¿Cerrar turno con cuentas abiertas?',
            html: `Aún hay <b>${cuentasAbiertas.length} cuenta(s) pendiente(s) de cobro</b> por <b>${MONEDA} ${numberFormat(totalAbiertas)}</b>.<br><br>¿Deseas cerrar el Turno #${turnoActivo.id} de todas formas?`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonColor: '#f59e0b',
            cancelButtonColor: '#64748b',
            confirmButtonText: 'Sí, cerrar turno',
            cancelButtonText: 'Cancelar'
        });
        if (!confirmacion.isConfirmed) return;
    }

    const btn = document.getElementById('btnConfirmarCierreCaja');
    procesandoTurno = true;
    if (btn) btn.disabled = true;

    try {
        const turnoCerradoId = turnoActivo.id;
        const res = await DB.cerrarTurno(turnoCerradoId, decl);
        if (res.success) {
            bootstrap.Modal.getInstance(document.getElementById('modalCerrarCaja'))?.hide();

            let msjDif = (Math.abs(res.diferencia) < 0.01)
                ? '<span class="text-success fw-bold">Cuadre exacto (Sin diferencia)</span>'
                : (res.diferencia > 0
                    ? `<span class="text-success fw-bold">Sobrante: +${MONEDA} ${numberFormat(res.diferencia)}</span>`
                    : `<span class="text-danger fw-bold">Faltante: -${MONEDA} ${numberFormat(Math.abs(res.diferencia))}</span>`);

            Swal.fire({
                title: `¡Turno #${turnoCerradoId} Cerrado!`,
                html: `
                    <div class="text-start small border rounded-3 p-3 bg-light mb-2">
                        <div class="d-flex justify-content-between mb-1"><span>Base Inicial:</span><b>${MONEDA} ${numberFormat(res.montoInicial)}</b></div>
                        <div class="d-flex justify-content-between mb-1"><span>Ventas Efectivo (+):</span><b class="text-success">${MONEDA} ${numberFormat(res.totalEf)}</b></div>
                        <div class="d-flex justify-content-between mb-1"><span>Gastos Menores (-):</span><b class="text-danger">${MONEDA} ${numberFormat(res.totalGastos)}</b></div>
                        <div class="d-flex justify-content-between pt-1 border-top mb-1"><span>Efectivo Esperado:</span><b>${MONEDA} ${numberFormat(res.montoEsperado)}</b></div>
                        <div class="d-flex justify-content-between mb-1"><span>Efectivo Declarado:</span><b>${MONEDA} ${numberFormat(res.montoDeclarado)}</b></div>
                        <div class="d-flex justify-content-between pt-1 border-top"><span>Tarjeta / Transferencia:</span><b>${MONEDA} ${numberFormat(res.totalTar)} / ${MONEDA} ${numberFormat(res.totalTrf)}</b></div>
                        <div class="d-flex justify-content-between mt-1"><span>Total Ventas (${res.cantidadPedidos} cobros):</span><b>${MONEDA} ${numberFormat(res.totalVentas)}</b></div>
                    </div>
                    <div class="mt-2">${msjDif}</div>
                `,
                icon: Math.abs(res.diferencia) < 0.01 ? 'success' : 'info',
                showCancelButton: true,
                confirmButtonColor: '#10b981',
                cancelButtonColor: '#64748b',
                confirmButtonText: '<i class="fa-solid fa-print me-1"></i> Imprimir Cuadre',
                cancelButtonText: 'Cerrar'
            }).then(r => {
                if (r.isConfirmed) {
                    window.open(`/print/imprimir_cuadre.html?id=${turnoCerradoId}`, `cuadre_${turnoCerradoId}`, 'width=420,height=680,top=60,left=60,scrollbars=yes');
                }
            });

            await cargarEstadoCaja();
            await cargarPedidosPendientes(false);
        } else {
            posAlert(res.error || 'Error al cerrar caja');
        }
    } finally {
        procesandoTurno = false;
        if (btn) btn.disabled = false;
    }
}

let revisionAcceso = 0;
window.addEventListener('aglo-vista-autorizada', () => cargarPedidosPendientes(false));
window.addEventListener('aglo-retirar-pedidos', () => {
    revisionAcceso++;
    pedidosPorCobrar = pedidosPorCobrar.filter(AgloVerona.ventaVisible);
    if (pedidoCobroActual && !AgloVerona.ventaVisible(pedidoCobroActual)) {
        limpiarPanelCobro();
        for (const id of ['panelCobroSubheader','panelCobroPedidoId','panelItemsListContainer','panelCobroTotal'])
            document.getElementById(id)?.replaceChildren();
        document.getElementById('panelCobroTotal')?.removeAttribute('data-total');
    }
    renderPedidosCobro();
});

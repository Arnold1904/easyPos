/**
 * CAJA Y COBROS CONTROLLER (caja.js)
 * Control de turnos, arqueos, KPIs y cobro multipagos para comandas activas
 */

let turnoActivo = null;
let resumenCaja = null;
let pedidosPorCobrar = [];
let pedidoCobroActual = null;
let filtroActual = 'todos';
let textoBusqueda = '';

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero'])) return;

    UI.renderSidebar('caja');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');
    if (tituloDisplay) tituloDisplay.textContent = 'Caja y Cobro';

    await cargarEstadoCaja();
    await cargarPedidosPendientes();

    // Suscripción Realtime para actualizar pedidos de cobro y cambios de turno
    subscribeRealtime('caja_pedidos', 'pedidos', () => {
        cargarPedidosPendientes(false);
        cargarEstadoCaja();
    });

    subscribeRealtime('caja_turnos', 'turnos_caja', () => {
        cargarEstadoCaja();
    });
});

// -----------------------------------------------------------------
// 1. ESTADO DE CAJA Y KPIS
// -----------------------------------------------------------------
async function cargarEstadoCaja() {
    resumenCaja = await DB.obtenerResumenCaja();
    turnoActivo = resumenCaja?.turno || null;

    const banner = document.getElementById('bannerEstadoTurno');
    const headerActions = document.getElementById('cajaHeaderActions');
    const kpiVentas = document.getElementById('kpiVentasTurno');
    const kpiEfectivo = document.getElementById('kpiEfectivoCaja');

    if (kpiVentas) kpiVentas.textContent = `${MONEDA} ${numberFormat(resumenCaja?.ventasTotal || 0)}`;
    if (kpiEfectivo) kpiEfectivo.textContent = `${MONEDA} ${numberFormat(resumenCaja?.efectivoEnCaja || 0)}`;

    if (turnoActivo) {
        const cajero = turnoActivo.usuarios?.nombre || Auth.obtenerUsuarioActual()?.nombre || 'Cajero';
        const horaApertura = new Date(turnoActivo.fecha_apertura).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

        if (banner) {
            banner.innerHTML = `
                <div class="card border-0 shadow-sm rounded-4 overflow-hidden" style="background: linear-gradient(135deg, #065f46 0%, #047857 100%); color: #ffffff;">
                    <div class="card-body p-3 p-md-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
                        <div class="d-flex align-items-center gap-3">
                            <div class="bg-white text-success rounded-circle d-flex align-items-center justify-content-center shadow-sm" style="width: 52px; height: 52px; min-width: 52px;">
                                <i class="fa-solid fa-cash-register fs-4 text-success"></i>
                            </div>
                            <div>
                                <div class="d-flex align-items-center gap-2 mb-1 flex-wrap">
                                    <span class="badge bg-white text-success fw-bold text-uppercase px-2.5 py-1">Turno Abierto #${turnoActivo.id}</span>
                                    <span class="small opacity-90"><i class="fa-solid fa-user me-1"></i>${escapeHtml(cajero)}</span>
                                    <span class="small opacity-90"><i class="fa-solid fa-clock me-1"></i>Apertura: ${horaApertura}</span>
                                </div>
                                <div class="small opacity-90">
                                    Base Inicial: <b>${MONEDA} ${numberFormat(turnoActivo.monto_inicial)}</b> | 
                                    Efectivo en Caja: <b>${MONEDA} ${numberFormat(resumenCaja?.efectivoEnCaja || 0)}</b> | 
                                    Gastos Menores: <b>${MONEDA} ${numberFormat(resumenCaja?.gastosTotal || 0)}</b>
                                </div>
                            </div>
                        </div>
                        <div class="d-flex gap-2 flex-wrap">
                            <button type="button" class="btn btn-sm btn-light fw-semibold d-flex align-items-center gap-1.5 shadow-sm rounded-3 px-3 py-2" onclick="abrirModalGasto()">
                                <i class="fa-solid fa-minus-circle text-danger"></i>
                                <span>Registrar Gasto</span>
                            </button>
                            <button type="button" class="btn btn-sm btn-outline-light fw-semibold d-flex align-items-center gap-1.5 rounded-3 px-3 py-2" onclick="abrirModalCierreCaja()">
                                <i class="fa-solid fa-lock"></i>
                                <span>Cerrar Caja / Arqueo</span>
                            </button>
                        </div>
                    </div>
                </div>
            `;
        }

        if (headerActions) {
            headerActions.innerHTML = `
                <button type="button" class="btn btn-outline-danger btn-sm px-3 py-2 rounded-3 fw-semibold bg-white shadow-sm d-flex align-items-center gap-2" onclick="abrirModalGasto()">
                    <i class="fa-solid fa-minus-circle"></i>
                    <span>+ Gasto</span>
                </button>
                <button type="button" class="btn btn-warning btn-sm px-3 py-2 rounded-3 fw-semibold shadow-sm d-flex align-items-center gap-2" onclick="abrirModalCierreCaja()">
                    <i class="fa-solid fa-lock"></i>
                    <span>Cerrar Turno</span>
                </button>
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 py-2 rounded-3 fw-semibold bg-white shadow-sm d-flex align-items-center gap-2" onclick="cargarPedidosPendientes()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Actualizar</span>
                </button>
            `;
        }
    } else {
        if (banner) {
            banner.innerHTML = `
                <div class="card border-0 shadow-sm bg-warning-subtle border-warning rounded-4">
                    <div class="card-body p-3 p-md-4 d-flex flex-wrap align-items-center justify-content-between gap-3">
                        <div class="d-flex align-items-center gap-3">
                            <div class="bg-warning text-dark rounded-circle d-flex align-items-center justify-content-center shadow-sm" style="width: 52px; height: 52px; min-width: 52px;">
                                <i class="fa-solid fa-lock fs-4"></i>
                            </div>
                            <div>
                                <h5 class="fw-bold mb-1 text-warning-emphasis">Caja Cerrada</h5>
                                <small class="text-secondary">Debes abrir un turno para registrar cobros, salidas de efectivo y cuadre de caja.</small>
                            </div>
                        </div>
                        <button type="button" class="btn btn-pos-primary btn-sm px-4 py-2.5 rounded-3 fw-bold shadow-sm d-flex align-items-center gap-2" onclick="abrirModalApertura()">
                            <i class="fa-solid fa-key"></i>
                            <span>Abrir Turno de Caja</span>
                        </button>
                    </div>
                </div>
            `;
        }

        if (headerActions) {
            headerActions.innerHTML = `
                <button type="button" class="btn btn-pos-primary btn-sm px-3 py-2 rounded-3 fw-bold shadow-sm d-flex align-items-center gap-2" onclick="abrirModalApertura()">
                    <i class="fa-solid fa-key"></i>
                    <span>Abrir Turno</span>
                </button>
                <button type="button" class="btn btn-outline-secondary btn-sm px-3 py-2 rounded-3 fw-semibold bg-white shadow-sm d-flex align-items-center gap-2" onclick="cargarPedidosPendientes()">
                    <i class="fa-solid fa-rotate"></i>
                    <span>Actualizar</span>
                </button>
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

    pedidosPorCobrar = await DB.obtenerPedidosActivos();

    // Actualizar KPIs de pendientes
    const totalPorCobrar = pedidosPorCobrar.reduce((acc, p) => acc + parseFloat(p.total || 0), 0);
    const kpiCant = document.getElementById('kpiCantCuentas');
    const kpiTot = document.getElementById('kpiTotalPorCobrar');
    if (kpiCant) kpiCant.textContent = pedidosPorCobrar.length;
    if (kpiTot) kpiTot.textContent = `${MONEDA} ${numberFormat(totalPorCobrar)}`;

    renderPedidosCobro();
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
        const tiempoTexto = minutosTranscurridos < 60 ? `⏱️ Hace ${minutosTranscurridos} min` : `⏱️ Hace ${Math.floor(minutosTranscurridos / 60)}h ${minutosTranscurridos % 60}m`;

        const mesero = p.usuarios?.nombre || p.atendido_por || 'Mesero General';
        const detalles = p.pedido_detalles || p.items || [];

        // Preview de productos
        let itemsHtml = '';
        detalles.forEach(it => {
            const cant = it.cantidad || 1;
            const sub = it.subtotal || (cant * (it.precio_unitario || it.productos?.precio || 0));
            const prodNombre = it.productos?.nombre || it.nombre || 'Producto';
            let extras = '';
            if (it.sabores) extras += `<div class="text-muted" style="font-size: 0.72rem;">• Sabores: ${escapeHtml(Array.isArray(it.sabores) ? it.sabores.join(', ') : it.sabores)}</div>`;
            if (it.notas) extras += `<div class="text-secondary fst-italic" style="font-size: 0.72rem;">• Nota: ${escapeHtml(it.notas)}</div>`;

            itemsHtml += `
                <div class="py-1.5 border-bottom d-flex justify-content-between align-items-start gap-2" style="font-size: 0.84rem;">
                    <div class="flex-grow-1">
                        <strong class="text-dark">[${cant}] ${escapeHtml(prodNombre)}</strong>
                        ${extras}
                    </div>
                    <span class="fw-bold text-dark text-nowrap">$ ${numberFormat(sub)}</span>
                </div>
            `;
        });

        html += `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100 border-0 shadow-sm rounded-4 overflow-hidden d-flex flex-column bg-white">
                    <!-- Cabecera de la Comanda -->
                    <div class="card-header bg-light border-bottom p-3 d-flex justify-content-between align-items-center">
                        <div class="d-flex align-items-center gap-2">
                            ${badgeTipo}
                            <span class="fw-bold text-dark small">#${p.id}</span>
                        </div>
                        <span class="badge bg-white text-secondary border px-2 py-1 small fw-semibold">${tiempoTexto}</span>
                    </div>

                    <!-- Datos del Pedido -->
                    <div class="px-3 pt-2 pb-1">
                        <div class="d-flex justify-content-between align-items-center text-secondary small">
                            <span><i class="fa-solid fa-user me-1 text-primary"></i>${escapeHtml(mesero)}</span>
                            ${p.cliente_nombre ? `<span><i class="fa-solid fa-tag me-1"></i>${escapeHtml(p.cliente_nombre)}</span>` : ''}
                        </div>
                    </div>

                    <!-- Lista de Productos en la Comanda (Scrollable) -->
                    <div class="card-body p-3 pt-1 flex-grow-1">
                        <div class="border rounded-3 p-2 bg-light bg-opacity-50 overflow-auto" style="max-height: 160px; scrollbar-width: thin;">
                            ${itemsHtml || '<div class="text-muted small text-center py-2">Sin productos</div>'}
                        </div>
                    </div>

                    <!-- Pie de la Tarjeta con Total y Acciones -->
                    <div class="card-footer bg-white border-top p-3 pt-2 mt-auto">
                        <div class="d-flex justify-content-between align-items-center mb-3">
                            <span class="text-secondary fw-semibold">Total a Cobrar:</span>
                            <strong class="fs-4 fw-bold text-success">${MONEDA} ${numberFormat(p.total)}</strong>
                        </div>

                        <div class="d-flex gap-2">
                            <button type="button" class="btn btn-outline-secondary btn-sm flex-fill py-2 fw-semibold d-flex align-items-center justify-content-center gap-1.5 rounded-3 shadow-sm bg-white" onclick="imprimirPrecuentaDesdeCaja(${p.id})" title="Imprimir Precuenta para el cliente">
                                <i class="fa-solid fa-print text-secondary"></i>
                                <span>Precuenta</span>
                            </button>
                            <button type="button" class="btn btn-success btn-sm flex-fill py-2 fw-bold d-flex align-items-center justify-content-center gap-1.5 rounded-3 shadow-sm text-white" style="background-color: #10b981; border: none;" onclick="iniciarCobroPedido(${p.id})">
                                <i class="fa-solid fa-cash-register"></i>
                                <span>Cobrar Cuenta</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

// -----------------------------------------------------------------
// 3. IMPRESIÓN DE PRECUENTA DESDE CAJA
// -----------------------------------------------------------------
function imprimirPrecuentaDesdeCaja(pedidoId) {
    window.open(`imprimir_precuenta.html?id=${pedidoId}&auto=true`, `precuenta_${pedidoId}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
}

function imprimirPrecuentaDesdeModalCobro() {
    if (pedidoCobroActual) {
        imprimirPrecuentaDesdeCaja(pedidoCobroActual.id);
    }
}

// -----------------------------------------------------------------
// 4. MODAL DE COBRO CON SOPORTE MULTIPAGOS AVANZADO
// -----------------------------------------------------------------
function iniciarCobroPedido(pedidoId) {
    if (!turnoActivo) {
        posAlert('Debes abrir un turno de caja antes de registrar cobros');
        return;
    }

    const p = pedidosPorCobrar.find(x => x.id === pedidoId);
    if (!p) return;

    pedidoCobroActual = p;

    // Destino en cabecera
    const badgeDest = document.getElementById('modalCobroDestinoBadge');
    if (badgeDest) {
        if (p.tipo_pedido === 'mesa') {
            const num = p.mesas?.numero || p.mesa_numero || '--';
            badgeDest.textContent = `MESA ${num}`;
            badgeDest.className = 'badge bg-primary px-2.5 py-1.5 fs-6';
        } else if (p.tipo_pedido === 'llevar') {
            badgeDest.textContent = 'PARA LLEVAR';
            badgeDest.className = 'badge bg-warning text-dark px-2.5 py-1.5 fs-6';
        } else {
            badgeDest.textContent = 'DOMICILIO';
            badgeDest.className = 'badge bg-info text-white px-2.5 py-1.5 fs-6';
        }
    }

    document.getElementById('modalCobroPedidoId').textContent = `#${p.id}`;
    const mesero = p.usuarios?.nombre || p.atendido_por || 'Mesero General';
    const cli = p.cliente_nombre ? ` | Cliente: ${p.cliente_nombre}` : '';
    document.getElementById('modalCobroSubheader').textContent = `Atendido por: ${mesero}${cli}`;

    const totalNum = parseFloat(p.total || 0);
    const lblTotal = document.getElementById('modalCobroTotal');
    lblTotal.textContent = `${MONEDA} ${numberFormat(totalNum)}`;
    lblTotal.setAttribute('data-total', totalNum);

    // Ocultar info de división
    const divInfo = document.getElementById('txtDivisionCuentaInfo');
    if (divInfo) {
        divInfo.style.display = 'none';
        divInfo.textContent = '';
    }

    // Por defecto: Todo en Efectivo
    seleccionarMetodoRapido('efectivo');

    const modal = new bootstrap.Modal(document.getElementById('modalCobrarPedido'));
    modal.show();
}

function seleccionarMetodoRapido(metodo) {
    const total = parseFloat(document.getElementById('modalCobroTotal')?.getAttribute('data-total') || 0);

    const inputEf = document.getElementById('pagoEfectivoInput');
    const inputTar = document.getElementById('pagoTarjetaInput');
    const inputTrf = document.getElementById('pagoTransferenciaInput');
    const inputRecibido = document.getElementById('efectivoRecibidoInput');

    document.querySelectorAll('.btn-quick-pay').forEach(b => b.classList.remove('active'));

    if (metodo === 'efectivo') {
        document.getElementById('btnQuickEf')?.classList.add('active');
        if (inputEf) inputEf.value = total;
        if (inputTar) inputTar.value = '0';
        if (inputTrf) inputTrf.value = '0';
        if (inputRecibido) inputRecibido.value = total;
    } else if (metodo === 'tarjeta') {
        document.getElementById('btnQuickTar')?.classList.add('active');
        if (inputEf) inputEf.value = '0';
        if (inputTar) inputTar.value = total;
        if (inputTrf) inputTrf.value = '0';
        if (inputRecibido) inputRecibido.value = '0';
    } else if (metodo === 'transferencia') {
        document.getElementById('btnQuickTrf')?.classList.add('active');
        if (inputEf) inputEf.value = '0';
        if (inputTar) inputTar.value = '0';
        if (inputTrf) inputTrf.value = total;
        if (inputRecibido) inputRecibido.value = '0';
    } else if (metodo === 'mixto') {
        document.getElementById('btnQuickMix')?.classList.add('active');
        // Deja los campos libres para distribuir
    }

    calcularBalanceMultipago();
}

function llenarRestanteEn(metodo) {
    const total = parseFloat(document.getElementById('modalCobroTotal')?.getAttribute('data-total') || 0);
    const ef = parseFloat(document.getElementById('pagoEfectivoInput')?.value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput')?.value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput')?.value || 0);

    if (metodo === 'efectivo') {
        const restante = Math.max(0, total - (tar + trf));
        document.getElementById('pagoEfectivoInput').value = restante;
        document.getElementById('efectivoRecibidoInput').value = restante;
    } else if (metodo === 'tarjeta') {
        const restante = Math.max(0, total - (ef + trf));
        document.getElementById('pagoTarjetaInput').value = restante;
    } else if (metodo === 'transferencia') {
        const restante = Math.max(0, total - (ef + tar));
        document.getElementById('pagoTransferenciaInput').value = restante;
    }

    // Activar botón de mixto
    document.querySelectorAll('.btn-quick-pay').forEach(b => b.classList.remove('active'));
    document.getElementById('btnQuickMix')?.classList.add('active');

    calcularBalanceMultipago();
}

function ponerEfectivoRecibido(monto) {
    const inputEf = document.getElementById('pagoEfectivoInput');
    const inputRecibido = document.getElementById('efectivoRecibidoInput');
    if (!inputRecibido) return;

    if (monto === 'exacto') {
        inputRecibido.value = inputEf ? inputEf.value : 0;
    } else {
        inputRecibido.value = monto;
    }

    calcularBalanceMultipago();
}

function dividirCuenta(partes) {
    const total = parseFloat(document.getElementById('modalCobroTotal')?.getAttribute('data-total') || 0);
    if (total <= 0 || partes <= 0) return;

    const porPersona = Math.ceil(total / partes);
    const divInfo = document.getElementById('txtDivisionCuentaInfo');
    if (divInfo) {
        divInfo.innerHTML = `👥 ${partes} personas: <b>${MONEDA} ${numberFormat(porPersona)}</b> cada una`;
        divInfo.style.display = 'block';
    }
}

function calcularBalanceMultipago() {
    const total = parseFloat(document.getElementById('modalCobroTotal')?.getAttribute('data-total') || 0);
    const ef = parseFloat(document.getElementById('pagoEfectivoInput')?.value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput')?.value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput')?.value || 0);
    const recibido = parseFloat(document.getElementById('efectivoRecibidoInput')?.value || 0);

    const totalAsignado = ef + tar + trf;
    const diferencia = total - totalAsignado;
    const cambio = (ef > 0 && recibido > ef) ? (recibido - ef) : 0;

    // Actualizar labels
    document.getElementById('lblCambioDevolver').textContent = `${MONEDA} ${numberFormat(cambio)}`;
    document.getElementById('lblTotalAsignado').textContent = `${MONEDA} ${numberFormat(totalAsignado)}`;
    document.getElementById('lblFaltanteCobro').textContent = `${MONEDA} ${numberFormat(Math.max(0, diferencia))}`;

    const boxBalance = document.getElementById('boxBalanceCobro');
    const icono = document.getElementById('iconoEstadoCobro');
    const textoEstado = document.getElementById('lblEstadoCobroTexto');
    const btn = document.getElementById('btnConfirmarCobro');

    if (Math.abs(diferencia) < 0.01) {
        // Cuadre exacto
        btn.disabled = false;
        boxBalance.style.backgroundColor = '#ecfdf5';
        boxBalance.className = 'p-3 rounded-4 border border-success d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-sm';
        icono.style.background = '#10b981';
        icono.style.color = '#ffffff';
        icono.innerHTML = '<i class="fa-solid fa-circle-check fs-5"></i>';
        textoEstado.innerHTML = `<span class="text-success fw-bold">Cuenta 100% cubierta y lista para cobrar</span>`;
    } else if (diferencia > 0) {
        // Falta dinero por asignar
        btn.disabled = true;
        boxBalance.style.backgroundColor = '#fffbeb';
        boxBalance.className = 'p-3 rounded-4 border border-warning d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-sm';
        icono.style.background = '#f59e0b';
        icono.style.color = '#ffffff';
        icono.innerHTML = '<i class="fa-solid fa-triangle-exclamation fs-5"></i>';
        textoEstado.innerHTML = `<span class="text-warning-emphasis fw-bold">Faltan ${MONEDA} ${numberFormat(diferencia)} por asignar</span>`;
    } else {
        // Se asignó más del total
        btn.disabled = true;
        boxBalance.style.backgroundColor = '#fef2f2';
        boxBalance.className = 'p-3 rounded-4 border border-danger d-flex flex-wrap align-items-center justify-content-between gap-3 shadow-sm';
        icono.style.background = '#ef4444';
        icono.style.color = '#ffffff';
        icono.innerHTML = '<i class="fa-solid fa-circle-xmark fs-5"></i>';
        textoEstado.innerHTML = `<span class="text-danger fw-bold">Excedido por ${MONEDA} ${numberFormat(Math.abs(diferencia))}</span>`;
    }
}

async function procesarPagoPedido() {
    if (!pedidoCobroActual) return;

    const ef = parseFloat(document.getElementById('pagoEfectivoInput')?.value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput')?.value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput')?.value || 0);

    let metodo = 'efectivo';
    if (tar > 0 && ef === 0 && trf === 0) metodo = 'tarjeta';
    else if (trf > 0 && ef === 0 && tar === 0) metodo = 'transferencia';
    else if ((ef > 0 ? 1 : 0) + (tar > 0 ? 1 : 0) + (trf > 0 ? 1 : 0) > 1) metodo = 'mixto';

    const payload = {
        metodo_pago: metodo,
        pago_efectivo: ef,
        pago_tarjeta: tar,
        pago_transferencia: trf
    };

    const res = await DB.registrarPagoPedido(pedidoCobroActual.id, payload);
    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalCobrarPedido'))?.hide();

        // Guardar datos en sessionStorage para impresión térmica instantánea (0ms)
        const reciboData = {
            id: pedidoCobroActual.id,
            tipo_pedido: pedidoCobroActual.tipo_pedido,
            mesa_numero: pedidoCobroActual.mesa_numero || pedidoCobroActual.mesas?.numero || null,
            cliente_nombre: pedidoCobroActual.cliente_nombre,
            telefono_cliente: pedidoCobroActual.telefono_cliente,
            direccion_entrega: pedidoCobroActual.direccion_entrega,
            atendido_por: Auth.obtenerUsuarioActual()?.nombre || 'Cajero',
            fecha_hora: new Date().toISOString(),
            total: pedidoCobroActual.total,
            subtotal: pedidoCobroActual.subtotal || pedidoCobroActual.total,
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
            sessionStorage.setItem('recibo_pago_' + pedidoCobroActual.id, JSON.stringify(reciboData));
        } catch (e) {
            console.warn('[Recibo] Error guardando en sessionStorage:', e);
        }

        Swal.fire({
            title: '¡Cobro Exitoso!',
            html: `Pedido #${pedidoCobroActual.id} saldado exitosamente.<br><b>Total Cobrado: ${MONEDA} ${numberFormat(pedidoCobroActual.total)}</b>`,
            icon: 'success',
            showCancelButton: true,
            confirmButtonColor: '#10b981',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-print me-1"></i> Imprimir Recibo',
            cancelButtonText: 'Cerrar'
        }).then(r => {
            if (r.isConfirmed) {
                window.open(`recibo.html?id=${pedidoCobroActual.id}&auto=true`, `recibo_${pedidoCobroActual.id}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
            }
        });

        await cargarPedidosPendientes(false);
        await cargarEstadoCaja();
    } else {
        posAlert(res.error || 'Error al procesar el pago');
    }
}

// -----------------------------------------------------------------
// 5. MODALES APERTURA, CIERRE Y GASTOS
// -----------------------------------------------------------------
function abrirModalApertura() {
    document.getElementById('montoInicialInput').value = '50000';
    new bootstrap.Modal(document.getElementById('modalAbrirCaja')).show();
}

async function confirmarAperturaCaja() {
    const monto = parseFloat(document.getElementById('montoInicialInput').value || 0);
    const res = await DB.abrirTurno(monto, Auth.obtenerUsuarioActual()?.id);
    if (res.success) {
        posToast('¡Turno de caja abierto exitosamente!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('modalAbrirCaja'))?.hide();
        await cargarEstadoCaja();
        await cargarPedidosPendientes(false);
    } else {
        posAlert(res.error || 'Error al abrir caja');
    }
}

function abrirModalGasto() {
    document.getElementById('gastoMontoInput').value = '';
    document.getElementById('gastoDescInput').value = '';
    new bootstrap.Modal(document.getElementById('modalRegistrarGasto')).show();
}

async function confirmarGastoCaja() {
    if (!turnoActivo) return;
    const monto = parseFloat(document.getElementById('gastoMontoInput').value || 0);
    const desc = document.getElementById('gastoDescInput').value.trim();

    if (monto <= 0 || !desc) {
        posAlert('Monto y descripción obligatorios');
        return;
    }

    const res = await DB.registrarGasto(monto, desc, turnoActivo.id);
    if (res.success) {
        posToast('Gasto registrado con éxito', 'success');
        bootstrap.Modal.getInstance(document.getElementById('modalRegistrarGasto'))?.hide();
        await cargarEstadoCaja();
    } else {
        posAlert(res.error || 'Error al registrar gasto');
    }
}

function abrirModalCierreCaja() {
    document.getElementById('montoDeclaradoInput').value = '';
    new bootstrap.Modal(document.getElementById('modalCerrarCaja')).show();
}

async function confirmarCierreCaja() {
    if (!turnoActivo) return;
    const decl = parseFloat(document.getElementById('montoDeclaradoInput').value || 0);

    const res = await DB.cerrarTurno(turnoActivo.id, decl);
    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalCerrarCaja'))?.hide();

        let msjDif = (res.diferencia === 0) 
            ? '<span class="text-success fw-bold">Cuadre exacto (Sin diferencia)</span>'
            : (res.diferencia > 0 
                ? `<span class="text-success fw-bold">Sobrante: +${MONEDA} ${numberFormat(res.diferencia)}</span>`
                : `<span class="text-danger fw-bold">Faltante: ${MONEDA} ${numberFormat(res.diferencia)}</span>`);

        Swal.fire({
            title: '¡Caja Cerrada!',
            html: `Esperado: <b>${MONEDA} ${numberFormat(res.montoEsperado)}</b><br>Declarado: <b>${MONEDA} ${numberFormat(decl)}</b><br>${msjDif}`,
            icon: 'info',
            confirmButtonColor: 'var(--pos-primary)'
        });

        await cargarEstadoCaja();
        await cargarPedidosPendientes(false);
    } else {
        posAlert(res.error || 'Error al cerrar caja');
    }
}

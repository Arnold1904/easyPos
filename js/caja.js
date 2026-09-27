/**
 * CAJA Y COBROS CONTROLLER (caja.js)
 * Apertura/cierre de turnos, arqueo, cobro multipago y gastos
 */

let turnoActivo = null;
let pedidosPorCobrar = [];
let pedidoCobroActual = null;

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero'])) return;

    UI.renderSidebar('caja');
    document.getElementById('paginaTituloDisplay').textContent = 'Caja y Cobro';

    await cargarEstadoCaja();
    await cargarPedidosPendientes();

    // Suscripción Realtime para actualizar pedidos de cobro
    subscribeRealtime('caja_pedidos', 'pedidos', () => {
        cargarPedidosPendientes(false);
    });
});

async function cargarEstadoCaja() {
    turnoActivo = await DB.obtenerTurnoActivo();
    const banner = document.getElementById('bannerEstadoTurno');

    if (turnoActivo) {
        banner.innerHTML = `
            <div class="card border-0 shadow-sm bg-success text-white">
                <div class="card-body p-3 d-flex flex-wrap align-items-center justify-content-between gap-3">
                    <div class="d-flex align-items-center gap-3">
                        <div class="bg-white text-success p-2 rounded-circle fs-4">
                            <i class="fa-solid fa-cash-register"></i>
                        </div>
                        <div>
                            <span class="badge bg-white text-success fw-bold text-uppercase mb-1">Turno Abierto #${turnoActivo.id}</span>
                            <div class="small opacity-90">Apertura: ${new Date(turnoActivo.fecha_apertura).toLocaleTimeString()} | Base Inicial: ${MONEDA} ${numberFormat(turnoActivo.monto_inicial)}</div>
                        </div>
                    </div>
                    <div class="d-flex gap-2">
                        <button type="button" class="btn btn-sm btn-light" onclick="abrirModalGasto()">
                            <i class="fa-solid fa-minus me-1"></i> Registrar Gasto
                        </button>
                        <button type="button" class="btn btn-sm btn-outline-light" onclick="abrirModalCierreCaja()">
                            <i class="fa-solid fa-lock me-1"></i> Cerrar Caja / Arqueo
                        </button>
                    </div>
                </div>
            </div>
        `;
    } else {
        banner.innerHTML = `
            <div class="card border-0 shadow-sm bg-warning-subtle border-warning">
                <div class="card-body p-3 d-flex flex-wrap align-items-center justify-content-between gap-3">
                    <div class="d-flex align-items-center gap-3">
                        <div class="bg-warning text-dark p-2 rounded-circle fs-4">
                            <i class="fa-solid fa-lock"></i>
                        </div>
                        <div>
                            <h6 class="fw-bold mb-0 text-warning-emphasis">Caja Cerrada</h6>
                            <small class="text-muted">Debes abrir un turno para registrar cobros y cuadres de caja.</small>
                        </div>
                    </div>
                    <button type="button" class="btn btn-sm btn-pos-primary" onclick="abrirModalApertura()">
                        <i class="fa-solid fa-key me-1"></i> Abrir Turno de Caja
                    </button>
                </div>
            </div>
        `;
    }
}

async function cargarPedidosPendientes(showLoading = true) {
    const grid = document.getElementById('gridPedidosCobro');
    if (showLoading && grid) {
        grid.innerHTML = '<div class="col-12 text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Buscando pedidos por cobrar...</div>';
    }

    pedidosPorCobrar = await DB.obtenerPedidosActivos();
    renderPedidosCobro(pedidosPorCobrar);
}

function renderPedidosCobro(pedidos) {
    const grid = document.getElementById('gridPedidosCobro');
    if (!grid) return;

    if (pedidos.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fa-solid fa-circle-check fs-1 text-success opacity-50 mb-3 d-block"></i>
                <h5 class="fw-bold text-muted">No hay comandas pendientes de pago</h5>
                <p class="text-muted small">Todos los pedidos activos han sido saldados.</p>
            </div>
        `;
        return;
    }

    let html = '';
    pedidos.forEach(p => {
        let tituloUbicacion = '';
        let badgeTipo = '';

        if (p.tipo_pedido === 'mesa') {
            badgeTipo = '<span class="badge bg-secondary">Mesa</span>';
            tituloUbicacion = escapeHtml(p.mesas?.numero || 'Salón');
        } else if (p.tipo_pedido === 'llevar') {
            badgeTipo = '<span class="badge bg-warning text-dark">Para Llevar</span>';
            tituloUbicacion = escapeHtml(p.cliente_nombre || 'Cliente');
        } else {
            badgeTipo = '<span class="badge bg-info text-white">Domicilio</span>';
            tituloUbicacion = escapeHtml(p.cliente_nombre || 'Cliente');
        }

        html += `
            <div class="col-12 col-sm-6 col-lg-4 col-xl-3">
                <div class="card h-100 border shadow-sm prod-card" onclick="iniciarCobroPedido(${p.id})">
                    <div class="card-body p-3 d-flex flex-column">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            ${badgeTipo}
                            <span class="small fw-bold text-muted">#${p.id}</span>
                        </div>
                        <h5 class="fw-bold mb-1 text-truncate">${tituloUbicacion}</h5>
                        <p class="text-muted small mb-3 text-truncate">${p.pedido_detalles?.length || 0} producto(s) ordenado(s)</p>

                        <div class="mt-auto pt-2 border-top d-flex justify-content-between align-items-center">
                            <span class="small text-muted">Total a Pagar:</span>
                            <strong class="fs-5 text-success">${MONEDA} ${numberFormat(p.total)}</strong>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

// -----------------------------------------------------------------
// COBRO MULTIPAGO
// -----------------------------------------------------------------
function iniciarCobroPedido(pedidoId) {
    if (!turnoActivo) {
        posAlert('Debes abrir la caja antes de cobrar un pedido');
        return;
    }

    const p = pedidosPorCobrar.find(x => x.id === pedidoId);
    if (!p) return;

    pedidoCobroActual = p;
    document.getElementById('modalCobroPedidoId').textContent = `#${p.id}`;
    document.getElementById('modalCobroTotal').textContent = `${MONEDA} ${numberFormat(p.total)}`;
    document.getElementById('modalCobroTotal').setAttribute('data-total', p.total);

    // Resetear formulario
    document.getElementById('pagoEfectivoInput').value = p.total;
    document.getElementById('pagoTarjetaInput').value = '0';
    document.getElementById('pagoTransferenciaInput').value = '0';
    document.getElementById('efectivoRecibidoInput').value = p.total;

    calcularCambio();

    const modal = new bootstrap.Modal(document.getElementById('modalCobrarPedido'));
    modal.show();
}

function calcularCambio() {
    const total = parseFloat(document.getElementById('modalCobroTotal').getAttribute('data-total') || 0);
    const ef = parseFloat(document.getElementById('pagoEfectivoInput').value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput').value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput').value || 0);
    const recibido = parseFloat(document.getElementById('efectivoRecibidoInput').value || 0);

    const totalPagado = ef + tar + trf;
    const cambio = Math.max(0, recibido - ef);

    document.getElementById('lblCambioDevolver').textContent = `${MONEDA} ${numberFormat(cambio)}`;
    document.getElementById('lblTotalPagado').textContent = `${MONEDA} ${numberFormat(totalPagado)}`;

    const btn = document.getElementById('btnConfirmarCobro');
    if (Math.abs(totalPagado - total) > 0.01) {
        btn.disabled = true;
        document.getElementById('lblTotalPagado').className = 'text-danger fw-bold';
    } else {
        btn.disabled = false;
        document.getElementById('lblTotalPagado').className = 'text-success fw-bold';
    }
}

async function procesarPagoPedido() {
    if (!pedidoCobroActual) return;

    const ef = parseFloat(document.getElementById('pagoEfectivoInput').value || 0);
    const tar = parseFloat(document.getElementById('pagoTarjetaInput').value || 0);
    const trf = parseFloat(document.getElementById('pagoTransferenciaInput').value || 0);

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
            mesa_numero: pedidoCobroActual.mesas?.numero || null,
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
                nombre: d.productos?.nombre || 'Producto',
                precio_unitario: d.precio_unitario,
                subtotal: d.subtotal,
                sabores: d.sabores || ''
            }))
        };

        try {
            sessionStorage.setItem('recibo_pago_' + pedidoCobroActual.id, JSON.stringify(reciboData));
        } catch (e) {
            console.warn('[Recibo] Error guardando en sessionStorage:', e);
        }

        Swal.fire({
            title: '¡Cobro Exitoso!',
            html: `Pedido #${pedidoCobroActual.id} saldado.<br><b>Monto: ${MONEDA} ${numberFormat(pedidoCobroActual.total)}</b>`,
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
    } else {
        posAlert(res.error || 'Error al procesar el pago');
    }
}

// -----------------------------------------------------------------
// MODALES APERTURA, CIERRE Y GASTOS
// -----------------------------------------------------------------
function abrirModalApertura() {
    document.getElementById('montoInicialInput').value = '50000';
    new bootstrap.Modal(document.getElementById('modalAbrirCaja')).show();
}

async function confirmarAperturaCaja() {
    const monto = parseFloat(document.getElementById('montoInicialInput').value || 0);
    const res = await DB.abrirTurno(monto, Auth.obtenerUsuarioActual()?.id);
    if (res.success) {
        posToast('¡Caja abierta exitosamente!', 'success');
        bootstrap.Modal.getInstance(document.getElementById('modalAbrirCaja'))?.hide();
        await cargarEstadoCaja();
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
    } else {
        posAlert(res.error || 'Error al cerrar caja');
    }
}

/**
 * COCINA KDS CONTROLLER (cocina.js)
 * Monitor en tiempo real para cocina y tickets térmicos
 */

let pedidosCocina = [];

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cocina'])) return;

    UI.renderSidebar('cocina');
    document.getElementById('paginaTituloDisplay').textContent = 'Monitor de Cocina (KDS)';

    await cargarPedidosCocina();

    // Suscripción en Tiempo Real
    subscribeRealtime('kds_orders', 'pedidos', (payload) => {
        cargarPedidosCocina(false);
    });

    // Actualizador de tiempos transcurridos cada 30 segundos
    setInterval(actualizarTiempos, 30000);
});

async function cargarPedidosCocina(showLoading = true) {
    const grid = document.getElementById('gridKds');
    if (showLoading && grid) {
        grid.innerHTML = '<div class="col-12 text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando comandas de cocina...</div>';
    }

    pedidosCocina = await DB.obtenerPedidosActivos();
    renderKds(pedidosCocina);
}

function renderKds(pedidos) {
    const grid = document.getElementById('gridKds');
    if (!grid) return;

    if (pedidos.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fa-solid fa-fire-burner fs-1 text-secondary opacity-25 mb-3 d-block"></i>
                <h5 class="fw-bold text-muted">No hay comandas pendientes</h5>
                <p class="text-muted small">Los pedidos enviados desde el salón o para llevar aparecerán aquí automáticamente en tiempo real.</p>
            </div>
        `;
        return;
    }

    let html = '';
    pedidos.forEach(p => {
        let badgeTipo = '';
        let infoDestino = '';

        if (p.tipo_pedido === 'mesa') {
            badgeTipo = '<span class="badge bg-secondary text-white"><i class="fa-solid fa-chair me-1"></i>Mesa</span>';
            infoDestino = `<h5 class="fw-bold mb-0 text-truncate">${escapeHtml(p.mesas?.numero || 'Salón')}</h5>`;
        } else if (p.tipo_pedido === 'llevar') {
            badgeTipo = '<span class="badge bg-warning text-dark"><i class="fa-solid fa-bag-shopping me-1"></i>Para Llevar</span>';
            infoDestino = `
                <h5 class="fw-bold mb-0 text-truncate">${escapeHtml(p.cliente_nombre || 'Cliente')}</h5>
                ${p.telefono_cliente ? `<small class="text-muted d-block"><i class="fa-solid fa-phone me-1"></i>${escapeHtml(p.telefono_cliente)}</small>` : ''}
            `;
        } else if (p.tipo_pedido === 'domicilio') {
            badgeTipo = '<span class="badge bg-info text-white"><i class="fa-solid fa-motorcycle me-1"></i>Domicilio</span>';
            infoDestino = `
                <h5 class="fw-bold mb-0 text-truncate">${escapeHtml(p.cliente_nombre || 'Cliente')}</h5>
                ${p.direccion_entrega ? `<small class="text-danger fw-semibold d-block"><i class="fa-solid fa-location-dot me-1"></i>${escapeHtml(p.direccion_entrega)}</small>` : ''}
                ${p.telefono_cliente ? `<small class="text-muted d-block"><i class="fa-solid fa-phone me-1"></i>${escapeHtml(p.telefono_cliente)}</small>` : ''}
            `;
        }

        const isServido = (p.estado === 'servido');
        const minTranscurridos = calcularMinutosTranscurridos(p.creado_en);
        const esUrgente = minTranscurridos >= 20;

        let itemsHtml = '';
        (p.pedido_detalles || []).forEach(det => {
            itemsHtml += `
                <li class="list-group-item d-flex align-items-start gap-2 py-2 px-0 border-0 border-bottom">
                    <span class="badge bg-dark rounded-pill fs-6 px-2 py-1">${det.cantidad}</span>
                    <div class="flex-grow-1">
                        <strong class="d-block text-truncate" style="font-size: 0.95rem;">${escapeHtml(det.productos?.nombre || 'Producto')}</strong>
                        ${det.sabores ? `<small class="text-warning-emphasis fw-semibold d-block" style="font-size: 0.75rem;"><i class="fa-solid fa-pizza-slice me-1"></i>${escapeHtml(det.sabores)}</small>` : ''}
                        ${det.notas ? `<small class="text-danger fst-italic d-block" style="font-size: 0.75rem;"><i class="fa-solid fa-note-sticky me-1"></i>${escapeHtml(det.notas)}</small>` : ''}
                    </div>
                </li>
            `;
        });

        html += `
            <div class="col-12 col-md-6 col-xl-4">
                <div class="card h-100 kds-card shadow-sm ${esUrgente ? 'urgente' : ''}">
                    <div class="card-header bg-transparent border-bottom p-3 d-flex justify-content-between align-items-center">
                        <div>
                            ${badgeTipo}
                            <span class="ms-1 fw-bold">#${p.id}</span>
                        </div>
                        <span class="badge ${esUrgente ? 'bg-danger text-white' : 'bg-light text-secondary border'} small" data-timestamp="${p.creado_en}">
                            <i class="fa-regular fa-clock me-1"></i>${minTranscurridos} min
                        </span>
                    </div>

                    <div class="card-body p-3">
                        <div class="mb-3">${infoDestino}</div>

                        ${p.notas ? `<div class="alert alert-warning py-1 px-2 mb-3 small"><i class="fa-solid fa-comment-dots me-1"></i>${escapeHtml(p.notas)}</div>` : ''}

                        <ul class="list-group list-group-flush mb-3">
                            ${itemsHtml}
                        </ul>
                    </div>

                    <div class="card-footer bg-transparent border-top p-2 d-flex gap-2">
                        <button type="button" class="btn btn-sm btn-outline-secondary" onclick="imprimirTicketCocina(${p.id})" title="Imprimir comanda">
                            <i class="fa-solid fa-print"></i>
                        </button>
                        ${isServido 
                            ? `<button type="button" class="btn btn-sm btn-secondary w-100" onclick="marcarEstado(${p.id}, 'pagado')"><i class="fa-solid fa-check-double me-1"></i> Despachar / Retirar</button>`
                            : `<button type="button" class="btn btn-sm btn-success w-100 fw-semibold" onclick="marcarEstado(${p.id}, 'servido')"><i class="fa-solid fa-check me-1"></i> Listo para Servir</button>`
                        }
                    </div>
                </div>
            </div>
        `;
    });

    grid.innerHTML = html;
}

function calcularMinutosTranscurridos(isoDate) {
    if (!isoDate) return 0;
    const diffMs = new Date() - new Date(isoDate);
    return Math.max(0, Math.floor(diffMs / 60000));
}

function actualizarTiempos() {
    const badges = document.querySelectorAll('#gridKds [data-timestamp]');
    badges.forEach(b => {
        const ts = b.getAttribute('data-timestamp');
        const min = calcularMinutosTranscurridos(ts);
        b.innerHTML = `<i class="fa-regular fa-clock me-1"></i>${min} min`;
    });
}

async function marcarEstado(pedidoId, nuevoEstado) {
    const res = await DB.cambiarEstadoPedido(pedidoId, nuevoEstado, Auth.obtenerUsuarioActual()?.id);
    if (res.success) {
        posToast(`Pedido #${pedidoId} actualizado`);
        await cargarPedidosCocina(false);
    } else {
        posAlert(res.error || 'No se pudo actualizar el estado');
    }
}

function imprimirTicketCocina(pedidoId) {
    window.open(`imprimir_comanda.html?id=${pedidoId}`, '_blank', 'width=400,height=600');
}

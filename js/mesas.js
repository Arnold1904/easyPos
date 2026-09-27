/**
 * MESAS CONTROLLER (mesas.js)
 * Plano interactivo con Drag & Drop, estados y cambio rápido a comandas
 */

let mesasData = [];
let mesaSeleccionada = null;
let dragMesa = null;
let dragOffsetX = 0;
let dragOffsetY = 0;

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'mesero', 'cajero'])) return;

    UI.renderSidebar('mesas');
    document.getElementById('paginaTituloDisplay').textContent = 'Plano de Mesas y Salón';

    await cargarMesas();
    initDragAndDrop();

    // Suscripción Realtime para actualizar estados de mesas al instante
    subscribeRealtime('cambios_mesas', 'mesas', (payload) => {
        cargarMesas(false);
    });
});

async function cargarMesas(showLoading = true) {
    const contenedor = document.getElementById('floorplanArea');
    if (showLoading && contenedor) {
        contenedor.innerHTML = '<div class="d-flex align-items-center justify-content-center h-100 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando plano...</div>';
    }

    mesasData = await DB.obtenerMesas();
    renderPlanoMesas(mesasData);
    actualizarContadoresMesas();
}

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

        let iconTipo = 'fa-chair';
        if (m.tipo === 'redonda') iconTipo = 'fa-circle-dot';
        if (m.tipo === 'barra') iconTipo = 'fa-martini-glass';
        if (m.tipo === 'vip') iconTipo = 'fa-crown';

        item.innerHTML = `
            <i class="fa-solid ${iconTipo} mb-1 fs-5"></i>
            <strong class="d-block text-truncate w-100">${escapeHtml(m.numero)}</strong>
            <small class="opacity-75" style="font-size: 0.7rem;">Cap: ${m.capacidad} | ${m.estado}</small>
        `;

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

function actualizarContadoresMesas() {
    const total = mesasData.length;
    const disp = mesasData.filter(m => m.estado === 'disponible').length;
    const ocup = mesasData.filter(m => m.estado === 'ocupada').length;
    const res = mesasData.filter(m => m.estado === 'reservada').length;

    document.getElementById('cntTotalMesas').textContent = total;
    document.getElementById('cntMesasDisp').textContent = disp;
    document.getElementById('cntMesasOcup').textContent = ocup;
    document.getElementById('cntMesasRes').textContent = res;
}

function filtrarMesas(estado) {
    const btns = document.querySelectorAll('#btnFiltrosMesas button');
    btns.forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');

    if (estado === 'todas') {
        renderPlanoMesas(mesasData);
    } else {
        const filtradas = mesasData.filter(m => m.estado === estado);
        renderPlanoMesas(filtradas);
    }
}

function abrirModalMesa(m) {
    mesaSeleccionada = m;
    const modalEl = document.getElementById('modalAccionMesa');
    document.getElementById('modalMesaTitulo').textContent = m.numero;
    document.getElementById('modalMesaEstadoBadge').textContent = m.estado.toUpperCase();
    document.getElementById('modalMesaEstadoBadge').className = `badge bg-${m.estado === 'disponible' ? 'success' : (m.estado === 'ocupada' ? 'danger' : 'primary')}`;

    const btnComandar = document.getElementById('btnModalComandar');
    const btnCobrar = document.getElementById('btnModalCobrar');
    const btnReserva = document.getElementById('btnModalToggleReserva');

    btnComandar.href = `pedidos.html?mesa_id=${m.id}&mesa_num=${encodeURIComponent(m.numero)}`;

    if (m.estado === 'ocupada') {
        btnCobrar.classList.remove('d-none');
        btnCobrar.href = `caja.html?mesa_id=${m.id}`;
        btnReserva.classList.add('d-none');
    } else {
        btnCobrar.classList.add('d-none');
        btnReserva.classList.remove('d-none');
        btnReserva.textContent = m.estado === 'reservada' ? 'Liberar Reserva' : 'Marcar como Reservada';
    }

    const modal = new bootstrap.Modal(modalEl);
    modal.show();
}

async function alternarReservaDesdeModal() {
    if (!mesaSeleccionada) return;
    const res = await DB.toggleReservaMesa(mesaSeleccionada.id);
    if (res.success) {
        posToast(`Mesa marcada como ${res.nuevo_estado}`, 'success');
        bootstrap.Modal.getInstance(document.getElementById('modalAccionMesa'))?.hide();
        await cargarMesas(false);
    } else {
        posAlert(res.error || 'Error al cambiar reserva');
    }
}

async function guardarDistribucionPlano() {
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

    const res = await DB.guardarPosicionesMesas(coords);
    if (res.success) {
        posToast('¡Distribución del plano guardada con éxito!', 'success');
    } else {
        posAlert(res.error || 'No se pudo guardar la distribución');
    }
}

// -------------------------------------------------------------
// DRAG AND DROP
// -------------------------------------------------------------
function initDragAndDrop() {
    const contenedor = document.getElementById('floorplanArea');
    if (!contenedor) return;

    contenedor.addEventListener('mousedown', (e) => {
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

        // Limites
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

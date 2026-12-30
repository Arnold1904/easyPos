/**
 * COMANDAS Y PEDIDOS CONTROLLER (pedidos.js)
 * Catálogo moderno de 4 columnas, regla de sabores interactiva, comanda reactiva y CRUD de productos
 */

let catalogoProductos = [];
let categoriasData = [];
let mesasDisponibles = [];
let categoriaActivaId = 0; // 0 = Todos
let busquedaTexto = '';
let pedidosActivosTotales = [];
let filtroPedidosActivosModal = 'todos';
let busquedaPedidosActivosModal = '';

let comanda = {
    tipoPedido: 'mesa',
    mesaId: null,
    pedidoIdAnexo: null, // ID del pedido al que se anexarán los ítems
    clienteNombre: '',
    telefonoCliente: '',
    direccionEntrega: '',
    notas: '',
    items: []
};

let productoParaSabores = null;
let saboresSeleccionadosTemp = [];
let itemIndexEditandoSabores = null;

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'mesero', 'cajero'])) return;

    // Configurar Sidebar y Topbar
    UI.renderSidebar('pedidos');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');
    if (tituloDisplay) tituloDisplay.textContent = 'Pedidos';

    // Inicializar el contenedor de papeles con clip en el Navbar (Topbar)
    const topbarActions = document.getElementById('topbarActionsSlot');
    if (topbarActions) {
        topbarActions.innerHTML = `<div class="navbar-clips-rail" id="navbarPedidosClipsContainer"></div>`;
    }

    // Leer parámetros de URL (si viene desde mesas.html o enlace directo)
    const urlParams = new URLSearchParams(window.location.search);
    const mesaIdParam = urlParams.get('mesa_id');
    const pedidoIdParam = urlParams.get('pedido_id');
    if (mesaIdParam) {
        comanda.mesaId = parseInt(mesaIdParam);
    }

    // Cargar datos
    await cargarDatosIniciales();

    // Si viene con pedido_id o una mesa ocupada con pedido activo, cargarlo en la comanda
    if (pedidoIdParam) {
        seleccionarPedidoParaAnexar(parseInt(pedidoIdParam));
    } else if (comanda.mesaId) {
        const mesaSel = mesasDisponibles.find(m => m.id === comanda.mesaId);
        if (mesaSel && mesaSel.pedido_activo_id) {
            seleccionarPedidoParaAnexar(mesaSel.pedido_activo_id);
        } else {
            cambiarTipoPedido(comanda.tipoPedido);
        }
    } else {
        cambiarTipoPedido(comanda.tipoPedido);
    }

    initImageDropzone();

    // Sincronización en tiempo real de pedidos activos
    subscribeRealtime('pedidos_view_sync', 'pedidos', () => {
        actualizarPedidosActivos();
    });
});

// -----------------------------------------------------------------
// CARGA DE DATOS INICIALES
// -----------------------------------------------------------------
async function cargarDatosIniciales(nuevaCategoriaId = null) {
    try {
        categoriasData = await DB.obtenerCategorias();
        catalogoProductos = await DB.obtenerProductos();
        mesasDisponibles = await DB.obtenerMesasConPedidosActivos();

        // Validar si la categoría seleccionada sigue existiendo
        if (categoriaActivaId !== 0 && !categoriasData.some(c => c.id === categoriaActivaId)) {
            categoriaActivaId = 0;
        }

        renderCategorias(categoriasData);
        aplicarFiltrosYRenderizar();
        poblarSelectMesas();
        await actualizarPedidosActivos();
        renderComanda();

        // Si el formulario de producto está en pantalla, actualizar el select de categorías
        const selectProdCat = document.getElementById('prod_categoria_id');
        if (selectProdCat) {
            const idSeleccion = nuevaCategoriaId || parseInt(selectProdCat.value) || null;
            poblarSelectCategoriasForm('prod_categoria_id', idSeleccion);
        }
    } catch (e) {
        console.error('Error al cargar datos iniciales:', e);
    }
}

// Exponer recarga globalmente para el gestor de categorías
window.cargarCategoriasYCatalogo = cargarDatosIniciales;

// Escuchar evento personalizado de categorías actualizadas
window.addEventListener('categoriaActualizada', async (e) => {
    const nuevaId = e.detail?.categoria?.id || null;
    await cargarDatosIniciales(nuevaId);
});

function poblarSelectMesas() {
    const select = document.getElementById('comandaMesaSelect');
    if (!select) return;

    let html = '<option value="">-- Seleccionar Mesa --</option>';
    mesasDisponibles.forEach(m => {
        const isSel = (comanda.mesaId === m.id) ? 'selected' : '';
        const extraInfo = m.estado === 'ocupada' 
            ? ` (Ocupada • Cuenta #${m.pedido_activo_id || 'activa'})` 
            : (m.estado === 'reservada' ? ' (Reservada)' : ' (Disponible)');
        html += `<option value="${m.id}" ${isSel}>${escapeHtml(m.numero)}${extraInfo}</option>`;
    });
    select.innerHTML = html;

    actualizarAlertaMesaOcupada();

    select.onchange = (e) => {
        comanda.mesaId = e.target.value ? parseInt(e.target.value) : null;
        if (comanda.mesaId) {
            const mesa = mesasDisponibles.find(m => m.id === comanda.mesaId);
            if (mesa && mesa.estado === 'ocupada' && mesa.pedido_activo_id && comanda.pedidoIdAnexo !== mesa.pedido_activo_id) {
                seleccionarPedidoParaAnexar(mesa.pedido_activo_id, true);
                return;
            }
        }
        actualizarAlertaMesaOcupada();
    };
}

function actualizarAlertaMesaOcupada() {
    const banner = document.getElementById('bannerMesaOcupada');
    const txt = document.getElementById('txtBannerMesaOcupada');
    if (!banner) return;

    // Si ya está cargado en modo edición/anexo, el bannerPedidoAnexo ya muestra el estado
    if (comanda.pedidoIdAnexo) {
        banner.classList.add('d-none');
        return;
    }

    if (comanda.tipoPedido === 'mesa' && comanda.mesaId) {
        const mesa = mesasDisponibles.find(m => m.id === comanda.mesaId);
        if (mesa && mesa.estado === 'ocupada' && mesa.pedido_activo_id) {
            banner.classList.remove('d-none');
            if (txt) {
                txt.innerHTML = `Mesa con Cuenta Activa <b>#${mesa.pedido_activo_id}</b> (lleva ${mesa.pedido_activo_minutos || 0} min). Los nuevos platos se <b>anexarán automáticamente</b> a su cuenta acumulada actual (${MONEDA} ${numberFormat(mesa.pedido_activo_total || 0)}).`;
            }
            return;
        }
    }
    banner.classList.add('d-none');
}

function cambiarTipoPedido(tipo) {
    comanda.tipoPedido = tipo;

    const btnMesa = document.getElementById('btnTipoMesa');
    const btnLlevar = document.getElementById('btnTipoLlevar');
    const btnDom = document.getElementById('btnTipoDom');

    btnMesa?.classList.toggle('active', tipo === 'mesa');
    btnLlevar?.classList.toggle('active', tipo === 'llevar');
    btnDom?.classList.toggle('active', tipo === 'domicilio');

    const secMesa = document.getElementById('secCamposMesa');
    const secLlevar = document.getElementById('secCamposExtraLlevar');
    const secDom = document.getElementById('secCamposExtraDom');

    if (secMesa) secMesa.style.display = (tipo === 'mesa') ? 'block' : 'none';
    if (secLlevar) secLlevar.style.display = (tipo === 'llevar') ? 'block' : 'none';
    if (secDom) secDom.style.display = (tipo === 'domicilio') ? 'block' : 'none';
    mostrarEntregaAglo();

    actualizarAlertaMesaOcupada();
}

function mostrarEntregaAglo() {
    if (!AgloVerona.activo) return;
    const mostrar = comanda.tipoPedido === 'domicilio' && !comanda.pedidoIdAnexo;
    document.getElementById('agloEntrega').hidden = !mostrar;
    document.getElementById('agloSeguimiento').hidden = false;
    document.getElementById('inputClienteRef').placeholder = mostrar ? 'Nombre de quien recibe *' : 'Nombre de cliente (Opcional)';
    if (!mostrar) document.getElementById('agloMedio').value = '';
}

// -----------------------------------------------------------------
// GESTIÓN DE PEDIDOS ACTIVOS Y PAPELES CON CLIP EN EL NAVBAR
// -----------------------------------------------------------------
async function actualizarPedidosActivos() {
    try {
        const stamp = revisionAcceso;
        const activos = await DB.obtenerPedidosActivos();
        if (stamp !== revisionAcceso) return;
        pedidosActivosTotales = activos.filter(AgloVerona.ventaVisible);

        // Actualizar badges en topbar y modal
        const badgeTop = document.getElementById('badgeTotalPedidosActivosTop');
        if (badgeTop) badgeTop.textContent = pedidosActivosTotales.length;

        const bTodos = document.getElementById('badgeFiltroPedTodos');
        const bDom = document.getElementById('badgeFiltroPedDom');
        const bLlevar = document.getElementById('badgeFiltroPedLlevar');
        const bMesas = document.getElementById('badgeFiltroPedMesas');
        const cantModal = document.getElementById('lblCantModalPedidosActivos');

        const cantDom = pedidosActivosTotales.filter(p => p.tipo_pedido === 'domicilio').length;
        const cantLlevar = pedidosActivosTotales.filter(p => p.tipo_pedido === 'llevar').length;
        const cantMesas = pedidosActivosTotales.filter(p => p.tipo_pedido === 'mesa').length;

        if (bTodos) bTodos.textContent = pedidosActivosTotales.length;
        if (bDom) bDom.textContent = cantDom;
        if (bLlevar) bLlevar.textContent = cantLlevar;
        if (bMesas) bMesas.textContent = cantMesas;
        if (cantModal) cantModal.textContent = `${pedidosActivosTotales.length} pedidos en curso`;

        poblarSelectsPedidosActivos();
        renderPedidosClipNavbar();

        // Si el modal está visible, re-renderizar su contenido
        const modalEl = document.getElementById('modalPedidosActivos');
        if (modalEl && modalEl.classList.contains('show')) {
            renderModalPedidosActivos();
        }

        // Si tenemos un pedido activo seleccionado en la comanda, refrescar su banner
        if (comanda.pedidoIdAnexo) {
            const pedAct = pedidosActivosTotales.find(p => p.id === comanda.pedidoIdAnexo);
            if (pedAct) {
                actualizarBannerAnexo(pedAct);
            } else {
                desvincularAnexoPedido();
            }
        }
    } catch (e) {
        console.warn('Error al actualizar pedidos activos:', e);
    }
}

function renderPedidosClipNavbar() {
    let rail = document.getElementById('navbarPedidosClipsContainer');
    if (!rail) {
        const slot = document.getElementById('topbarActionsSlot');
        if (!slot) return;
        slot.innerHTML = `<div class="navbar-clips-rail" id="navbarPedidosClipsContainer"></div>`;
        rail = document.getElementById('navbarPedidosClipsContainer');
    }
    if (!rail) return;

    const esNuevaActiva = !comanda.pedidoIdAnexo;
    let html = `
        <button type="button" class="order-paper-new-btn ${esNuevaActiva ? 'active' : ''}" onclick="iniciarNuevaComandaDesdeClip()" title="Crear un nuevo pedido limpio">
            <i class="fa-solid fa-plus"></i>
            <span>Nueva</span>
        </button>
    `;

    if (pedidosActivosTotales.length === 0) {
        html += `
            <span class="text-secondary small ms-1 d-none d-md-inline-flex align-items-center gap-1" style="font-size: 0.76rem; white-space: nowrap;">
                <i class="fa-solid fa-paperclip opacity-50"></i>
                <span>Sin pedidos activos</span>
            </span>
        `;
        rail.innerHTML = html;
        return;
    }

    pedidosActivosTotales.forEach(p => {
        const isActive = (comanda.pedidoIdAnexo === p.id);
        const tipo = p.tipo_pedido || 'mesa';

        let iconoTipo = 'fa-chair text-primary';
        let tituloDestino = '';

        if (tipo === 'mesa') {
            const num = String(p.mesas?.numero || p.mesa_numero || '--').trim();
            tituloDestino = num.toLowerCase().startsWith('mesa') ? num : `Mesa ${num}`;
            iconoTipo = 'fa-chair text-primary';
        } else if (tipo === 'llevar') {
            tituloDestino = 'Llevar';
            iconoTipo = 'fa-bag-shopping text-warning';
        } else {
            tituloDestino = 'Domicilio';
            iconoTipo = 'fa-motorcycle text-info';
        }

        const detalles = p.pedido_detalles || [];
        const cantPlatos = detalles.reduce((acc, d) => acc + parseInt(d.cantidad || 1), 0);

        const rawCli = (p.cliente_nombre || '').trim();
        const esGenerico = !rawCli || rawCli.toLowerCase() === 'general' || /^mesa\s*\d+/i.test(rawCli);
        const metaTexto = !esGenerico ? rawCli : `${cantPlatos} ${cantPlatos === 1 ? 'plato' : 'platos'}`;

        html += `
            <div class="order-paper-clip clip-tipo-${escapeHtml(tipo)} ${isActive ? 'active' : ''}"
                 onclick="seleccionarPedidoParaAnexar(${p.id})"
                 title="Pedido #${p.id} (${escapeHtml(tituloDestino)}) • Clic para editar o anexar platos en la comanda">
                <div class="order-paper-clip-pin">
                    <i class="fa-solid fa-paperclip"></i>
                </div>
                <div class="order-paper-top-row">
                    <span class="order-paper-title">
                        <i class="fa-solid ${iconoTipo} me-1"></i>${escapeHtml(tituloDestino)}
                    </span>
                    <span class="order-paper-id">#${p.id}</span>
                </div>
                <div class="order-paper-bottom-row">
                    <span class="order-paper-meta">${escapeHtml(metaTexto)}</span>
                    <span class="order-paper-total">${MONEDA} ${numberFormat(p.total)}</span>
                </div>
            </div>
        `;
    });

    rail.innerHTML = html;
}

function iniciarNuevaComandaDesdeClip() {
    if (!comanda.pedidoIdAnexo && comanda.items.length === 0) {
        posToast('Ya estás en una comanda nueva', 'info');
        return;
    }
    desvincularAnexoPedido(true);
    posToast('Lista para registrar un nuevo pedido', 'info');
}

function poblarSelectsPedidosActivos() {
    // 1. Selector de Domicilios Activos
    const selDom = document.getElementById('selectDomActivo');
    const wrapDom = document.getElementById('secSelectDomActivoWrapper');
    if (selDom && wrapDom) {
        const doms = pedidosActivosTotales.filter(p => p.tipo_pedido === 'domicilio');
        if (doms.length > 0) {
            wrapDom.style.display = 'block';
            let html = '<option value="">-- (+ Crear Nuevo Domicilio) --</option>';
            doms.forEach(p => {
                const isSel = (comanda.pedidoIdAnexo === p.id) ? 'selected' : '';
                const cli = p.cliente_nombre ? `${p.cliente_nombre}` : 'Sin nombre';
                const dir = p.direccion_entrega ? ` (${p.direccion_entrega})` : '';
                html += `<option value="${p.id}" ${isSel}>#${p.id} - ${escapeHtml(cli)}${escapeHtml(dir)} • ${MONEDA} ${numberFormat(p.total)}</option>`;
            });
            selDom.innerHTML = html;
        } else {
            wrapDom.style.display = 'none';
            selDom.innerHTML = '<option value="">-- (+ Crear Nuevo Domicilio) --</option>';
        }
    }

    // 2. Selector de Para Llevar Activos
    const selLlevar = document.getElementById('selectLlevarActivo');
    const wrapLlevar = document.getElementById('secSelectLlevarActivoWrapper');
    if (selLlevar && wrapLlevar) {
        const llevs = pedidosActivosTotales.filter(p => p.tipo_pedido === 'llevar');
        if (llevs.length > 0) {
            wrapLlevar.style.display = 'block';
            let html = '<option value="">-- (+ Crear Nuevo Para Llevar) --</option>';
            llevs.forEach(p => {
                const isSel = (comanda.pedidoIdAnexo === p.id) ? 'selected' : '';
                const cli = p.cliente_nombre ? `${p.cliente_nombre}` : 'Sin nombre';
                html += `<option value="${p.id}" ${isSel}>#${p.id} - ${escapeHtml(cli)} • ${MONEDA} ${numberFormat(p.total)}</option>`;
            });
            selLlevar.innerHTML = html;
        } else {
            wrapLlevar.style.display = 'none';
            selLlevar.innerHTML = '<option value="">-- (+ Crear Nuevo Para Llevar) --</option>';
        }
    }
}

function manejarCambioDomActivo(val) {
    if (val) {
        seleccionarPedidoParaAnexar(parseInt(val));
    } else {
        desvincularAnexoPedido();
    }
}

function manejarCambioLlevarActivo(val) {
    if (val) {
        seleccionarPedidoParaAnexar(parseInt(val));
    } else {
        desvincularAnexoPedido();
    }
}

function abrirModalPedidosActivos() {
    actualizarPedidosActivos();
    renderModalPedidosActivos();
    const modalEl = document.getElementById('modalPedidosActivos');
    if (modalEl) {
        const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modal.show();
    }
}

function filtrarModalPedidosActivos(tipo, btnEl) {
    filtroPedidosActivosModal = tipo;
    document.querySelectorAll('.filtro-ped-activo').forEach(b => {
        b.classList.remove('btn-dark', 'active');
        b.classList.add('btn-outline-secondary');
    });
    if (btnEl) {
        btnEl.classList.remove('btn-outline-secondary');
        btnEl.classList.add('btn-dark', 'active');
    }
    renderModalPedidosActivos();
}

function buscarModalPedidosActivos() {
    const input = document.getElementById('inputBuscarPedActivo');
    busquedaPedidosActivosModal = (input?.value || '').toLowerCase().trim();
    renderModalPedidosActivos();
}

function renderModalPedidosActivos() {
    const container = document.getElementById('listaPedidosActivosContainer');
    if (!container) return;

    let lista = pedidosActivosTotales.filter(p => {
        if (filtroPedidosActivosModal !== 'todos' && p.tipo_pedido !== filtroPedidosActivosModal) return false;
        if (busquedaPedidosActivosModal) {
            const numMesa = (p.mesas?.numero || p.mesa_numero || '').toString().toLowerCase();
            const cli = (p.cliente_nombre || '').toLowerCase();
            const tel = (p.telefono_cliente || '').toLowerCase();
            const dir = (p.direccion_entrega || '').toLowerCase();
            const id = (p.id || '').toString();
            return numMesa.includes(busquedaPedidosActivosModal) ||
                   (AgloVerona.integrado(p) && String(p.aglo_codigo || '').toLowerCase().includes(busquedaPedidosActivosModal)) ||
                   cli.includes(busquedaPedidosActivosModal) ||
                   tel.includes(busquedaPedidosActivosModal) ||
                   dir.includes(busquedaPedidosActivosModal) ||
                   id.includes(busquedaPedidosActivosModal);
        }
        return true;
    });

    if (lista.length === 0) {
        container.innerHTML = `
            <div class="col-12 text-center py-5">
                <i class="fa-solid fa-clipboard-check fs-1 text-muted opacity-50 mb-2 d-block"></i>
                <h6 class="text-secondary fw-semibold">No se encontraron pedidos activos</h6>
                <small class="text-muted">No hay órdenes en curso para el filtro seleccionado.</small>
            </div>
        `;
        return;
    }

    let html = '';
    lista.forEach(p => {
        let badgeDestino = '';
        if (p.tipo_pedido === 'mesa') {
            const num = p.mesas?.numero || p.mesa_numero || '--';
            badgeDestino = `<span class="badge bg-primary px-2.5 py-1">MESA ${escapeHtml(num)}</span>`;
        } else if (p.tipo_pedido === 'llevar') {
            badgeDestino = `<span class="badge bg-warning text-dark px-2.5 py-1">PARA LLEVAR</span>`;
        } else {
            badgeDestino = `<span class="badge bg-info text-white px-2.5 py-1">DOMICILIO</span>`;
        }

        // Calcular minutos transcurridos
        let tiempoStr = '';
        if (p.creado_en) {
            const mins = Math.max(0, Math.floor((new Date() - new Date(p.creado_en)) / 60000));
            tiempoStr = `⏱️ Hace ${mins} min`;
        }

        const mesero = p.usuarios?.nombre || p.atendido_por || 'Mesero';
        const cliente = p.cliente_nombre ? `<b>Cliente:</b> ${escapeHtml(p.cliente_nombre)}` : '';
        const tel = p.telefono_cliente ? ` | <b>Tel:</b> ${escapeHtml(p.telefono_cliente)}` : '';
        const dir = p.direccion_entrega ? `<div class="small text-secondary mt-0.5"><i class="fa-solid fa-location-dot me-1 text-danger"></i>${escapeHtml(p.direccion_entrega)}</div>` : '';

        // Detalles de platos
        const detalles = p.pedido_detalles || [];
        let itemsHtml = '';
        detalles.forEach(d => {
            const prodNom = d.productos?.nombre || d.nombre || 'Producto';
            const sub = d.subtotal || (d.cantidad * (d.precio_unitario || d.productos?.precio || 0));
            let extras = '';
            if (d.sabores) extras += ` <small class="text-muted">(${escapeHtml(Array.isArray(d.sabores) ? d.sabores.join(', ') : d.sabores)})</small>`;
            itemsHtml += `
                <div class="d-flex justify-content-between align-items-center py-1 border-bottom" style="font-size: 0.8rem;">
                    <span><b>[${d.cantidad}]</b> ${escapeHtml(prodNom)}${extras}</span>
                    <span class="fw-semibold text-dark">$ ${numberFormat(sub)}</span>
                </div>
            `;
        });

        html += `
            <div class="col-12 col-md-6">
                <div class="card h-100 border rounded-4 shadow-sm p-3 bg-white">
                    <div class="d-flex justify-content-between align-items-start mb-2">
                        <div class="d-flex align-items-center gap-2">
                            ${badgeDestino}
                            <span class="fw-bold text-dark">#${p.id}</span>
                        </div>
                        <span class="badge bg-light text-secondary border fw-normal" style="font-size: 0.72rem;">${tiempoStr}</span>
                    </div>

                    <div class="small mb-2 text-dark">
                        ${cliente ? `<div>${cliente}${tel}</div>` : ''}
                        ${dir}
                        <div class="text-secondary" style="font-size: 0.75rem;">Atendido por: ${escapeHtml(mesero)}</div>
                    </div>

                    ${AgloVerona.estadoHtml(p, true)}
                    <!-- Acordeón de ítems -->
                    <div class="mb-2.5">
                        <button class="btn btn-sm btn-light w-100 text-start py-1 px-2 border rounded-2 d-flex justify-content-between align-items-center" type="button" data-bs-toggle="collapse" data-bs-target="#collapsePedModal_${p.id}" style="font-size: 0.75rem;">
                            <span class="text-secondary fw-semibold"><i class="fa-solid fa-utensils me-1"></i>Ver platos consumidos (${detalles.length})</span>
                            <i class="fa-solid fa-chevron-down text-secondary"></i>
                        </button>
                        <div class="collapse mt-1.5" id="collapsePedModal_${p.id}">
                            <div class="border rounded-2 p-2 bg-light bg-opacity-50 overflow-auto" style="max-height: 120px;">
                                ${itemsHtml || '<div class="text-muted small">Sin platos registrados</div>'}
                            </div>
                        </div>
                    </div>

                    <!-- Total y Botones de Acción Separados (Comanda vs Precuenta vs Editar vs Eliminar) -->
                    <div class="pt-2 border-top mt-auto">
                        <div class="d-flex justify-content-between align-items-center mb-2">
                            <div>
                                <span class="text-secondary small d-block" style="font-size: 0.7rem;">Total acumulado:</span>
                                <strong class="fs-6 fw-bold text-success">${MONEDA} ${numberFormat(p.total)}</strong>
                            </div>
                            <button type="button" class="btn btn-sm text-white py-1 px-2.5 fw-bold d-flex align-items-center gap-1 shadow-xs" style="background-color: #10b981; border: none; border-radius: 6px;" onclick="seleccionarPedidoParaAnexar(${p.id})" ${AgloVerona.bloqueaEditar(p) ? 'disabled title="Coordina los cambios con la central"' : ''}>
                                <i class="fa-solid fa-paperclip"></i>
                                <span>Editar / Anexar</span>
                            </button>
                        </div>
                        <div class="d-flex flex-wrap gap-1.5 justify-content-between">
                            <div class="d-flex gap-1.5">
                                <button type="button" class="btn btn-sm btn-warning text-dark py-1 px-2 fw-semibold d-flex align-items-center gap-1 shadow-xs" onclick="reimprimirComandaModal(${p.id})" title="Reimprimir Comanda de Cocina" ${AgloVerona.bloqueaComanda(p) ? 'disabled' : ''}>
                                    <i class="fa-solid fa-fire-burner"></i>
                                    <span>Comanda</span>
                                </button>
                                <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2 fw-semibold d-flex align-items-center gap-1 shadow-xs" onclick="imprimirPrecuentaModal(${p.id})" title="Imprimir Precuenta con precios para el cliente">
                                    <i class="fa-solid fa-receipt"></i>
                                    <span>Precuenta</span>
                                </button>
                            </div>
                            <button type="button" class="btn btn-sm btn-outline-danger py-1 px-2 fw-semibold d-flex align-items-center gap-1 shadow-xs" onclick="cancelarPedidoDesdeModal(${p.id})" ${AgloVerona.bloqueaAnular(p) ? 'disabled title="Coordina la cancelación con la central"' : 'title="Eliminar cuenta (no saldrá en cuadre de caja)"'}>
                                <i class="fa-solid fa-trash-can"></i>
                                <span>Eliminar</span>
                            </button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
}

function imprimirPrecuentaModal(pedidoId) {
    UI.imprimirPrecuentaPedido(pedidoId);
}

function reimprimirComandaModal(pedidoId) {
    const p = pedidosActivosTotales.find(row => String(row.id) === String(pedidoId));
    if (!p || AgloVerona.bloqueaComanda(p)) return posAlert('Revisa el estado del pedido antes de reimprimir.');
    UI.reimprimirComandaInteractiva(pedidoId);
}

async function cancelarPedidoDesdeModal(pedidoId) {
    const p = pedidosActivosTotales.find(x => x.id === pedidoId);
    if (!p) return;
    if (AgloVerona.bloqueaAnular(p)) return posAlert(AgloVerona.conflicto);

    await UI.confirmarYCancelarPedido(p, async () => {
        if (comanda.pedidoIdAnexo === pedidoId) {
            desvincularAnexoPedido(true);
        }
        catalogoProductos = await DB.obtenerProductos();
        mesasDisponibles = await DB.obtenerMesasConPedidosActivos();
        poblarSelectMesas();
        await actualizarPedidosActivos();
        aplicarFiltrosYRenderizar();
    });
}

function seleccionarPedidoParaAnexar(pedidoId, conservarItemsNuevos = false) {
    const p = pedidosActivosTotales.find(x => x.id === pedidoId);
    if (!p) return;
    if (AgloVerona.bloqueaEditar(p)) {
        poblarSelectsPedidosActivos();
        return Swal.fire({title:'Pedido #' + Number(p.id), html:AgloVerona.estadoHtml(p) + AgloVerona.conflicto});
    }

    // Cerrar modal si estaba abierto
    const modalEl = document.getElementById('modalPedidosActivos');
    if (modalEl) {
        const inst = bootstrap.Modal.getInstance(modalEl);
        if (inst) inst.hide();
    }

    const itemsNuevosPrevios = conservarItemsNuevos
        ? comanda.items.filter(i => !i.esExistente)
        : [];

    comanda.pedidoIdAnexo = p.id;
    comanda.tipoPedido = p.tipo_pedido;

    cambiarTipoPedido(p.tipo_pedido);

    // Llenar campos según tipo
    const inputRef = document.getElementById('inputClienteRef');
    const cliVal = (p.cliente_nombre && p.cliente_nombre.toLowerCase() !== 'general') ? p.cliente_nombre : '';
    if (inputRef) inputRef.value = cliVal;

    const inputNotas = document.getElementById('inputNotasGenerales');
    if (inputNotas) inputNotas.value = p.notas || '';

    if (p.tipo_pedido === 'mesa') {
        const selMesa = document.getElementById('comandaMesaSelect');
        if (selMesa && p.mesa_id) {
            selMesa.value = p.mesa_id;
            comanda.mesaId = p.mesa_id;
        }
    } else if (p.tipo_pedido === 'llevar') {
        const selLlev = document.getElementById('selectLlevarActivo');
        if (selLlev) selLlev.value = p.id;
        const inputTel = document.getElementById('inputTelLlevar');
        if (inputTel) inputTel.value = p.telefono_cliente || '';
    } else if (p.tipo_pedido === 'domicilio') {
        const selDom = document.getElementById('selectDomActivo');
        if (selDom) selDom.value = p.id;
        const inputTel = document.getElementById('inputTelDom');
        const inputDir = document.getElementById('inputDirDomicilio');
        if (inputTel) inputTel.value = p.telefono_cliente || '';
        if (inputDir) inputDir.value = p.direccion_entrega || '';
    }

    // Cargar platos existentes del pedido dentro de la comanda para permitir editarlos o anexarles nuevos
    const itemsDelPedido = (p.pedido_detalles || []).map(d => {
        const prodId = d.producto_id || d.productos?.id;
        const prodCat = catalogoProductos.find(cp => cp.id === prodId);
        const saboresStr = Array.isArray(d.sabores) ? d.sabores.join(', ') : (d.sabores || '');
        const cant = parseInt(d.cantidad || 1);
        return {
            detalleId: d.id,
            productoId: prodId,
            nombre: d.productos?.nombre || prodCat?.nombre || d.nombre || 'Producto',
            precio: parseFloat(d.precio_unitario || d.productos?.precio || prodCat?.precio || 0),
            cantidad: cant,
            cantidadOriginal: cant,
            sabores: saboresStr,
            saboresOriginal: saboresStr,
            notas: d.notas || '',
            notasOriginal: d.notas || '',
            esExistente: true
        };
    });

    comanda.items = [...itemsDelPedido, ...itemsNuevosPrevios];

    actualizarBannerAnexo(p);
    renderPedidosClipNavbar();
    renderComanda();

    posToast(`Pedido #${p.id} cargado en la comanda (Edita o anexa platos)`, 'info');

    // Desplazar a la comanda en móvil si aplica
    const cardComanda = document.getElementById('cardComanda');
    if (cardComanda && window.innerWidth < 992) {
        cardComanda.scrollIntoView({ behavior: 'smooth' });
    }
}

function actualizarBannerAnexo(p) {
    const banner = document.getElementById('bannerPedidoAnexo');
    const titulo = document.getElementById('txtBannerAnexoTitulo');
    const detalle = document.getElementById('txtBannerAnexoDetalle');
    if (!banner || !titulo || !detalle) return;

    let dest = 'Mesa ' + (p.mesas?.numero || p.mesa_numero || '');
    if (p.tipo_pedido === 'llevar') dest = 'Para Llevar';
    if (p.tipo_pedido === 'domicilio') dest = 'Domicilio';

    titulo.textContent = `Editando / Anexando: ${dest} (#${p.id})`;
    const rawCli = (p.cliente_nombre && p.cliente_nombre.toLowerCase() !== 'general') ? p.cliente_nombre : '';
    const cliStr = rawCli ? `Cliente: <b>${escapeHtml(rawCli)}</b> • ` : '';
    detalle.innerHTML = `${cliStr}Edita cantidades/notas de los platos actuales o agrega nuevos del catálogo.` + AgloVerona.estadoHtml(p,true);
    const cancelar = document.getElementById('btnCancelarPedidoAnexo');
    if (cancelar) cancelar.disabled = !!AgloVerona.bloqueaAnular(p);
    banner.classList.remove('d-none');

    const bannerMesa = document.getElementById('bannerMesaOcupada');
    if (bannerMesa) bannerMesa.classList.add('d-none');
}

function desvincularAnexoPedido(limpiarTodo = true) {
    comanda.pedidoIdAnexo = null;
    mostrarEntregaAglo();
    if (AgloVerona.activo) document.getElementById('agloMedio').value = '';
    const banner = document.getElementById('bannerPedidoAnexo');
    if (banner) banner.classList.add('d-none');

    const selDom = document.getElementById('selectDomActivo');
    if (selDom) selDom.value = '';
    const selLlev = document.getElementById('selectLlevarActivo');
    if (selLlev) selLlev.value = '';

    if (limpiarTodo) {
        comanda.items = [];
        const inputRef = document.getElementById('inputClienteRef');
        if (inputRef) inputRef.value = '';
        const inputTelLlev = document.getElementById('inputTelLlevar');
        if (inputTelLlev) inputTelLlev.value = '';
        const inputTelDom = document.getElementById('inputTelDom');
        if (inputTelDom) inputTelDom.value = '';
        const inputDirDom = document.getElementById('inputDirDomicilio');
        if (inputDirDom) inputDirDom.value = '';
        const inputNotas = document.getElementById('inputNotasGenerales');
        if (inputNotas) inputNotas.value = '';
        const selMesa = document.getElementById('comandaMesaSelect');
        if (selMesa) {
            selMesa.value = '';
            comanda.mesaId = null;
        }
    } else {
        comanda.items = comanda.items.filter(i => !i.esExistente);
    }

    const btnConfirm = document.getElementById('btnEnviarComanda');
    if (btnConfirm) {
        btnConfirm.innerHTML = '<i class="fa-solid fa-bell-concierge"></i> Confirmar Pedido / Enviar a Cocina';
    }

    actualizarAlertaMesaOcupada();
    renderPedidosClipNavbar();
    renderComanda();
}

function resolverPedidoIdAnexoActual() {
    if (comanda.pedidoIdAnexo) {
        return comanda.pedidoIdAnexo;
    }
    if (comanda.tipoPedido === 'mesa' && comanda.mesaId) {
        const mesa = mesasDisponibles.find(m => m.id === comanda.mesaId);
        if (mesa && mesa.pedido_activo_id) {
            return mesa.pedido_activo_id;
        }
    }
    return null;
}

function imprimirPrecuentaDeAnexoActual() {
    const targetPedidoId = resolverPedidoIdAnexoActual();
    if (!targetPedidoId) return;
    UI.imprimirPrecuentaPedido(targetPedidoId);
}

function reimprimirComandaDeAnexoActual() {
    const targetPedidoId = resolverPedidoIdAnexoActual();
    if (!targetPedidoId) return;
    UI.reimprimirComandaInteractiva(targetPedidoId);
}

async function cancelarPedidoDeAnexoActual() {
    const targetPedidoId = resolverPedidoIdAnexoActual();
    if (!targetPedidoId) return;

    const p = pedidosActivosTotales.find(x => x.id === targetPedidoId)
        || await DB.obtenerPedidoPorId(targetPedidoId);
    if (!p) return;

    await UI.confirmarYCancelarPedido(p, async () => {
        desvincularAnexoPedido(true);
        catalogoProductos = await DB.obtenerProductos();
        mesasDisponibles = await DB.obtenerMesasConPedidosActivos();
        poblarSelectMesas();
        await actualizarPedidosActivos();
        aplicarFiltrosYRenderizar();
    });
}

// -----------------------------------------------------------------
// FILTROS Y CATEGORÍAS (PILLS)
// -----------------------------------------------------------------
function renderCategorias(cats) {
    const cont = document.getElementById('categoriasContainer');
    if (!cont) return;

    let html = `
        <button type="button" class="category-pill ${categoriaActivaId === 0 ? 'active' : ''}" id="btnCatPill_0" onclick="seleccionarCategoriaPill(0)">
            Todos
        </button>
    `;
    cats.forEach(c => {
        const isSel = (categoriaActivaId === c.id) ? 'active' : '';
        html += `
            <button type="button" class="category-pill ${isSel}" id="btnCatPill_${c.id}" onclick="seleccionarCategoriaPill(${c.id})">
                <i class="fa-solid ${c.icono || 'fa-utensils'} me-1"></i>${escapeHtml(c.nombre)}
            </button>
        `;
    });
    cont.innerHTML = html;
}

function seleccionarCategoriaPill(catId) {
    categoriaActivaId = catId;
    document.querySelectorAll('#categoriasContainer .category-pill').forEach(btn => {
        btn.classList.remove('active');
    });
    const currentBtn = document.getElementById(`btnCatPill_${catId}`);
    if (currentBtn) currentBtn.classList.add('active');

    aplicarFiltrosYRenderizar();
}

function buscarProductos() {
    const input = document.getElementById('inputBuscarProd');
    const btnClear = document.getElementById('btnClearSearch');
    busquedaTexto = (input?.value || '').toLowerCase().trim();

    if (btnClear) {
        btnClear.style.display = busquedaTexto.length > 0 ? 'block' : 'none';
    }

    aplicarFiltrosYRenderizar();
}

function limpiarBusqueda() {
    const input = document.getElementById('inputBuscarProd');
    const btnClear = document.getElementById('btnClearSearch');
    if (input) input.value = '';
    if (btnClear) btnClear.style.display = 'none';
    busquedaTexto = '';
    aplicarFiltrosYRenderizar();
}

function aplicarFiltrosYRenderizar() {
    let prods = [...catalogoProductos];

    // Filtro por categoría
    if (categoriaActivaId !== 0) {
        prods = prods.filter(p => p.categoria_id === categoriaActivaId);
    }

    // Filtro por búsqueda
    if (busquedaTexto) {
        prods = prods.filter(p =>
            p.nombre.toLowerCase().includes(busquedaTexto) ||
            (p.descripcion && p.descripcion.toLowerCase().includes(busquedaTexto)) ||
            (p.categoria_nombre && p.categoria_nombre.toLowerCase().includes(busquedaTexto))
        );
    }

    renderProductos(prods);
}

// -----------------------------------------------------------------
// RENDERIZADO DEL CATÁLOGO DE PRODUCTOS (GRILLA 4 COLUMNAS)
// -----------------------------------------------------------------
function manejarErrorImagenProducto(img) {
    if (!img) return;
    img.style.display = 'none';
    const parent = img.parentElement;
    if (parent) {
        const fbIcon = parent.querySelector('.img-fallback-icon');
        if (fbIcon) fbIcon.classList.remove('d-none');
        const fbTable = parent.querySelector('.table-img-fallback');
        if (fbTable) {
            fbTable.classList.remove('d-none');
            fbTable.classList.add('d-flex');
        }
    }
}

function renderProductos(productos) {
    const grid = document.getElementById('gridProductos');
    const badgeDisp = document.getElementById('badgeTotalDisponibles');
    if (!grid) return;

    // Actualizar badge de productos disponibles
    const totalDisponibles = productos.filter(p => p.estado !== 'agotado' && (!p.es_inventariable || p.stock_actual > 0)).length;
    if (badgeDisp) {
        badgeDisp.innerHTML = `<i class="fa-solid fa-box-open me-1 text-primary"></i> ${totalDisponibles} productos disponibles`;
    }

    if (productos.length === 0) {
        grid.innerHTML = `
            <div class="col-12 text-center py-5 text-muted">
                <i class="fa-solid fa-magnifying-glass fs-2 mb-2 d-block opacity-25"></i>
                <p class="mb-0 fw-semibold">No se encontraron productos en esta categoría o búsqueda.</p>
            </div>
        `;
        return;
    }

    let html = '';
    productos.forEach(p => {
        const esInv = !!p.es_inventariable;
        const stockActual = parseInt(p.stock_actual || 0);
        const stockMinimo = parseInt(p.stock_minimo || 5);
        const sinStock = (esInv && stockActual <= 0);
        const isAgotado = (p.estado === 'agotado' || sinStock);
        const tieneSabores = (p.tiene_sabores && Array.isArray(p.sabores) && p.sabores.length > 0);

        // Tags de sabores y stock
        let extraTag = '';
        if (tieneSabores) {
            const regTxt = (p.tipo_sabores === '1') ? '1 sabor' : ((p.tipo_sabores === '2') ? '2 sabores' : 'Multisabor');
            extraTag = `<span class="badge bg-warning-subtle text-warning-emphasis border" style="font-size: 0.65rem;"><i class="fa-solid fa-pizza-slice me-1"></i>${regTxt}</span>`;
        } else if (esInv) {
            if (sinStock) {
                extraTag = `<span class="badge bg-danger-subtle text-danger border" style="font-size: 0.65rem;">Sin Stock</span>`;
            } else if (stockActual <= stockMinimo) {
                extraTag = `<span class="badge bg-warning-subtle text-warning-emphasis border" style="font-size: 0.65rem;"><i class="fa-solid fa-triangle-exclamation me-1"></i>Stock: ${stockActual}</span>`;
            } else {
                extraTag = `<span class="badge bg-light text-secondary border" style="font-size: 0.65rem;"><i class="fa-solid fa-boxes-stacked me-1"></i>Stock: ${stockActual}</span>`;
            }
        }

        const clickAction = isAgotado 
            ? `posToast('Este producto se encuentra agotado', 'warning')` 
            : (tieneSabores ? `abrirModalSabores(${p.id})` : `agregarItemAComanda(${p.id})`);

        html += `
            <div class="col-6 col-sm-4 col-md-4 col-xl-3">
                <div class="prod-catalog-card ${isAgotado ? 'agotado' : ''}" onclick="${clickAction}">
                    <div class="prod-img-box-modern">
                        ${p.imagen ? `<img src="${escapeHtml(p.imagen)}" alt="${escapeHtml(p.nombre)}" loading="lazy" onerror="manejarErrorImagenProducto(this)"><i class="fa-solid ${p.categoria_icono || 'fa-utensils'} fs-1 text-secondary opacity-50 d-none img-fallback-icon"></i>` : `<i class="fa-solid ${p.categoria_icono || 'fa-utensils'} fs-1 text-secondary opacity-50"></i>`}
                        <span class="position-absolute top-0 end-0 m-1.5 ${isAgotado ? 'badge-prod-agotado' : 'badge-prod-disp'} shadow-sm">
                            ${isAgotado ? 'Agotado' : 'Disponible'}
                        </span>
                    </div>

                    <div class="p-2 p-sm-3 d-flex flex-column flex-grow-1">
                        <div class="d-flex align-items-center justify-content-between gap-1 mb-1">
                            <span class="badge bg-light text-secondary border small text-truncate badge-cat-pill" style="font-size: 0.65rem;">
                                ${escapeHtml(p.categoria_nombre || 'General')}
                            </span>
                            ${extraTag}
                        </div>

                        <h6 class="fw-bold mb-1 text-dark prod-title-clamped" title="${escapeHtml(p.nombre)}">
                            ${escapeHtml(p.nombre)}
                        </h6>

                        <div class="mt-auto d-flex align-items-center justify-content-between pt-1.5 border-top">
                            <strong class="text-dark fw-bold prod-price-text">
                                ${MONEDA} ${numberFormat(p.precio)}
                            </strong>
                            <button type="button" class="btn-add-product-circle" title="Agregar a la comanda" onclick="event.stopPropagation(); ${clickAction};">
                                <i class="fa-solid fa-plus"></i>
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
// REGLA DE SABORES INTERACTIVA
// -----------------------------------------------------------------
function abrirModalSabores(prodId, itemIdx = null) {
    const prod = catalogoProductos.find(p => p.id === prodId);
    if (!prod) return;

    productoParaSabores = prod;
    itemIndexEditandoSabores = (itemIdx !== null && itemIdx !== undefined) ? itemIdx : null;

    if (itemIndexEditandoSabores !== null && comanda.items[itemIndexEditandoSabores]?.sabores) {
        saboresSeleccionadosTemp = comanda.items[itemIndexEditandoSabores].sabores
            .split(',')
            .map(s => s.trim())
            .filter(Boolean);
    } else {
        saboresSeleccionadosTemp = [];
    }

    const tipoRegla = prod.tipo_sabores || 'multi';
    let maxPermitido = 999;
    let labelRegla = 'Multisabor (Elige los que desees)';

    if (tipoRegla === '1') {
        maxPermitido = 1;
        labelRegla = '1 Sabor (Elige 1 opción)';
    } else if (tipoRegla === '2') {
        maxPermitido = 2;
        labelRegla = '2 Sabores / Mitad y Mitad (Elige hasta 2 opciones)';
    }

    document.getElementById('modalSaboresTitulo').textContent = prod.nombre;
    const badgeRegla = document.getElementById('modalSaboresReglaBadge');
    badgeRegla.textContent = labelRegla;
    badgeRegla.setAttribute('data-max', maxPermitido);

    renderSaboresEnModal();
    actualizarContadorSaboresModal();

    const modal = bootstrap.Modal.getOrCreateInstance(document.getElementById('modalSeleccionSabores'));
    modal.show();
}

function editarSaboresItem(idx) {
    const item = comanda.items[idx];
    if (!item) return;
    abrirModalSabores(item.productoId, idx);
}

function renderSaboresEnModal() {
    const cont = document.getElementById('modalSaboresGrid');
    if (!cont || !productoParaSabores) return;

    const max = parseInt(document.getElementById('modalSaboresReglaBadge').getAttribute('data-max') || 999);
    const limiteAlcanzado = saboresSeleccionadosTemp.length >= max;

    let html = '';
    (productoParaSabores.sabores || []).forEach(sab => {
        const isSelected = saboresSeleccionadosTemp.includes(sab);
        const estaBloqueado = !isSelected && limiteAlcanzado;

        html += `
            <div class="col-12 col-sm-6">
                <div class="sabor-card ${isSelected ? 'active' : ''} ${estaBloqueado ? 'bloqueado' : ''}" 
                     onclick="toggleSabor('${escapeHtml(sab)}')">
                    <span><i class="fa-solid fa-pizza-slice me-2 ${isSelected ? 'text-warning' : 'text-muted'}"></i>${escapeHtml(sab)}</span>
                    <i class="fa-solid ${isSelected ? 'fa-circle-check text-success' : (estaBloqueado ? 'fa-lock text-muted' : 'fa-circle text-secondary opacity-50')}"></i>
                </div>
            </div>
        `;
    });

    cont.innerHTML = html;
}

function toggleSabor(sab) {
    const max = parseInt(document.getElementById('modalSaboresReglaBadge').getAttribute('data-max') || 999);
    const idx = saboresSeleccionadosTemp.indexOf(sab);

    if (idx > -1) {
        saboresSeleccionadosTemp.splice(idx, 1);
    } else {
        if (saboresSeleccionadosTemp.length < max) {
            saboresSeleccionadosTemp.push(sab);
        } else {
            posToast(`Solo puedes seleccionar máximo ${max} sabor(es)`, 'warning');
            return;
        }
    }

    renderSaboresEnModal();
    actualizarContadorSaboresModal();
}

function actualizarContadorSaboresModal() {
    const max = parseInt(document.getElementById('modalSaboresReglaBadge').getAttribute('data-max') || 999);
    const cnt = saboresSeleccionadosTemp.length;
    document.getElementById('modalSaboresContador').textContent = `${cnt} / ${max === 999 ? '∞' : max} seleccionado(s)`;
}

function confirmarSaboresModal() {
    if (saboresSeleccionadosTemp.length === 0) {
        posAlert('Debes seleccionar al menos un sabor');
        return;
    }

    const nuevosSaboresStr = saboresSeleccionadosTemp.join(', ');
    if (itemIndexEditandoSabores !== null && comanda.items[itemIndexEditandoSabores]) {
        comanda.items[itemIndexEditandoSabores].sabores = nuevosSaboresStr;
        itemIndexEditandoSabores = null;
        renderComanda();
        posToast('Sabores actualizados en el plato');
    } else {
        agregarItemAComanda(productoParaSabores.id, nuevosSaboresStr);
    }

    bootstrap.Modal.getInstance(document.getElementById('modalSeleccionSabores'))?.hide();
}

// -----------------------------------------------------------------
// GESTIÓN DE LA COMANDA ACTIVA
// -----------------------------------------------------------------
function agregarItemAComanda(prodId, saboresStr = '') {
    const prod = catalogoProductos.find(p => p.id === prodId);
    if (!prod) return;

    // Buscar si ya hay un ítem nuevo (no existente previamente en BD) con el mismo producto y sabores
    const existente = comanda.items.find(i =>
        !i.esExistente &&
        i.productoId === prodId &&
        (i.sabores || '') === (saboresStr || '')
    );

    if (existente) {
        existente.cantidad++;
    } else {
        comanda.items.push({
            detalleId: null,
            productoId: prod.id,
            nombre: prod.nombre,
            precio: parseFloat(prod.precio),
            cantidad: 1,
            cantidadOriginal: 0,
            sabores: saboresStr,
            saboresOriginal: '',
            notas: '',
            notasOriginal: '',
            esExistente: false
        });
    }

    renderComanda();
    posToast(`+1 ${prod.nombre}`);
}

function cambiarCantidadItem(idx, delta) {
    if (!comanda.items[idx]) return;
    comanda.items[idx].cantidad += delta;
    if (comanda.items[idx].cantidad <= 0) {
        comanda.items.splice(idx, 1);
    }
    renderComanda();
}

function eliminarItemComanda(idx) {
    comanda.items.splice(idx, 1);
    renderComanda();
}

function editarNotasItem(idx) {
    const actual = comanda.items[idx]?.notas || '';
    Swal.fire({
        title: 'Notas de preparación',
        input: 'text',
        inputValue: actual,
        inputPlaceholder: 'Ej: Sin cebolla, término medio...',
        showCancelButton: true,
        confirmButtonColor: '#10b981',
        confirmButtonText: 'Guardar'
    }).then(res => {
        if (res.isConfirmed) {
            comanda.items[idx].notas = res.value || '';
            renderComanda();
        }
    });
}

function limpiarComanda() {
    if (comanda.items.length === 0 && !comanda.pedidoIdAnexo) {
        posToast('La comanda ya está vacía', 'info');
        return;
    }

    const tituloSwal = comanda.pedidoIdAnexo
        ? '¿Salir de la edición y limpiar comanda?'
        : '¿Limpiar comanda?';
    const textoSwal = comanda.pedidoIdAnexo
        ? `Se descartarán los cambios no guardados en el Pedido #${comanda.pedidoIdAnexo} y se iniciará una comanda nueva.`
        : 'Se eliminarán todos los productos agregados a este pedido.';

    Swal.fire({
        title: tituloSwal,
        text: textoSwal,
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'Sí, limpiar',
        cancelButtonText: 'Cancelar'
    }).then(res => {
        if (res.isConfirmed) {
            desvincularAnexoPedido(true);
            posToast('Comanda lista para un nuevo pedido');
        }
    });
}

function abrirComandaInteractive() {
    const offcanvasEl = document.getElementById('comandaOffcanvas');
    if (offcanvasEl && window.innerWidth < 992) {
        const bsOffcanvas = bootstrap.Offcanvas.getOrCreateInstance(offcanvasEl);
        bsOffcanvas.show();
        return;
    }
    const card = document.getElementById('cardComanda');
    if (card) {
        card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}
window.abrirComandaInteractive = abrirComandaInteractive;
window.irAComandaMobile = abrirComandaInteractive;

function renderComanda() {
    const emptyBox = document.getElementById('comandaEmptyState');
    const itemsContainer = document.getElementById('comandaItemsContainer');
    const list = document.getElementById('comandaItemsList');
    const cantBadge = document.getElementById('lblComandaCantItems');
    const lblTotal = document.getElementById('lblComandaTotal');
    const btnEnviar = document.getElementById('btnEnviarComanda');
    const mobBar = document.getElementById('mobileComandaBar');
    const mobCant = document.getElementById('lblMobileCantBadge') || document.getElementById('lblMobileCantText');
    const mobTot = document.getElementById('lblMobileTotal');
    const headerBadge = document.getElementById('badgeHeaderComandaMobile');
    const subTitleMobile = document.getElementById('lblComandaSubtitleMobile');

    if (!emptyBox || !itemsContainer || !list) return;

    if (btnEnviar) {
        if (comanda.pedidoIdAnexo) {
            btnEnviar.innerHTML = `<i class="fa-solid fa-floppy-disk me-1"></i> Actualizar Pedido #${comanda.pedidoIdAnexo} / Guardar Cambios`;
        } else {
            btnEnviar.innerHTML = `<i class="fa-solid fa-bell-concierge"></i> Confirmar Pedido / Enviar a Cocina`;
        }
    }

    if (comanda.items.length === 0) {
        emptyBox.style.display = 'flex';
        itemsContainer.style.display = 'none';
        list.innerHTML = '';
        if (cantBadge) cantBadge.textContent = '0 productos';
        if (lblTotal) lblTotal.textContent = `${MONEDA} 0`;
        if (btnEnviar) btnEnviar.disabled = true;

        if (mobBar) {
            mobBar.classList.add('d-none');
            mobBar.classList.remove('d-flex');
        }
        if (headerBadge) headerBadge.textContent = '0';
        if (subTitleMobile) subTitleMobile.textContent = '0 productos';
        return;
    }

    emptyBox.style.display = 'none';
    itemsContainer.style.display = 'block';

    let total = 0;
    let cantTotal = 0;
    let html = '';

    comanda.items.forEach((it, idx) => {
        const itemTot = it.cantidad * it.precio;
        total += itemTot;
        cantTotal += it.cantidad;

        const prodCat = catalogoProductos.find(cp => cp.id === it.productoId);
        const tieneSaboresConfig = !!(prodCat && prodCat.tiene_sabores && Array.isArray(prodCat.sabores) && prodCat.sabores.length > 0);

        let estadoItemBadge = '';
        if (comanda.pedidoIdAnexo) {
            if (it.esExistente) {
                const diff = it.cantidad - (it.cantidadOriginal || 0);
                const modificado = diff !== 0 ||
                    (it.sabores || '') !== (it.saboresOriginal || '') ||
                    (it.notas || '') !== (it.notasOriginal || '');
                if (diff > 0) {
                    estadoItemBadge = `<span class="badge-item-nuevo ms-1">+${diff} anexo</span>`;
                } else if (modificado) {
                    estadoItemBadge = `<span class="badge-item-editado ms-1">Editado</span>`;
                } else {
                    estadoItemBadge = `<span class="badge-item-existente ms-1">En cuenta</span>`;
                }
            } else {
                estadoItemBadge = `<span class="badge-item-nuevo ms-1">+ Nuevo</span>`;
            }
        }

        html += `
            <div class="comanda-item-row p-2 px-3 border-bottom d-flex flex-column gap-1">
                <div class="d-flex align-items-center justify-content-between gap-1">
                    <div class="d-flex align-items-center overflow-hidden">
                        <strong class="text-dark small text-truncate" style="max-width: 155px;" title="${escapeHtml(it.nombre)}">${escapeHtml(it.nombre)}</strong>
                        ${estadoItemBadge}
                    </div>
                    <span class="small fw-bold text-dark flex-shrink-0">${MONEDA} ${numberFormat(itemTot)}</span>
                </div>
                ${it.sabores ? `<small class="text-warning-emphasis d-block" style="font-size: 0.72rem;"><i class="fa-solid fa-pizza-slice me-1"></i>${escapeHtml(it.sabores)}</small>` : ''}
                ${it.notas ? `<small class="text-secondary fst-italic d-block" style="font-size: 0.72rem;"><i class="fa-solid fa-note-sticky me-1"></i>${escapeHtml(it.notas)}</small>` : ''}
                <div class="d-flex align-items-center justify-content-between mt-1">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary py-0 px-2 fw-bold" onclick="cambiarCantidadItem(${idx}, -1)">-</button>
                        <span class="btn btn-light py-0 px-2 fw-bold disabled" style="color: inherit;">${it.cantidad}</span>
                        <button type="button" class="btn btn-outline-secondary py-0 px-2 fw-bold" onclick="cambiarCantidadItem(${idx}, 1)">+</button>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        ${tieneSaboresConfig ? `
                            <button type="button" class="btn btn-sm btn-link text-warning p-0" onclick="editarSaboresItem(${idx})" title="Cambiar sabores">
                                <i class="fa-solid fa-pizza-slice"></i>
                            </button>
                        ` : ''}
                        <button type="button" class="btn btn-sm btn-link text-secondary p-0" onclick="editarNotasItem(${idx})" title="Editar notas">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-link text-danger p-0" onclick="eliminarItemComanda(${idx})" title="Eliminar plato">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    });

    list.innerHTML = html;
    if (cantBadge) cantBadge.textContent = `${cantTotal} producto(s)`;
    if (lblTotal) lblTotal.textContent = `${MONEDA} ${numberFormat(total)}`;
    if (btnEnviar) btnEnviar.disabled = false;

    // Actualizar barra flotante y badge superior para móviles/tablets
    if (mobBar) {
        mobBar.classList.remove('d-none');
        mobBar.classList.add('d-flex');
    }
    if (mobCant) mobCant.textContent = `${cantTotal}`;
    if (mobTot) mobTot.textContent = `${MONEDA} ${numberFormat(total)}`;
    if (headerBadge) headerBadge.textContent = `${cantTotal}`;
    if (subTitleMobile) subTitleMobile.textContent = `${cantTotal} producto(s) - ${MONEDA} ${numberFormat(total)}`;
}

let guardandoComanda = false;
async function enviarComandaACocina() {
    if (guardandoComanda) return;
    guardandoComanda = true;
    try { return await guardarComandaCocina(); }
    finally { guardandoComanda = false; }
}

async function guardarComandaCocina() {
    if (comanda.items.length === 0) {
        posAlert('La comanda debe tener al menos un ítem');
        return;
    }

    const refInput = document.getElementById('inputClienteRef');
    const refVal = refInput?.value.trim() || '';

    if (comanda.tipoPedido === 'mesa') {
        const mesaSelect = document.getElementById('comandaMesaSelect');
        if (!mesaSelect.value) {
            posAlert('Debes seleccionar una mesa asignada para el pedido en restaurante');
            return;
        }
        comanda.mesaId = parseInt(mesaSelect.value);
        comanda.clienteNombre = refVal;
    } else if (comanda.tipoPedido === 'llevar') {
        comanda.clienteNombre = refVal;
        comanda.telefonoCliente = document.getElementById('inputTelLlevar')?.value.trim() || '';
    } else if (comanda.tipoPedido === 'domicilio') {
        const dir = document.getElementById('inputDirDomicilio')?.value.trim();
        const tel = document.getElementById('inputTelDom')?.value.trim();
        if (!dir && !comanda.pedidoIdAnexo) {
            posAlert('La dirección de entrega es obligatoria para domicilios');
            return;
        }
        comanda.clienteNombre = refVal;
        comanda.telefonoCliente = tel || '';
        comanda.direccionEntrega = dir;
    }

    comanda.notas = document.getElementById('inputNotasGenerales')?.value.trim() || '';

    let total = 0;
    comanda.items.forEach(i => { total += (i.cantidad * i.precio); });

    const eraEdicionDeActivo = !!comanda.pedidoIdAnexo;

    const payload = {
        tipo_pedido: comanda.tipoPedido,
        mesa_id: comanda.mesaId,
        pedido_id_anexo: comanda.pedidoIdAnexo || null,
        modo_edicion_comanda: eraEdicionDeActivo,
        usuario_id: Auth.obtenerUsuarioActual()?.id || 1,
        cliente_nombre: comanda.clienteNombre || null,
        telefono_cliente: comanda.telefonoCliente || null,
        direccion_entrega: comanda.direccionEntrega || null,
        total: total,
        notas: comanda.notas,
        items: comanda.items.map(i => ({
            detalle_id: i.detalleId || null,
            producto_id: i.productoId,
            nombre: i.nombre,
            cantidad: i.cantidad,
            precio: i.precio,
            sabores: i.sabores,
            notas: i.notas
        }))
    };

    const nuevaEntrega = AgloVerona.esNuevo(payload);
    const medio = nuevaEntrega ? document.getElementById('agloMedio')?.value : '';
    if (nuevaEntrega) {
        const error = AgloVerona.validar(payload, medio);
        if (error) return posAlert(error);
        payload.telefono_cliente = payload.telefono_cliente.replace(/\D/g, '').slice(-10);
    }
    const btn = document.getElementById('btnEnviarComanda');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando comanda...';

    const res = await DB.crearPedido(payload);
    const envio = nuevaEntrega && res.success ? await AgloVerona.vincular(res.pedido_id, medio) : null;
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-bell-concierge"></i> Confirmar Pedido / Enviar a Cocina';

    if (res.success) {
        const pedidoId = res.pedido_id;
        const esAnexo = !!res.es_anexo;
        const itemsAnexados = res.items_anexados || [];

        const mesaNum = mesasDisponibles.find(m => m.id === comanda.mesaId)?.numero || null;
        let destinoStr = 'la orden';
        if (comanda.tipoPedido === 'mesa') destinoStr = mesaNum ? 'Mesa ' + mesaNum : 'la mesa';
        else if (comanda.tipoPedido === 'llevar') destinoStr = 'Para Llevar';
        else if (comanda.tipoPedido === 'domicilio') destinoStr = 'Domicilio';

        // Si es un anexo (productos nuevos agregados a cuenta existente), imprimir ÚNICAMENTE los productos nuevos
        const itemsParaImprimir = (esAnexo && itemsAnexados.length > 0)
            ? itemsAnexados.map(i => ({
                cantidad: i.cantidad,
                nombre: i.nombre || 'Producto',
                sabores: Array.isArray(i.sabores) ? i.sabores.join(', ') : (i.sabores || ''),
                notas: i.notas || ''
            }))
            : comanda.items.map(i => {
                const prod = catalogoProductos.find(p => p.id === i.productoId);
                return {
                    cantidad: i.cantidad,
                    nombre: prod?.nombre || i.nombre || 'Producto',
                    sabores: Array.isArray(i.sabores) ? i.sabores.join(', ') : (i.sabores || ''),
                    notas: i.notas || ''
                };
            });

        const printData = {
            id: pedidoId,
            es_anexo: esAnexo,
            tipo_pedido: comanda.tipoPedido,
            mesa_numero: mesaNum,
            cliente_nombre: comanda.clienteNombre,
            telefono_cliente: comanda.telefonoCliente,
            direccion_entrega: comanda.direccionEntrega,
            atendido_por: Auth.obtenerUsuarioActual()?.nombre || 'Administrador General',
            fecha_hora: new Date().toISOString(),
            notas: comanda.notas,
            empresa_nombre: localStorage.getItem('pos_empresa_nombre') || undefined,
            items: itemsParaImprimir
        };

        try {
            if (esAnexo) {
                sessionStorage.setItem('comanda_anexo_imprimir_' + pedidoId, JSON.stringify(printData));
                localStorage.setItem('pos_ultimo_anexo_' + pedidoId, JSON.stringify(printData));
            } else {
                sessionStorage.setItem('comanda_imprimir_' + pedidoId, JSON.stringify(printData));
                if (window.PrintStation && typeof window.PrintStation.limpiarUltimoAnexo === 'function') {
                    window.PrintStation.limpiarUltimoAnexo(pedidoId);
                }
            }
        } catch (e) {
            console.warn('[Impresión] No se pudo guardar comanda en storage:', e);
        }

        // Enviar automáticamente la comanda a cocina SOLO cuando es pedido nuevo o anexo con platos nuevos
        let estadoEnvioImpresion = null;
        if (!eraEdicionDeActivo || esAnexo) {
            try {
                estadoEnvioImpresion = await abrirVentanaImpresionComanda(pedidoId, esAnexo, printData, { silencioso: true });
            } catch (error) {
                if (!nuevaEntrega) throw error;
                estadoEnvioImpresion = {mode:'sinAcuse'};
            }
        }

        // Cerrar offcanvas interactivo en móviles
        const offcanvasEl = document.getElementById('comandaOffcanvas');
        if (offcanvasEl) {
            bootstrap.Offcanvas.getInstance(offcanvasEl)?.hide();
        }

        const tituloExito = eraEdicionDeActivo
            ? (esAnexo ? '¡Anexo Enviado a Cocina!' : '¡Comanda Editada con Éxito!')
            : '¡Comanda Enviada a Cocina!';

        const avisoEstacionHtml = (estadoEnvioImpresion && estadoEnvioImpresion.mode === 'queue')
            ? (estadoEnvioImpresion.stationOnline
                ? `<div class="small text-success fw-semibold mt-1"><i class="fa-solid fa-print me-1"></i>Enviada al PC principal para impresión.</div>`
                : `<div class="small text-warning-emphasis fw-semibold mt-1"><i class="fa-solid fa-clock me-1"></i>En cola: el PC principal aparece desconectado.</div>`)
            : '';

        const descExito = eraEdicionDeActivo
            ? (esAnexo
                ? `<p class="mb-2">Se agregaron los nuevos productos a <b>${escapeHtml(destinoStr)}</b> (#${pedidoId}) y se imprimió la comanda <b>solo con los productos nuevos</b>.${avisoEstacionHtml}</p>`
                : `<p class="mb-2">Se guardaron los cambios en los platos de <b>${escapeHtml(destinoStr)}</b> (#${pedidoId}).</p>`)
            : `<p class="mb-2">La comanda de <b>${escapeHtml(destinoStr)}</b> (#${pedidoId}) se envió automáticamente a cocina.${avisoEstacionHtml}</p>`;

        Swal.fire({
            title: tituloExito,
            html: `
                ${descExito}
                ${nuevaEntrega ? (envio ? AgloVerona.estadoHtml(envio) : '<p class="text-danger">' + AgloVerona.fallo + '</p>') : ''}
                ${estadoEnvioImpresion?.mode === 'sinAcuse' ? '<p>No se pudo confirmar la impresión. Revisa cocina antes de reimprimir.</p>' : ''}
                <div class="p-2 bg-light rounded text-start small border mb-2">
                    ${esAnexo && res.total_anexo ? `<div><b>Total anexado:</b> ${MONEDA} ${numberFormat(res.total_anexo)}</div>` : ''}
                    <div class="text-primary fw-bold mt-1"><b>Total actualizado de la orden:</b> ${MONEDA} ${numberFormat(res.nuevo_total || total)}</div>
                </div>
                <div class="small text-muted">Si necesitas reimprimir por alguna eventualidad o entregar la cuenta al cliente, elige una opción:</div>
            `,
            icon: nuevaEntrega && !envio ? 'warning' : 'success',
            showDenyButton: true,
            showCancelButton: true,
            confirmButtonColor: '#0284c7',
            denyButtonColor: '#f97316',
            cancelButtonColor: '#64748b',
            confirmButtonText: '<i class="fa-solid fa-receipt me-1"></i> Imprimir Precuenta',
            denyButtonText: `<i class="fa-solid fa-fire-burner me-1"></i> Reimprimir ${esAnexo ? 'Anexo' : 'Comanda'}`,
            cancelButtonText: 'Cerrar'
        }).then(r => {
            if (r.isConfirmed) {
                UI.imprimirPrecuentaPedido(pedidoId);
            } else if (r.isDenied) {
                abrirVentanaImpresionComanda(pedidoId, esAnexo, printData);
            }
        });

        // Limpiar comanda y volver a estado limpio
        desvincularAnexoPedido(true);

        // Refrescar inventario, mesas y papeles con clip de pedidos activos en pantalla
        catalogoProductos = await DB.obtenerProductos();
        mesasDisponibles = await DB.obtenerMesasConPedidosActivos();
        poblarSelectMesas();
        await actualizarPedidosActivos();
        aplicarFiltrosYRenderizar();
    } else {
        posAlert(res.error || 'Error al enviar la comanda');
    }
}

async function abrirVentanaImpresionComanda(pedidoId, esAnexo = false, printData = null, opciones = {}) {
    if (window.PrintStation) {
        if (printData) {
            return await PrintStation.enviarComanda(printData, opciones);
        }
        return await PrintStation.enviarComandaPorPedidoId(pedidoId, esAnexo, opciones);
    }

    const url = `/print/imprimir_comanda.html?id=${pedidoId}&auto=true${esAnexo ? '&anexo=true' : ''}`;
    
    // Intento 1: Ventana emergente con dimensiones de ticket térmico
    const printWin = window.open(url, `comanda_${pedidoId}_${Date.now()}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
    
    // Fallback: Si el navegador bloqueó la ventana emergente, imprimir mediante iframe invisible
    if (!printWin || printWin.closed || typeof printWin.closed === 'undefined') {
        let iframe = document.getElementById('comandaPrintSilentFrame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'comandaPrintSilentFrame';
            iframe.style.position = 'fixed';
            iframe.style.right = '100%';
            iframe.style.bottom = '100%';
            iframe.style.width = '0';
            iframe.style.height = '0';
            iframe.style.border = 'none';
            document.body.appendChild(iframe);
        }
        iframe.src = url;
    } else {
        printWin.focus();
    }
    return { success: true, mode: 'local_fallback' };
}

// -----------------------------------------------------------------
// PRODUCT CRUD CONTROLLER (REGISTRAR, EDITAR, GESTIONAR)
// -----------------------------------------------------------------
let listaSaboresModal = [];
let imagenBlobSeleccionada = null;
let imagenNombreOriginal = '';
let imagenUrlActual = '';

function poblarSelectCategoriasForm(selectElementId, categoriaSeleccionadaId = null) {
    const sel = document.getElementById(selectElementId);
    if (!sel) return;

    let html = '<option value="">-- Seleccionar Categoría --</option>';
    categoriasData.forEach(c => {
        const isSel = (categoriaSeleccionadaId === c.id) ? 'selected' : '';
        html += `<option value="${c.id}" ${isSel}>${escapeHtml(c.nombre)}</option>`;
    });
    sel.innerHTML = html;
}

function abrirSelectorArchivo() {
    const input = document.getElementById('prod_file_input');
    if (input) {
        input.click();
    }
}

function initImageDropzone() {
    const dropzone = document.getElementById('dropzoneImagen');
    if (!dropzone) return;

    dropzone.addEventListener('click', (e) => {
        if (e.target.id !== 'prod_file_input') {
            abrirSelectorArchivo();
        }
    });

    ['dragenter', 'dragover'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.style.borderColor = '#10b981';
            dropzone.style.backgroundColor = 'rgba(16, 185, 129, 0.06)';
        }, false);
    });

    ['dragleave', 'drop'].forEach(eventName => {
        dropzone.addEventListener(eventName, (e) => {
            e.preventDefault();
            e.stopPropagation();
            dropzone.style.borderColor = '#cbd5e1';
            dropzone.style.backgroundColor = '';
        }, false);
    });

    dropzone.addEventListener('drop', (e) => {
        const dt = e.dataTransfer;
        const files = dt.files;
        if (files && files.length > 0) {
            procesarArchivoImagen(files[0]);
        }
    }, false);

    // Permite pegar imagen directamente desde el portapapeles si el modal está abierto
    window.addEventListener('paste', (e) => {
        const modal = document.getElementById('modalCrearProducto');
        if (!modal || !modal.classList.contains('show')) return;

        const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
        if (items) {
            for (const item of items) {
                if (item.type.indexOf('image') !== -1) {
                    const file = item.getAsFile();
                    if (file) procesarArchivoImagen(file);
                    break;
                }
            }
        }
    });
}

function manejarSeleccionArchivo(input) {
    if (input && input.files && input.files[0]) {
        procesarArchivoImagen(input.files[0]);
        input.value = '';
    }
}

async function procesarArchivoImagen(file) {
    if (!file || !file.type.startsWith('image/')) {
        posToast('Selecciona un archivo de imagen válido (JPG, PNG, WEBP).', 'warning');
        return;
    }

    const dropPrompt = document.getElementById('dropzonePrompt');
    const dropLoading = document.getElementById('dropzoneLoading');
    if (dropPrompt) dropPrompt.style.display = 'none';
    if (dropLoading) dropLoading.style.display = 'block';

    try {
        const optimizada = await ImageOptimizer.optimizar(file, 800, 0.82);
        imagenBlobSeleccionada = optimizada.blob;
        imagenNombreOriginal = file.name;
        imagenUrlActual = '';

        const imgTag = document.getElementById('imgPreviewTag');
        const lblNom = document.getElementById('lblPreviewNombre');
        const lblPeso = document.getElementById('lblPreviewPeso');
        const cardPrev = document.getElementById('prod_imagen_preview_card');
        const dropzone = document.getElementById('dropzoneImagen');
        const inputUrl = document.getElementById('prod_imagen_url');

        if (imgTag) imgTag.src = optimizada.dataUrl;
        if (lblNom) lblNom.textContent = file.name;
        if (lblPeso) {
            lblPeso.textContent = `Optimizado: ${optimizada.optimizedSizeText} (antes ${optimizada.originalSizeText})`;
            lblPeso.className = 'badge bg-success-subtle text-success border';
        }
        if (cardPrev) cardPrev.style.display = 'block';
        if (dropzone) dropzone.style.display = 'none';
        if (inputUrl) inputUrl.value = '';

        posToast(`Imagen lista para subir (${optimizada.optimizedSizeText})`);
    } catch (err) {
        console.error('Error procesando imagen:', err);
        posAlert('No se pudo procesar la imagen seleccionada.');
    } finally {
        if (dropPrompt) dropPrompt.style.display = 'block';
        if (dropLoading) dropLoading.style.display = 'none';
    }
}

function removerImagenSeleccionada() {
    imagenBlobSeleccionada = null;
    imagenUrlActual = '';
    imagenNombreOriginal = '';

    const fileInput = document.getElementById('prod_file_input');
    if (fileInput) fileInput.value = '';
    const urlInput = document.getElementById('prod_imagen_url');
    if (urlInput) urlInput.value = '';

    const cardPrev = document.getElementById('prod_imagen_preview_card');
    if (cardPrev) cardPrev.style.display = 'none';
    const dropzone = document.getElementById('dropzoneImagen');
    if (dropzone) dropzone.style.display = 'block';
}

function manejarInputUrlManual(url) {
    const u = (url || '').trim();
    const cardPrev = document.getElementById('prod_imagen_preview_card');
    const dropzone = document.getElementById('dropzoneImagen');
    const imgTag = document.getElementById('imgPreviewTag');
    const lblNom = document.getElementById('lblPreviewNombre');
    const lblPeso = document.getElementById('lblPreviewPeso');

    if (u) {
        imagenBlobSeleccionada = null;
        imagenUrlActual = u;
        if (imgTag) imgTag.src = u;
        if (lblNom) lblNom.textContent = 'Enlace externo';
        if (lblPeso) {
            lblPeso.textContent = 'URL web';
            lblPeso.className = 'badge bg-info-subtle text-info border';
        }
        if (cardPrev) cardPrev.style.display = 'block';
        if (dropzone) dropzone.style.display = 'none';
    } else {
        removerImagenSeleccionada();
    }
}

function abrirModalRegistrarProducto(prodId = null, fromGestion = false) {
    if (fromGestion) {
        bootstrap.Modal.getInstance(document.getElementById('modalGestionarProductos'))?.hide();
    }

    const form = document.getElementById('formCrearProducto');
    if (form) form.reset();
    removerImagenSeleccionada();

    const idInput = document.getElementById('prodFormId');
    const titulo = document.getElementById('modalCrearProductoLabel');
    const chkSab = document.getElementById('prod_tiene_sabores');
    const chkInv = document.getElementById('prod_es_inventariable');
    const inputSabor = document.getElementById('input_nuevo_sabor');
    if (inputSabor) inputSabor.value = '';

    if (prodId) {
        // Modo Edición
        const p = catalogoProductos.find(x => x.id === prodId);
        if (!p) return;

        if (idInput) idInput.value = p.id;
        if (titulo) titulo.innerHTML = `<i class="fa-solid fa-pen-to-square text-primary me-2"></i>Editar Producto: ${escapeHtml(p.nombre)}`;

        document.getElementById('prod_nombre').value = p.nombre || '';
        poblarSelectCategoriasForm('prod_categoria_id', p.categoria_id);
        document.getElementById('prod_precio').value = p.precio || 0;
        document.getElementById('prod_estado').value = p.estado || 'disponible';
        document.getElementById('prod_descripcion').value = p.descripcion || '';

        // Cargar imagen existente
        if (p.imagen) {
            imagenUrlActual = p.imagen;
            const imgTag = document.getElementById('imgPreviewTag');
            const lblNom = document.getElementById('lblPreviewNombre');
            const lblPeso = document.getElementById('lblPreviewPeso');
            const cardPrev = document.getElementById('prod_imagen_preview_card');
            const dropzone = document.getElementById('dropzoneImagen');
            const inputUrl = document.getElementById('prod_imagen_url');

            if (imgTag) imgTag.src = p.imagen;
            if (lblNom) lblNom.textContent = p.nombre || 'Foto de producto';
            if (lblPeso) {
                lblPeso.textContent = p.imagen.includes('supabase') ? 'En Supabase Storage' : 'Enlace web';
                lblPeso.className = 'badge bg-primary-subtle text-primary border';
            }
            if (cardPrev) cardPrev.style.display = 'block';
            if (dropzone) dropzone.style.display = 'none';
            if (inputUrl) inputUrl.value = p.imagen;
        }

        // Sabores
        chkSab.checked = !!p.tiene_sabores;
        listaSaboresModal = Array.isArray(p.sabores) ? [...p.sabores] : [];
        const tipoRegla = p.tipo_sabores || 'multi';
        if (tipoRegla === '1') document.getElementById('tipo_sabor_1').checked = true;
        else if (tipoRegla === '2') document.getElementById('tipo_sabor_2').checked = true;
        else document.getElementById('tipo_sabor_multi').checked = true;

        // Inventario
        chkInv.checked = !!p.es_inventariable;
        document.getElementById('prod_costo_unitario').value = p.costo_unitario || 0;
        document.getElementById('prod_stock_actual').value = p.stock_actual || 0;
        document.getElementById('prod_stock_minimo').value = p.stock_minimo || 5;
    } else {
        // Modo Registro Nuevo
        if (idInput) idInput.value = '';
        if (titulo) titulo.innerHTML = `<i class="fa-solid fa-plus-circle text-primary me-2"></i>Registrar Nuevo Producto`;

        poblarSelectCategoriasForm('prod_categoria_id');
        document.getElementById('prod_estado').value = 'disponible';
        document.getElementById('prod_costo_unitario').value = 0;
        document.getElementById('prod_stock_actual').value = 0;
        document.getElementById('prod_stock_minimo').value = 5;

        chkSab.checked = false;
        chkInv.checked = false;
        listaSaboresModal = [];
        document.getElementById('tipo_sabor_multi').checked = true;
    }

    toggleSaboresForm();
    renderBadgesSabores();
    toggleInventarioForm();

    const modal = new bootstrap.Modal(document.getElementById('modalCrearProducto'));
    modal.show();
}

function abrirModalCrearDesdeGestion() {
    bootstrap.Modal.getInstance(document.getElementById('modalGestionarProductos'))?.hide();
    abrirModalRegistrarProducto(null, true);
}

function toggleSaboresForm() {
    const chk = document.getElementById('prod_tiene_sabores');
    const panel = document.getElementById('panel_sabores');
    if (panel) {
        panel.style.display = chk?.checked ? 'block' : 'none';
        if (chk?.checked) {
            document.getElementById('input_nuevo_sabor')?.focus();
        }
    }
}

function agregarSaborBadge() {
    const input = document.getElementById('input_nuevo_sabor');
    if (!input) return;

    const valor = input.value.trim();
    if (!valor) return;

    const existe = listaSaboresModal.some(s => s.toLowerCase() === valor.toLowerCase());
    if (existe) {
        posToast(`El sabor "${valor}" ya está en la lista.`, 'warning');
        input.value = '';
        return;
    }

    listaSaboresModal.push(valor);
    input.value = '';
    input.focus();
    renderBadgesSabores();
}

function eliminarSaborBadge(idx) {
    if (idx >= 0 && idx < listaSaboresModal.length) {
        listaSaboresModal.splice(idx, 1);
        renderBadgesSabores();
    }
}

function renderBadgesSabores() {
    const container = document.getElementById('contenedor_badges_sabores');
    if (!container) return;

    if (listaSaboresModal.length === 0) {
        container.innerHTML = `<span class="text-muted small fst-italic py-1" id="empty_msg_sabores">No has agregado ningún sabor aún.</span>`;
        return;
    }

    let html = '';
    listaSaboresModal.forEach((sabor, idx) => {
        html += `
            <span class="badge bg-primary-subtle text-primary border border-primary-subtle d-inline-flex align-items-center gap-2 py-2 px-3 fs-6 rounded-pill">
                <span>${escapeHtml(sabor)}</span>
                <button type="button" class="btn-close btn-close-dark btn-sm p-0 m-0" style="font-size: 0.65rem;" onclick="eliminarSaborBadge(${idx})" title="Eliminar sabor" aria-label="Eliminar sabor"></button>
            </span>
        `;
    });
    container.innerHTML = html;
}

function toggleInventarioForm() {
    const chk = document.getElementById('prod_es_inventariable');
    const panel = document.getElementById('panel_inventario');
    if (panel) {
        panel.style.display = chk?.checked ? 'block' : 'none';
    }
}

async function guardarProductoSubmit(event) {
    event.preventDefault();

    const idVal = document.getElementById('prodFormId').value;
    const nombre = document.getElementById('prod_nombre').value.trim();
    const categoriaId = parseInt(document.getElementById('prod_categoria_id').value);
    const precio = parseFloat(document.getElementById('prod_precio').value);
    const estado = document.getElementById('prod_estado').value;
    const descripcion = document.getElementById('prod_descripcion').value.trim();

    const tieneSabores = document.getElementById('prod_tiene_sabores').checked;
    const tipoSabores = document.querySelector('input[name="tipo_sabores"]:checked')?.value || 'multi';

    const esInventariable = document.getElementById('prod_es_inventariable').checked;
    const costo = parseFloat(document.getElementById('prod_costo_unitario').value || 0);
    const stockActual = parseInt(document.getElementById('prod_stock_actual').value || 0);
    const stockMinimo = parseInt(document.getElementById('prod_stock_minimo').value || 5);

    if (!nombre || !categoriaId || isNaN(precio) || precio < 0) {
        posAlert('Por favor completa los campos requeridos con asterisco (*)');
        return;
    }

    if (tieneSabores && listaSaboresModal.length === 0) {
        posAlert('Has activado Sabores / Variedades pero no has agregado ningún sabor a la lista. Agrega al menos un sabor o desactiva la opción.');
        return;
    }

    const submitBtn = document.getElementById('btnGuardarProdSubmit');
    submitBtn.disabled = true;

    // Subida de imagen a Supabase Storage (si se seleccionó un archivo local)
    let finalImageUrl = imagenUrlActual || document.getElementById('prod_imagen_url')?.value.trim() || '';

    if (imagenBlobSeleccionada) {
        submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Subiendo a Supabase Storage...';
        const uploadRes = await DB.subirImagenProducto(imagenBlobSeleccionada, imagenNombreOriginal || nombre);
        
        if (!uploadRes.success) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Producto';
            
            Swal.fire({
                title: 'Error al subir imagen',
                html: `${uploadRes.error}<br><br><small class="text-secondary">Si aún no has creado el bucket en Supabase, ejecuta el script <code>sql/setup_storage.sql</code> en el SQL Editor de tu panel de Supabase.</small>`,
                icon: 'error',
                confirmButtonColor: '#ef4444'
            });
            return;
        }
        finalImageUrl = uploadRes.publicUrl;
    }

    submitBtn.innerHTML = '<span class="spinner-border spinner-border-sm me-1"></span> Guardando datos...';

    const payload = {
        categoria_id: categoriaId,
        nombre: nombre,
        descripcion: descripcion,
        precio: precio,
        costo_unitario: costo,
        estado: estado,
        imagen: finalImageUrl,
        es_inventariable: esInventariable,
        stock_actual: stockActual,
        stock_minimo: stockMinimo,
        tiene_sabores: tieneSabores,
        tipo_sabores: tipoSabores,
        sabores: tieneSabores ? listaSaboresModal : []
    };

    if (idVal) {
        payload.id = parseInt(idVal);
    }

    const res = await DB.guardarProducto(payload);
    submitBtn.disabled = false;
    submitBtn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Producto';

    if (res.success) {
        posToast(payload.id ? 'Producto actualizado correctamente' : '¡Producto registrado exitosamente!');
        bootstrap.Modal.getInstance(document.getElementById('modalCrearProducto'))?.hide();

        // Recargar catálogo
        catalogoProductos = await DB.obtenerProductos();
        aplicarFiltrosYRenderizar();

        // Si la tabla de gestión está en el DOM, actualizarla
        const tbodyGestion = document.getElementById('tablaGestionBody');
        if (tbodyGestion) renderTablaGestion(catalogoProductos);
    } else {
        posAlert(res.error || 'Error al guardar el producto');
    }
}

// -----------------------------------------------------------------
// TABLA DE GESTIÓN Y EDICIÓN DE PRODUCTOS
// -----------------------------------------------------------------
function abrirModalGestionProductos() {
    renderTablaGestion(catalogoProductos);
    const modal = new bootstrap.Modal(document.getElementById('modalGestionarProductos'));
    modal.show();
}

function renderTablaGestion(productos) {
    const tbody = document.getElementById('tablaGestionBody');
    const countSpan = document.getElementById('totalGestionCount');
    if (!tbody) return;

    if (countSpan) countSpan.textContent = productos.length;

    if (productos.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="text-center py-4 text-muted">No se encontraron productos activos</td></tr>`;
        return;
    }

    let html = '';
    productos.forEach(p => {
        const esInv = !!p.es_inventariable;
        const stockActual = parseInt(p.stock_actual || 0);
        const isAgotado = p.estado === 'agotado' || (esInv && stockActual <= 0);

        let stockCol = '<span class="text-muted small">N/A</span>';
        if (esInv) {
            stockCol = `<span class="badge ${stockActual <= 5 ? 'bg-danger-subtle text-danger' : 'bg-light text-secondary'} border">${stockActual} u.</span>`;
        }

        let sabCol = '<span class="text-muted small">No</span>';
        if (p.tiene_sabores && p.sabores && p.sabores.length > 0) {
            sabCol = `<span class="badge bg-warning-subtle text-warning-emphasis border">${p.sabores.length} opciones</span>`;
        }

        const fotoHtml = p.imagen 
            ? `<img src="${escapeHtml(p.imagen)}" alt="" class="rounded-3" style="width: 40px; height: 40px; object-fit: cover;" onerror="manejarErrorImagenProducto(this)"><div class="table-img-fallback rounded-3 bg-light d-none align-items-center justify-content-center" style="width: 40px; height: 40px;"><i class="fa-solid ${p.categoria_icono || 'fa-utensils'} text-secondary"></i></div>`
            : `<div class="rounded-3 bg-light d-flex align-items-center justify-content-center" style="width: 40px; height: 40px;"><i class="fa-solid ${p.categoria_icono || 'fa-utensils'} text-secondary"></i></div>`;

        html += `
            <tr>
                <td>${fotoHtml}</td>
                <td>
                    <strong class="d-block text-dark small">${escapeHtml(p.nombre)}</strong>
                    ${p.descripcion ? `<span class="text-secondary small d-block text-truncate" style="max-width: 200px;">${escapeHtml(p.descripcion)}</span>` : ''}
                </td>
                <td><span class="badge bg-light text-secondary border small">${escapeHtml(p.categoria_nombre || 'General')}</span></td>
                <td class="fw-bold">${MONEDA} ${numberFormat(p.precio)}</td>
                <td>${stockCol}</td>
                <td>${sabCol}</td>
                <td>
                    <button type="button" class="btn btn-sm ${isAgotado ? 'btn-outline-danger' : 'btn-outline-success'} py-0 px-2 rounded-pill" onclick="toggleEstadoProductoGestion(${p.id})">
                        ${isAgotado ? 'Agotado' : 'Disponible'}
                    </button>
                </td>
                <td class="text-end">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-primary" onclick="editarProductoDesdeGestion(${p.id})" title="Editar">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-outline-danger" onclick="eliminarProductoGestion(${p.id})" title="Eliminar">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function filtrarGestionTabla() {
    const q = (document.getElementById('filtroGestionInput')?.value || '').toLowerCase().trim();
    if (!q) {
        renderTablaGestion(catalogoProductos);
        return;
    }
    const fil = catalogoProductos.filter(p =>
        p.nombre.toLowerCase().includes(q) ||
        (p.categoria_nombre && p.categoria_nombre.toLowerCase().includes(q)) ||
        (p.descripcion && p.descripcion.toLowerCase().includes(q))
    );
    renderTablaGestion(fil);
}

async function toggleEstadoProductoGestion(id) {
    const res = await DB.toggleEstadoProducto(id);
    if (res.success) {
        posToast(`Estado cambiado a ${res.estado}`);
        catalogoProductos = await DB.obtenerProductos();
        renderTablaGestion(catalogoProductos);
        aplicarFiltrosYRenderizar();
    } else {
        posAlert(res.error || 'Error al cambiar estado');
    }
}

function editarProductoDesdeGestion(id) {
    abrirModalRegistrarProducto(id, true);
}

async function eliminarProductoGestion(id) {
    const p = catalogoProductos.find(x => x.id === id);
    if (!p) return;

    Swal.fire({
        title: `¿Eliminar "${p.nombre}"?`,
        text: 'El producto dejará de estar disponible en el catálogo del restaurante.',
        icon: 'warning',
        showCancelButton: true,
        confirmButtonColor: '#ef4444',
        confirmButtonText: 'Sí, eliminar',
        cancelButtonText: 'Cancelar'
    }).then(async res => {
        if (res.isConfirmed) {
            const delRes = await DB.eliminarProducto(id);
            if (delRes.success) {
                posToast('Producto eliminado');
                catalogoProductos = await DB.obtenerProductos();
                renderTablaGestion(catalogoProductos);
                aplicarFiltrosYRenderizar();
            } else {
                posAlert(delRes.error || 'No se pudo eliminar el producto');
            }
        }
    });
}

let revisionAcceso = 0;
window.addEventListener('aglo-vista-autorizada', actualizarPedidosActivos);
window.addEventListener('aglo-retirar-pedidos', () => {
    revisionAcceso++;
    pedidosActivosTotales = pedidosActivosTotales.filter(AgloVerona.ventaVisible);
    renderPedidosClipNavbar();
    poblarSelectsPedidosActivos();
    renderModalPedidosActivos();
});

/**
 * COMANDAS Y PEDIDOS CONTROLLER (pedidos.js)
 * Catálogo, regla estricta de 1/2/multisabor, inventario y tipos de pedido
 */

let catalogoProductos = [];
let categoriasData = [];
let mesasDisponibles = [];
let comanda = {
    tipoPedido: 'mesa',
    mesaId: null,
    clienteNombre: 'General',
    telefonoCliente: '',
    direccionEntrega: '',
    notas: '',
    items: []
};

let productoParaSabores = null;
let saboresSeleccionadosTemp = [];

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'mesero', 'cajero'])) return;

    UI.renderSidebar('pedidos');
    document.getElementById('paginaTituloDisplay').textContent = 'Comandas / Punto de Venta';

    // Leer params de URL (si viene desde mesas.html)
    const urlParams = new URLSearchParams(window.location.search);
    const mesaIdParam = urlParams.get('mesa_id');
    if (mesaIdParam) {
        comanda.mesaId = parseInt(mesaIdParam);
    }

    await cargarDatosIniciales();
    cambiarTipoPedido(comanda.tipoPedido);
});

async function cargarDatosIniciales() {
    categoriasData = await DB.obtenerCategorias();
    catalogoProductos = await DB.obtenerProductos();
    mesasDisponibles = await DB.obtenerMesas();

    renderCategorias(categoriasData);
    renderProductos(catalogoProductos);
    poblarSelectMesas();
    renderComanda();
}

function poblarSelectMesas() {
    const select = document.getElementById('comandaMesaSelect');
    if (!select) return;

    let html = '<option value="">-- Seleccionar Mesa --</option>';
    mesasDisponibles.forEach(m => {
        const isSel = (comanda.mesaId === m.id) ? 'selected' : '';
        html += `<option value="${m.id}" ${isSel}>${escapeHtml(m.numero)} (${m.estado})</option>`;
    });
    select.innerHTML = html;

    select.addEventListener('change', (e) => {
        comanda.mesaId = e.target.value ? parseInt(e.target.value) : null;
    });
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
    const secLlevar = document.getElementById('secCamposLlevar');
    const secDom = document.getElementById('secCamposDomicilio');

    if (secMesa) secMesa.style.display = (tipo === 'mesa') ? 'block' : 'none';
    if (secLlevar) secLlevar.style.display = (tipo === 'llevar' || tipo === 'domicilio') ? 'block' : 'none';
    if (secDom) secDom.style.display = (tipo === 'domicilio') ? 'block' : 'none';
}

function renderCategorias(cats) {
    const cont = document.getElementById('categoriasContainer');
    if (!cont) return;

    let html = '<button type="button" class="btn btn-sm btn-outline-secondary active" onclick="filtrarCategoria(0)">Todos</button>';
    cats.forEach(c => {
        html += `
            <button type="button" class="btn btn-sm btn-outline-secondary" onclick="filtrarCategoria(${c.id})">
                <i class="fa-solid ${c.icono || 'fa-utensils'} me-1"></i>${escapeHtml(c.nombre)}
            </button>
        `;
    });
    cont.innerHTML = html;
}

function filtrarCategoria(catId) {
    const btns = document.querySelectorAll('#categoriasContainer button');
    btns.forEach(b => b.classList.remove('active'));
    event.target.classList.add('active');

    if (catId === 0) {
        renderProductos(catalogoProductos);
    } else {
        const fil = catalogoProductos.filter(p => p.categoria_id === catId);
        renderProductos(fil);
    }
}

function buscarProductos() {
    const q = document.getElementById('inputBuscarProd').value.toLowerCase().trim();
    if (!q) {
        renderProductos(catalogoProductos);
        return;
    }
    const fil = catalogoProductos.filter(p => 
        p.nombre.toLowerCase().includes(q) || 
        (p.descripcion && p.descripcion.toLowerCase().includes(q))
    );
    renderProductos(fil);
}

function renderProductos(productos) {
    const grid = document.getElementById('gridProductos');
    if (!grid) return;

    if (productos.length === 0) {
        grid.innerHTML = '<div class="col-12 text-center py-5 text-muted">No se encontraron productos disponibles</div>';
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

        let sabBadge = '';
        if (tieneSabores) {
            const regTxt = (p.tipo_sabores === '1') ? '1 sabor' : ((p.tipo_sabores === '2') ? '2 sabores' : 'Multisabor');
            sabBadge = `<span class="badge bg-warning-subtle text-warning-emphasis border" style="font-size: 0.65rem;"><i class="fa-solid fa-pizza-slice me-1"></i>${regTxt}</span>`;
        }

        let stockBadge = '';
        if (esInv) {
            if (sinStock) {
                stockBadge = `<span class="badge bg-danger-subtle text-danger border" style="font-size: 0.65rem;">Agotado (0)</span>`;
            } else if (stockActual <= stockMinimo) {
                stockBadge = `<span class="badge bg-warning-subtle text-warning-emphasis border" style="font-size: 0.65rem;"><i class="fa-solid fa-triangle-exclamation me-1"></i>Stock: ${stockActual}</span>`;
            } else {
                stockBadge = `<span class="badge bg-info-subtle text-info-emphasis border" style="font-size: 0.65rem;"><i class="fa-solid fa-boxes-stacked me-1"></i>Stock: ${stockActual}</span>`;
            }
        }

        const clickAction = isAgotado 
            ? `posToast('Producto agotado', 'error')` 
            : (tieneSabores ? `abrirModalSabores(${p.id})` : `agregarItemAComanda(${p.id})`);

        html += `
            <div class="col-6 col-sm-4 col-md-3 col-xl-3">
                <div class="card h-100 prod-card ${isAgotado ? 'agotado' : ''}" onclick="${clickAction}">
                    <div class="card-body p-2 d-flex flex-column">
                        <div class="prod-img-box">
                            ${p.imagen ? `<img src="${p.imagen}" alt="${escapeHtml(p.nombre)}">` : `<i class="fa-solid ${p.categoria_icono || 'fa-utensils'} fs-1 text-secondary opacity-50"></i>`}
                            <span class="position-absolute top-0 end-0 m-1 badge ${isAgotado ? 'bg-danger text-white' : 'bg-success text-white'}" style="font-size: 0.62rem;">
                                ${isAgotado ? 'Agotado' : 'Disponible'}
                            </span>
                        </div>
                        <div class="d-flex align-items-center justify-content-between gap-1 mb-1">
                            <span class="badge bg-light text-secondary border small text-truncate" style="font-size: 0.65rem;">
                                ${escapeHtml(p.categoria_nombre)}
                            </span>
                            <div class="d-flex gap-1">${sabBadge} ${stockBadge}</div>
                        </div>
                        <h6 class="fw-bold mb-1 text-truncate" title="${escapeHtml(p.nombre)}">${escapeHtml(p.nombre)}</h6>
                        <div class="mt-auto d-flex align-items-center justify-content-between pt-1">
                            <strong class="text-pos-primary">${MONEDA} ${numberFormat(p.precio)}</strong>
                            <button type="button" class="btn btn-sm btn-light border p-1" style="width: 28px; height: 28px;">
                                <i class="fa-solid fa-plus text-secondary"></i>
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
function abrirModalSabores(prodId) {
    const prod = catalogoProductos.find(p => p.id === prodId);
    if (!prod) return;

    productoParaSabores = prod;
    saboresSeleccionadosTemp = [];

    const tipoRegla = prod.tipo_sabores || 'multi';
    let maxPermitido = 999;
    let labelRegla = 'Multisabor (Elige todos los que desees)';

    if (tipoRegla === '1') {
        maxPermitido = 1;
        labelRegla = '1 Sabor (Elige 1 opción)';
    } else if (tipoRegla === '2') {
        maxPermitido = 2;
        labelRegla = '2 Sabores / Mitad y Mitad (Elige hasta 2 opciones)';
    }

    document.getElementById('modalSaboresTitulo').textContent = prod.nombre;
    document.getElementById('modalSaboresReglaBadge').textContent = labelRegla;
    document.getElementById('modalSaboresReglaBadge').setAttribute('data-max', maxPermitido);

    renderSaboresEnModal();
    actualizarContadorSaboresModal();

    const modal = new bootstrap.Modal(document.getElementById('modalSeleccionSabores'));
    modal.show();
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

    agregarItemAComanda(productoParaSabores.id, saboresSeleccionadosTemp.join(', '));
    bootstrap.Modal.getInstance(document.getElementById('modalSeleccionSabores'))?.hide();
}

// -----------------------------------------------------------------
// GESTIÓN DE LA COMANDA ACTIVA
// -----------------------------------------------------------------
function agregarItemAComanda(prodId, saboresStr = '') {
    const prod = catalogoProductos.find(p => p.id === prodId);
    if (!prod) return;

    // Buscar si ya existe el mismo ítem con exactamente los mismos sabores
    const existente = comanda.items.find(i => i.productoId === prodId && (i.sabores || '') === (saboresStr || ''));
    if (existente) {
        existente.cantidad++;
    } else {
        comanda.items.push({
            productoId: prod.id,
            nombre: prod.nombre,
            precio: parseFloat(prod.precio),
            cantidad: 1,
            sabores: saboresStr,
            notas: ''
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
        confirmButtonColor: 'var(--pos-primary)'
    }).then(res => {
        if (res.isConfirmed) {
            comanda.items[idx].notas = res.value || '';
            renderComanda();
        }
    });
}

function renderComanda() {
    const list = document.getElementById('comandaItemsList');
    if (!list) return;

    if (comanda.items.length === 0) {
        list.innerHTML = '<div class="text-center py-5 text-muted small"><i class="fa-solid fa-cart-shopping fs-3 mb-2 d-block opacity-25"></i>No hay productos en la comanda</div>';
        actualizarTotalesComanda(0);
        return;
    }

    let subtotal = 0;
    let html = '';
    comanda.items.forEach((it, idx) => {
        const itemTot = it.cantidad * it.precio;
        subtotal += itemTot;

        html += `
            <div class="p-2 border-bottom">
                <div class="d-flex align-items-center justify-content-between mb-1">
                    <strong class="small text-truncate" style="max-width: 170px;">${escapeHtml(it.nombre)}</strong>
                    <span class="small fw-bold">${MONEDA} ${numberFormat(itemTot)}</span>
                </div>
                ${it.sabores ? `<small class="text-warning-emphasis d-block mb-1" style="font-size: 0.72rem;"><i class="fa-solid fa-pizza-slice me-1"></i>${escapeHtml(it.sabores)}</small>` : ''}
                ${it.notas ? `<small class="text-muted fst-italic d-block mb-1" style="font-size: 0.72rem;"><i class="fa-solid fa-note-sticky me-1"></i>${escapeHtml(it.notas)}</small>` : ''}
                <div class="d-flex align-items-center justify-content-between">
                    <div class="btn-group btn-group-sm">
                        <button type="button" class="btn btn-outline-secondary py-0 px-2" onclick="cambiarCantidadItem(${idx}, -1)">-</button>
                        <span class="btn btn-light py-0 px-2 fw-bold disabled" style="color: inherit;">${it.cantidad}</span>
                        <button type="button" class="btn btn-outline-secondary py-0 px-2" onclick="cambiarCantidadItem(${idx}, 1)">+</button>
                    </div>
                    <div class="d-flex gap-1">
                        <button type="button" class="btn btn-sm btn-link text-secondary p-0" onclick="editarNotasItem(${idx})" title="Notas">
                            <i class="fa-solid fa-pen-to-square"></i>
                        </button>
                        <button type="button" class="btn btn-sm btn-link text-danger p-0" onclick="eliminarItemComanda(${idx})" title="Eliminar">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            </div>
        `;
    });

    list.innerHTML = html;
    actualizarTotalesComanda(subtotal);
}

function actualizarTotalesComanda(subtotal) {
    const propinaSugerida = subtotal * 0.10;
    const total = subtotal;

    document.getElementById('lblComandaSubtotal').textContent = `${MONEDA} ${numberFormat(subtotal)}`;
    document.getElementById('lblComandaPropina').textContent = `${MONEDA} ${numberFormat(propinaSugerida)}`;
    document.getElementById('lblComandaTotal').textContent = `${MONEDA} ${numberFormat(total)}`;

    const btn = document.getElementById('btnEnviarComanda');
    if (btn) btn.disabled = (comanda.items.length === 0);
}

async function enviarComandaACocina() {
    if (comanda.items.length === 0) {
        posAlert('La comanda debe tener al menos un ítem');
        return;
    }

    if (comanda.tipoPedido === 'mesa') {
        const mesaSelect = document.getElementById('comandaMesaSelect');
        if (!mesaSelect.value) {
            posAlert('Debes seleccionar una mesa para pedidos en salón');
            return;
        }
        comanda.mesaId = parseInt(mesaSelect.value);
    } else if (comanda.tipoPedido === 'llevar') {
        const nom = document.getElementById('inputClienteLlevar').value.trim();
        if (!nom) {
            posAlert('Ingresa el nombre del cliente para el pedido para llevar');
            return;
        }
        comanda.clienteNombre = nom;
        comanda.telefonoCliente = document.getElementById('inputTelLlevar').value.trim();
    } else if (comanda.tipoPedido === 'domicilio') {
        const nom = document.getElementById('inputClienteLlevar').value.trim();
        const dir = document.getElementById('inputDirDomicilio').value.trim();
        if (!nom) {
            posAlert('Ingresa el nombre del cliente');
            return;
        }
        if (!dir) {
            posAlert('La dirección de entrega es obligatoria para domicilios');
            return;
        }
        comanda.clienteNombre = nom;
        comanda.telefonoCliente = document.getElementById('inputTelLlevar').value.trim();
        comanda.direccionEntrega = dir;
    }

    comanda.notas = document.getElementById('inputNotasGenerales').value.trim();

    let total = 0;
    comanda.items.forEach(i => { total += (i.cantidad * i.precio); });

    const payload = {
        tipo_pedido: comanda.tipoPedido,
        mesa_id: comanda.mesaId,
        usuario_id: Auth.obtenerUsuarioActual()?.id || 1,
        cliente_nombre: comanda.clienteNombre,
        telefono_cliente: comanda.telefonoCliente,
        direccion_entrega: comanda.direccionEntrega,
        total: total,
        notas: comanda.notas,
        items: comanda.items.map(i => ({
            producto_id: i.productoId,
            cantidad: i.cantidad,
            precio: i.precio,
            sabores: i.sabores,
            notas: i.notas
        }))
    };

    const btn = document.getElementById('btnEnviarComanda');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Enviando a cocina...';

    const res = await DB.crearPedido(payload);
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-fire-burner me-2"></i> Confirmar Pedido / Enviar a Cocina';

    if (res.success) {
        Swal.fire({
            title: '¡Comanda Enviada!',
            html: `El pedido <b>#${res.pedido_id}</b> fue enviado a cocina con éxito.<br><b>Total:</b> ${MONEDA} ${numberFormat(total)}`,
            icon: 'success',
            showCancelButton: true,
            confirmButtonColor: 'var(--pos-primary)',
            confirmButtonText: 'Ir a Mesas',
            cancelButtonText: 'Continuar Comandando'
        }).then(r => {
            if (r.isConfirmed) {
                window.location.href = 'mesas.html';
            }
        });

        // Limpiar comanda
        comanda.items = [];
        document.getElementById('inputNotasGenerales').value = '';
        renderComanda();
    } else {
        posAlert(res.error || 'Error al enviar la comanda');
    }
}

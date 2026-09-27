/**
 * INVENTARIO, COMPRAS Y KARDEX CONTROLLER (inventario.js)
 * KPIs financieros, facturas de compras masivas, ajustes y trazabilidad
 */

let catalogoInventario = [];
let historialCompras = [];
let movimientosKardex = [];

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin'])) return;

    UI.renderSidebar('inventario');
    document.getElementById('paginaTituloDisplay').textContent = 'Inventario y Facturas de Compra';

    await cargarTodoElInventario();
});

async function cargarTodoElInventario() {
    await cargarExistencias();
    await cargarHistorialCompras();
    await cargarMovimientosKardex();
}

async function cargarExistencias() {
    const prods = await DB.obtenerProductos();
    catalogoInventario = prods.filter(p => p.es_inventariable);

    // Calcular KPIs
    let totalItems = catalogoInventario.length;
    let valorTotal = 0;
    let stockBajo = 0;
    let agotados = 0;

    catalogoInventario.forEach(p => {
        const stock = parseInt(p.stock_actual || 0);
        const costo = parseFloat(p.costo_unitario || 0);
        valorTotal += (stock * costo);

        if (stock <= 0) {
            agotados++;
        } else if (stock <= parseInt(p.stock_minimo || 5)) {
            stockBajo++;
        }
    });

    document.getElementById('kpiTotalInventariables').textContent = totalItems;
    document.getElementById('kpiValorInventario').textContent = `${MONEDA} ${numberFormat(valorTotal)}`;
    document.getElementById('kpiStockBajo').textContent = stockBajo;
    document.getElementById('kpiAgotados').textContent = agotados;

    renderTablaStock(catalogoInventario);
    poblarSelectProductosAjuste();
}

function renderTablaStock(productos) {
    const tbody = document.getElementById('tablaStockBody');
    if (!tbody) return;

    if (productos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted">No hay productos inventariables registrados</td></tr>';
        return;
    }

    let html = '';
    productos.forEach(p => {
        const stock = parseInt(p.stock_actual || 0);
        const stockMin = parseInt(p.stock_minimo || 5);
        const costo = parseFloat(p.costo_unitario || 0);
        const precio = parseFloat(p.precio || 0);
        const valorTotalProd = stock * costo;
        const margen = precio > 0 ? (((precio - costo) / precio) * 100).toFixed(1) : 0;

        let badgeStock = '';
        if (stock <= 0) {
            badgeStock = '<span class="badge bg-danger">Agotado (0)</span>';
        } else if (stock <= stockMin) {
            badgeStock = `<span class="badge bg-warning text-dark"><i class="fa-solid fa-triangle-exclamation me-1"></i>Bajo (${stock})</span>`;
        } else {
            badgeStock = `<span class="badge bg-success">${stock} unid.</span>`;
        }

        html += `
            <tr>
                <td><strong>${escapeHtml(p.nombre)}</strong></td>
                <td><span class="badge bg-light text-secondary border">${escapeHtml(p.categoria_nombre)}</span></td>
                <td>${MONEDA} ${numberFormat(costo)}</td>
                <td>${MONEDA} ${numberFormat(precio)}</td>
                <td><span class="badge bg-success-subtle text-success">${margen}%</span></td>
                <td>${badgeStock}</td>
                <td><strong>${MONEDA} ${numberFormat(valorTotalProd)}</strong></td>
                <td class="text-end">
                    <button type="button" class="btn btn-sm btn-outline-primary py-0 px-2" onclick="abrirAjusteParaProducto(${p.id}, '${escapeHtml(p.nombre)}', ${stock})" title="Ajustar Stock">
                        <i class="fa-solid fa-sliders me-1"></i>Ajustar
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

// -----------------------------------------------------------------
// FACTURAS DE COMPRA (INGRESO MULTI-PRODUCTO)
// -----------------------------------------------------------------
let facturaItems = [];

function abrirModalFacturaCompra() {
    facturaItems = [];
    document.getElementById('formFacturaCompra').reset();
    document.getElementById('facturaFechaInput').value = new Date().toISOString().split('T')[0];

    // Agregar primera fila vacía
    agregarFilaFactura();

    new bootstrap.Modal(document.getElementById('modalFacturaCompra')).show();
}

function agregarFilaFactura() {
    facturaItems.push({ producto_id: '', cantidad: 1, costo_unitario: 0 });
    renderFilasFactura();
}

function eliminarFilaFactura(idx) {
    facturaItems.splice(idx, 1);
    if (facturaItems.length === 0) {
        facturaItems.push({ producto_id: '', cantidad: 1, costo_unitario: 0 });
    }
    renderFilasFactura();
}

function renderFilasFactura() {
    const tbody = document.getElementById('facturaItemsBody');
    if (!tbody) return;

    let html = '';
    facturaItems.forEach((it, idx) => {
        let optProds = '<option value="">-- Seleccionar Producto --</option>';
        catalogoInventario.forEach(p => {
            const isSel = (parseInt(it.producto_id) === p.id) ? 'selected' : '';
            optProds += `<option value="${p.id}" ${isSel}>${escapeHtml(p.nombre)} (Stock actual: ${p.stock_actual})</option>`;
        });

        const subtotal = (parseInt(it.cantidad || 0) * parseFloat(it.costo_unitario || 0));

        html += `
            <tr>
                <td>
                    <select class="form-select form-select-sm" onchange="actualizarFilaFactura(${idx}, 'producto_id', this.value)">
                        ${optProds}
                    </select>
                </td>
                <td style="width: 110px;">
                    <input type="number" class="form-control form-control-sm" value="${it.cantidad}" min="1" oninput="actualizarFilaFactura(${idx}, 'cantidad', this.value)">
                </td>
                <td style="width: 140px;">
                    <div class="input-group input-group-sm">
                        <span class="input-group-text">$</span>
                        <input type="number" class="form-control" value="${it.costo_unitario}" min="0" oninput="actualizarFilaFactura(${idx}, 'costo_unitario', this.value)">
                    </div>
                </td>
                <td class="text-end fw-semibold small" style="width: 130px;">
                    ${MONEDA} ${numberFormat(subtotal)}
                </td>
                <td class="text-end" style="width: 50px;">
                    <button type="button" class="btn btn-sm btn-link text-danger p-0" onclick="eliminarFilaFactura(${idx})">
                        <i class="fa-solid fa-trash"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    calcularTotalFactura();
}

function actualizarFilaFactura(idx, campo, val) {
    if (!facturaItems[idx]) return;

    if (campo === 'producto_id') {
        facturaItems[idx].producto_id = val;
        // Autocompletar costo_unitario actual si está en 0
        if (!facturaItems[idx].costo_unitario || facturaItems[idx].costo_unitario == 0) {
            const p = catalogoInventario.find(x => x.id === parseInt(val));
            if (p) facturaItems[idx].costo_unitario = p.costo_unitario || 0;
        }
    } else if (campo === 'cantidad') {
        facturaItems[idx].cantidad = Math.max(1, parseInt(val || 1));
    } else if (campo === 'costo_unitario') {
        facturaItems[idx].costo_unitario = Math.max(0, parseFloat(val || 0));
    }

    renderFilasFactura();
}

function calcularTotalFactura() {
    let tot = 0;
    facturaItems.forEach(it => {
        tot += (parseInt(it.cantidad || 0) * parseFloat(it.costo_unitario || 0));
    });
    document.getElementById('lblFacturaGranTotal').textContent = `${MONEDA} ${numberFormat(tot)}`;
}

async function guardarFacturaCompra(e) {
    e.preventDefault();

    const validItems = facturaItems.filter(i => i.producto_id && parseInt(i.cantidad) > 0);
    if (validItems.length === 0) {
        posAlert('Debes agregar al menos un producto con cantidad válida');
        return;
    }

    const payload = {
        numero_factura: document.getElementById('facturaNumInput').value.trim(),
        proveedor: document.getElementById('facturaProveedorInput').value.trim(),
        fecha_compra: document.getElementById('facturaFechaInput').value,
        notas: document.getElementById('facturaNotasInput').value.trim(),
        usuario_id: Auth.obtenerUsuarioActual()?.id || 1,
        items: validItems
    };

    const btn = document.getElementById('btnGuardarFacturaSubmit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando e incrementando stock...';

    const res = await DB.guardarFacturaCompra(payload);
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1"></i> Guardar Factura e Incrementar Stock';

    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalFacturaCompra'))?.hide();
        Swal.fire({
            title: '¡Factura Registrada!',
            html: `Se incrementaron las existencias y costos.<br><b>Total Factura: ${MONEDA} ${numberFormat(res.total)}</b>`,
            icon: 'success',
            confirmButtonColor: 'var(--pos-primary)'
        });
        await cargarTodoElInventario();
    } else {
        posAlert(res.error || 'No se pudo guardar la factura');
    }
}

// -----------------------------------------------------------------
// AJUSTES RÁPIDOS DE STOCK
// -----------------------------------------------------------------
function poblarSelectProductosAjuste() {
    const sel = document.getElementById('ajuste_producto_id');
    if (!sel) return;

    let html = '<option value="">-- Seleccionar producto para ajuste --</option>';
    catalogoInventario.forEach(p => {
        html += `<option value="${p.id}" data-stock="${p.stock_actual}">${escapeHtml(p.nombre)} (Stock actual: ${p.stock_actual})</option>`;
    });
    sel.innerHTML = html;
}

function abrirAjusteParaProducto(id, nombre, stock) {
    const modal = new bootstrap.Modal(document.getElementById('modalAjusteStock'));
    document.getElementById('ajuste_producto_id').value = id;
    document.getElementById('ajuste_stock_actual_display').textContent = stock;
    document.getElementById('ajuste_nuevo_stock').value = stock;
    calcularDiferenciaAjuste();
    modal.show();
}

function actualizarInfoProductoAjuste() {
    const sel = document.getElementById('ajuste_producto_id');
    const opt = sel.options[sel.selectedIndex];
    const stock = opt ? parseInt(opt.getAttribute('data-stock') || 0) : 0;
    document.getElementById('ajuste_stock_actual_display').textContent = stock;
    calcularDiferenciaAjuste();
}

function calcularDiferenciaAjuste() {
    const actual = parseInt(document.getElementById('ajuste_stock_actual_display').textContent || 0);
    const nuevo = parseInt(document.getElementById('ajuste_nuevo_stock').value || 0);
    const diff = nuevo - actual;

    document.getElementById('ajuste_stock_nuevo_display').textContent = nuevo;
    const diffElem = document.getElementById('ajuste_diferencia_display');

    if (diff > 0) {
        diffElem.textContent = `+${diff}`;
        diffElem.className = 'fs-5 fw-bold text-success';
    } else if (diff < 0) {
        diffElem.textContent = `${diff}`;
        diffElem.className = 'fs-5 fw-bold text-danger';
    } else {
        diffElem.textContent = '0';
        diffElem.className = 'fs-5 fw-bold text-secondary';
    }
}

async function guardarAjusteStock(e) {
    e.preventDefault();
    const prodId = parseInt(document.getElementById('ajuste_producto_id').value || 0);
    const nuevoStock = parseInt(document.getElementById('ajuste_nuevo_stock').value || 0);
    const motivoSel = document.getElementById('ajuste_motivo_select').value;
    const motivo = (motivoSel === 'otro') ? document.getElementById('ajuste_motivo_personalizado').value.trim() : motivoSel;

    if (!prodId) { posAlert('Selecciona un producto'); return; }
    if (!motivo) { posAlert('Especifica el motivo del ajuste'); return; }

    const res = await DB.ajustarStock(prodId, nuevoStock, motivo, Auth.obtenerUsuarioActual()?.id);
    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalAjusteStock'))?.hide();
        posToast(res.message, 'success');
        await cargarTodoElInventario();
    } else {
        posAlert(res.error || 'Error al aplicar ajuste');
    }
}

// -----------------------------------------------------------------
// HISTORIAL DE COMPRAS Y KARDEX
// -----------------------------------------------------------------
async function cargarHistorialCompras() {
    historialCompras = await DB.obtenerCompras();
    const tbody = document.getElementById('tablaComprasBody');
    if (!tbody) return;

    if (historialCompras.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" class="text-center py-4 text-muted">No se han registrado facturas de compra</td></tr>';
        return;
    }

    let html = '';
    historialCompras.forEach(c => {
        html += `
            <tr>
                <td><strong>#${c.id}</strong></td>
                <td>${c.fecha_compra}</td>
                <td><span class="badge bg-light text-dark border">${escapeHtml(c.numero_factura || 'S/N')}</span></td>
                <td>${escapeHtml(c.proveedor || 'Sin especificar')}</td>
                <td>${c.compra_detalles?.length || 0} producto(s)</td>
                <td><strong class="text-success">${MONEDA} ${numberFormat(c.total)}</strong></td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

async function cargarMovimientosKardex() {
    movimientosKardex = await DB.obtenerKardex();
    const tbody = document.getElementById('tablaKardexBody');
    if (!tbody) return;

    if (movimientosKardex.length === 0) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">No hay movimientos en el Kardex</td></tr>';
        return;
    }

    let html = '';
    movimientosKardex.forEach(m => {
        let badgeTipo = '';
        if (m.tipo === 'entrada_compra') {
            badgeTipo = '<span class="badge bg-success-subtle text-success"><i class="fa-solid fa-plus me-1"></i>Compra</span>';
        } else if (m.tipo === 'salida_venta') {
            badgeTipo = '<span class="badge bg-danger-subtle text-danger"><i class="fa-solid fa-minus me-1"></i>Venta</span>';
        } else if (m.tipo === 'anulacion') {
            badgeTipo = '<span class="badge bg-info-subtle text-info"><i class="fa-solid fa-rotate-left me-1"></i>Anulación</span>';
        } else {
            badgeTipo = '<span class="badge bg-warning-subtle text-warning-emphasis"><i class="fa-solid fa-sliders me-1"></i>Ajuste</span>';
        }

        html += `
            <tr>
                <td><small class="text-muted">${new Date(m.creado_en).toLocaleString()}</small></td>
                <td><strong>${escapeHtml(m.productos?.nombre || 'Producto')}</strong></td>
                <td>${badgeTipo}</td>
                <td>${m.stock_anterior}</td>
                <td><strong>${m.cantidad}</strong></td>
                <td class="fw-bold">${m.stock_nuevo}</td>
                <td><small class="text-muted">${escapeHtml(m.motivo || '')}</small></td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

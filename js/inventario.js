/**
 * INVENTARIO, COMPRAS Y KARDEX CONTROLLER (inventario.js)
 * Control de existencias, cálculo de márgenes, actualización masiva por facturas de compra
 * y trazabilidad en Kardex con frontend moderno alineado a ventas.
 */

const numberFormat = window.numberFormat || ((n) => Number(n || 0).toLocaleString('es-CO'));
const escapeHtml = window.escapeHtml || ((str) => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
const MONEDA = window.MONEDA || '$';

// Estado global en memoria
let catalogoCompleto = [];
let productosFiltrados = [];
let todasLasCategorias = [];

// Paginación Tab 1 (Stock)
let paginaStockActual = 1;
let stockPorPagina = 10;

// Paginación Tab 2 (Compras)
let todasLasCompras = [];
let paginaComprasActual = 1;
let comprasPorPagina = 10;

// Paginación Tab 3 (Kardex)
let todosLosKardex = [];
let paginaKardexActual = 1;
let kardexPorPagina = 10;

// Estado del Modal de Factura Masiva
let facturaItems = [];

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero'])) return;

    UI.renderSidebar('inventario');
    const tit = document.getElementById('paginaTituloDisplay');
    if (tit) tit.textContent = 'Inventario y Control de Stock';

    await cargarCategoriasFiltro();
    await cargarTodoElInventario();
});

// -----------------------------------------------------------------
// 1. CARGA INICIAL Y KPIS
// -----------------------------------------------------------------
async function cargarCategoriasFiltro() {
    try {
        todasLasCategorias = await DB.obtenerCategorias();
        const sel = document.getElementById('filtroCategoriaStock');
        if (!sel) return;

        let opts = '<option value="">Todas las Categorías</option>';
        (todasLasCategorias || []).forEach(c => {
            opts += `<option value="${c.id}">${escapeHtml(c.nombre)}</option>`;
        });
        sel.innerHTML = opts;
    } catch (e) {
        console.warn('Error cargando categorías para filtro:', e);
    }
}

async function cargarTodoElInventario() {
    await Promise.all([
        cargarExistencias(),
        cargarHistorialCompras(),
        cargarMovimientosKardex()
    ]);
}

async function cargarExistencias() {
    const tbody = document.getElementById('tablaStockBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando existencias y costos...</td></tr>';
    }

    const prods = await DB.obtenerProductos();
    catalogoCompleto = prods || [];

    // Calcular KPIs (solo sobre productos inventariables)
    const inventariables = catalogoCompleto.filter(p => p.es_inventariable);
    let valorTotal = 0;
    let stockBajo = 0;
    let agotados = 0;

    inventariables.forEach(p => {
        const stock = parseInt(p.stock_actual || 0);
        const costo = parseFloat(p.costo_unitario || 0);
        const stockMin = parseInt(p.stock_minimo || 5);

        valorTotal += (stock * costo);

        if (stock <= 0) {
            agotados++;
        } else if (stock <= stockMin) {
            stockBajo++;
        }
    });

    const lblVal = document.getElementById('kpiValorInventario');
    const lblTot = document.getElementById('kpiTotalInventariables');
    const lblBajo = document.getElementById('kpiStockBajo');
    const lblAgot = document.getElementById('kpiAgotados');

    if (lblVal) lblVal.textContent = `${MONEDA} ${numberFormat(valorTotal)}`;
    if (lblTot) lblTot.textContent = `${inventariables.length} de ${catalogoCompleto.length}`;
    if (lblBajo) lblBajo.textContent = stockBajo;
    if (lblAgot) lblAgot.textContent = agotados;

    filtrarInventario();
}

// -----------------------------------------------------------------
// 2. FILTRADO Y TABLA DE STOCK CON PAGINADOR
// -----------------------------------------------------------------
function filtrarInventario() {
    const texto = (document.getElementById('filtroBuscarStock')?.value || '').toLowerCase().trim();
    const catId = document.getElementById('filtroCategoriaStock')?.value || '';
    const estado = document.getElementById('filtroEstadoStock')?.value || 'inventariables';

    productosFiltrados = catalogoCompleto.filter(p => {
        // Filtro por texto
        const matchText = !texto ||
            (p.nombre || '').toLowerCase().includes(texto) ||
            (p.categoria_nombre || '').toLowerCase().includes(texto);
        if (!matchText) return false;

        // Filtro por categoría
        if (catId && String(p.categoria_id) !== String(catId)) return false;

        // Filtro por estado
        const stock = parseInt(p.stock_actual || 0);
        const min = parseInt(p.stock_minimo || 5);

        if (estado === 'inventariables') {
            return p.es_inventariable;
        } else if (estado === 'stock_bajo') {
            return p.es_inventariable && (stock <= min) && (stock > 0);
        } else if (estado === 'agotados') {
            return p.es_inventariable && (stock <= 0);
        } else if (estado === 'todos') {
            return true; // Todos los productos del catálogo
        }

        return true;
    });

    paginaStockActual = 1;
    renderizarPaginaStock(paginaStockActual);
}

function renderizarPaginaStock(pagina) {
    const tbody = document.getElementById('tablaStockBody');
    if (!tbody) return;

    if (productosFiltrados.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-boxes-stacked fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No se encontraron productos con los filtros aplicados.
                </td>
            </tr>
        `;
        actualizarPaginadorStock(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = productosFiltrados.length;
    const totalPaginas = Math.ceil(totalRegistros / stockPorPagina);
    paginaStockActual = Math.max(1, Math.min(pagina, totalPaginas));

    const inicio = (paginaStockActual - 1) * stockPorPagina;
    const fin = Math.min(inicio + stockPorPagina, totalRegistros);
    const productosPagina = productosFiltrados.slice(inicio, fin);

    let html = '';
    productosPagina.forEach(p => {
        const stock = parseInt(p.stock_actual || 0);
        const stockMin = parseInt(p.stock_minimo || 5);
        const costo = parseFloat(p.costo_unitario || 0);
        const precio = parseFloat(p.precio || 0);
        const valorTotalProd = stock * costo;

        // Margen de ganancia
        let margenHtml = '<span class="text-muted small">-</span>';
        if (precio > 0) {
            const ganancia = precio - costo;
            const pct = ((ganancia / precio) * 100).toFixed(1);
            if (pct >= 40) {
                margenHtml = `<span class="badge bg-success-subtle text-success border border-success-subtle fw-bold">${pct}%</span>`;
            } else if (pct > 0) {
                margenHtml = `<span class="badge bg-info-subtle text-info border border-info-subtle fw-semibold">${pct}%</span>`;
            } else {
                margenHtml = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle fw-bold">${pct}%</span>`;
            }
        }

        // Badge de Existencias
        let badgeStock = '';
        if (!p.es_inventariable) {
            badgeStock = '<span class="badge bg-light text-secondary border px-2 py-1 rounded-2"><i class="fa-solid fa-eye-slash me-1"></i>No inventariable</span>';
        } else if (stock <= 0) {
            badgeStock = '<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2.5 py-1.5 rounded-pill fw-bold"><i class="fa-solid fa-ban me-1"></i>Agotado (0)</span>';
        } else if (stock <= stockMin) {
            badgeStock = `<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2.5 py-1.5 rounded-pill fw-bold"><i class="fa-solid fa-triangle-exclamation me-1"></i>Bajo (${stock})</span>`;
        } else {
            badgeStock = `<span class="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1.5 rounded-pill fw-bold"><i class="fa-solid fa-check me-1"></i>${stock} unid.</span>`;
        }

        // Costo Unitario display
        let costoDisplay = '';
        if (costo > 0) {
            costoDisplay = `<strong class="text-dark">${MONEDA} ${numberFormat(costo)}</strong>`;
        } else {
            costoDisplay = '<span class="badge bg-light text-muted border px-2 py-1 rounded-2">Sin costo</span>';
        }

        // Botón de Acción
        const btnAccion = p.es_inventariable
            ? `<button type="button" class="btn btn-sm btn-outline-primary py-1 px-2.5 rounded-2 d-inline-flex align-items-center gap-1.5 fw-semibold shadow-xs" onclick="abrirModalEditarCostoStock(${p.id})" title="Editar Costo y Stock">
                   <i class="fa-solid fa-pen-to-square"></i>
                   <span>Editar</span>
               </button>`
            : `<button type="button" class="btn btn-sm btn-outline-success py-1 px-2.5 rounded-2 d-inline-flex align-items-center gap-1.5 fw-semibold shadow-xs" onclick="abrirModalEditarCostoStock(${p.id})" title="Activar control de inventario">
                   <i class="fa-solid fa-plus"></i>
                   <span>Activar</span>
               </button>`;

        html += `
            <tr>
                <td class="ps-3">
                    <div class="fw-bold text-dark lh-sm">${escapeHtml(p.nombre)}</div>
                    <small class="text-secondary" style="font-size: 0.78rem;">ID: #${p.id}</small>
                </td>
                <td>
                    <span class="badge bg-light text-secondary border px-2 py-1 rounded-2">${escapeHtml(p.categoria_nombre || 'General')}</span>
                </td>
                <td class="text-end">${costoDisplay}</td>
                <td class="text-end fw-semibold text-secondary">${MONEDA} ${numberFormat(precio)}</td>
                <td class="text-center">${margenHtml}</td>
                <td class="text-center">${badgeStock}</td>
                <td class="text-end"><strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(valorTotalProd)}</strong></td>
                <td class="text-end pe-3">${btnAccion}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorStock(inicio + 1, fin, totalRegistros, paginaStockActual, totalPaginas);
}

function actualizarPaginadorStock(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorStockInfo');
    const ulPag = document.getElementById('ulPaginacionStock');

    if (lblInfo) {
        if (total === 0) {
            lblInfo.textContent = 'Mostrando 0 a 0 de 0 productos';
        } else {
            lblInfo.textContent = `Mostrando ${desde} a ${hasta} de ${total} productos`;
        }
    }

    if (!ulPag) return;

    if (total === 0) {
        ulPag.innerHTML = `
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-left small"></i></span></li>
            <li class="page-item active"><span class="page-link">1</span></li>
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-right small"></i></span></li>
        `;
        return;
    }

    let itemsHtml = '';
    const prevDisabled = paginaActual <= 1 ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${prevDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaStock(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
                <i class="fa-solid fa-chevron-left small"></i>
            </a>
        </li>
    `;

    if (totalPaginas <= 1) {
        itemsHtml += `<li class="page-item active"><span class="page-link">1</span></li>`;
    } else {
        for (let i = 1; i <= totalPaginas; i++) {
            if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
                const active = (i === paginaActual) ? 'active' : '';
                itemsHtml += `
                    <li class="page-item ${active}">
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaStock(${i})">${i}</a>
                    </li>
                `;
            } else if (i === paginaActual - 2 || i === paginaActual + 2) {
                itemsHtml += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }
        }
    }

    const nextDisabled = paginaActual >= totalPaginas ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${nextDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaStock(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaStock(nuevaPagina) {
    renderizarPaginaStock(nuevaPagina);
}

function cambiarStockPorPagina(nuevoLimite) {
    stockPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaStockActual = 1;
    renderizarPaginaStock(paginaStockActual);
}

// -----------------------------------------------------------------
// 3. FACTURAS DE COMPRA (ACTUALIZACIÓN MASIVA DE INVENTARIO Y COSTOS)
// -----------------------------------------------------------------
function abrirModalFacturaCompra() {
    facturaItems = [];
    document.getElementById('formFacturaCompra').reset();
    document.getElementById('facturaFechaInput').value = new Date().toISOString().split('T')[0];

    // Iniciar con una primera fila vacía
    agregarFilaFactura();

    new bootstrap.Modal(document.getElementById('modalFacturaCompra')).show();
}

function agregarFilaFactura() {
    facturaItems.push({
        producto_id: '',
        cantidad: 1,
        costo_unitario: 0
    });
    renderFilasFactura();
}

function cargarTodosLosInventariablesAFactura() {
    const inventariables = catalogoCompleto.filter(p => p.es_inventariable);
    if (inventariables.length === 0) {
        posAlert('No tienes productos marcados como inventariables todavía.');
        return;
    }

    facturaItems = inventariables.map(p => ({
        producto_id: p.id,
        cantidad: 1,
        costo_unitario: parseFloat(p.costo_unitario || 0)
    }));

    renderFilasFactura();
    posToast(`Se cargaron ${facturaItems.length} productos inventariables a la factura`, 'info');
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
        const prodSeleccionado = catalogoCompleto.find(p => p.id === parseInt(it.producto_id));
        const stockActual = prodSeleccionado ? parseInt(prodSeleccionado.stock_actual || 0) : 0;
        const cant = parseInt(it.cantidad || 0);
        const costo = parseFloat(it.costo_unitario || 0);
        const subtotal = cant * costo;
        const nuevoStock = stockActual + cant;

        // Opciones de productos
        let optProds = '<option value="">-- Seleccionar Producto --</option>';
        catalogoCompleto.forEach(p => {
            const isSel = (parseInt(it.producto_id) === p.id) ? 'selected' : '';
            const cActual = parseFloat(p.costo_unitario || 0);
            const stockLabel = p.es_inventariable ? `Stock: ${p.stock_actual}` : 'Sin inventario';
            optProds += `<option value="${p.id}" ${isSel}>${escapeHtml(p.nombre)} (${stockLabel} | Costo actual: ${MONEDA} ${numberFormat(cActual)})</option>`;
        });

        html += `
            <tr>
                <td class="ps-3">
                    <select class="form-select form-select-sm fw-semibold rounded-2" onchange="actualizarFilaFactura(${idx}, 'producto_id', this.value)">
                        ${optProds}
                    </select>
                </td>
                <td class="text-center">
                    <span class="badge bg-light text-secondary border px-2 py-1 rounded-2">${stockActual} unid.</span>
                </td>
                <td style="width: 120px;">
                    <input type="number" class="form-control form-control-sm text-center fw-bold rounded-2" value="${it.cantidad}" min="1" oninput="actualizarFilaFactura(${idx}, 'cantidad', this.value)">
                </td>
                <td style="width: 150px;">
                    <div class="input-group input-group-sm">
                        <span class="input-group-text">$</span>
                        <input type="number" class="form-control text-end fw-bold text-dark rounded-end-2" value="${it.costo_unitario}" min="0" step="any" oninput="actualizarFilaFactura(${idx}, 'costo_unitario', this.value)">
                    </div>
                </td>
                <td class="text-end fw-bold text-dark" style="width: 130px;">
                    ${MONEDA} ${numberFormat(subtotal)}
                </td>
                <td class="text-center" style="width: 120px;">
                    ${it.producto_id ? `<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2 fw-semibold">${nuevoStock} unid.</span>` : '<span class="text-muted">-</span>'}
                </td>
                <td class="text-end pe-3" style="width: 50px;">
                    <button type="button" class="btn btn-sm btn-link text-danger p-0" onclick="eliminarFilaFactura(${idx})" title="Eliminar renglón">
                        <i class="fa-solid fa-trash-can"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    calcularTotalesFactura();
}

function actualizarFilaFactura(idx, campo, val) {
    if (!facturaItems[idx]) return;

    if (campo === 'producto_id') {
        facturaItems[idx].producto_id = val;
        // Autocompletar costo actual si está en 0
        if (!facturaItems[idx].costo_unitario || facturaItems[idx].costo_unitario == 0) {
            const p = catalogoCompleto.find(x => x.id === parseInt(val));
            if (p && p.costo_unitario > 0) {
                facturaItems[idx].costo_unitario = p.costo_unitario;
            }
        }
    } else if (campo === 'cantidad') {
        facturaItems[idx].cantidad = Math.max(1, parseInt(val || 1, 10));
    } else if (campo === 'costo_unitario') {
        facturaItems[idx].costo_unitario = Math.max(0, parseFloat(val || 0));
    }

    renderFilasFactura();
}

function calcularTotalesFactura() {
    let granTotal = 0;
    let totalUnidades = 0;
    let prodsValidos = 0;

    facturaItems.forEach(it => {
        if (it.producto_id && parseInt(it.cantidad || 0) > 0) {
            const cant = parseInt(it.cantidad || 0);
            const costo = parseFloat(it.costo_unitario || 0);
            granTotal += (cant * costo);
            totalUnidades += cant;
            prodsValidos++;
        }
    });

    const lblTotal = document.getElementById('lblFacturaGranTotal');
    const lblResumen = document.getElementById('lblFacturaResumenUnidades');

    if (lblTotal) lblTotal.textContent = `${MONEDA} ${numberFormat(granTotal)}`;
    if (lblResumen) lblResumen.textContent = `${prodsValidos} producto(s) en factura | ${totalUnidades} unidades en total`;
}

async function guardarFacturaCompra(e) {
    e.preventDefault();

    const validItems = facturaItems.filter(i => i.producto_id && parseInt(i.cantidad) > 0);
    if (validItems.length === 0) {
        posAlert('Debes seleccionar al menos un producto con cantidad válida mayor a cero.');
        return;
    }

    const payload = {
        numero_factura: document.getElementById('facturaNumInput').value.trim(),
        proveedor: document.getElementById('facturaProveedorInput').value.trim(),
        fecha_compra: document.getElementById('facturaFechaInput').value || new Date().toISOString().split('T')[0],
        notas: document.getElementById('facturaNotasInput').value.trim(),
        usuario_id: Auth.obtenerUsuarioActual()?.id || 1,
        items: validItems
    };

    const btn = document.getElementById('btnGuardarFacturaSubmit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando y actualizando productos...';

    const res = await DB.guardarFacturaCompra(payload);
    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1.5"></i> Guardar Factura y Actualizar Productos en Lote';

    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalFacturaCompra'))?.hide();
        Swal.fire({
            title: '¡Factura Registrada con Éxito!',
            html: `Se actualizaron <b>${validItems.length} productos</b> en inventario con sus nuevos costos y existencias.<br><br><span class="badge bg-success-subtle text-success fs-6 px-3 py-2">Total Factura: ${MONEDA} ${numberFormat(res.total)}</span>`,
            icon: 'success',
            confirmButtonColor: '#10b981'
        });
        await cargarTodoElInventario();
    } else {
        posAlert(res.error || 'No se pudo guardar la factura de compra');
    }
}

// -----------------------------------------------------------------
// 4. EDICIÓN INDIVIDUAL DE COSTO Y STOCK
// -----------------------------------------------------------------
function abrirModalEditarCostoStock(prodId) {
    const prod = catalogoCompleto.find(p => p.id === parseInt(prodId));
    if (!prod) return;

    document.getElementById('edit_producto_id').value = prod.id;
    document.getElementById('edit_producto_nombre').textContent = prod.nombre;
    document.getElementById('edit_producto_categoria').textContent = prod.categoria_nombre || 'General';
    document.getElementById('edit_producto_precio').textContent = `${MONEDA} ${numberFormat(prod.precio || 0)}`;

    const chkInv = document.getElementById('edit_es_inventariable');
    chkInv.checked = Boolean(prod.es_inventariable);
    toggleCamposInventariable(chkInv.checked);

    document.getElementById('edit_costo_unitario').value = prod.costo_unitario || 0;
    document.getElementById('edit_stock_actual').value = prod.stock_actual || 0;
    document.getElementById('edit_stock_minimo').value = prod.stock_minimo || 5;

    calcularMargenModalEdicion();

    new bootstrap.Modal(document.getElementById('modalEditarCostoStock')).show();
}

function toggleCamposInventariable(activo) {
    const cont = document.getElementById('contenedorCamposInventariables');
    if (cont) {
        cont.style.opacity = activo ? '1' : '0.4';
        cont.querySelectorAll('input, select').forEach(el => {
            el.disabled = !activo;
        });
    }
}

function calcularMargenModalEdicion() {
    const prodId = parseInt(document.getElementById('edit_producto_id').value);
    const prod = catalogoCompleto.find(p => p.id === prodId);
    if (!prod) return;

    const precio = parseFloat(prod.precio || 0);
    const costo = parseFloat(document.getElementById('edit_costo_unitario').value || 0);

    const prevElem = document.getElementById('edit_margen_preview');
    if (!prevElem) return;

    if (precio > 0) {
        const ganancia = precio - costo;
        const pct = ((ganancia / precio) * 100).toFixed(1);
        const colorClass = pct >= 40 ? 'text-success' : (pct > 0 ? 'text-primary' : 'text-danger');
        prevElem.innerHTML = `Margen estimado: <strong class="${colorClass}">${pct}%</strong> (Ganancia: ${MONEDA} ${numberFormat(ganancia)})`;
    } else {
        prevElem.innerHTML = 'Margen estimado: <span class="text-muted">N/A</span>';
    }
}

async function guardarEdicionCostoStock(e) {
    e.preventDefault();

    const prodId = parseInt(document.getElementById('edit_producto_id').value);
    if (!prodId) return;

    const esInventariable = document.getElementById('edit_es_inventariable').checked;
    const costoUnit = parseFloat(document.getElementById('edit_costo_unitario').value || 0);
    const stockActual = parseInt(document.getElementById('edit_stock_actual').value || 0);
    const stockMin = parseInt(document.getElementById('edit_stock_minimo').value || 5);
    const motivo = document.getElementById('edit_motivo_select').value;

    const btn = document.getElementById('btnGuardarEdicionSubmit');
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando...';

    const res = await DB.actualizarProductoCostoStock(prodId, {
        costo_unitario: costoUnit,
        stock_actual: stockActual,
        stock_minimo: stockMin,
        es_inventariable: esInventariable,
        motivo: motivo,
        usuarioId: Auth.obtenerUsuarioActual()?.id || 1
    });

    btn.disabled = false;
    btn.innerHTML = '<i class="fa-solid fa-floppy-disk me-1.5"></i> Guardar Cambios';

    if (res.success) {
        bootstrap.Modal.getInstance(document.getElementById('modalEditarCostoStock'))?.hide();
        posToast('Producto y costo actualizados con éxito', 'success');
        await cargarTodoElInventario();
    } else {
        posAlert(res.error || 'Error al actualizar el producto');
    }
}

// -----------------------------------------------------------------
// 5. HISTORIAL DE FACTURAS DE COMPRA (TAB 2)
// -----------------------------------------------------------------
async function cargarHistorialCompras() {
    const tbody = document.getElementById('tablaComprasBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando facturas de compra...</td></tr>';
    }

    todasLasCompras = await DB.obtenerCompras(150);
    paginaComprasActual = 1;
    renderizarPaginaCompras(paginaComprasActual);
}

function renderizarPaginaCompras(pagina) {
    const tbody = document.getElementById('tablaComprasBody');
    if (!tbody) return;

    if (todasLasCompras.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-file-invoice-dollar fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No se han registrado facturas de compra aún.
                </td>
            </tr>
        `;
        actualizarPaginadorCompras(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = todasLasCompras.length;
    const totalPaginas = Math.ceil(totalRegistros / comprasPorPagina);
    paginaComprasActual = Math.max(1, Math.min(pagina, totalPaginas));

    const inicio = (paginaComprasActual - 1) * comprasPorPagina;
    const fin = Math.min(inicio + comprasPorPagina, totalRegistros);
    const comprasPagina = todasLasCompras.slice(inicio, fin);

    let html = '';
    comprasPagina.forEach(c => {
        const cantItems = c.compra_detalles?.length || 0;
        html += `
            <tr>
                <td class="ps-3"><strong class="badge-ticket">#${c.id}</strong></td>
                <td class="fw-semibold text-secondary">${c.fecha_compra || '-'}</td>
                <td><span class="badge bg-light text-dark border px-2.5 py-1 rounded-2">${escapeHtml(c.numero_factura || 'S/N')}</span></td>
                <td><strong class="text-dark">${escapeHtml(c.proveedor || 'Sin especificar')}</strong></td>
                <td class="text-center"><span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 rounded-pill">${cantItems} producto(s)</span></td>
                <td class="text-end"><strong class="fs-6 fw-bold text-success">${MONEDA} ${numberFormat(c.total)}</strong></td>
                <td class="text-end pe-3">
                    <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2.5 rounded-2 d-inline-flex align-items-center gap-1.5 fw-semibold shadow-xs" onclick="verDetalleFacturaCompra(${c.id})" title="Ver Detalle">
                        <i class="fa-solid fa-eye"></i>
                        <span>Detalle</span>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorCompras(inicio + 1, fin, totalRegistros, paginaComprasActual, totalPaginas);
}

function actualizarPaginadorCompras(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorComprasInfo');
    const ulPag = document.getElementById('ulPaginacionCompras');

    if (lblInfo) {
        if (total === 0) {
            lblInfo.textContent = 'Mostrando 0 a 0 de 0 facturas';
        } else {
            lblInfo.textContent = `Mostrando ${desde} a ${hasta} de ${total} facturas`;
        }
    }

    if (!ulPag) return;

    if (total === 0) {
        ulPag.innerHTML = `
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-left small"></i></span></li>
            <li class="page-item active"><span class="page-link">1</span></li>
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-right small"></i></span></li>
        `;
        return;
    }

    let itemsHtml = '';
    const prevDisabled = paginaActual <= 1 ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${prevDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaCompras(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
                <i class="fa-solid fa-chevron-left small"></i>
            </a>
        </li>
    `;

    if (totalPaginas <= 1) {
        itemsHtml += `<li class="page-item active"><span class="page-link">1</span></li>`;
    } else {
        for (let i = 1; i <= totalPaginas; i++) {
            if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
                const active = (i === paginaActual) ? 'active' : '';
                itemsHtml += `
                    <li class="page-item ${active}">
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaCompras(${i})">${i}</a>
                    </li>
                `;
            } else if (i === paginaActual - 2 || i === paginaActual + 2) {
                itemsHtml += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }
        }
    }

    const nextDisabled = paginaActual >= totalPaginas ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${nextDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaCompras(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaCompras(nuevaPagina) {
    renderizarPaginaCompras(nuevaPagina);
}

function cambiarComprasPorPagina(nuevoLimite) {
    comprasPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaComprasActual = 1;
    renderizarPaginaCompras(paginaComprasActual);
}

function verDetalleFacturaCompra(compraId) {
    const compra = todasLasCompras.find(c => c.id === parseInt(compraId));
    if (!compra) return;

    document.getElementById('detalleCompraTitulo').innerHTML = `
        <i class="fa-solid fa-receipt text-primary"></i>
        <span>Factura #${compra.id} ${compra.numero_factura ? `(${escapeHtml(compra.numero_factura)})` : ''}</span>
    `;

    document.getElementById('detalleCompraSubtitulo').textContent = `Proveedor: ${compra.proveedor || 'Sin especificar'} | Fecha: ${compra.fecha_compra || '-'}`;
    document.getElementById('detalleCompraTotal').textContent = `${MONEDA} ${numberFormat(compra.total)}`;

    const tbody = document.getElementById('detalleCompraItemsBody');
    if (tbody) {
        let html = '';
        (compra.compra_detalles || []).forEach(d => {
            const nomProd = d.productos?.nombre || 'Producto';
            const cant = parseInt(d.cantidad || 0);
            const costo = parseFloat(d.costo_unitario || 0);
            const sub = parseFloat(d.subtotal || (cant * costo));

            html += `
                <tr>
                    <td class="ps-3 fw-bold text-dark">${escapeHtml(nomProd)}</td>
                    <td class="text-center fw-semibold">${cant}</td>
                    <td class="text-end fw-semibold text-secondary">${MONEDA} ${numberFormat(costo)}</td>
                    <td class="text-end pe-3 fw-bold text-dark">${MONEDA} ${numberFormat(sub)}</td>
                </tr>
            `;
        });
        tbody.innerHTML = html || '<tr><td colspan="4" class="text-center py-3 text-muted">Sin detalles registrados</td></tr>';
    }

    new bootstrap.Modal(document.getElementById('modalDetalleCompra')).show();
}

// -----------------------------------------------------------------
// 6. KARDEX Y TRAZABILIDAD (TAB 3)
// -----------------------------------------------------------------
async function cargarMovimientosKardex() {
    const tbody = document.getElementById('tablaKardexBody');
    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando trazabilidad...</td></tr>';
    }

    todosLosKardex = await DB.obtenerKardex(0, '', 200);
    paginaKardexActual = 1;
    renderizarPaginaKardex(paginaKardexActual);
}

function renderizarPaginaKardex(pagina) {
    const tbody = document.getElementById('tablaKardexBody');
    if (!tbody) return;

    if (todosLosKardex.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-clock-rotate-left fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No hay movimientos registrados en el Kardex.
                </td>
            </tr>
        `;
        actualizarPaginadorKardex(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = todosLosKardex.length;
    const totalPaginas = Math.ceil(totalRegistros / kardexPorPagina);
    paginaKardexActual = Math.max(1, Math.min(pagina, totalPaginas));

    const inicio = (paginaKardexActual - 1) * kardexPorPagina;
    const fin = Math.min(inicio + kardexPorPagina, totalRegistros);
    const kardexPagina = todosLosKardex.slice(inicio, fin);

    let html = '';
    kardexPagina.forEach(m => {
        let badgeTipo = '';
        if (m.tipo === 'entrada_compra') {
            badgeTipo = '<span class="badge bg-success-subtle text-success border border-success-subtle px-2 py-1 rounded-2"><i class="fa-solid fa-plus me-1"></i>Compra</span>';
        } else if (m.tipo === 'salida_venta') {
            badgeTipo = '<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2 py-1 rounded-2"><i class="fa-solid fa-minus me-1"></i>Venta</span>';
        } else if (m.tipo === 'anulacion') {
            badgeTipo = '<span class="badge bg-info-subtle text-info border border-info-subtle px-2 py-1 rounded-2"><i class="fa-solid fa-rotate-left me-1"></i>Anulación</span>';
        } else {
            badgeTipo = '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2 py-1 rounded-2"><i class="fa-solid fa-sliders me-1"></i>Ajuste</span>';
        }

        const fechaStr = m.creado_en ? new Date(m.creado_en).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '-';

        html += `
            <tr>
                <td class="ps-3"><small class="text-secondary fw-semibold">${fechaStr}</small></td>
                <td><strong class="text-dark">${escapeHtml(m.productos?.nombre || 'Producto')}</strong></td>
                <td>${badgeTipo}</td>
                <td class="text-center fw-semibold text-muted">${m.stock_anterior}</td>
                <td class="text-center fw-bold ${m.tipo === 'salida_venta' ? 'text-danger' : 'text-success'}">
                    ${m.tipo === 'salida_venta' ? '-' : '+'}${m.cantidad}
                </td>
                <td class="text-center"><strong class="text-dark">${m.stock_nuevo}</strong></td>
                <td class="pe-3"><small class="text-secondary">${escapeHtml(m.motivo || '-')}</small></td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorKardex(inicio + 1, fin, totalRegistros, paginaKardexActual, totalPaginas);
}

function actualizarPaginadorKardex(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorKardexInfo');
    const ulPag = document.getElementById('ulPaginacionKardex');

    if (lblInfo) {
        if (total === 0) {
            lblInfo.textContent = 'Mostrando 0 a 0 de 0 movimientos';
        } else {
            lblInfo.textContent = `Mostrando ${desde} a ${hasta} de ${total} movimientos`;
        }
    }

    if (!ulPag) return;

    if (total === 0) {
        ulPag.innerHTML = `
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-left small"></i></span></li>
            <li class="page-item active"><span class="page-link">1</span></li>
            <li class="page-item disabled"><span class="page-link"><i class="fa-solid fa-chevron-right small"></i></span></li>
        `;
        return;
    }

    let itemsHtml = '';
    const prevDisabled = paginaActual <= 1 ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${prevDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaKardex(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
                <i class="fa-solid fa-chevron-left small"></i>
            </a>
        </li>
    `;

    if (totalPaginas <= 1) {
        itemsHtml += `<li class="page-item active"><span class="page-link">1</span></li>`;
    } else {
        for (let i = 1; i <= totalPaginas; i++) {
            if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
                const active = (i === paginaActual) ? 'active' : '';
                itemsHtml += `
                    <li class="page-item ${active}">
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaKardex(${i})">${i}</a>
                    </li>
                `;
            } else if (i === paginaActual - 2 || i === paginaActual + 2) {
                itemsHtml += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }
        }
    }

    const nextDisabled = paginaActual >= totalPaginas ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${nextDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaKardex(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaKardex(nuevaPagina) {
    renderizarPaginaKardex(nuevaPagina);
}

function cambiarKardexPorPagina(nuevoLimite) {
    kardexPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaKardexActual = 1;
    renderizarPaginaKardex(paginaKardexActual);
}

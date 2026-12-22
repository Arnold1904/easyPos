/**
 * VENTAS Y REPORTES CONTROLLER (ventas.js)
 * Reporte de ventas diarias con paginación, filtros de fecha
 * y Ranking de Productos Más Vendidos con filtro mensual.
 */

let vistaActiva = 'ventas'; // 'ventas' | 'mas_vendidos'

// Estado en memoria para Reporte de Ventas
let todasLasVentas = [];
let paginaVentasActual = 1;
let ventasPorPagina = 10;

// Estado en memoria para Productos Más Vendidos
let todosLosProductosVendidos = [];
let paginaProductosActual = 1;
let productosPorPagina = 10;

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero'])) return;

    const esPaginaTurnos = window.location.pathname.includes('turnos');

    if (esPaginaTurnos) {
        UI.renderSidebar('turnos');
        const tit = document.getElementById('paginaTituloDisplay');
        if (tit) tit.textContent = 'Historial de Turnos de Caja';
        await cargarHistorialTurnos();
    } else {
        UI.renderSidebar('ventas');
        const tit = document.getElementById('paginaTituloDisplay');
        if (tit) tit.textContent = 'Reporte de Ventas';

        // Renderizar botón de cambio de vista en el Topbar / Navbar
        configurarBotonNavbar();

        // Fechas por defecto: Hoy para ventas, Mes actual para más vendidos
        const now = new Date();
        const yyyy = now.getFullYear();
        const mm = String(now.getMonth() + 1).padStart(2, '0');
        const dd = String(now.getDate()).padStart(2, '0');

        const hoy = `${yyyy}-${mm}-${dd}`;
        const mesActual = `${yyyy}-${mm}`;

        const inputFecha = document.getElementById('filtroFechaVentas');
        if (inputFecha) inputFecha.value = hoy;

        const inputMes = document.getElementById('filtroMesProductos');
        if (inputMes) inputMes.value = mesActual;

        // Cargar reporte de ventas por defecto
        await cargarReporteVentas();
    }
});

// -----------------------------------------------------------------
// 1. CONFIGURACIÓN DEL BOTÓN DE CAMBIO EN NAVBAR
// -----------------------------------------------------------------
function configurarBotonNavbar() {
    const slot = document.getElementById('topbarActionsSlot');
    if (!slot) return;

    slot.classList.remove('d-none');
    slot.innerHTML = `
        <button type="button" class="btn btn-sm btn-outline-primary fw-semibold d-flex align-items-center gap-1.5 shadow-xs px-2.5 py-1.5 rounded-3" id="btnSwitchVista" onclick="alternarVistaPrincipal()">
            <i class="fa-solid fa-trophy text-warning"></i>
            <span id="lblBtnSwitchVista">Productos Más Vendidos</span>
        </button>
    `;
}

function alternarVistaPrincipal(vistaObjetivo = null) {
    if (vistaObjetivo) {
        vistaActiva = vistaObjetivo;
    } else {
        vistaActiva = (vistaActiva === 'ventas') ? 'mas_vendidos' : 'ventas';
    }

    const secVentas = document.getElementById('vistaReporteVentas');
    const secProds = document.getElementById('vistaProductosMasVendidos');
    const btnSwitch = document.getElementById('btnSwitchVista');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');

    if (vistaActiva === 'mas_vendidos') {
        if (secVentas) secVentas.classList.add('d-none');
        if (secProds) secProds.classList.remove('d-none');

        if (tituloDisplay) tituloDisplay.textContent = 'Productos Más Vendidos';

        if (btnSwitch) {
            btnSwitch.className = 'btn btn-sm btn-outline-secondary fw-semibold d-flex align-items-center gap-1.5 shadow-xs px-2.5 py-1.5 rounded-3';
            btnSwitch.innerHTML = `
                <i class="fa-solid fa-chart-line text-success"></i>
                <span id="lblBtnSwitchVista">Ver Reporte de Ventas</span>
            `;
        }

        // Cargar datos de productos más vendidos si aún no se han cargado
        cargarProductosMasVendidos();
    } else {
        if (secProds) secProds.classList.add('d-none');
        if (secVentas) secVentas.classList.remove('d-none');

        if (tituloDisplay) tituloDisplay.textContent = 'Reporte de Ventas';

        if (btnSwitch) {
            btnSwitch.className = 'btn btn-sm btn-outline-primary fw-semibold d-flex align-items-center gap-1.5 shadow-xs px-2.5 py-1.5 rounded-3';
            btnSwitch.innerHTML = `
                <i class="fa-solid fa-trophy text-warning"></i>
                <span id="lblBtnSwitchVista">Productos Más Vendidos</span>
            `;
        }
    }
}

// -----------------------------------------------------------------
// 2. REPORTE DE VENTAS (TICKETS Y PAGINACIÓN)
// -----------------------------------------------------------------
async function cargarReporteVentas() {
    const inputFecha = document.getElementById('filtroFechaVentas');
    const fecha = inputFecha?.value || new Date().toISOString().split('T')[0];
    const tbody = document.getElementById('tablaVentasBody');

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Consultando ventas...</td></tr>';
    }

    // Consulta de pedidos pagados del día
    const ventas = await DB.obtenerVentas(fecha, fecha);
    todasLasVentas = ventas || [];
    paginaVentasActual = 1;

    // Calcular KPIs
    let totGeneral = 0, totEf = 0, totTar = 0, totTrf = 0;
    todasLasVentas.forEach(v => {
        totGeneral += parseFloat(v.total || 0);
        totEf += parseFloat(v.pago_efectivo || 0);
        totTar += parseFloat(v.pago_tarjeta || 0);
        totTrf += parseFloat(v.pago_transferencia || 0);
    });

    // Actualizar Totales en el DOM (Formato Moneda)
    const lblTot = document.getElementById('lblTotalVentasRango');
    const lblEf = document.getElementById('lblTotalEfectivoRango');
    const lblTar = document.getElementById('lblTotalTarjetaRango');
    const lblTrf = document.getElementById('lblTotalTrfRango');

    if (lblTot) lblTot.textContent = `${MONEDA} ${numberFormat(totGeneral)}`;
    if (lblEf) lblEf.textContent = `${MONEDA} ${numberFormat(totEf)}`;
    if (lblTar) lblTar.textContent = `${MONEDA} ${numberFormat(totTar)}`;
    if (lblTrf) lblTrf.textContent = `${MONEDA} ${numberFormat(totTrf)}`;

    renderizarPaginaVentas(paginaVentasActual);
}

function renderizarPaginaVentas(pagina) {
    const tbody = document.getElementById('tablaVentasBody');
    if (!tbody) return;

    if (todasLasVentas.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-receipt fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No hay ventas registradas en la fecha seleccionada.
                </td>
            </tr>
        `;
        actualizarPaginadorVentas(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = todasLasVentas.length;
    const totalPaginas = Math.ceil(totalRegistros / ventasPorPagina);
    paginaVentasActual = Math.max(1, Math.min(pagina, totalPaginas));

    const inicio = (paginaVentasActual - 1) * ventasPorPagina;
    const fin = Math.min(inicio + ventasPorPagina, totalRegistros);
    const ventasPagina = todasLasVentas.slice(inicio, fin);

    let html = '';
    ventasPagina.forEach(v => {
        // Formateo de Hora (usa fecha de cobro/actualización para coincidir con el filtro diario)
        let horaStr = '--:--';
        const fechaCobro = v.actualizado_en || v.creado_en;
        if (fechaCobro) {
            const dateObj = new Date(fechaCobro);
            horaStr = dateObj.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
        }

        // Columna Mesa / Tipo
        let mesaHtml = '';
        const rawCli = (v.cliente_nombre || '').trim();
        const cliName = rawCli ? escapeHtml(rawCli) : '';

        const esParaLlevar = (v.tipo_pedido === 'llevar' || v.tipo_pedido === 'para_llevar');
        const esDomicilio = (v.tipo_pedido === 'domicilio');

        if (esParaLlevar) {
            const mostrarCli = cliName && !/^cliente\s*para\s*llevar$/i.test(rawCli);
            mesaHtml = `
                <div>
                    <span class="badge bg-warning text-dark px-2.5 py-1 rounded-2 fw-semibold">
                        <i class="fa-solid fa-bag-shopping me-1"></i> Para Llevar
                    </span>
                    ${mostrarCli ? `<div class="small text-secondary fw-semibold mt-1" style="font-size: 0.78rem;">${cliName}</div>` : ''}
                </div>
            `;
        } else if (esDomicilio) {
            mesaHtml = `
                <div>
                    <span class="badge bg-info text-white px-2.5 py-1 rounded-2 fw-semibold">
                        <i class="fa-solid fa-motorcycle me-1"></i> Domicilio
                    </span>
                    ${cliName ? `<div class="small text-secondary fw-semibold mt-1" style="font-size: 0.78rem;">${cliName}</div>` : ''}
                </div>
            `;
        } else {
            let numMesa = String(v.mesas?.numero || v.mesa_numero || '-').trim();
            if (numMesa !== '-' && !numMesa.toLowerCase().startsWith('mesa')) {
                numMesa = `Mesa ${numMesa}`;
            }
            // Evitar duplicar cliente si coincide con el número de mesa o es "General"
            const cliEsMesa = /^mesa\s*\d+/i.test(rawCli) || rawCli.toLowerCase() === numMesa.toLowerCase();
            const mostrarCli = cliName && cliName.toLowerCase() !== 'general' && !cliEsMesa;

            mesaHtml = `
                <div>
                    <span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2.5 py-1 rounded-2 fw-semibold">
                        <i class="fa-solid fa-chair me-1"></i> ${escapeHtml(numMesa)}
                    </span>
                    ${mostrarCli ? `<div class="small text-secondary fw-semibold mt-1" style="font-size: 0.78rem;">${cliName}</div>` : ''}
                </div>
            `;
        }

        // Columna Método
        let metodoBadge = '';
        if (v.metodo_pago === 'efectivo') {
            metodoBadge = '<span class="badge bg-success px-2.5 py-1.5 rounded-pill"><i class="fa-solid fa-money-bill-wave me-1"></i> Efectivo</span>';
        } else if (v.metodo_pago === 'tarjeta') {
            metodoBadge = '<span class="badge bg-primary px-2.5 py-1.5 rounded-pill"><i class="fa-solid fa-credit-card me-1"></i> Tarjeta</span>';
        } else if (v.metodo_pago === 'transferencia') {
            metodoBadge = '<span class="badge bg-warning text-dark px-2.5 py-1.5 rounded-pill"><i class="fa-solid fa-building-columns me-1"></i> Transferencia</span>';
        } else if (v.metodo_pago === 'mixto') {
            metodoBadge = '<span class="badge bg-info text-dark px-2.5 py-1.5 rounded-pill"><i class="fa-solid fa-sliders me-1"></i> Mixto</span>';
        } else {
            metodoBadge = `<span class="badge bg-light text-secondary border px-2.5 py-1.5 rounded-pill">${escapeHtml(v.metodo_pago || 'General')}</span>`;
        }

        // Columna Desglose
        let desgloseHtml = '<span class="text-muted">-</span>';
        if (v.metodo_pago === 'mixto') {
            const ef = parseFloat(v.pago_efectivo || 0);
            const trf = parseFloat(v.pago_transferencia || 0);
            const tar = parseFloat(v.pago_tarjeta || 0);

            let subDetalles = [];
            if (ef > 0) subDetalles.push(`<span class="text-success fw-bold">Efec: ${numberFormat(ef)}</span>`);
            if (trf > 0) subDetalles.push(`<span class="text-dark fw-semibold">Trans: ${numberFormat(trf)}</span>`);
            if (tar > 0) subDetalles.push(`<span class="text-primary fw-semibold">Tarj: ${numberFormat(tar)}</span>`);

            desgloseHtml = `<div style="font-size: 0.8rem; line-height: 1.3;">${subDetalles.join('<br>')}</div>`;
        }

        html += `
            <tr>
                <td class="ps-3"><span class="badge-ticket">#${v.id}</span></td>
                <td class="fw-semibold text-secondary" style="font-size: 0.9rem;">${horaStr}</td>
                <td>${mesaHtml}</td>
                <td>${metodoBadge}</td>
                <td>${desgloseHtml}</td>
                <td><strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(v.total)}</strong></td>
                <td class="text-end pe-3">
                    <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2.5 rounded-2 d-inline-flex align-items-center gap-1.5 fw-semibold shadow-xs" onclick="abrirReciboVenta(${v.id})" title="Imprimir Recibo">
                        <i class="fa-solid fa-print"></i>
                        <span>Recibo</span>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorVentas(inicio + 1, fin, totalRegistros, paginaVentasActual, totalPaginas);
}

function actualizarPaginadorVentas(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorVentasInfo');
    const ulPag = document.getElementById('ulPaginacionVentas');

    if (lblInfo) {
        if (total === 0) {
            lblInfo.textContent = 'Mostrando 0 a 0 de 0 ventas';
        } else {
            lblInfo.textContent = `Mostrando ${desde} a ${hasta} de ${total} ventas`;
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

    // Botón Anterior
    const prevDisabled = paginaActual <= 1 ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${prevDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaVentas(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
                <i class="fa-solid fa-chevron-left small"></i>
            </a>
        </li>
    `;

    // Si solo hay 1 página
    if (totalPaginas <= 1) {
        itemsHtml += `
            <li class="page-item active">
                <span class="page-link">1</span>
            </li>
        `;
    } else {
        // Números de Página
        for (let i = 1; i <= totalPaginas; i++) {
            if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
                const active = (i === paginaActual) ? 'active' : '';
                itemsHtml += `
                    <li class="page-item ${active}">
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaVentas(${i})">${i}</a>
                    </li>
                `;
            } else if (i === paginaActual - 2 || i === paginaActual + 2) {
                itemsHtml += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }
        }
    }

    // Botón Siguiente
    const nextDisabled = paginaActual >= totalPaginas ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${nextDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaVentas(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaVentas(nuevaPagina) {
    renderizarPaginaVentas(nuevaPagina);
}

function cambiarVentasPorPagina(nuevoLimite) {
    ventasPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaVentasActual = 1;
    renderizarPaginaVentas(paginaVentasActual);
}

function abrirReciboVenta(pedidoId) {
    if (!pedidoId) return;
    window.open(`recibo.html?id=${pedidoId}`, `recibo_${pedidoId}`, 'width=440,height=680,top=60,left=60,scrollbars=yes');
}

// -----------------------------------------------------------------
// 3. PRODUCTOS MÁS VENDIDOS (FILTRO MENSUAL Y CONTADOR)
// -----------------------------------------------------------------
async function cargarProductosMasVendidos() {
    const inputMes = document.getElementById('filtroMesProductos');
    const mes = inputMes?.value || '';
    const tbody = document.getElementById('tablaProductosBody');

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Calculando ranking de productos...</td></tr>';
    }

    const detalles = await DB.obtenerProductosMasVendidos(mes);

    // Agrupación de productos: solo productos con ventas > 0
    const mapaProductos = {};
    let totalUnidadesMes = 0;
    let totalIngresosMes = 0;

    (detalles || []).forEach(d => {
        const cant = parseInt(d.cantidad || 0);
        if (cant <= 0) return;

        const sub = parseFloat(d.subtotal || (cant * (d.precio_unitario || 0)));
        const pId = d.producto_id || d.productos?.id || 'sin_id';
        const pNom = d.productos?.nombre || 'Producto';
        const pCat = d.productos?.categorias?.nombre || 'General';
        const pPrec = parseFloat(d.precio_unitario || d.productos?.precio || 0);
        const pSabores = (d.sabores && String(d.sabores).trim()) ? String(d.sabores).trim() : '';

        // Clave única: combina nombre del producto con los sabores si aplican
        const clave = pSabores ? `${pId}__${pSabores.toUpperCase()}` : `${pId}`;

        if (!mapaProductos[clave]) {
            mapaProductos[clave] = {
                id: pId,
                nombre: pNom,
                sabores: pSabores,
                categoria: pCat,
                cantidad_total: 0,
                total_recaudado: 0,
                precio_unitario: pPrec
            };
        }

        mapaProductos[clave].cantidad_total += cant;
        mapaProductos[clave].total_recaudado += sub;
        totalUnidadesMes += cant;
        totalIngresosMes += sub;
    });

    // Convertir a lista y ordenar por mayor cantidad vendida
    todosLosProductosVendidos = Object.values(mapaProductos);
    todosLosProductosVendidos.sort((a, b) => {
        if (b.cantidad_total !== a.cantidad_total) {
            return b.cantidad_total - a.cantidad_total;
        }
        return b.total_recaudado - a.total_recaudado;
    });

    paginaProductosActual = 1;

    // Actualizar KPIs Mensuales
    const lblUnidades = document.getElementById('lblTotalUnidadesMes');
    const lblTopNom = document.getElementById('lblTopProductoNombre');
    const lblTopVentas = document.getElementById('lblTopProductoVentas');
    const lblIngresosMes = document.getElementById('lblTotalIngresosMes');
    const lblVariedad = document.getElementById('lblVariedadProductosMes');

    if (lblUnidades) lblUnidades.textContent = numberFormat(totalUnidadesMes);
    if (lblIngresosMes) lblIngresosMes.textContent = `${MONEDA} ${numberFormat(totalIngresosMes)}`;
    if (lblVariedad) lblVariedad.textContent = todosLosProductosVendidos.length;

    if (todosLosProductosVendidos.length > 0) {
        const top1 = todosLosProductosVendidos[0];
        const nomTop = top1.sabores ? `${top1.nombre} (${top1.sabores})` : top1.nombre;
        if (lblTopNom) {
            lblTopNom.textContent = nomTop;
            lblTopNom.title = nomTop;
        }
        if (lblTopVentas) lblTopVentas.textContent = `${top1.cantidad_total} ventas en el mes`;
    } else {
        if (lblTopNom) lblTopNom.textContent = 'Sin ventas registradas';
        if (lblTopVentas) lblTopVentas.textContent = '0 ventas';
    }

    renderizarPaginaProductos(paginaProductosActual, totalUnidadesMes);
}

function renderizarPaginaProductos(pagina, totalUnidadesGlobal = null) {
    const tbody = document.getElementById('tablaProductosBody');
    if (!tbody) return;

    if (todosLosProductosVendidos.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-trophy fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No se han registrado ventas de productos en el mes seleccionado.
                </td>
            </tr>
        `;
        actualizarPaginadorProductos(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = todosLosProductosVendidos.length;
    const totalPaginas = Math.ceil(totalRegistros / productosPorPagina);
    paginaProductosActual = Math.max(1, Math.min(pagina, totalPaginas));

    const totalUnidades = (totalUnidadesGlobal !== null && totalUnidadesGlobal > 0)
        ? totalUnidadesGlobal
        : todosLosProductosVendidos.reduce((acc, p) => acc + p.cantidad_total, 0);

    const inicio = (paginaProductosActual - 1) * productosPorPagina;
    const fin = Math.min(inicio + productosPorPagina, totalRegistros);
    const productosPagina = todosLosProductosVendidos.slice(inicio, fin);

    let html = '';
    productosPagina.forEach((p, idx) => {
        const puesto = inicio + idx + 1;

        // Medallas de Ranking
        let puestoHtml = '';
        if (puesto === 1) {
            puestoHtml = '<span class="badge badge-medal-1 px-2.5 py-1 rounded-pill"><i class="fa-solid fa-medal me-1"></i> #1</span>';
        } else if (puesto === 2) {
            puestoHtml = '<span class="badge badge-medal-2 px-2.5 py-1 rounded-pill"><i class="fa-solid fa-medal me-1"></i> #2</span>';
        } else if (puesto === 3) {
            puestoHtml = '<span class="badge badge-medal-3 px-2.5 py-1 rounded-pill"><i class="fa-solid fa-medal me-1"></i> #3</span>';
        } else {
            puestoHtml = `<span class="badge badge-medal-other px-2.5 py-1 rounded-pill">#${puesto}</span>`;
        }

        // Sabores / Detalles
        let saboresHtml = '';
        if (p.sabores) {
            saboresHtml = `<div class="small text-secondary fw-semibold mt-0.5" style="font-size: 0.78rem;"><i class="fa-solid fa-pizza-slice text-warning me-1"></i>${escapeHtml(p.sabores)}</div>`;
        }

        // Porcentaje sobre el total de unidades
        const porcentaje = totalUnidades > 0 ? ((p.cantidad_total / totalUnidades) * 100).toFixed(1) : 0;

        html += `
            <tr>
                <td class="ps-3">${puestoHtml}</td>
                <td>
                    <div class="fw-bold text-dark lh-sm">${escapeHtml(p.nombre)}</div>
                    ${saboresHtml}
                </td>
                <td>
                    <span class="badge bg-light text-secondary border px-2 py-1 rounded-2">${escapeHtml(p.categoria)}</span>
                </td>
                <td class="text-center">
                    <span class="badge bg-success-subtle text-success border border-success-subtle px-3 py-1.5 fs-6 fw-bold rounded-pill shadow-xs">
                        <i class="fa-solid fa-fire text-danger me-1"></i>
                        ${p.cantidad_total} ${p.cantidad_total === 1 ? 'venta' : 'ventas'}
                    </span>
                </td>
                <td class="text-end fw-semibold text-secondary">${MONEDA} ${numberFormat(p.precio_unitario)}</td>
                <td class="text-end"><strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(p.total_recaudado)}</strong></td>
                <td class="pe-3 text-end">
                    <div class="d-flex align-items-center justify-content-end gap-2">
                        <span class="small fw-bold text-secondary" style="font-size: 0.78rem;">${porcentaje}%</span>
                        <div class="progress" style="width: 60px; height: 6px;" title="${porcentaje}% del total de unidades">
                            <div class="progress-bar bg-success" role="progressbar" style="width: ${porcentaje}%;"></div>
                        </div>
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorProductos(inicio + 1, fin, totalRegistros, paginaProductosActual, totalPaginas);
}

function actualizarPaginadorProductos(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorProductosInfo');
    const ulPag = document.getElementById('ulPaginacionProductos');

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

    // Botón Anterior
    const prevDisabled = paginaActual <= 1 ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${prevDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaProductos(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
                <i class="fa-solid fa-chevron-left small"></i>
            </a>
        </li>
    `;

    // Si solo hay 1 página
    if (totalPaginas <= 1) {
        itemsHtml += `
            <li class="page-item active">
                <span class="page-link">1</span>
            </li>
        `;
    } else {
        // Números de Página
        for (let i = 1; i <= totalPaginas; i++) {
            if (i === 1 || i === totalPaginas || (i >= paginaActual - 1 && i <= paginaActual + 1)) {
                const active = (i === paginaActual) ? 'active' : '';
                itemsHtml += `
                    <li class="page-item ${active}">
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaProductos(${i})">${i}</a>
                    </li>
                `;
            } else if (i === paginaActual - 2 || i === paginaActual + 2) {
                itemsHtml += `<li class="page-item disabled"><span class="page-link">...</span></li>`;
            }
        }
    }

    // Botón Siguiente
    const nextDisabled = paginaActual >= totalPaginas ? 'disabled' : '';
    itemsHtml += `
        <li class="page-item ${nextDisabled}">
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaProductos(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaProductos(nuevaPagina) {
    renderizarPaginaProductos(nuevaPagina);
}

function cambiarProductosPorPagina(nuevoLimite) {
    productosPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaProductosActual = 1;
    renderizarPaginaProductos(paginaProductosActual);
}

// -----------------------------------------------------------------
// 4. HISTORIAL DE TURNOS DE CAJA (turnos.html)
// -----------------------------------------------------------------
async function cargarHistorialTurnos() {
    const tbody = document.getElementById('tablaTurnosBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="11" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando turnos...</td></tr>';

    const turnos = await DB.obtenerTurnosHistorial(50);

    if (turnos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="11" class="text-center py-4 text-muted">No hay turnos registrados</td></tr>';
        return;
    }

    // Para turnos abiertos, calcular totales reales en vivo en vez de mostrar $0 estáticos
    const detallesAbiertos = {};
    for (const t of turnos) {
        if (t.estado === 'abierta') {
            const det = await DB.obtenerDetalleTurno(t.id);
            if (det) detallesAbiertos[t.id] = det;
        }
    }

    let html = '';
    turnos.forEach(t => {
        const isAbierta = (t.estado === 'abierta');
        const detVivo = detallesAbiertos[t.id] || null;

        const cajero = t.usuarios?.nombre || 'Sin asignar';
        const fApertura = t.fecha_apertura ? new Date(t.fecha_apertura).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' }) : '--';
        const fCierre = t.fecha_cierre
            ? new Date(t.fecha_cierre).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
            : '<span class="badge bg-success">En Curso</span>';

        const base = DB.roundMoney(detVivo ? detVivo.montoBase : t.monto_inicial);
        const ef = DB.roundMoney(detVivo ? detVivo.ventasEf : t.ventas_efectivo);
        const tar = DB.roundMoney(detVivo ? detVivo.ventasTar : t.ventas_tarjeta);
        const trf = DB.roundMoney(detVivo ? detVivo.ventasTrf : t.ventas_transferencia);
        const gastos = DB.roundMoney(detVivo ? detVivo.gastosTotal : t.total_gastos);
        const totalVentas = DB.roundMoney(ef + tar + trf);
        const esperado = DB.roundMoney(base + ef - gastos);
        const declarado = isAbierta ? null : DB.roundMoney(t.monto_declarado);

        let badgeDif = '<span class="badge bg-secondary-subtle text-secondary">Pendiente</span>';
        if (!isAbierta) {
            const dif = DB.roundMoney(t.diferencia);
            if (Math.abs(dif) < 0.01) {
                badgeDif = '<span class="badge bg-success-subtle text-success border border-success-subtle">Exacto ($0)</span>';
            } else if (dif > 0) {
                badgeDif = `<span class="badge bg-success-subtle text-success border border-success-subtle">+${MONEDA} ${numberFormat(dif)}</span>`;
            } else {
                badgeDif = `<span class="badge bg-danger-subtle text-danger border border-danger-subtle">-${MONEDA} ${numberFormat(Math.abs(dif))}</span>`;
            }
        }

        const esperadoDeclaradoHtml = isAbierta
            ? `<div><span class="text-secondary">Esp:</span> <strong>${MONEDA} ${numberFormat(esperado)}</strong></div><small class="text-muted">En curso</small>`
            : `<div><span class="text-secondary">Esp:</span> <strong>${MONEDA} ${numberFormat(esperado)}</strong></div><div><span class="text-secondary">Dec:</span> <strong>${MONEDA} ${numberFormat(declarado)}</strong></div>`;

        html += `
            <tr>
                <td class="ps-3">
                    <strong>#${t.id}</strong>
                    ${isAbierta ? '<div><span class="badge bg-success-subtle text-success" style="font-size: 0.68rem;">Abierta</span></div>' : ''}
                </td>
                <td><span class="fw-semibold text-dark">${escapeHtml(cajero)}</span></td>
                <td>
                    <div><small class="text-muted">Ap:</small> ${fApertura}</div>
                    <div><small class="text-muted">Ci:</small> ${fCierre}</div>
                </td>
                <td>${MONEDA} ${numberFormat(base)}</td>
                <td class="text-success fw-semibold">${MONEDA} ${numberFormat(ef)}</td>
                <td>
                    <div style="font-size: 0.78rem;">Tar: <strong>${MONEDA} ${numberFormat(tar)}</strong></div>
                    <div style="font-size: 0.78rem;">QR: <strong>${MONEDA} ${numberFormat(trf)}</strong></div>
                </td>
                <td><strong class="text-dark">${MONEDA} ${numberFormat(totalVentas)}</strong></td>
                <td class="text-danger fw-semibold">${MONEDA} ${numberFormat(gastos)}</td>
                <td>${esperadoDeclaradoHtml}</td>
                <td>${badgeDif}</td>
                <td class="text-end pe-3 text-nowrap">
                    <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2 me-1" onclick="verDetalleTurnoModal(${t.id})" title="Ver detalle y gastos del turno">
                        <i class="fa-solid fa-eye"></i>
                    </button>
                    <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="window.open('imprimir_cuadre.html?id=${t.id}', 'cuadre_${t.id}', 'width=420,height=680,scrollbars=yes')" title="Imprimir comprobante de cuadre">
                        <i class="fa-solid fa-print"></i>
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

async function verDetalleTurnoModal(turnoId) {
    const modalEl = document.getElementById('modalDetalleTurno');
    const titulo = document.getElementById('modalDetalleTurnoTitulo');
    const body = document.getElementById('modalDetalleTurnoBody');
    const btnPrint = document.getElementById('btnImprimirDesdeDetalleTurno');
    if (!modalEl || !body) return;

    if (titulo) {
        titulo.innerHTML = `<i class="fa-solid fa-file-invoice-dollar me-2 text-primary"></i> Detalle del Turno #${turnoId}`;
    }
    body.innerHTML = '<div class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando detalle...</div>';
    if (btnPrint) {
        btnPrint.onclick = () => window.open(`imprimir_cuadre.html?id=${turnoId}`, `cuadre_${turnoId}`, 'width=420,height=680,scrollbars=yes');
    }

    bootstrap.Modal.getOrCreateInstance(modalEl).show();

    const det = await DB.obtenerDetalleTurno(turnoId);
    if (!det) {
        body.innerHTML = '<div class="alert alert-danger mb-0">No se pudo cargar el detalle de este turno.</div>';
        return;
    }

    const t = det.turno;
    const isAbierta = t.estado === 'abierta';
    const cajero = t.usuarios?.nombre || 'Sin asignar';
    const fAp = t.fecha_apertura ? new Date(t.fecha_apertura).toLocaleString('es-CO') : '--';
    const fCi = t.fecha_cierre ? new Date(t.fecha_cierre).toLocaleString('es-CO') : 'En curso';

    let alertaInconsistencia = '';
    if (det.inconsistenciasPago > 0) {
        alertaInconsistencia = `
            <div class="alert alert-warning py-2 px-3 small mb-3">
                <i class="fa-solid fa-triangle-exclamation me-1"></i>
                Se detectaron <b>${det.inconsistenciasPago}</b> pedido(s) pagado(s) donde la suma de métodos de pago no coincide con el total del pedido (posiblemente marcados como pagados sin pasar por Caja anteriormente).
            </div>
        `;
    }

    let difHtml = '<span class="badge bg-secondary">Turno en curso</span>';
    if (!isAbierta) {
        if (Math.abs(det.diferencia) < 0.01) {
            difHtml = '<span class="badge bg-success fs-6">Cuadre Exacto ($ 0)</span>';
        } else if (det.diferencia > 0) {
            difHtml = `<span class="badge bg-success fs-6">Sobrante: +${MONEDA} ${numberFormat(det.diferencia)}</span>`;
        } else {
            difHtml = `<span class="badge bg-danger fs-6">Faltante: -${MONEDA} ${numberFormat(Math.abs(det.diferencia))}</span>`;
        }
    }

    let gastosHtml = '<p class="text-muted small mb-0 text-center py-2">Sin gastos menores registrados en este turno.</p>';
    if (det.gastos && det.gastos.length > 0) {
        gastosHtml = '<div class="list-group list-group-flush">';
        det.gastos.forEach(g => {
            const fechaGasto = g.creado_en || g.fecha || g.fecha_hora || g.created_at;
            const hora = fechaGasto
                ? new Date(fechaGasto).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })
                : '';
            gastosHtml += `
                <div class="list-group-item px-0 py-2 d-flex justify-content-between align-items-center gap-2">
                    <div>
                        <div class="fw-semibold text-dark small">${escapeHtml(g.descripcion || 'Gasto menor')}</div>
                        ${hora ? `<small class="text-muted" style="font-size: 0.72rem;">${hora}</small>` : ''}
                    </div>
                    <strong class="text-danger">-${MONEDA} ${numberFormat(g.monto)}</strong>
                </div>
            `;
        });
        gastosHtml += '</div>';
    }

    body.innerHTML = `
        ${alertaInconsistencia}
        <div class="row g-3 mb-3 small">
            <div class="col-md-6">
                <div class="p-3 rounded-3 bg-light border h-100">
                    <div class="fw-bold text-dark mb-2">Información General</div>
                    <div><span class="text-secondary">Responsable:</span> <strong>${escapeHtml(cajero)}</strong></div>
                    <div><span class="text-secondary">Apertura:</span> ${fAp}</div>
                    <div><span class="text-secondary">Cierre:</span> ${fCi}</div>
                    <div><span class="text-secondary">Cobros registrados:</span> <strong>${det.cantidadPedidos}</strong></div>
                </div>
            </div>
            <div class="col-md-6">
                <div class="p-3 rounded-3 bg-light border h-100">
                    <div class="fw-bold text-dark mb-2">Resumen de Ventas</div>
                    <div class="d-flex justify-content-between"><span>Efectivo:</span><strong class="text-success">${MONEDA} ${numberFormat(det.ventasEf)}</strong></div>
                    <div class="d-flex justify-content-between"><span>Tarjeta:</span><strong class="text-primary">${MONEDA} ${numberFormat(det.ventasTar)}</strong></div>
                    <div class="d-flex justify-content-between"><span>Transferencia / QR:</span><strong class="text-info">${MONEDA} ${numberFormat(det.ventasTrf)}</strong></div>
                    <div class="d-flex justify-content-between border-top mt-1 pt-1 fw-bold"><span>Total Ventas:</span><span>${MONEDA} ${numberFormat(det.ventasTotal)}</span></div>
                </div>
            </div>
        </div>

        <div class="p-3 rounded-3 border bg-white mb-3 small">
            <div class="fw-bold text-dark mb-2">Arqueo de Efectivo en Gaveta</div>
            <div class="d-flex justify-content-between py-1"><span>Base Inicial:</span><strong>${MONEDA} ${numberFormat(det.montoBase)}</strong></div>
            <div class="d-flex justify-content-between py-1"><span>Ventas Efectivo (+):</span><strong class="text-success">${MONEDA} ${numberFormat(det.ventasEf)}</strong></div>
            <div class="d-flex justify-content-between py-1"><span>Gastos Menores (-):</span><strong class="text-danger">-${MONEDA} ${numberFormat(det.gastosTotal)}</strong></div>
            <div class="d-flex justify-content-between py-1 border-top fw-bold"><span>Efectivo Esperado:</span><span>${MONEDA} ${numberFormat(det.efectivoEnCaja)}</span></div>
            ${!isAbierta ? `<div class="d-flex justify-content-between py-1"><span>Efectivo Declarado:</span><strong>${MONEDA} ${numberFormat(det.montoDeclarado)}</strong></div>` : ''}
            <div class="d-flex justify-content-between align-items-center pt-2 mt-1 border-top">
                <span class="fw-bold">Resultado del Cuadre:</span>
                ${difHtml}
            </div>
        </div>

        <div class="p-3 rounded-3 border bg-white">
            <div class="fw-bold text-dark small mb-2 d-flex justify-content-between align-items-center">
                <span><i class="fa-solid fa-minus-circle text-danger me-1"></i> Desglose de Gastos Menores (${det.gastos.length})</span>
                <span class="text-danger">${MONEDA} ${numberFormat(det.gastosTotal)}</span>
            </div>
            ${gastosHtml}
        </div>
    `;
}

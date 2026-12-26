/**
 * VENTAS Y REPORTES CONTROLLER (ventas.js)
 * Reporte de ventas diarias con paginación, filtros de fecha,
 * Análisis por Período (día / rango / mes), conteo de ventas,
 * Ranking de Productos Más Vendidos y consulta de producto específico.
 */

let vistaActiva = 'ventas'; // 'ventas' | 'mas_vendidos' | 'historial'

// Estado en memoria para Reporte de Ventas (tickets diarios)
let todasLasVentas = [];
let paginaVentasActual = 1;
let ventasPorPagina = 10;

// Estado en memoria para Historial de Pedidos (reimpresión)
let todosLosPedidosHistorial = [];
let pedidosHistorialFiltrados = [];
let paginaHistorialActual = 1;
let historialPorPagina = 10;
let presetHistorialActivo = 'hoy'; // 'hoy' | 'ayer' | '7dias' | 'mes_actual' | 'ultimos_100' | null
let historialCargadoUnaVez = false;

// Estado en memoria para Análisis por Período y Productos
let pedidosPeriodoActual = [];
let catalogoProductosAnalisis = [];
let catalogoCategoriasAnalisis = [];
let catalogosAnalisisCargados = false;
let analisisCargadoUnaVez = false;

let modoPeriodoAnalisis = 'dia'; // 'dia' | 'rango' | 'mes'
let presetPeriodoActivo = 'hoy'; // 'hoy' | 'ayer' | '7dias' | 'mes_actual' | 'mes_anterior' | null
let rangoActivoAnalisis = { inicio: '', fin: '', etiqueta: '' };
let tabAnalisisActivo = 'productos'; // 'productos' | 'dias'

let resumenGlobalPeriodo = {
    totalVentas: 0,
    totalIngresos: 0,
    totalEfectivo: 0,
    totalTarjeta: 0,
    totalTransferencia: 0,
    totalUnidades: 0,
    diasConVentas: []
};

let todosLosProductosVendidos = [];
let productosFiltradosAnalisis = [];
let paginaProductosActual = 1;
let productosPorPagina = 10;

// Helpers de fechas locales (evitan desfases UTC)
function formatearFechaLocalISO(dateObj) {
    const yyyy = dateObj.getFullYear();
    const mm = String(dateObj.getMonth() + 1).padStart(2, '0');
    const dd = String(dateObj.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
}

function sumarDiasLocal(dateObj, dias) {
    const copia = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    copia.setDate(copia.getDate() + dias);
    return copia;
}

function fechaIsoADateLocal(fechaIso) {
    if (!fechaIso || !/^\d{4}-\d{2}-\d{2}$/.test(fechaIso)) return null;
    const [y, m, d] = fechaIso.split('-').map(Number);
    return new Date(y, m - 1, d);
}

function formatearFechaLegible(fechaIso, formato = 'largo') {
    const dt = fechaIsoADateLocal(fechaIso);
    if (!dt) return fechaIso || '';
    if (formato === 'corto') {
        return dt.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: 'numeric' });
    }
    return dt.toLocaleDateString('es-CO', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function calcularDiasEnRango(fechaIni, fechaFin) {
    const d1 = fechaIsoADateLocal(fechaIni);
    const d2 = fechaIsoADateLocal(fechaFin);
    if (!d1 || !d2) return 1;
    const diffMs = Math.abs(d2.getTime() - d1.getTime());
    return Math.floor(diffMs / 86400000) + 1;
}

function normalizarTextoBusqueda(str) {
    return String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function coincideBusquedaInteligente(textoObjetivo, consulta) {
    const qNorm = normalizarTextoBusqueda(consulta);
    if (!qNorm) return true;
    const tNorm = normalizarTextoBusqueda(textoObjetivo);
    if (tNorm.includes(qNorm)) return true;

    const tokens = qNorm.split(' ').filter(Boolean);
    return tokens.every(tok => {
        if (tNorm.includes(tok)) return true;
        // Tolerancia a plurales comunes en español (ej. "pizzas personales" -> "pizza personal")
        if (tok.length > 3 && tok.endsWith('es')) {
            const raizEs = tok.slice(0, -2);
            if (raizEs.length >= 2 && tNorm.includes(raizEs)) return true;
        }
        if (tok.length > 3 && tok.endsWith('s')) {
            const raizS = tok.slice(0, -1);
            if (raizS.length >= 2 && tNorm.includes(raizS)) return true;
        }
        return false;
    });
}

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

        // Fechas por defecto: Hoy
        const now = new Date();
        const hoy = formatearFechaLocalISO(now);
        const mesActual = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

        const inputFecha = document.getElementById('filtroFechaVentas');
        if (inputFecha) inputFecha.value = hoy;

        const inputDia = document.getElementById('filtroDiaAnalisis');
        if (inputDia) inputDia.value = hoy;

        const inputDesde = document.getElementById('filtroDesdeAnalisis');
        if (inputDesde) inputDesde.value = hoy;

        const inputHasta = document.getElementById('filtroHastaAnalisis');
        if (inputHasta) inputHasta.value = hoy;

        const inputMes = document.getElementById('filtroMesProductos');
        if (inputMes) inputMes.value = mesActual;

        const inputDesdeHist = document.getElementById('filtroDesdeHistorial');
        if (inputDesdeHist) inputDesdeHist.value = hoy;

        const inputHastaHist = document.getElementById('filtroHastaHistorial');
        if (inputHastaHist) inputHastaHist.value = hoy;

        // Cargar reporte de ventas por defecto
        await cargarReporteVentas();
    }
});

// -----------------------------------------------------------------
// 1. CONFIGURACIÓN DE BOTONES DE NAVEGACIÓN EN NAVBAR
// -----------------------------------------------------------------
function configurarBotonNavbar() {
    const slot = document.getElementById('topbarActionsSlot');
    if (!slot) return;

    slot.classList.remove('d-none');
    slot.innerHTML = `
        <div class="ventas-nav-tabs" role="tablist" aria-label="Vistas de Ventas">
            <button type="button" class="ventas-nav-btn active" id="btnNavVistaVentas" onclick="alternarVistaPrincipal('ventas')" title="Reporte diario de ventas y tickets">
                <i class="fa-solid fa-receipt text-success"></i>
                <span class="nav-text-full">Tickets</span>
                <span class="nav-text-short d-none">Tickets</span>
            </button>
            <button type="button" class="ventas-nav-btn" id="btnNavVistaAnalisis" onclick="alternarVistaPrincipal('mas_vendidos')" title="Consultar ventas por día o período y productos más vendidos">
                <i class="fa-solid fa-chart-pie text-warning"></i>
                <span class="nav-text-full">Resumen y Productos</span>
                <span class="nav-text-short d-none">Resumen</span>
            </button>
            <button type="button" class="ventas-nav-btn" id="btnNavVistaHistorial" onclick="alternarVistaPrincipal('historial')" title="Historial de pedidos para reimprimir factura, precuenta o comanda">
                <i class="fa-solid fa-clock-rotate-left text-primary"></i>
                <span class="nav-text-full">Historial</span>
                <span class="nav-text-short d-none">Historial</span>
            </button>
        </div>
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
    const secHist = document.getElementById('vistaHistorialPedidos');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');

    const btnVentas = document.getElementById('btnNavVistaVentas');
    const btnAnalisis = document.getElementById('btnNavVistaAnalisis');
    const btnHist = document.getElementById('btnNavVistaHistorial');

    if (secVentas) secVentas.classList.toggle('d-none', vistaActiva !== 'ventas');
    if (secProds) secProds.classList.toggle('d-none', vistaActiva !== 'mas_vendidos');
    if (secHist) secHist.classList.toggle('d-none', vistaActiva !== 'historial');

    if (btnVentas) btnVentas.classList.toggle('active', vistaActiva === 'ventas');
    if (btnAnalisis) btnAnalisis.classList.toggle('active', vistaActiva === 'mas_vendidos');
    if (btnHist) btnHist.classList.toggle('active', vistaActiva === 'historial');

    if (vistaActiva === 'mas_vendidos') {
        if (tituloDisplay) tituloDisplay.textContent = 'Resumen y Productos';
        if (!analisisCargadoUnaVez) {
            aplicarPresetPeriodo('hoy');
        } else {
            cargarAnalisisPeriodo();
        }
    } else if (vistaActiva === 'historial') {
        if (tituloDisplay) tituloDisplay.textContent = 'Historial de Pedidos';
        if (!historialCargadoUnaVez) {
            aplicarPresetHistorial('hoy');
        } else {
            cargarHistorialPedidos();
        }
    } else {
        if (tituloDisplay) tituloDisplay.textContent = 'Reporte de Ventas';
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
    window.open(`/print/recibo.html?id=${pedidoId}`, `recibo_${pedidoId}`, 'width=440,height=680,top=60,left=60,scrollbars=yes');
}

// -----------------------------------------------------------------
// 3. RESUMEN POR PERÍODO, PRODUCTOS MÁS VENDIDOS Y CONSULTA ESPECÍFICA
// -----------------------------------------------------------------
function actualizarBotonesPresetUI() {
    document.querySelectorAll('#grupoPresetsPeriodo [data-preset]').forEach(btn => {
        const isAct = btn.getAttribute('data-preset') === presetPeriodoActivo;
        btn.classList.toggle('active', isAct);
    });
}

function actualizarBotonesModoUI() {
    document.querySelectorAll('#grupoModoPeriodo [data-modo]').forEach(btn => {
        const isAct = btn.getAttribute('data-modo') === modoPeriodoAnalisis;
        btn.classList.toggle('active', isAct);
    });

    const grpDia = document.getElementById('grupoFiltroDia');
    const grpRango = document.getElementById('grupoFiltroRango');
    const grpMes = document.getElementById('grupoFiltroMes');

    if (grpDia) grpDia.classList.toggle('d-none', modoPeriodoAnalisis !== 'dia');
    if (grpRango) grpRango.classList.toggle('d-none', modoPeriodoAnalisis !== 'rango');
    if (grpMes) grpMes.classList.toggle('d-none', modoPeriodoAnalisis !== 'mes');
}

function cambiarModoPeriodo(nuevoModo, dispararConsulta = false) {
    modoPeriodoAnalisis = nuevoModo;
    presetPeriodoActivo = null;
    actualizarBotonesModoUI();
    actualizarBotonesPresetUI();

    if (dispararConsulta) {
        cargarAnalisisPeriodo();
    }
}

function onCambioFechaManualAnalisis() {
    presetPeriodoActivo = null;
    actualizarBotonesPresetUI();
    cargarAnalisisPeriodo();
}

function aplicarPresetPeriodo(preset) {
    const ahora = new Date();
    const hoyIso = formatearFechaLocalISO(ahora);
    const ayerIso = formatearFechaLocalISO(sumarDiasLocal(ahora, -1));
    presetPeriodoActivo = preset;

    const inputDia = document.getElementById('filtroDiaAnalisis');
    const inputDesde = document.getElementById('filtroDesdeAnalisis');
    const inputHasta = document.getElementById('filtroHastaAnalisis');
    const inputMes = document.getElementById('filtroMesProductos');

    if (preset === 'hoy') {
        modoPeriodoAnalisis = 'dia';
        if (inputDia) inputDia.value = hoyIso;
        if (inputDesde) inputDesde.value = hoyIso;
        if (inputHasta) inputHasta.value = hoyIso;
    } else if (preset === 'ayer') {
        modoPeriodoAnalisis = 'dia';
        if (inputDia) inputDia.value = ayerIso;
        if (inputDesde) inputDesde.value = ayerIso;
        if (inputHasta) inputHasta.value = ayerIso;
    } else if (preset === '7dias') {
        const hace6Iso = formatearFechaLocalISO(sumarDiasLocal(ahora, -6));
        modoPeriodoAnalisis = 'rango';
        if (inputDesde) inputDesde.value = hace6Iso;
        if (inputHasta) inputHasta.value = hoyIso;
    } else if (preset === 'mes_actual') {
        const mesActual = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
        modoPeriodoAnalisis = 'mes';
        if (inputMes) inputMes.value = mesActual;
    } else if (preset === 'mes_anterior') {
        const mesAntDate = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1);
        const mesAnterior = `${mesAntDate.getFullYear()}-${String(mesAntDate.getMonth() + 1).padStart(2, '0')}`;
        modoPeriodoAnalisis = 'mes';
        if (inputMes) inputMes.value = mesAnterior;
    }

    actualizarBotonesModoUI();
    actualizarBotonesPresetUI();
    cargarAnalisisPeriodo();
}

function obtenerRangoSeleccionadoAnalisis() {
    const ahora = new Date();
    const hoyIso = formatearFechaLocalISO(ahora);
    const ayerIso = formatearFechaLocalISO(sumarDiasLocal(ahora, -1));

    let inicio = hoyIso;
    let fin = hoyIso;
    let etiqueta = '';

    if (modoPeriodoAnalisis === 'dia') {
        const dia = document.getElementById('filtroDiaAnalisis')?.value || hoyIso;
        inicio = dia;
        fin = dia;
        if (dia === hoyIso) {
            etiqueta = `Hoy — ${formatearFechaLegible(dia)}`;
        } else if (dia === ayerIso) {
            etiqueta = `Ayer — ${formatearFechaLegible(dia)}`;
        } else {
            etiqueta = formatearFechaLegible(dia);
        }
    } else if (modoPeriodoAnalisis === 'mes') {
        const mesVal = document.getElementById('filtroMesProductos')?.value || `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
        const [yStr, mStr] = mesVal.split('-');
        const year = parseInt(yStr, 10) || ahora.getFullYear();
        const month = parseInt(mStr, 10) || (ahora.getMonth() + 1);
        const lastDay = new Date(year, month, 0).getDate();
        inicio = `${year}-${String(month).padStart(2, '0')}-01`;
        fin = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        const nombreMes = new Date(year, month - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
        etiqueta = nombreMes.charAt(0).toUpperCase() + nombreMes.slice(1);
    } else {
        const inputDesde = document.getElementById('filtroDesdeAnalisis');
        const inputHasta = document.getElementById('filtroHastaAnalisis');
        let desde = inputDesde?.value || hoyIso;
        let hasta = inputHasta?.value || desde;

        if (hasta < desde) {
            const tmp = desde;
            desde = hasta;
            hasta = tmp;
            if (inputDesde) inputDesde.value = desde;
            if (inputHasta) inputHasta.value = hasta;
        }
        inicio = desde;
        fin = hasta;
        const dias = calcularDiasEnRango(inicio, fin);
        if (inicio === fin) {
            etiqueta = formatearFechaLegible(inicio);
        } else {
            etiqueta = `${formatearFechaLegible(inicio, 'corto')} al ${formatearFechaLegible(fin, 'corto')} (${dias} días)`;
        }
    }

    return { inicio, fin, etiqueta, diasEnRango: calcularDiasEnRango(inicio, fin) };
}

async function asegurarCatalogosAnalisis() {
    if (catalogosAnalisisCargados) return;
    try {
        const [prods, cats] = await Promise.all([
            DB.obtenerProductos(),
            DB.obtenerCategorias()
        ]);
        catalogoProductosAnalisis = prods || [];
        catalogoCategoriasAnalisis = cats || [];
        catalogosAnalisisCargados = true;
    } catch (e) {
        console.warn('[Ventas] No se pudieron cargar catálogos de análisis:', e);
    }
}

function poblarSelectsAnalisis() {
    const selProd = document.getElementById('selectProductoEspecificoAnalisis');
    const selCat = document.getElementById('selectCategoriaAnalisis');

    // Construir mapa unificado: catálogo activo + productos históricos vendidos en el período
    const mapaProds = new Map();
    catalogoProductosAnalisis.forEach(p => {
        mapaProds.set(String(p.id), {
            id: String(p.id),
            nombre: p.nombre,
            categoria: p.categoria_nombre || p.categorias?.nombre || 'General'
        });
    });

    pedidosPeriodoActual.forEach(ped => {
        (ped.pedido_detalles || []).forEach(d => {
            const pId = String(d.producto_id || d.productos?.id || '');
            if (!pId || mapaProds.has(pId)) return;
            mapaProds.set(pId, {
                id: pId,
                nombre: d.productos?.nombre || 'Producto',
                categoria: d.productos?.categorias?.nombre || 'General'
            });
        });
    });

    const listaProds = Array.from(mapaProds.values()).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

    if (selProd) {
        const valorPrevio = selProd.value;
        let html = '<option value="">Todos los productos (elegir uno...)</option>';
        listaProds.forEach(p => {
            html += `<option value="${escapeHtml(p.id)}">${escapeHtml(p.nombre)} — ${escapeHtml(p.categoria)}</option>`;
        });
        selProd.innerHTML = html;
        if (valorPrevio && mapaProds.has(valorPrevio)) {
            selProd.value = valorPrevio;
        }
    }

    // Categorías unificadas
    const setCats = new Set();
    catalogoCategoriasAnalisis.forEach(c => {
        if (c.nombre) setCats.add(c.nombre);
    });
    listaProds.forEach(p => {
        if (p.categoria) setCats.add(p.categoria);
    });

    if (selCat) {
        const valorPrevioCat = selCat.value;
        const catsOrdenadas = Array.from(setCats).sort((a, b) => a.localeCompare(b, 'es'));
        let htmlCat = '<option value="">Todas las categorías</option>';
        catsOrdenadas.forEach(c => {
            htmlCat += `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`;
        });
        selCat.innerHTML = htmlCat;
        if (valorPrevioCat && setCats.has(valorPrevioCat)) {
            selCat.value = valorPrevioCat;
        }
    }
}

async function cargarAnalisisPeriodo() {
    analisisCargadoUnaVez = true;
    const rango = obtenerRangoSeleccionadoAnalisis();
    rangoActivoAnalisis = rango;

    const lblPeriodo = document.getElementById('lblPeriodoActivoAnalisis');
    if (lblPeriodo) {
        lblPeriodo.innerHTML = `<i class="fa-regular fa-calendar me-1"></i> ${escapeHtml(rango.etiqueta)}`;
    }

    const tbodyProds = document.getElementById('tablaProductosBody');
    const tbodyDias = document.getElementById('tablaVentasPorDiaBody');

    if (tbodyProds) {
        tbodyProds.innerHTML = '<tr><td colspan="8" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Consultando ventas y productos del período...</td></tr>';
    }
    if (tbodyDias) {
        tbodyDias.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Calculando ventas por día...</td></tr>';
    }

    await asegurarCatalogosAnalisis();
    const { pedidos, error } = await DB.obtenerResumenVentasPeriodo(rango.inicio, rango.fin);

    if (error && window.posToast) {
        window.posToast(`Aviso al consultar ventas: ${error}`, 'warning');
    }

    pedidosPeriodoActual = pedidos || [];
    poblarSelectsAnalisis();
    reprocesarAnalisisEnMemoria();
}

// Alias de compatibilidad
const cargarProductosMasVendidos = cargarAnalisisPeriodo;

function reprocesarAnalisisEnMemoria() {
    const desglosarSabores = !!document.getElementById('chkDesglosarSabores')?.checked;

    const mapaProductos = {};
    const mapaDias = {};

    let totalVentas = pedidosPeriodoActual.length;
    let totalIngresos = 0;
    let totalEfectivo = 0;
    let totalTarjeta = 0;
    let totalTransferencia = 0;
    let totalUnidades = 0;

    pedidosPeriodoActual.forEach(ped => {
        const totalPed = parseFloat(ped.total || 0);
        const efPed = parseFloat(ped.pago_efectivo || 0);
        const tarPed = parseFloat(ped.pago_tarjeta || 0);
        const trfPed = parseFloat(ped.pago_transferencia || 0);

        totalIngresos += totalPed;
        totalEfectivo += efPed;
        totalTarjeta += tarPed;
        totalTransferencia += trfPed;

        const fechaRef = ped.actualizado_en || ped.creado_en;
        const fechaDiaIso = fechaRef ? formatearFechaLocalISO(new Date(fechaRef)) : rangoActivoAnalisis.inicio;

        if (!mapaDias[fechaDiaIso]) {
            mapaDias[fechaDiaIso] = {
                fecha: fechaDiaIso,
                ventasCount: 0,
                unidades: 0,
                efectivo: 0,
                tarjeta: 0,
                transferencia: 0,
                total: 0
            };
        }
        mapaDias[fechaDiaIso].ventasCount += 1;
        mapaDias[fechaDiaIso].efectivo += efPed;
        mapaDias[fechaDiaIso].tarjeta += tarPed;
        mapaDias[fechaDiaIso].transferencia += trfPed;
        mapaDias[fechaDiaIso].total += totalPed;

        (ped.pedido_detalles || []).forEach(d => {
            const cant = parseInt(d.cantidad || 0, 10);
            if (cant <= 0) return;

            const pPrec = parseFloat(d.precio_unitario || d.productos?.precio || 0);
            const sub = parseFloat(d.subtotal || (cant * pPrec));
            const pId = String(d.producto_id || d.productos?.id || 'sin_id');
            const pNom = d.productos?.nombre || 'Producto';
            const pCat = d.productos?.categorias?.nombre || 'General';
            const pSabores = (d.sabores && String(d.sabores).trim()) ? String(d.sabores).trim() : '';

            totalUnidades += cant;
            mapaDias[fechaDiaIso].unidades += cant;

            const clave = (desglosarSabores && pSabores)
                ? `${pId}__${pSabores.toUpperCase()}`
                : pId;

            if (!mapaProductos[clave]) {
                mapaProductos[clave] = {
                    clave,
                    id: pId,
                    nombre: pNom,
                    sabores: desglosarSabores ? pSabores : '',
                    categoria: pCat,
                    cantidad_total: 0,
                    total_recaudado: 0,
                    precio_unitario: pPrec,
                    ventasIds: new Set(),
                    saboresMap: {},
                    porDiaMap: {}
                };
            }

            const item = mapaProductos[clave];
            item.cantidad_total += cant;
            item.total_recaudado += sub;
            item.ventasIds.add(ped.id);

            if (pSabores) {
                item.saboresMap[pSabores] = (item.saboresMap[pSabores] || 0) + cant;
            }
            item.porDiaMap[fechaDiaIso] = (item.porDiaMap[fechaDiaIso] || 0) + cant;
        });
    });

    // Convertir productos a lista ordenada por cantidad vendida (y recaudado como desempate)
    todosLosProductosVendidos = Object.values(mapaProductos).map(item => ({
        ...item,
        precio_promedio: item.cantidad_total > 0 ? (item.total_recaudado / item.cantidad_total) : item.precio_unitario,
        ventas_count: item.ventasIds.size
    }));

    todosLosProductosVendidos.sort((a, b) => {
        if (b.cantidad_total !== a.cantidad_total) return b.cantidad_total - a.cantidad_total;
        return b.total_recaudado - a.total_recaudado;
    });

    // Convertir días a lista ordenada de más reciente a más antiguo
    const diasOrdenados = Object.values(mapaDias).sort((a, b) => b.fecha.localeCompare(a.fecha));

    resumenGlobalPeriodo = {
        totalVentas,
        totalIngresos,
        totalEfectivo,
        totalTarjeta,
        totalTransferencia,
        totalUnidades,
        diasConVentas: diasOrdenados
    };

    actualizarKpisPeriodo();
    renderizarVentasPorDia();
    aplicarFiltrosProductosAnalisis();
}

function actualizarKpisPeriodo() {
    const r = resumenGlobalPeriodo;
    const diasRango = rangoActivoAnalisis.diasEnRango || 1;

    const lblVentasCount = document.getElementById('lblTotalVentasCountPeriodo');
    const lblTicketProm = document.getElementById('lblTicketPromedioPeriodo');
    const lblIngresos = document.getElementById('lblTotalIngresosMes');
    const lblMetodos = document.getElementById('lblMetodosResumenPeriodo');
    const lblUnidades = document.getElementById('lblTotalUnidadesMes');
    const lblVariedad = document.getElementById('lblVariedadProductosMes');
    const lblTopNom = document.getElementById('lblTopProductoNombre');
    const lblTopVentas = document.getElementById('lblTopProductoVentas');

    if (lblVentasCount) lblVentasCount.textContent = numberFormat(r.totalVentas);
    if (lblTicketProm) {
        const ticketProm = r.totalVentas > 0 ? (r.totalIngresos / r.totalVentas) : 0;
        if (diasRango > 1 && r.totalVentas > 0) {
            const promDia = (r.totalVentas / diasRango).toFixed(1);
            lblTicketProm.textContent = `Prom: ${promDia}/día · Ticket ${MONEDA}${numberFormat(ticketProm)}`;
        } else {
            lblTicketProm.textContent = `Ticket prom: ${MONEDA} ${numberFormat(ticketProm)}`;
        }
    }

    if (lblIngresos) lblIngresos.textContent = `${MONEDA} ${numberFormat(r.totalIngresos)}`;
    if (lblMetodos) {
        if (r.totalIngresos <= 0) {
            lblMetodos.textContent = 'Sin cobros en el período';
            lblMetodos.title = '';
        } else {
            const resumenMet = `Ef: ${MONEDA}${numberFormat(r.totalEfectivo)} · Tar: ${MONEDA}${numberFormat(r.totalTarjeta)} · Trf: ${MONEDA}${numberFormat(r.totalTransferencia)}`;
            lblMetodos.textContent = resumenMet;
            lblMetodos.title = resumenMet;
        }
    }

    if (lblUnidades) lblUnidades.textContent = numberFormat(r.totalUnidades);
    if (lblVariedad) {
        const nVar = todosLosProductosVendidos.length;
        lblVariedad.textContent = `${nVar} ${nVar === 1 ? 'producto distinto' : 'productos distintos'}`;
    }

    if (todosLosProductosVendidos.length > 0) {
        const top1 = todosLosProductosVendidos[0];
        const nomTop = top1.sabores ? `${top1.nombre} (${top1.sabores})` : top1.nombre;
        if (lblTopNom) {
            lblTopNom.textContent = nomTop;
            lblTopNom.title = nomTop;
        }
        if (lblTopVentas) {
            lblTopVentas.textContent = `${numberFormat(top1.cantidad_total)} ${top1.cantidad_total === 1 ? 'unidad' : 'unidades'} (${top1.ventas_count} ${top1.ventas_count === 1 ? 'venta' : 'ventas'})`;
        }
    } else {
        if (lblTopNom) {
            lblTopNom.textContent = 'Sin ventas';
            lblTopNom.title = '';
        }
        if (lblTopVentas) lblTopVentas.textContent = '0 unidades';
    }

    const badgeDias = document.getElementById('badgeCountDiasAnalisis');
    if (badgeDias) badgeDias.textContent = r.diasConVentas.length;
}

// -----------------------------------------------------------------
// FILTROS DE PRODUCTO ESPECÍFICO Y TARJETA DE RESULTADO DESTACADO
// -----------------------------------------------------------------
function onBuscarProductoAnalisis() {
    const input = document.getElementById('inputBuscarProductoAnalisis');
    const selProd = document.getElementById('selectProductoEspecificoAnalisis');
    // Si el usuario escribe en el buscador, limpiar selección fija del dropdown para evitar conflicto
    if (input && input.value.trim() && selProd && selProd.value) {
        selProd.value = '';
    }
    aplicarFiltrosProductosAnalisis();
}

function onSeleccionarProductoAnalisis() {
    const selProd = document.getElementById('selectProductoEspecificoAnalisis');
    const input = document.getElementById('inputBuscarProductoAnalisis');
    if (selProd && selProd.value && input) {
        input.value = '';
    }
    aplicarFiltrosProductosAnalisis();
}

function onToggleDesglosarSabores() {
    reprocesarAnalisisEnMemoria();
}

function limpiarFiltroProductoAnalisis() {
    const input = document.getElementById('inputBuscarProductoAnalisis');
    const selProd = document.getElementById('selectProductoEspecificoAnalisis');
    const selCat = document.getElementById('selectCategoriaAnalisis');
    if (input) input.value = '';
    if (selProd) selProd.value = '';
    if (selCat) selCat.value = '';
    aplicarFiltrosProductosAnalisis();
}

function construirListaProductosDesdePedidos(pedidos, { desglosarSabores = false, prodIdSel = '', catSel = '', texto = '' } = {}) {
    const mapaProductos = {};

    (pedidos || []).forEach(ped => {
        const fechaRef = ped.actualizado_en || ped.creado_en;
        const fechaDiaIso = fechaRef ? formatearFechaLocalISO(new Date(fechaRef)) : rangoActivoAnalisis.inicio;

        (ped.pedido_detalles || []).forEach(d => {
            const cant = parseInt(d.cantidad || 0, 10);
            if (cant <= 0) return;

            const pId = String(d.producto_id || d.productos?.id || 'sin_id');
            const pNom = d.productos?.nombre || 'Producto';
            const pCat = d.productos?.categorias?.nombre || 'General';
            const pSabores = (d.sabores && String(d.sabores).trim()) ? String(d.sabores).trim() : '';

            if (prodIdSel && pId !== prodIdSel) return;
            if (catSel && pCat !== catSel) return;
            if (texto) {
                const textoLinea = `${pNom} ${pSabores} ${pCat}`;
                if (!coincideBusquedaInteligente(textoLinea, texto)) return;
            }

            const pPrec = parseFloat(d.precio_unitario || d.productos?.precio || 0);
            const sub = parseFloat(d.subtotal || (cant * pPrec));

            const clave = (desglosarSabores && pSabores)
                ? `${pId}__${pSabores.toUpperCase()}`
                : pId;

            if (!mapaProductos[clave]) {
                mapaProductos[clave] = {
                    clave,
                    id: pId,
                    nombre: pNom,
                    sabores: desglosarSabores ? pSabores : '',
                    categoria: pCat,
                    cantidad_total: 0,
                    total_recaudado: 0,
                    precio_unitario: pPrec,
                    ventasIds: new Set(),
                    saboresMap: {},
                    porDiaMap: {}
                };
            }

            const item = mapaProductos[clave];
            item.cantidad_total += cant;
            item.total_recaudado += sub;
            item.ventasIds.add(ped.id);

            if (pSabores) {
                item.saboresMap[pSabores] = (item.saboresMap[pSabores] || 0) + cant;
            }
            item.porDiaMap[fechaDiaIso] = (item.porDiaMap[fechaDiaIso] || 0) + cant;
        });
    });

    return Object.values(mapaProductos)
        .map(item => ({
            ...item,
            precio_promedio: item.cantidad_total > 0 ? (item.total_recaudado / item.cantidad_total) : item.precio_unitario,
            ventas_count: item.ventasIds.size
        }))
        .sort((a, b) => {
            if (b.cantidad_total !== a.cantidad_total) return b.cantidad_total - a.cantidad_total;
            return b.total_recaudado - a.total_recaudado;
        });
}

function aplicarFiltrosProductosAnalisis() {
    const texto = (document.getElementById('inputBuscarProductoAnalisis')?.value || '').trim();
    const prodIdSel = (document.getElementById('selectProductoEspecificoAnalisis')?.value || '').trim();
    const catSel = (document.getElementById('selectCategoriaAnalisis')?.value || '').trim();
    const desglosarSabores = !!document.getElementById('chkDesglosarSabores')?.checked;

    const btnLimpiarInput = document.getElementById('btnLimpiarBusquedaProducto');
    const btnLimpiarTodo = document.getElementById('btnLimpiarTodosFiltrosProducto');
    const hayFiltroActivo = Boolean(texto || prodIdSel || catSel);

    if (btnLimpiarInput) btnLimpiarInput.classList.toggle('d-none', !texto);
    if (btnLimpiarTodo) btnLimpiarTodo.classList.toggle('d-none', !hayFiltroActivo);

    if (texto) {
        // Filtrado exacto línea por línea para que búsquedas por sabor (ej. "pizza personal hawaiana") no mezclen otros sabores
        productosFiltradosAnalisis = construirListaProductosDesdePedidos(pedidosPeriodoActual, {
            desglosarSabores,
            prodIdSel,
            catSel,
            texto
        });
    } else {
        productosFiltradosAnalisis = todosLosProductosVendidos.filter(p => {
            if (prodIdSel && String(p.id) !== prodIdSel) return false;
            if (catSel && p.categoria !== catSel) return false;
            return true;
        });
    }

    const badgeProds = document.getElementById('badgeCountProductosAnalisis');
    if (badgeProds) badgeProds.textContent = productosFiltradosAnalisis.length;

    renderizarTarjetaProductoEspecifico({ texto, prodIdSel, catSel });

    paginaProductosActual = 1;
    renderizarPaginaProductos(paginaProductosActual);
}

function renderizarTarjetaProductoEspecifico({ texto, prodIdSel, catSel }) {
    const contenedor = document.getElementById('tarjetaResultadoProducto');
    if (!contenedor) return;

    // Mostrar la tarjeta destacada cuando el usuario consulta un producto específico (por texto o dropdown) o filtra por categoría
    if (!texto && !prodIdSel && !catSel) {
        contenedor.classList.add('d-none');
        contenedor.innerHTML = '';
        return;
    }

    // Determinar título legible de la consulta
    let tituloConsulta = '';
    if (prodIdSel) {
        const prodCat = catalogoProductosAnalisis.find(p => String(p.id) === prodIdSel);
        const prodVendido = todosLosProductosVendidos.find(p => String(p.id) === prodIdSel);
        tituloConsulta = prodCat?.nombre || prodVendido?.nombre || `Producto #${prodIdSel}`;
    } else if (texto) {
        tituloConsulta = `"${texto}"`;
        if (catSel) tituloConsulta += ` en ${catSel}`;
    } else if (catSel) {
        tituloConsulta = `Categoría: ${catSel}`;
    }

    // Recalcular agregados exactos sobre los detalles coincidentes (evitando contar doble pedidos cuando hay varios ítems)
    let totalUnidadesFiltro = 0;
    let totalRecaudadoFiltro = 0;
    const ventasUnicasSet = new Set();
    const saboresAcum = {};
    const porDiaAcum = {};
    const nombresCoincidentes = new Set();

    productosFiltradosAnalisis.forEach(p => {
        totalUnidadesFiltro += p.cantidad_total;
        totalRecaudadoFiltro += p.total_recaudado;
        nombresCoincidentes.add(p.nombre);

        if (p.ventasIds) {
            p.ventasIds.forEach(vid => ventasUnicasSet.add(vid));
        }
        Object.entries(p.saboresMap || {}).forEach(([sab, cnt]) => {
            saboresAcum[sab] = (saboresAcum[sab] || 0) + cnt;
        });
        Object.entries(p.porDiaMap || {}).forEach(([dia, cnt]) => {
            porDiaAcum[dia] = (porDiaAcum[dia] || 0) + cnt;
        });
    });

    const totalVentasFiltro = ventasUnicasSet.size;
    const pctUnidades = resumenGlobalPeriodo.totalUnidades > 0
        ? ((totalUnidadesFiltro / resumenGlobalPeriodo.totalUnidades) * 100).toFixed(1)
        : '0.0';

    const sinVentas = totalUnidadesFiltro === 0;

    // Chips de sabores (si aplican)
    const saboresOrdenados = Object.entries(saboresAcum).sort((a, b) => b[1] - a[1]);
    let saboresBlockHtml = '';
    if (saboresOrdenados.length > 0) {
        const chips = saboresOrdenados.map(([sab, cnt]) =>
            `<span class="flavor-chip"><i class="fa-solid fa-pizza-slice text-warning"></i>${escapeHtml(sab)}: <strong>${cnt}</strong></span>`
        ).join('');
        saboresBlockHtml = `
            <div class="mt-2 pt-2 border-top">
                <div class="small fw-bold text-secondary mb-1.5" style="font-size: 0.75rem;">
                    <i class="fa-solid fa-tags me-1 text-warning"></i>Desglose por sabores (${saboresOrdenados.length}):
                </div>
                <div class="d-flex flex-wrap gap-1.5">${chips}</div>
            </div>
        `;
    }

    // Chips de desglose por día (si el período abarca más de 1 día y hubo ventas)
    const diasOrdenados = Object.entries(porDiaAcum).sort((a, b) => b[0].localeCompare(a[0]));
    let diasBlockHtml = '';
    if (!sinVentas && (rangoActivoAnalisis.diasEnRango > 1 || diasOrdenados.length > 1)) {
        const chipsDias = diasOrdenados.map(([diaIso, cnt]) =>
            `<span class="day-chip"><i class="fa-regular fa-calendar"></i>${escapeHtml(formatearFechaLegible(diaIso, 'corto'))}: <strong>${cnt}</strong></span>`
        ).join('');
        diasBlockHtml = `
            <div class="mt-2 pt-2 border-top">
                <div class="small fw-bold text-secondary mb-1.5" style="font-size: 0.75rem;">
                    <i class="fa-solid fa-calendar-day me-1 text-primary"></i>Unidades vendidas por día:
                </div>
                <div class="d-flex flex-wrap gap-1.5">${chipsDias}</div>
            </div>
        `;
    }

    // Subtítulo si la búsqueda por texto coincidió con un único producto exacto
    const coincidenciaExactaHtml = (!prodIdSel && nombresCoincidentes.size === 1)
        ? `<span class="badge bg-success-subtle text-success border border-success-subtle ms-2">${escapeHtml(Array.from(nombresCoincidentes)[0])}</span>`
        : (!prodIdSel && nombresCoincidentes.size > 1)
            ? `<span class="badge bg-light text-secondary border ms-2">${nombresCoincidentes.size} productos coinciden</span>`
            : '';

    contenedor.classList.remove('d-none');
    contenedor.innerHTML = `
        <div class="card shadow-xs rounded-4 p-3 product-highlight-card ${sinVentas ? 'sin-ventas' : ''}">
            <div class="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-2">
                <div>
                    <div class="small fw-bold text-uppercase ${sinVentas ? 'text-warning-emphasis' : 'text-success'}" style="font-size: 0.72rem; letter-spacing: 0.04em;">
                        <i class="fa-solid ${sinVentas ? 'fa-circle-info' : 'fa-circle-check'} me-1"></i>
                        Resultado de consulta específica
                    </div>
                    <h5 class="fw-bold mb-0 mt-0.5 text-dark d-flex flex-wrap align-items-center">
                        <span>${escapeHtml(tituloConsulta)}</span>
                        ${coincidenciaExactaHtml}
                    </h5>
                    <div class="small text-secondary mt-0.5">
                        Período: <strong>${escapeHtml(rangoActivoAnalisis.etiqueta)}</strong>
                    </div>
                </div>
                <button type="button" class="btn btn-sm btn-outline-secondary rounded-3 py-1 px-2" onclick="limpiarFiltroProductoAnalisis()" title="Cerrar consulta">
                    <i class="fa-solid fa-xmark me-1"></i>Quitar filtro
                </button>
            </div>

            ${sinVentas ? `
                <div class="d-flex align-items-center gap-3 p-2.5 rounded-3 product-highlight-stat mt-1">
                    <div class="fs-2 fw-bold text-warning lh-1">0</div>
                    <div>
                        <div class="fw-bold text-dark">0 unidades vendidas en este período</div>
                        <div class="small text-secondary">No se registraron ventas pagadas que coincidan con ${escapeHtml(tituloConsulta)} en ${escapeHtml(rangoActivoAnalisis.etiqueta)}.</div>
                    </div>
                </div>
            ` : `
                <div class="row g-2 mt-1">
                    <div class="col-6 col-md-3">
                        <div class="product-highlight-stat h-100">
                            <div class="small text-secondary fw-semibold" style="font-size: 0.74rem;">Unidades Vendidas</div>
                            <div class="fs-4 fw-bold text-success lh-sm mt-0.5">${numberFormat(totalUnidadesFiltro)}</div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="product-highlight-stat h-100">
                            <div class="small text-secondary fw-semibold" style="font-size: 0.74rem;">Presente en</div>
                            <div class="fs-4 fw-bold text-dark lh-sm mt-0.5">${numberFormat(totalVentasFiltro)} <span class="fs-6 fw-semibold text-secondary">${totalVentasFiltro === 1 ? 'venta' : 'ventas'}</span></div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="product-highlight-stat h-100">
                            <div class="small text-secondary fw-semibold" style="font-size: 0.74rem;">Total Recaudado</div>
                            <div class="fs-4 fw-bold text-dark lh-sm mt-0.5">${MONEDA} ${numberFormat(totalRecaudadoFiltro)}</div>
                        </div>
                    </div>
                    <div class="col-6 col-md-3">
                        <div class="product-highlight-stat h-100">
                            <div class="small text-secondary fw-semibold" style="font-size: 0.74rem;">Participación</div>
                            <div class="fs-4 fw-bold text-primary lh-sm mt-0.5">${pctUnidades}%</div>
                        </div>
                    </div>
                </div>
                ${saboresBlockHtml}
                ${diasBlockHtml}
            `}
        </div>
    `;
}

// -----------------------------------------------------------------
// PESTAÑAS DE DETALLE: RANKING DE PRODUCTOS Y VENTAS POR DÍA
// -----------------------------------------------------------------
function cambiarTabAnalisis(tab) {
    tabAnalisisActivo = tab;
    const btnProds = document.getElementById('tabRankingProductosBtn');
    const btnDias = document.getElementById('tabVentasPorDiaBtn');
    const panelProds = document.getElementById('panelRankingProductos');
    const panelDias = document.getElementById('panelVentasPorDia');

    const esProds = (tab === 'productos');
    if (btnProds) btnProds.classList.toggle('active', esProds);
    if (btnDias) btnDias.classList.toggle('active', !esProds);
    if (panelProds) panelProds.classList.toggle('d-none', !esProds);
    if (panelDias) panelDias.classList.toggle('d-none', esProds);
}

function renderizarVentasPorDia() {
    const tbody = document.getElementById('tablaVentasPorDiaBody');
    if (!tbody) return;

    const dias = resumenGlobalPeriodo.diasConVentas || [];
    const totalPeriodo = resumenGlobalPeriodo.totalIngresos || 0;

    if (dias.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-regular fa-calendar-xmark fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No se registraron ventas en el período seleccionado.
                </td>
            </tr>
        `;
        return;
    }

    let html = '';
    dias.forEach(d => {
        const pct = totalPeriodo > 0 ? ((d.total / totalPeriodo) * 100).toFixed(1) : '0.0';
        const detallesMetodos = [];
        if (d.efectivo > 0) detallesMetodos.push(`<span class="text-success fw-semibold">Ef: ${MONEDA}${numberFormat(d.efectivo)}</span>`);
        if (d.tarjeta > 0) detallesMetodos.push(`<span class="text-primary fw-semibold">Tar: ${MONEDA}${numberFormat(d.tarjeta)}</span>`);
        if (d.transferencia > 0) detallesMetodos.push(`<span class="text-warning-emphasis fw-semibold">Trf: ${MONEDA}${numberFormat(d.transferencia)}</span>`);

        html += `
            <tr>
                <td class="ps-3">
                    <div class="fw-bold text-dark text-capitalize">${escapeHtml(formatearFechaLegible(d.fecha))}</div>
                    <small class="text-muted">${escapeHtml(d.fecha)}</small>
                </td>
                <td class="text-center">
                    <span class="badge bg-success-subtle text-success border border-success-subtle px-3 py-1.5 fs-6 fw-bold rounded-pill">
                        ${numberFormat(d.ventasCount)} ${d.ventasCount === 1 ? 'venta' : 'ventas'}
                    </span>
                </td>
                <td class="text-center fw-semibold text-secondary">
                    ${numberFormat(d.unidades)} uds
                </td>
                <td style="font-size: 0.78rem; line-height: 1.35;">
                    ${detallesMetodos.length > 0 ? detallesMetodos.join(' · ') : '<span class="text-muted">-</span>'}
                </td>
                <td class="text-end">
                    <strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(d.total)}</strong>
                </td>
                <td class="text-end">
                    <div class="d-flex align-items-center justify-content-end gap-2">
                        <span class="small fw-bold text-secondary" style="font-size: 0.78rem;">${pct}%</span>
                        <div class="progress" style="width: 55px; height: 6px;">
                            <div class="progress-bar bg-success" role="progressbar" style="width: ${pct}%;"></div>
                        </div>
                    </div>
                </td>
                <td class="pe-3 text-end">
                    <button type="button" class="btn btn-sm btn-outline-primary py-1 px-2.5 rounded-2 fw-semibold text-nowrap" onclick="verTicketsDeFecha('${escapeHtml(d.fecha)}')" title="Ver todos los tickets de este día">
                        <i class="fa-solid fa-receipt me-1"></i>Ver tickets
                    </button>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

function verTicketsDeFecha(fechaIso) {
    if (!fechaIso) return;
    const inputFecha = document.getElementById('filtroFechaVentas');
    if (inputFecha) inputFecha.value = fechaIso;
    alternarVistaPrincipal('ventas');
    cargarReporteVentas();
}

function renderizarPaginaProductos(pagina) {
    const tbody = document.getElementById('tablaProductosBody');
    if (!tbody) return;

    const lista = productosFiltradosAnalisis;

    if (lista.length === 0) {
        const hayVentasPeriodo = todosLosProductosVendidos.length > 0;
        tbody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-5 text-muted">
                    <i class="fa-solid ${hayVentasPeriodo ? 'fa-magnifying-glass' : 'fa-trophy'} fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    ${hayVentasPeriodo
                        ? 'Ningún producto vendido coincide con el filtro aplicado en este período.'
                        : 'No se han registrado ventas de productos en el período seleccionado.'}
                </td>
            </tr>
        `;
        actualizarPaginadorProductos(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = lista.length;
    const totalPaginas = Math.ceil(totalRegistros / productosPorPagina);
    paginaProductosActual = Math.max(1, Math.min(pagina, totalPaginas));

    const totalUnidadesGlobal = resumenGlobalPeriodo.totalUnidades > 0
        ? resumenGlobalPeriodo.totalUnidades
        : lista.reduce((acc, p) => acc + p.cantidad_total, 0);

    const inicio = (paginaProductosActual - 1) * productosPorPagina;
    const fin = Math.min(inicio + productosPorPagina, totalRegistros);
    const productosPagina = lista.slice(inicio, fin);

    const desglosarSabores = !!document.getElementById('chkDesglosarSabores')?.checked;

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
        if (desglosarSabores && p.sabores) {
            saboresHtml = `<div class="small text-secondary fw-semibold mt-0.5" style="font-size: 0.78rem;"><i class="fa-solid fa-pizza-slice text-warning me-1"></i>${escapeHtml(p.sabores)}</div>`;
        } else if (!desglosarSabores && p.saboresMap && Object.keys(p.saboresMap).length > 0) {
            const topSabores = Object.entries(p.saboresMap)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
                .map(([sab, cnt]) => `${escapeHtml(sab)} (${cnt})`)
                .join(' · ');
            const extras = Object.keys(p.saboresMap).length > 4 ? ` +${Object.keys(p.saboresMap).length - 4} más` : '';
            saboresHtml = `<div class="small text-secondary mt-0.5" style="font-size: 0.76rem;"><i class="fa-solid fa-pizza-slice text-warning me-1"></i>${topSabores}${extras}</div>`;
        }

        // Porcentaje sobre el total de unidades del período
        const porcentaje = totalUnidadesGlobal > 0 ? ((p.cantidad_total / totalUnidadesGlobal) * 100).toFixed(1) : '0.0';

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
                        ${numberFormat(p.cantidad_total)} ${p.cantidad_total === 1 ? 'ud' : 'uds'}
                    </span>
                </td>
                <td class="text-center fw-semibold text-secondary">
                    ${numberFormat(p.ventas_count)} ${p.ventas_count === 1 ? 'venta' : 'ventas'}
                </td>
                <td class="text-end fw-semibold text-secondary">${MONEDA} ${numberFormat(p.precio_promedio)}</td>
                <td class="text-end"><strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(p.total_recaudado)}</strong></td>
                <td class="pe-3 text-end">
                    <div class="d-flex align-items-center justify-content-end gap-2">
                        <span class="small fw-bold text-secondary" style="font-size: 0.78rem;">${porcentaje}%</span>
                        <div class="progress" style="width: 56px; height: 6px;" title="${porcentaje}% del total de unidades">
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
// 3B. HISTORIAL DE PEDIDOS Y REIMPRESIÓN (FACTURA / PRECUENTA / COMANDA)
// -----------------------------------------------------------------
function actualizarBotonesPresetHistorialUI() {
    document.querySelectorAll('#grupoPresetsHistorial [data-preset-hist]').forEach(btn => {
        const isAct = btn.getAttribute('data-preset-hist') === presetHistorialActivo;
        btn.classList.toggle('active', isAct);
    });
}

function aplicarPresetHistorial(preset) {
    const ahora = new Date();
    const hoyIso = formatearFechaLocalISO(ahora);
    const ayerIso = formatearFechaLocalISO(sumarDiasLocal(ahora, -1));
    presetHistorialActivo = preset;

    const inputDesde = document.getElementById('filtroDesdeHistorial');
    const inputHasta = document.getElementById('filtroHastaHistorial');

    if (preset === 'hoy') {
        if (inputDesde) inputDesde.value = hoyIso;
        if (inputHasta) inputHasta.value = hoyIso;
    } else if (preset === 'ayer') {
        if (inputDesde) inputDesde.value = ayerIso;
        if (inputHasta) inputHasta.value = ayerIso;
    } else if (preset === '7dias') {
        const hace6Iso = formatearFechaLocalISO(sumarDiasLocal(ahora, -6));
        if (inputDesde) inputDesde.value = hace6Iso;
        if (inputHasta) inputHasta.value = hoyIso;
    } else if (preset === 'mes_actual') {
        const primeroMes = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}-01`;
        if (inputDesde) inputDesde.value = primeroMes;
        if (inputHasta) inputHasta.value = hoyIso;
    } else if (preset === 'ultimos_100') {
        if (inputDesde) inputDesde.value = '';
        if (inputHasta) inputHasta.value = '';
    }

    actualizarBotonesPresetHistorialUI();
    cargarHistorialPedidos();
}

function onCambioFechaManualHistorial() {
    presetHistorialActivo = null;
    actualizarBotonesPresetHistorialUI();
    cargarHistorialPedidos();
}

async function cargarHistorialPedidos() {
    historialCargadoUnaVez = true;
    const tbody = document.getElementById('tablaHistorialPedidosBody');
    const lblPeriodo = document.getElementById('lblPeriodoActivoHistorial');

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-5 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando historial de pedidos...</td></tr>';
    }

    const inputDesde = document.getElementById('filtroDesdeHistorial');
    const inputHasta = document.getElementById('filtroHastaHistorial');
    let desde = (inputDesde?.value || '').trim();
    let hasta = (inputHasta?.value || '').trim();

    if (desde && hasta && hasta < desde) {
        const tmp = desde;
        desde = hasta;
        hasta = tmp;
        if (inputDesde) inputDesde.value = desde;
        if (inputHasta) inputHasta.value = hasta;
    }

    let etiqueta = 'Últimos 100 pedidos';
    if (desde || hasta) {
        const fIni = desde || hasta;
        const fFin = hasta || desde;
        if (fIni === fFin) {
            const hoyIso = formatearFechaLocalISO(new Date());
            const ayerIso = formatearFechaLocalISO(sumarDiasLocal(new Date(), -1));
            if (fIni === hoyIso) etiqueta = `Hoy — ${formatearFechaLegible(fIni)}`;
            else if (fIni === ayerIso) etiqueta = `Ayer — ${formatearFechaLegible(fIni)}`;
            else etiqueta = formatearFechaLegible(fIni);
        } else {
            etiqueta = `${formatearFechaLegible(fIni, 'corto')} al ${formatearFechaLegible(fFin, 'corto')}`;
        }
    }

    if (lblPeriodo) {
        lblPeriodo.innerHTML = `<i class="fa-regular fa-calendar me-1"></i> ${escapeHtml(etiqueta)}`;
    }

    const { pedidos, error } = await DB.obtenerHistorialPedidos({
        fechaInicio: desde || null,
        fechaFin: hasta || null,
        limit: 100
    });

    if (error && window.posToast) {
        window.posToast(`Aviso al consultar historial: ${error}`, 'warning');
    }

    todosLosPedidosHistorial = pedidos || [];
    aplicarFiltrosHistorial();
}

function limpiarFiltrosHistorial() {
    const inputBusq = document.getElementById('inputBuscarHistorial');
    const selEst = document.getElementById('selectEstadoHistorial');
    const selTipo = document.getElementById('selectTipoHistorial');
    if (inputBusq) inputBusq.value = '';
    if (selEst) selEst.value = '';
    if (selTipo) selTipo.value = '';
    aplicarFiltrosHistorial();
}

function filtrarListaPedidosHistorial(lista, { texto = '', estado = '', tipo = '' } = {}) {
    const q = (texto || '').trim();
    return (lista || []).filter(p => {
        // Filtro por estado
        if (estado === 'pagado' && p.estado !== 'pagado') return false;
        if (estado === 'cancelado' && p.estado !== 'cancelado') return false;
        if (estado === 'activos' && !['abierto', 'en_preparacion', 'servido'].includes(p.estado)) return false;

        // Filtro por tipo de pedido
        const tipoNorm = (p.tipo_pedido === 'para_llevar') ? 'llevar' : (p.tipo_pedido || 'mesa');
        if (tipo && tipoNorm !== tipo) return false;

        // Filtro por texto libre (#id, mesa, cliente, mesero, productos y sabores)
        if (q) {
            const qLimpia = q.replace(/^#/, '');
            const mesaTxt = p.mesas?.numero ? `mesa ${p.mesas.numero} ${p.mesas.numero}` : '';
            const itemsTxt = (p.pedido_detalles || [])
                .map(d => `${d.productos?.nombre || ''} ${d.sabores || ''}`)
                .join(' ');
            const objetivo = `#${p.id} ${p.id} ${mesaTxt} ${p.cliente_nombre || ''} ${p.usuarios?.nombre || ''} ${tipoNorm} ${itemsTxt}`;
            if (!coincideBusquedaInteligente(objetivo, qLimpia)) return false;
        }

        return true;
    });
}

function aplicarFiltrosHistorial() {
    const texto = (document.getElementById('inputBuscarHistorial')?.value || '').trim();
    const estado = (document.getElementById('selectEstadoHistorial')?.value || '').trim();
    const tipo = (document.getElementById('selectTipoHistorial')?.value || '').trim();

    const btnLimpiar = document.getElementById('btnLimpiarBusquedaHistorial');
    if (btnLimpiar) btnLimpiar.classList.toggle('d-none', !(texto || estado || tipo));

    pedidosHistorialFiltrados = filtrarListaPedidosHistorial(todosLosPedidosHistorial, { texto, estado, tipo });

    // Actualizar contadores sobre la lista filtrada
    let cntPagados = 0, cntActivos = 0, cntCancelados = 0;
    pedidosHistorialFiltrados.forEach(p => {
        if (p.estado === 'pagado') cntPagados++;
        else if (p.estado === 'cancelado') cntCancelados++;
        else cntActivos++;
    });

    const elTot = document.getElementById('lblHistCountTotal');
    const elPag = document.getElementById('lblHistCountPagados');
    const elAct = document.getElementById('lblHistCountActivos');
    const elCan = document.getElementById('lblHistCountCancelados');
    if (elTot) elTot.textContent = numberFormat(pedidosHistorialFiltrados.length);
    if (elPag) elPag.textContent = numberFormat(cntPagados);
    if (elAct) elAct.textContent = numberFormat(cntActivos);
    if (elCan) elCan.textContent = numberFormat(cntCancelados);

    paginaHistorialActual = 1;
    renderizarPaginaHistorial(paginaHistorialActual);
}

function obtenerBadgeEstadoPedido(estado) {
    if (estado === 'pagado') {
        return '<span class="badge bg-success-subtle text-success border border-success-subtle px-2.5 py-1 rounded-pill fw-semibold"><i class="fa-solid fa-circle-check me-1"></i>Pagado</span>';
    }
    if (estado === 'en_preparacion') {
        return '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle px-2.5 py-1 rounded-pill fw-semibold"><i class="fa-solid fa-fire-burner me-1"></i>Cocina</span>';
    }
    if (estado === 'servido') {
        return '<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle px-2.5 py-1 rounded-pill fw-semibold"><i class="fa-solid fa-bell-concierge me-1"></i>Servido</span>';
    }
    if (estado === 'cancelado') {
        return '<span class="badge bg-danger-subtle text-danger border border-danger-subtle px-2.5 py-1 rounded-pill fw-semibold"><i class="fa-solid fa-ban me-1"></i>Cancelado</span>';
    }
    return '<span class="badge bg-secondary-subtle text-secondary border px-2.5 py-1 rounded-pill fw-semibold"><i class="fa-regular fa-clock me-1"></i>Abierto</span>';
}

function obtenerDestinoHtmlPedido(p) {
    const rawCli = (p.cliente_nombre || '').trim();
    const cliName = rawCli ? escapeHtml(rawCli) : '';
    const mesero = p.usuarios?.nombre ? escapeHtml(p.usuarios.nombre) : '';

    const esParaLlevar = (p.tipo_pedido === 'llevar' || p.tipo_pedido === 'para_llevar');
    const esDomicilio = (p.tipo_pedido === 'domicilio');

    let badge = '';
    let mostrarCli = false;

    if (esParaLlevar) {
        mostrarCli = Boolean(cliName && !/^cliente\s*para\s*llevar$/i.test(rawCli) && rawCli.toLowerCase() !== 'general');
        badge = '<span class="badge bg-warning text-dark px-2 py-1 rounded-2 fw-semibold"><i class="fa-solid fa-bag-shopping me-1"></i>Para Llevar</span>';
    } else if (esDomicilio) {
        mostrarCli = Boolean(cliName && rawCli.toLowerCase() !== 'general');
        badge = '<span class="badge bg-info text-white px-2 py-1 rounded-2 fw-semibold"><i class="fa-solid fa-motorcycle me-1"></i>Domicilio</span>';
    } else {
        let numMesa = String(p.mesas?.numero || p.mesa_numero || '-').trim();
        if (numMesa !== '-' && !numMesa.toLowerCase().startsWith('mesa')) {
            numMesa = `Mesa ${numMesa}`;
        }
        const cliEsMesa = /^mesa\s*\d+/i.test(rawCli) || rawCli.toLowerCase() === numMesa.toLowerCase();
        mostrarCli = Boolean(cliName && rawCli.toLowerCase() !== 'general' && !cliEsMesa);
        badge = `<span class="badge bg-primary-subtle text-primary border border-primary-subtle px-2 py-1 rounded-2 fw-semibold"><i class="fa-solid fa-chair me-1"></i>${escapeHtml(numMesa)}</span>`;
    }

    return `
        <div>
            ${badge}
            ${mostrarCli ? `<div class="small text-dark fw-semibold mt-1" style="font-size: 0.78rem;">${cliName}</div>` : ''}
            ${mesero ? `<div class="text-muted" style="font-size: 0.72rem;"><i class="fa-regular fa-user me-1"></i>${mesero}</div>` : ''}
        </div>
    `;
}

function renderizarPaginaHistorial(pagina) {
    const tbody = document.getElementById('tablaHistorialPedidosBody');
    if (!tbody) return;

    const lista = pedidosHistorialFiltrados;

    if (lista.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="7" class="text-center py-5 text-muted">
                    <i class="fa-solid fa-clock-rotate-left fs-1 text-secondary opacity-50 mb-2 d-block"></i>
                    No se encontraron pedidos con los filtros seleccionados.
                </td>
            </tr>
        `;
        actualizarPaginadorHistorial(0, 0, 0, 1, 1);
        return;
    }

    const totalRegistros = lista.length;
    const totalPaginas = Math.ceil(totalRegistros / historialPorPagina);
    paginaHistorialActual = Math.max(1, Math.min(pagina, totalPaginas));

    const inicio = (paginaHistorialActual - 1) * historialPorPagina;
    const fin = Math.min(inicio + historialPorPagina, totalRegistros);
    const pedidosPagina = lista.slice(inicio, fin);

    let html = '';
    pedidosPagina.forEach(p => {
        const dt = p.creado_en ? new Date(p.creado_en) : null;
        const fechaStr = dt ? dt.toLocaleDateString('es-CO', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '--/--/--';
        const horaStr = dt ? dt.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' }) : '--:--';

        const detalles = p.pedido_detalles || [];
        let itemsPreviewHtml = '<span class="text-muted small">Sin ítems</span>';
        if (detalles.length > 0) {
            const primeros = detalles.slice(0, 2).map(d => {
                const nom = escapeHtml(d.productos?.nombre || 'Producto');
                const sab = (d.sabores && String(d.sabores).trim())
                    ? ` <span class="text-muted">(${escapeHtml(String(d.sabores).trim())})</span>`
                    : '';
                return `<div class="text-truncate"><strong class="text-dark">[${d.cantidad || 1}]</strong> ${nom}${sab}</div>`;
            }).join('');
            const restantes = detalles.length > 2
                ? `<div class="text-primary fw-semibold" style="font-size: 0.74rem; cursor: pointer;" onclick="verDetallePedidoHistorial(${p.id})">+${detalles.length - 2} producto(s) más...</div>`
                : '';
            itemsPreviewHtml = `<div class="historial-items-preview">${primeros}${restantes}</div>`;
        }

        const esPagado = p.estado === 'pagado';
        const metodoSub = (esPagado && p.metodo_pago)
            ? `<div class="text-muted text-capitalize" style="font-size: 0.72rem;">${escapeHtml(p.metodo_pago)}</div>`
            : '';

        const btnFacturaHtml = esPagado
            ? `<button type="button" class="btn btn-sm btn-outline-success btn-reprint" onclick="reimprimirFacturaHistorial(${p.id})" title="Reimprimir Factura / Recibo de Pago">
                    <i class="fa-solid fa-file-invoice-dollar"></i><span>Factura</span>
               </button>`
            : `<button type="button" class="btn btn-sm btn-outline-secondary btn-reprint opacity-50" disabled title="La factura solo está disponible para pedidos pagados">
                    <i class="fa-solid fa-file-invoice-dollar"></i><span>Factura</span>
               </button>`;

        html += `
            <tr>
                <td class="ps-3">
                    <div class="d-flex align-items-center gap-1.5">
                        <span class="badge-ticket">#${p.id}</span>
                        <button type="button" class="btn btn-sm btn-light border py-0.5 px-1.5" onclick="verDetallePedidoHistorial(${p.id})" title="Ver detalle completo del pedido">
                            <i class="fa-solid fa-eye text-secondary" style="font-size: 0.76rem;"></i>
                        </button>
                    </div>
                </td>
                <td>
                    <div class="fw-semibold text-dark" style="font-size: 0.86rem;">${horaStr}</div>
                    <small class="text-muted" style="font-size: 0.74rem;">${fechaStr}</small>
                </td>
                <td>${obtenerDestinoHtmlPedido(p)}</td>
                <td>${itemsPreviewHtml}</td>
                <td class="text-center">${obtenerBadgeEstadoPedido(p.estado)}</td>
                <td class="text-end">
                    <strong class="fs-6 fw-bold text-dark">${MONEDA} ${numberFormat(p.total)}</strong>
                    ${metodoSub}
                </td>
                <td class="pe-3 text-end">
                    <div class="btn-reprint-group">
                        ${btnFacturaHtml}
                        <button type="button" class="btn btn-sm btn-outline-primary btn-reprint" onclick="reimprimirPrecuentaHistorial(${p.id})" title="Reimprimir Precuenta">
                            <i class="fa-solid fa-file-lines"></i><span>Precuenta</span>
                        </button>
                        <button type="button" class="btn btn-sm btn-reprint btn-reprint-comanda" onclick="reimprimirComandaHistorial(${p.id})" title="Reimprimir Comanda completa">
                            <i class="fa-solid fa-fire-burner"></i><span>Comanda</span>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    actualizarPaginadorHistorial(inicio + 1, fin, totalRegistros, paginaHistorialActual, totalPaginas);
}

function actualizarPaginadorHistorial(desde, hasta, total, paginaActual, totalPaginas) {
    const lblInfo = document.getElementById('lblPaginadorHistorialInfo');
    const ulPag = document.getElementById('ulPaginacionHistorial');

    if (lblInfo) {
        lblInfo.textContent = total === 0
            ? 'Mostrando 0 a 0 de 0 pedidos'
            : `Mostrando ${desde} a ${hasta} de ${total} pedidos`;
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
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual > 1 ? `cambiarPaginaHistorial(${paginaActual - 1})` : 'return false;'}" aria-label="Anterior">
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
                        <a class="page-link" href="javascript:void(0)" onclick="cambiarPaginaHistorial(${i})">${i}</a>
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
            <a class="page-link" href="javascript:void(0)" onclick="${paginaActual < totalPaginas ? `cambiarPaginaHistorial(${paginaActual + 1})` : 'return false;'}" aria-label="Siguiente">
                <i class="fa-solid fa-chevron-right small"></i>
            </a>
        </li>
    `;

    ulPag.innerHTML = itemsHtml;
}

function cambiarPaginaHistorial(nuevaPagina) {
    renderizarPaginaHistorial(nuevaPagina);
}

function cambiarHistorialPorPagina(nuevoLimite) {
    historialPorPagina = parseInt(nuevoLimite, 10) || 10;
    paginaHistorialActual = 1;
    renderizarPaginaHistorial(paginaHistorialActual);
}

function verDetallePedidoHistorial(pedidoId) {
    const p = todosLosPedidosHistorial.find(item => String(item.id) === String(pedidoId));
    const modalEl = document.getElementById('modalDetallePedidoHistorial');
    const titulo = document.getElementById('modalDetallePedidoHistTitulo');
    const body = document.getElementById('modalDetallePedidoHistBody');
    const btnFac = document.getElementById('btnModalReimpFactura');
    const btnPre = document.getElementById('btnModalReimpPrecuenta');
    const btnCom = document.getElementById('btnModalReimpComanda');

    if (!p || !modalEl || !body) return;

    const esPagado = p.estado === 'pagado';
    const fechaCreado = p.creado_en ? new Date(p.creado_en).toLocaleString('es-CO') : '--';
    const detalles = p.pedido_detalles || [];

    if (titulo) {
        titulo.innerHTML = `
            <i class="fa-solid fa-receipt text-primary"></i>
            <span>Pedido #${p.id}</span>
            <span class="ms-1">${obtenerBadgeEstadoPedido(p.estado)}</span>
        `;
    }

    if (btnFac) {
        btnFac.disabled = !esPagado;
        btnFac.title = esPagado ? 'Imprimir Factura / Recibo de Pago' : 'Solo disponible para pedidos pagados';
        btnFac.onclick = () => reimprimirFacturaHistorial(p.id);
    }
    if (btnPre) {
        btnPre.onclick = () => reimprimirPrecuentaHistorial(p.id);
    }
    if (btnCom) {
        btnCom.onclick = () => reimprimirComandaHistorial(p.id);
    }

    let itemsHtml = '<p class="text-muted text-center py-3 mb-0">Sin productos registrados en este pedido.</p>';
    if (detalles.length > 0) {
        itemsHtml = '<div class="list-group list-group-flush">';
        detalles.forEach(d => {
            const cant = parseInt(d.cantidad || 1, 10);
            const nom = escapeHtml(d.productos?.nombre || 'Producto');
            const prec = parseFloat(d.precio_unitario || d.productos?.precio || 0);
            const sub = parseFloat(d.subtotal || (cant * prec));
            const sab = (d.sabores && String(d.sabores).trim())
                ? `<div class="small text-secondary"><i class="fa-solid fa-pizza-slice text-warning me-1"></i>${escapeHtml(String(d.sabores).trim())}</div>`
                : '';
            const nota = (d.notas && String(d.notas).trim())
                ? `<div class="small text-muted fst-italic"><i class="fa-regular fa-note-sticky me-1"></i>${escapeHtml(String(d.notas).trim())}</div>`
                : '';

            itemsHtml += `
                <div class="list-group-item px-0 py-2 d-flex justify-content-between align-items-start gap-2">
                    <div>
                        <div class="fw-bold text-dark"><span class="badge bg-secondary-subtle text-dark me-1">${cant}x</span>${nom}</div>
                        ${sab}
                        ${nota}
                        <div class="text-muted" style="font-size: 0.74rem;">Unit: ${MONEDA} ${numberFormat(prec)}</div>
                    </div>
                    <strong class="text-dark text-nowrap">${MONEDA} ${numberFormat(sub)}</strong>
                </div>
            `;
        });
        itemsHtml += '</div>';
    }

    let pagoHtml = '<div class="small text-muted">Aún sin cobro registrado.</div>';
    if (esPagado) {
        const ef = parseFloat(p.pago_efectivo || 0);
        const tar = parseFloat(p.pago_tarjeta || 0);
        const trf = parseFloat(p.pago_transferencia || 0);
        const lineas = [];
        if (ef > 0) lineas.push(`<div class="d-flex justify-content-between"><span>Efectivo:</span><strong class="text-success">${MONEDA} ${numberFormat(ef)}</strong></div>`);
        if (tar > 0) lineas.push(`<div class="d-flex justify-content-between"><span>Tarjeta:</span><strong class="text-primary">${MONEDA} ${numberFormat(tar)}</strong></div>`);
        if (trf > 0) lineas.push(`<div class="d-flex justify-content-between"><span>Transferencia:</span><strong class="text-warning-emphasis">${MONEDA} ${numberFormat(trf)}</strong></div>`);
        pagoHtml = `
            <div class="small">
                <div class="mb-1"><span class="text-secondary">Método:</span> <strong class="text-capitalize">${escapeHtml(p.metodo_pago || 'General')}</strong></div>
                ${lineas.join('')}
            </div>
        `;
    }

    body.innerHTML = `
        <div class="row g-3 mb-3 small">
            <div class="col-md-6">
                <div class="p-3 rounded-3 bg-light border h-100">
                    <div class="fw-bold text-dark mb-2">Información del Pedido</div>
                    <div class="mb-1">${obtenerDestinoHtmlPedido(p)}</div>
                    <div><span class="text-secondary">Fecha creación:</span> ${fechaCreado}</div>
                    ${p.telefono_cliente ? `<div><span class="text-secondary">Teléfono:</span> ${escapeHtml(p.telefono_cliente)}</div>` : ''}
                    ${p.direccion_entrega ? `<div><span class="text-secondary">Dirección:</span> ${escapeHtml(p.direccion_entrega)}</div>` : ''}
                    ${p.notas ? `<div class="mt-1 p-2 rounded bg-white border"><span class="text-secondary fw-semibold">Notas:</span> ${escapeHtml(p.notas)}</div>` : ''}
                </div>
            </div>
            <div class="col-md-6">
                <div class="p-3 rounded-3 bg-light border h-100 d-flex flex-column justify-content-between">
                    <div>
                        <div class="fw-bold text-dark mb-2">Pago y Totales</div>
                        ${pagoHtml}
                    </div>
                    <div class="border-top pt-2 mt-2 d-flex justify-content-between align-items-center">
                        <span class="fw-bold text-dark">TOTAL:</span>
                        <span class="fs-5 fw-bold text-success">${MONEDA} ${numberFormat(p.total)}</span>
                    </div>
                </div>
            </div>
        </div>

        <div class="p-3 rounded-3 border bg-white">
            <div class="fw-bold text-dark small mb-2">
                <i class="fa-solid fa-utensils text-warning me-1"></i>
                Productos del Pedido (${detalles.length})
            </div>
            ${itemsHtml}
        </div>
    `;

    bootstrap.Modal.getOrCreateInstance(modalEl).show();
}

function reimprimirFacturaHistorial(pedidoId) {
    if (!pedidoId) return;
    window.open(`/print/recibo.html?id=${pedidoId}&auto=true`, `recibo_${pedidoId}`, 'width=440,height=680,top=60,left=60,scrollbars=yes');
}

function reimprimirPrecuentaHistorial(pedidoId) {
    if (!pedidoId) return;
    if (window.UI && typeof window.UI.imprimirPrecuentaPedido === 'function') {
        window.UI.imprimirPrecuentaPedido(pedidoId);
        return;
    }
    window.open(`/print/imprimir_precuenta.html?id=${pedidoId}&auto=true`, `precuenta_${pedidoId}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
}

async function reimprimirComandaHistorial(pedidoId) {
    if (!pedidoId) return;
    if (window.PrintStation && typeof window.PrintStation.enviarComandaPorPedidoId === 'function') {
        await window.PrintStation.enviarComandaPorPedidoId(pedidoId, false);
        return;
    }
    window.open(`/print/imprimir_comanda.html?id=${pedidoId}&auto=true`, `comanda_${pedidoId}_${Date.now()}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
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
                    <button type="button" class="btn btn-sm btn-outline-secondary py-1 px-2" onclick="window.open('/print/imprimir_cuadre.html?id=${t.id}', 'cuadre_${t.id}', 'width=420,height=680,scrollbars=yes')" title="Imprimir comprobante de cuadre">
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
        btnPrint.onclick = () => window.open(`/print/imprimir_cuadre.html?id=${turnoId}`, `cuadre_${turnoId}`, 'width=420,height=680,scrollbars=yes');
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

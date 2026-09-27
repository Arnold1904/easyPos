/**
 * VENTAS Y REPORTES CONTROLLER (ventas.js)
 * Reportes diarios, filtros y arqueos de caja
 */

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cajero'])) return;

    const esPaginaTurnos = window.location.pathname.includes('turnos');

    if (esPaginaTurnos) {
        UI.renderSidebar('turnos');
        document.getElementById('paginaTituloDisplay').textContent = 'Historial de Turnos de Caja';
        await cargarHistorialTurnos();
    } else {
        UI.renderSidebar('ventas');
        document.getElementById('paginaTituloDisplay').textContent = 'Reporte de Ventas';

        // Fechas por defecto: hoy
        const hoy = new Date().toISOString().split('T')[0];
        document.getElementById('filtroFechaInicio').value = hoy;
        document.getElementById('filtroFechaFin').value = hoy;

        await cargarReporteVentas();
    }
});

async function cargarReporteVentas() {
    const fIni = document.getElementById('filtroFechaInicio').value;
    const fFin = document.getElementById('filtroFechaFin').value;
    const tbody = document.getElementById('tablaVentasBody');

    if (tbody) {
        tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando reporte...</td></tr>';
    }

    const ventas = await DB.obtenerVentas(fIni, fFin);

    let totGeneral = 0, totEf = 0, totTar = 0, totTrf = 0;

    if (ventas.length === 0) {
        if (tbody) tbody.innerHTML = '<tr><td colspan="7" class="text-center py-4 text-muted">No hay ventas registradas en el rango de fechas seleccionado</td></tr>';
    } else {
        let html = '';
        ventas.forEach(v => {
            totGeneral += parseFloat(v.total || 0);
            totEf += parseFloat(v.pago_efectivo || 0);
            totTar += parseFloat(v.pago_tarjeta || 0);
            totTrf += parseFloat(v.pago_transferencia || 0);

            let badgeMetodo = '<span class="badge bg-success">Efectivo</span>';
            if (v.metodo_pago === 'tarjeta') badgeMetodo = '<span class="badge bg-primary">Tarjeta</span>';
            else if (v.metodo_pago === 'transferencia') badgeMetodo = '<span class="badge bg-info">QR / Transferencia</span>';
            else if (v.metodo_pago === 'mixto') badgeMetodo = '<span class="badge bg-warning text-dark">Mixto</span>';

            html += `
                <tr>
                    <td><strong>#${v.id}</strong></td>
                    <td><small class="text-muted">${new Date(v.creado_en).toLocaleString()}</small></td>
                    <td>${escapeHtml(v.cliente_nombre || 'General')}</td>
                    <td><span class="badge bg-light text-secondary border">${v.tipo_pedido.toUpperCase()}</span></td>
                    <td>${badgeMetodo}</td>
                    <td><strong class="text-success">${MONEDA} ${numberFormat(v.total)}</strong></td>
                    <td class="text-end">
                        <button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" onclick="window.open('recibo.html?id=${v.id}', '_blank', 'width=400,height=600')">
                            <i class="fa-solid fa-print"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
        if (tbody) tbody.innerHTML = html;
    }

    // Actualizar Totales en DOM
    document.getElementById('lblTotalVentasRango').textContent = `${MONEDA} ${numberFormat(totGeneral)}`;
    document.getElementById('lblTotalEfectivoRango').textContent = `${MONEDA} ${numberFormat(totEf)}`;
    document.getElementById('lblTotalTarjetaRango').textContent = `${MONEDA} ${numberFormat(totTar)}`;
    document.getElementById('lblTotalTrfRango').textContent = `${MONEDA} ${numberFormat(totTrf)}`;
}

async function cargarHistorialTurnos() {
    const tbody = document.getElementById('tablaTurnosBody');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted"><span class="spinner-border spinner-border-sm me-2"></span> Cargando turnos...</td></tr>';

    const turnos = await DB.obtenerTurnosHistorial();

    if (turnos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="8" class="text-center py-4 text-muted">No hay turnos registrados</td></tr>';
        return;
    }

    let html = '';
    turnos.forEach(t => {
        const isAbierta = (t.estado === 'abierta');
        const fApertura = new Date(t.fecha_apertura).toLocaleString();
        const fCierre = t.fecha_cierre ? new Date(t.fecha_cierre).toLocaleString() : '<span class="badge bg-success">En Curso</span>';

        let badgeDif = '-';
        if (!isAbierta) {
            const dif = parseFloat(t.diferencia || 0);
            if (dif === 0) badgeDif = '<span class="badge bg-success-subtle text-success">Exacto (0)</span>';
            else if (dif > 0) badgeDif = `<span class="badge bg-success-subtle text-success">+${numberFormat(dif)}</span>`;
            else badgeDif = `<span class="badge bg-danger-subtle text-danger">${numberFormat(dif)}</span>`;
        }

        html += `
            <tr>
                <td><strong>#${t.id}</strong></td>
                <td>${fApertura}</td>
                <td>${fCierre}</td>
                <td>${MONEDA} ${numberFormat(t.monto_inicial)}</td>
                <td>${MONEDA} ${numberFormat(t.ventas_efectivo)}</td>
                <td>${MONEDA} ${numberFormat(t.total_gastos)}</td>
                <td>${badgeDif}</td>
                <td class="text-end">
                    ${!isAbierta ? `<button type="button" class="btn btn-sm btn-outline-secondary py-0 px-2" onclick="window.open('imprimir_cuadre.html?id=${t.id}', '_blank', 'width=400,height=600')"><i class="fa-solid fa-print"></i></button>` : ''}
                </td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

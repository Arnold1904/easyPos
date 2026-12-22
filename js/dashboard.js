/**
 * DASHBOARD CONTROLLER (dashboard.js)
 * Carga métricas, gráficos de ventas y accesos directos
 */

document.addEventListener('DOMContentLoaded', async () => {
    // 1. Proteger vista (Solo Admin)
    if (!Auth.protegerVista(['admin'])) return;

    // 2. Renderizar navegación
    UI.renderSidebar('dashboard');
    const titleEl = document.getElementById('paginaTituloDisplay');
    if (titleEl) titleEl.textContent = 'Panel de Control';

    // 3. Cargar información de bienvenida
    const u = Auth.obtenerUsuarioActual();
    const nombre = u && u.nombre ? u.nombre : 'Administrador General';
    const rol = u && u.rol ? u.rol.toUpperCase() : 'ADMIN';

    const saludoEl = document.getElementById('saludoBienvenida');
    if (saludoEl) saludoEl.textContent = `Bienvenido, ${nombre}`;

    const badgeEl = document.getElementById('badgeRolUsuario');
    if (badgeEl) badgeEl.textContent = rol;

    // 4. Cargar datos si existen elementos de métricas
    await cargarMetricasDashboard();
});

async function cargarMetricasDashboard() {
    const sb = window.getSupabase();
    const ahora = new Date();
    const inicioHoyIso = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 0, 0, 0, 0).toISOString();
    const finHoyIso = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 23, 59, 59, 999).toISOString();

    let totalVentas = 0;
    let pedidosCocinaCount = 0;
    let mesasOcupadas = 0;
    let totalMesas = 0;
    let stockBajoCount = 0;
    let ventasEfectivo = 0, ventasTarjeta = 0, ventasTrf = 0;

    if (sb) {
        // Ventas pagadas hoy (según hora local, para evitar desfase UTC después de las 7 PM)
        const { data: pedidosPagadosHoy } = await sb
            .from('pedidos')
            .select('total, estado, metodo_pago, pago_efectivo, pago_tarjeta, pago_transferencia')
            .eq('estado', 'pagado')
            .gte('actualizado_en', inicioHoyIso)
            .lte('actualizado_en', finHoyIso);

        (pedidosPagadosHoy || []).forEach(p => {
            totalVentas += parseFloat(p.total || 0);
            ventasEfectivo += parseFloat(p.pago_efectivo || 0);
            ventasTarjeta += parseFloat(p.pago_tarjeta || 0);
            ventasTrf += parseFloat(p.pago_transferencia || 0);
        });

        // Pedidos actualmente en cocina (sin importar cuándo se abrieron)
        const { count: cocinaCount } = await sb
            .from('pedidos')
            .select('id', { count: 'exact', head: true })
            .in('estado', ['abierto', 'en_preparacion']);
        pedidosCocinaCount = cocinaCount || 0;

        // Mesas
        const { data: mesas } = await sb.from('mesas').select('estado').eq('activo', true);
        if (mesas) {
            totalMesas = mesas.length;
            mesasOcupadas = mesas.filter(m => m.estado === 'ocupada').length;
        }

        // Productos inventariables
        const { data: prods } = await sb
            .from('productos')
            .select('stock_actual, stock_minimo')
            .eq('es_inventariable', true)
            .eq('activo', true);

        if (prods) {
            stockBajoCount = prods.filter(p => p.stock_actual <= p.stock_minimo).length;
        }
    } else {
        // Datos de muestra
        totalVentas = 345000;
        pedidosCocinaCount = 3;
        totalMesas = 6;
        mesasOcupadas = 2;
        stockBajoCount = 1;
        ventasEfectivo = 200000;
        ventasTarjeta = 100000;
        ventasTrf = 45000;
    }

    // Actualizar KPIs en DOM si existen
    const elVentas = document.getElementById('kpiVentasHoy');
    if (elVentas) elVentas.textContent = `${MONEDA} ${numberFormat(totalVentas)}`;
    const elMesas = document.getElementById('kpiMesasOcupadas');
    if (elMesas) elMesas.textContent = `${mesasOcupadas} / ${totalMesas}`;
    const elCocina = document.getElementById('kpiPedidosCocina');
    if (elCocina) elCocina.textContent = pedidosCocinaCount;
    const elStock = document.getElementById('kpiStockBajo');
    if (elStock) elStock.textContent = stockBajoCount;

    // Renderizar gráfico con Chart.js
    renderGraficoVentas(ventasEfectivo, ventasTarjeta, ventasTrf);

    // Cargar tabla de pedidos recientes
    await cargarPedidosRecientes();
}

function renderGraficoVentas(efectivo, tarjeta, transferencia) {
    const ctx = document.getElementById('chartMetodosPago');
    if (!ctx || !window.Chart) return;

    new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: ['Efectivo', 'Tarjeta', 'Transferencia'],
            datasets: [{
                data: [efectivo, tarjeta, transferencia],
                backgroundColor: ['#10b981', '#3b82f6', '#8b5cf6'],
                borderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { position: 'bottom' }
            }
        }
    });
}

async function cargarPedidosRecientes() {
    const tbody = document.getElementById('tablaPedidosRecientesBody');
    if (!tbody) return;

    const pedidos = await DB.obtenerPedidosActivos();

    if (pedidos.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" class="text-center py-4 text-muted">No hay pedidos activos en este momento</td></tr>';
        return;
    }

    let html = '';
    pedidos.slice(0, 6).forEach(p => {
        let badgeTipo = '';
        if (p.tipo_pedido === 'mesa') {
            badgeTipo = `<span class="badge bg-secondary-subtle text-secondary border"><i class="fa-solid fa-chair me-1"></i>${p.mesas?.numero || 'Mesa'}</span>`;
        } else if (p.tipo_pedido === 'llevar') {
            badgeTipo = `<span class="badge bg-warning-subtle text-warning-emphasis border"><i class="fa-solid fa-bag-shopping me-1"></i>Llevar</span>`;
        } else {
            badgeTipo = `<span class="badge bg-info-subtle text-info-emphasis border"><i class="fa-solid fa-motorcycle me-1"></i>Domicilio</span>`;
        }

        let badgeEstado = '';
        if (p.estado === 'en_preparacion') {
            badgeEstado = '<span class="badge bg-warning text-dark"><i class="fa-solid fa-fire-burner me-1"></i>Cocina</span>';
        } else if (p.estado === 'servido') {
            badgeEstado = '<span class="badge bg-success"><i class="fa-solid fa-check me-1"></i>Listo</span>';
        } else {
            badgeEstado = '<span class="badge bg-light text-dark border">Abierto</span>';
        }

        html += `
            <tr>
                <td><strong>#${p.id}</strong></td>
                <td>${badgeTipo}</td>
                <td>${escapeHtml(p.cliente_nombre || 'General')}</td>
                <td><strong>${MONEDA} ${numberFormat(p.total)}</strong></td>
                <td>${badgeEstado}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
}

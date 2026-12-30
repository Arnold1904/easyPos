/**
 * COCINA KDS CONTROLLER (cocina.js)
 * Monitor en tiempo real para cocina, tiempos de preparación y tickets térmicos
 */

let comandasActivas = [];
let filtroActual = 'todos';
let sonidoHabilitado = true;
let ultimoConteoComandas = -1;
let autoRefrescoTimer = null;
let temporizadorInterval = null;
const KDS_OCULTAS_KEY = 'pos_kds_comandas_ocultas';

function obtenerComandasOcultasKds() {
    try {
        const raw = localStorage.getItem(KDS_OCULTAS_KEY);
        const arr = raw ? JSON.parse(raw) : [];
        return new Set(Array.isArray(arr) ? arr.map(Number) : []);
    } catch (e) {
        return new Set();
    }
}

function guardarComandasOcultasKds(setIds) {
    try {
        localStorage.setItem(KDS_OCULTAS_KEY, JSON.stringify(Array.from(setIds)));
    } catch (e) {
        console.warn('[KDS] No se pudo guardar estado local de comandas ocultas:', e);
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    if (!Auth.protegerVista(['admin', 'cocina'])) return;

    // Renderizar barra lateral y topbar
    UI.renderSidebar('cocina');
    const tituloDisplay = document.getElementById('paginaTituloDisplay');
    if (tituloDisplay) tituloDisplay.textContent = 'Cocina';

    // Cargar comandas iniciales
    await cargarComandasCocina(true);

    // Suscripción en Tiempo Real con Supabase
    if (typeof subscribeRealtime === 'function') {
        subscribeRealtime('kds_pedidos_channel', 'pedidos', (payload) => {
            console.log('[KDS Realtime]', payload);
            cargarComandasCocina(false);
        });
    }

    // Actualizador de temporizadores cada 1 segundo (mm:ss)
    temporizadorInterval = setInterval(actualizarTemporizadores, 1000);

    // Auto-refresco cada 10 segundos según el switch
    autoRefrescoTimer = setInterval(() => {
        const check = document.getElementById('checkAutoRefresco');
        if (check && check.checked) {
            cargarComandasCocina(false);
        }
    }, 10000);
});

// ==========================================
// 1. CARGA DE COMANDAS ACTIVAS
// ==========================================
async function cargarComandasCocina(showLoading = false) {
    const icono = document.getElementById('iconoRefrescar');
    if (icono) icono.classList.add('fa-spin');

    const container = document.getElementById('comandasCocinaContainer');
    if (showLoading && container && comandasActivas.length === 0) {
        container.innerHTML = `
            <div class="col-12 text-center py-5 my-5 text-muted">
                <span class="spinner-border spinner-border-sm me-2"></span>
                <span>Cargando monitor de cocina...</span>
            </div>
        `;
    }

    try {
        const pedidos = await DB.obtenerPedidosActivos();
        const ocultasSet = obtenerComandasOcultasKds();
        const idsActivosServidos = new Set(
            (pedidos || []).filter(p => p.estado === 'servido').map(p => Number(p.id))
        );

        // Limpiar del almacenamiento local los pedidos que ya fueron pagados o volvieron a preparación (anexo)
        let cambioOcultas = false;
        for (const idOculto of Array.from(ocultasSet)) {
            if (!idsActivosServidos.has(idOculto)) {
                ocultasSet.delete(idOculto);
                cambioOcultas = true;
            }
        }
        if (cambioOcultas) guardarComandasOcultasKds(ocultasSet);

        const pedidosVisibles = (pedidos || []).filter(
            p => !(p.aglo_origen === 'aglo' && p.estado === 'abierto')
                && !p.aglo_ajustes?.cancelado && p.aglo_estado !== 'cancelado'
                && !(p.estado === 'servido' && ocultasSet.has(Number(p.id)))
        );
        
        // Sonido de alerta si hay nuevas comandas
        if (ultimoConteoComandas >= 0 && pedidosVisibles.length > ultimoConteoComandas && sonidoHabilitado) {
            emitirBeepNuevaComanda();
        }
        ultimoConteoComandas = pedidosVisibles.length;
        comandasActivas = pedidosVisibles;

        actualizarMetricas();
        renderComandas();
    } catch (err) {
        console.error('Error al cargar comandas:', err);
    } finally {
        if (icono) icono.classList.remove('fa-spin');
    }
}

// ==========================================
// 2. ACTUALIZACIÓN DE MÉTRICAS (4 KPIS)
// ==========================================
function actualizarMetricas() {
    const total = comandasActivas.length;
    const prep = comandasActivas.filter(c => c.estado === 'en_preparacion' || c.estado === 'abierto' || c.estado === 'pendiente').length;
    const serv = comandasActivas.filter(c => c.estado === 'servido').length;

    const elTotal = document.getElementById('metricTotal');
    const elPrep = document.getElementById('metricPreparacion');
    const elServ = document.getElementById('metricServidas');
    const elTiempo = document.getElementById('metricTiempoPromedio');

    if (elTotal) elTotal.textContent = total;
    if (elPrep) elPrep.textContent = prep;
    if (elServ) elServ.textContent = serv;

    // Calcular tiempo promedio de los pedidos en preparación
    const ahora = Date.now();
    let sumaMinutos = 0;
    let cuentaPrep = 0;

    comandasActivas.forEach(c => {
        if (c.creado_en && (c.estado === 'en_preparacion' || c.estado === 'abierto' || c.estado === 'pendiente')) {
            const fechaMs = new Date(c.creado_en).getTime();
            if (!isNaN(fechaMs)) {
                const diffMin = Math.max(0, (ahora - fechaMs) / 60000);
                sumaMinutos += diffMin;
                cuentaPrep++;
            }
        }
    });

    const promedio = cuentaPrep > 0 ? Math.round(sumaMinutos / cuentaPrep) : 0;
    if (elTiempo) elTiempo.textContent = `${promedio} min`;
}

// ==========================================
// 3. RENDERIZADO DE COMANDAS
// ==========================================
function formatearFechaHoraComanda(fechaIso) {
    if (!fechaIso) return '';
    const d = new Date(fechaIso);
    if (isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function renderComandas() {
    const container = document.getElementById('comandasCocinaContainer');
    if (!container) return;

    const filtradas = comandasActivas.filter(c => {
        if (filtroActual === 'todos') return true;
        if (filtroActual === 'en_preparacion') return c.estado === 'en_preparacion' || c.estado === 'abierto' || c.estado === 'pendiente';
        if (filtroActual === 'servido') return c.estado === 'servido';
        return true;
    });

    if (filtradas.length === 0) {
        container.innerHTML = `
            <div class="col-12 text-center py-5 my-5">
                <div class="mb-3">
                    <i class="fa-solid fa-clipboard-check" style="font-size: 3.8rem; color: #94a3b8;"></i>
                </div>
                <h4 class="fw-bold mb-2 text-dark" style="color: #334155;">No hay comandas pendientes</h4>
                <p class="text-secondary mb-0 mx-auto" style="max-width: 550px; font-size: 0.95rem;">La cocina está al día. Las nuevas órdenes tomadas en las mesas aparecerán aquí automáticamente.</p>
            </div>
        `;
        return;
    }

    let html = '';
    filtradas.forEach(c => {
        const isServido = (c.estado === 'servido');
        const msTimestamp = c.creado_en ? new Date(c.creado_en).getTime() : Date.now();
        const fechaHoraTexto = formatearFechaHoraComanda(c.creado_en);

        // Renderizar items del pedido
        let itemsHtml = '';
        const detalles = c.pedido_detalles || [];
        if (detalles.length > 0) {
            detalles.forEach(d => {
                const prodNombre = d.productos?.nombre || 'Producto';
                itemsHtml += `
                    <div class="d-flex align-items-start gap-2 py-2 border-bottom">
                        <span class="badge bg-primary-subtle text-primary fw-bold kds-qty-badge p-2">${d.cantidad}x</span>
                        <div class="flex-grow-1">
                            <span class="fw-bold fs-6 d-block text-dark lh-sm">${escapeHtml(prodNombre)}</span>
                            ${d.sabores ? `
                                <div class="mt-1">
                                    <span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle text-wrap fw-bold">
                                        <i class="fa-solid fa-pizza-slice me-1"></i>Sabores: ${escapeHtml(d.sabores)}
                                    </span>
                                </div>
                            ` : ''}
                            ${d.notas ? `
                                <div class="mt-1">
                                    <span class="badge bg-danger-subtle text-danger border border-danger-subtle text-wrap fw-bold">
                                        <i class="fa-solid fa-triangle-exclamation me-1"></i>${escapeHtml(d.notas)}
                                    </span>
                                </div>
                            ` : ''}
                        </div>
                    </div>
                `;
            });
        } else {
            itemsHtml = '<p class="text-muted small py-2 mb-0">Sin detalles de productos</p>';
        }

        // Encabezado de tipo de pedido
        let headerTipoHtml = '';
        if (c.tipo_pedido === 'llevar') {
            headerTipoHtml = `
                <span class="badge bg-warning text-dark fs-6 fw-bold px-2 py-1 mb-1 d-inline-flex align-items-center gap-1">
                    <i class="fa-solid fa-bag-shopping"></i> PARA LLEVAR
                </span>
            `;
        } else if (c.tipo_pedido === 'domicilio') {
            headerTipoHtml = `
                <span class="badge bg-info text-dark fs-6 fw-bold px-2 py-1 mb-1 d-inline-flex align-items-center gap-1">
                    <i class="fa-solid fa-motorcycle"></i> DOMICILIO
                </span>
            `;
        } else {
            const numMesa = c.mesas?.numero || 'Salón';
            headerTipoHtml = `
                <span class="fs-5 fw-bolder text-dark-emphasis d-block">
                    <i class="fa-solid fa-chair text-primary me-1"></i>${escapeHtml(numMesa)}
                </span>
            `;
        }

        // Información de entrega
        let contactoEntregaHtml = '';
        if (c.tipo_pedido === 'domicilio') {
            contactoEntregaHtml = `
                <div class="p-2 mb-2 bg-info-subtle border border-info-subtle rounded small">
                    <div class="fw-bold text-dark"><i class="fa-solid fa-location-dot text-danger me-1"></i>${escapeHtml(c.direccion_entrega || 'Dirección no especificada')}</div>
                    ${c.telefono_cliente ? `<div class="text-muted mt-1"><i class="fa-solid fa-phone me-1"></i>Tel: <strong>${escapeHtml(c.telefono_cliente)}</strong></div>` : ''}
                </div>
            `;
        } else if (c.tipo_pedido === 'llevar' && c.telefono_cliente) {
            contactoEntregaHtml = `
                <div class="p-2 mb-2 bg-warning-subtle border border-warning-subtle rounded small">
                    <span class="text-dark"><i class="fa-solid fa-phone me-1"></i>Tel: <strong>${escapeHtml(c.telefono_cliente)}</strong></span>
                </div>
            `;
        }

        const remoto = c.aglo_origen === 'aglo';
        const avisoListo = remoto ? '<div class="small p-3 rounded bg-primary-subtle text-primary-emphasis"><strong>Pedido AGLO · '
            + escapeHtml(String(c.aglo_codigo || '')) + '</strong><br>Cuando esté listo, avisa a caja para marcarlo en Pedidos AGLO.</div>' : '';
        // Botón de estado según tipo
        let textoListo = 'Marcar como Listo / Servido';
        let textoYaServido = 'Servido a la mesa';
        if (c.tipo_pedido === 'llevar') {
            textoListo = 'Marcar como Listo para Entregar';
            textoYaServido = 'Listo para Entregar (En barra/caja)';
        } else if (c.tipo_pedido === 'domicilio') {
            textoListo = 'Marcar como Listo para Despachar';
            textoYaServido = 'Listo para Despacho';
        }

        html += `
            <div class="col-12 col-md-6 col-xl-4 item-comanda-card" id="card_comanda_${c.id}">
                <div class="card h-100 shadow-sm kds-card" id="kds_card_inner_${c.id}">
                    <!-- Encabezado con Tipo de Pedido, N° Pedido, Imprimir y Cronómetro -->
                    <div class="card-header py-3 d-flex justify-content-between align-items-center bg-transparent border-bottom">
                        <div>
                            ${headerTipoHtml}
                            <small class="text-muted d-block">Comanda #${c.id}${fechaHoraTexto ? ` · <i class="fa-regular fa-clock me-1"></i>${fechaHoraTexto}` : ''}</small>
                        </div>
                        <div class="text-end d-flex align-items-center gap-2">
                            <button 
                                type="button" 
                                class="btn btn-sm btn-outline-secondary p-1 px-2 shadow-none rounded-2" 
                                title="Imprimir comanda térmica" 
                                onclick="imprimirComandaCocina(${c.id})"
                            >
                                <i class="fa-solid fa-print"></i>
                            </button>
                            <span 
                                class="badge bg-dark text-white kds-timer-badge d-inline-flex align-items-center" 
                                data-timestamp="${msTimestamp}"
                                id="timer_comanda_${c.id}"
                            >
                                <i class="fa-solid fa-stopwatch me-1"></i>
                                <span class="timer-digits">00:00</span>
                            </span>
                        </div>
                    </div>

                    <!-- Cuerpo de la comanda -->
                    <div class="card-body p-3">
                        <div class="d-flex justify-content-between align-items-center small text-muted mb-2 pb-2 border-bottom">
                            <span><i class="fa-solid fa-user-tag me-1"></i>${escapeHtml(c.cliente_nombre || 'General')}</span>
                            <span class="badge ${isServido ? 'bg-success' : 'bg-warning text-dark'} text-capitalize">${escapeHtml(c.estado.replace('_', ' '))}</span>
                        </div>

                        ${contactoEntregaHtml}

                        ${c.notas ? `
                            <div class="alert alert-warning py-2 px-3 small d-flex align-items-start gap-2 mb-3">
                                <i class="fa-solid fa-comment-dots mt-1 text-warning-emphasis"></i>
                                <div><strong>Nota de comanda:</strong> ${escapeHtml(c.notas)}</div>
                            </div>
                        ` : ''}

                        <!-- Lista de Platos -->
                        <div class="comanda-items-list mb-3">
                            ${itemsHtml}
                        </div>
                    </div>

                    <!-- Pie de la comanda: Acción de Cambio de Estado -->
                    <div class="card-footer bg-transparent p-3 border-top">
                        ${!isServido && remoto ? avisoListo : !isServido ? `
                            <button 
                                type="button" 
                                class="btn btn-success w-100 py-3 fw-bold d-flex align-items-center justify-content-center gap-2 shadow-sm rounded-3"
                                style="min-height: 48px;"
                                onclick="marcarComandaLista(${c.id})"
                                id="btn_servir_${c.id}"
                            >
                                <i class="fa-solid fa-circle-check fs-5"></i>
                                <span>${textoListo}</span>
                            </button>
                        ` : `
                            <div class="d-flex flex-column gap-2">
                                <div class="d-flex align-items-center justify-content-between p-2 bg-success-subtle text-success rounded text-center small fw-semibold">
                                    <span><i class="fa-solid fa-bell-concierge me-1"></i> ${textoYaServido}</span>
                                    <small class="text-muted">${remoto ? "Pedidos AGLO" : "(Esperando pago)"}</small>
                                </div>
                                <button 
                                    type="button" 
                                    class="btn btn-outline-secondary btn-sm w-100 fw-semibold"
                                    onclick="marcarComandaDespachada(${c.id})"
                                >
                                    <i class="fa-solid fa-check-double me-1"></i> Retirar del Monitor
                                </button>
                            </div>
                        `}
                    </div>
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    actualizarTemporizadores();
}

// ==========================================
// 4. TEMPORIZADORES EN TIEMPO REAL
// ==========================================
function actualizarTemporizadores() {
    const ahora = Date.now();
    const badges = document.querySelectorAll('.kds-timer-badge[data-timestamp]');

    badges.forEach(badge => {
        const ts = parseInt(badge.getAttribute('data-timestamp')) || 0;
        if (ts <= 0) return;

        const segundos = Math.max(0, Math.floor((ahora - ts) / 1000));
        const minutos = Math.floor(segundos / 60);

        const digits = badge.querySelector('.timer-digits');
        if (digits) {
            digits.textContent = formatoTiempo(segundos);
        }

        const cardInner = badge.closest('.kds-card');
        if (cardInner) {
            if (minutos >= 20) {
                cardInner.classList.remove('atencion');
                cardInner.classList.add('urgente');
                badge.className = 'badge bg-danger text-white kds-timer-badge d-inline-flex align-items-center anim-pulse';
            } else if (minutos >= 10) {
                cardInner.classList.remove('urgente');
                cardInner.classList.add('atencion');
                badge.className = 'badge bg-warning text-dark kds-timer-badge d-inline-flex align-items-center';
            } else {
                cardInner.classList.remove('urgente', 'atencion');
                badge.className = 'badge bg-dark text-white kds-timer-badge d-inline-flex align-items-center';
            }
        }
    });
}

function formatoTiempo(segundos) {
    const h = Math.floor(segundos / 3600);
    const m = Math.floor((segundos % 3600) / 60);
    const s = segundos % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (h > 0) {
        return `${h}:${pad(m)}:${pad(s)}`;
    }
    return `${pad(m)}:${pad(s)}`;
}

// ==========================================
// 5. ACCIONES DE COMANDA
// ==========================================
async function marcarComandaLista(pedidoId) {
    const orden = comandasActivas.find(p => String(p.id) === String(pedidoId));
    if (!orden) return posAlert('Actualiza cocina antes de cambiar este pedido.');
    if (orden.aglo_origen === 'aglo') return posAlert('Avisa a caja para marcarlo en Pedidos AGLO.');
    const btn = document.getElementById('btn_servir_' + pedidoId);
    if (btn) {
        btn.disabled = true;
        btn.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span> Guardando...';
    }

    const usuario = Auth.obtenerUsuarioActual();
    const res = await DB.cambiarEstadoPedido(pedidoId, 'servido', usuario ? usuario.id : null);

    if (res.success) {
        posToast(`Comanda #${pedidoId} marcada como lista.`);
        await cargarComandasCocina(false);
    } else {
        posAlert(res.error || 'No se pudo actualizar el estado de la comanda');
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="fa-solid fa-circle-check fs-5"></i> <span>Marcar como Listo</span>';
        }
    }
}

async function marcarComandaDespachada(pedidoId) {
    // Retirar solo del monitor de cocina (NUNCA marcar como 'pagado' sin pasar por Caja)
    const ocultasSet = obtenerComandasOcultasKds();
    ocultasSet.add(Number(pedidoId));
    guardarComandasOcultasKds(ocultasSet);

    posToast(`Comanda #${pedidoId} retirada del monitor (sigue pendiente de cobro en Caja).`, 'info');
    await cargarComandasCocina(false);
}

function imprimirComandaCocina(id) {
    if (window.UI && typeof window.UI.reimprimirComandaInteractiva === 'function') {
        UI.reimprimirComandaInteractiva(id);
        return;
    }
    if (window.PrintStation) {
        PrintStation.enviarComandaPorPedidoId(id, false);
        return;
    }
    window.open(`/print/imprimir_comanda.html?id=${id}&auto=true`, `print_comanda_${id}`, 'width=400,height=680,top=80,left=80,scrollbars=yes');
}

// ==========================================
// 6. FILTRADO Y AUDIO
// ==========================================
function filtrarComandas(filtro, elem) {
    filtroActual = filtro;
    document.querySelectorAll('.filter-kds-pill').forEach(p => p.classList.remove('active-pill'));
    if (elem) elem.classList.add('active-pill');
    renderComandas();
}

function toggleSonido() {
    sonidoHabilitado = !sonidoHabilitado;
    const icono = document.getElementById('iconoSonido');
    const texto = document.getElementById('textoSonido');

    if (sonidoHabilitado) {
        if (icono) icono.className = 'fa-solid fa-volume-high text-success';
        if (texto) texto.textContent = 'Audio Activo';
        emitirBeepNuevaComanda();
    } else {
        if (icono) icono.className = 'fa-solid fa-volume-xmark text-danger';
        if (texto) texto.textContent = 'Silenciado';
    }
}

function emitirBeepNuevaComanda() {
    if (!sonidoHabilitado) return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(587.33, ctx.currentTime); // Tono D5 agradable
        gain.gain.setValueAtTime(0.18, ctx.currentTime);

        osc.connect(gain);
        gain.connect(ctx.destination);

        osc.start();
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
        osc.stop(ctx.currentTime + 0.45);
    } catch (e) {
        // Fallback silencioso si el navegador bloquea audio antes de interacción
    }
}

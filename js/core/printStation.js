/**
 * ESTACIÓN DE IMPRESIÓN REMOTA Y COLA EN TIEMPO REAL (printStation.js)
 * Enruta comandas, anexos y precuentas desde cualquier dispositivo (Android/PC)
 * hacia la impresora térmica USB del computador principal Windows.
 */

(function () {
    const STORAGE_KEY_ENABLED = 'pos_estacion_impresion';
    const STORAGE_KEY_SOUND = 'pos_estacion_sonido';
    const STORAGE_KEY_STATION_ID = 'pos_estacion_id';
    const STORAGE_KEY_LEADER = 'pos_print_leader_lease';
    const BC_CHANNEL_NAME = 'pos_print_station_bc';
    const PRESENCE_CHANNEL_NAME = 'pos_print_presence';
    const REALTIME_CHANNEL_NAME = 'cola_impresion_channel';

    const LEASE_DURATION_MS = 6500;
    const LEASE_RENEW_MS = 2000;
    const POLL_INTERVAL_MS = 5000;
    const AUTO_PRINT_MAX_AGE_MS = 60 * 60 * 1000; // 60 minutos
    const PRINT_JOB_TIMEOUT_MS = 20000;
    const BETWEEN_JOBS_DELAY_MS = 400;

    const state = {
        initialized: false,
        tabId: 'tab_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now(),
        stationId: null,
        isLeader: false,
        leaderTimer: null,
        pollTimer: null,
        bc: null,
        realtimeSub: null,
        presenceChannel: null,
        onlineStations: [],
        localQueue: [],
        queuedJobIds: new Set(),
        isProcessingQueue: false,
        activePrintResolver: null,
        activePrintJobId: null,
        modalInstance: null,
        historyItems: [],
        wakeLock: null,
        lastRecoveryAt: 0
    };

    function getUsuarioActual() {
        return (window.Auth && typeof window.Auth.obtenerUsuarioActual === 'function')
            ? window.Auth.obtenerUsuarioActual()
            : null;
    }

    function puedeOperarEstacion() {
        return true;
    }

    function esDispositivoMovil() {
        const ua = navigator.userAgent || '';
        const touchSmall = window.innerWidth <= 991 && ('ontouchstart' in window || navigator.maxTouchPoints > 0);
        return /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || touchSmall;
    }

    function getOrCreateStationId() {
        if (state.stationId) return state.stationId;
        let id = localStorage.getItem(STORAGE_KEY_STATION_ID);
        if (!id) {
            id = 'pc_' + Math.random().toString(36).slice(2, 8);
            localStorage.setItem(STORAGE_KEY_STATION_ID, id);
        }
        state.stationId = id;
        return id;
    }

    function esEstacionHabilitada() {
        return localStorage.getItem(STORAGE_KEY_ENABLED) === 'true';
    }

    function sonidoEstacionHabilitado() {
        return localStorage.getItem(STORAGE_KEY_SOUND) !== 'false';
    }

    function hayEstacionOnline() {
        return esEstacionHabilitada() || state.onlineStations.length > 0;
    }

    async function solicitarWakeLock() {
        if (!esEstacionHabilitada() || esDispositivoMovil()) return;
        if (!('wakeLock' in navigator) || !navigator.wakeLock?.request) return;
        try {
            if (!state.wakeLock) {
                state.wakeLock = await navigator.wakeLock.request('screen');
                state.wakeLock.addEventListener('release', () => {
                    state.wakeLock = null;
                });
            }
        } catch (e) {
            // Silencioso si el navegador/SO restringe Wake Lock
        }
    }

    async function liberarWakeLock() {
        if (!state.wakeLock) return;
        try {
            await state.wakeLock.release();
        } catch (e) {}
        state.wakeLock = null;
    }

    function sleep(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }

    function formatHora(iso) {
        if (!iso) return '--:--';
        try {
            return new Date(iso).toLocaleTimeString('es-CO', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });
        } catch (e) {
            return '--:--';
        }
    }

    function emitirBeepSuave() {
        if (!sonidoEstacionHabilitado()) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(784, ctx.currentTime);
            gain.gain.setValueAtTime(0.08, ctx.currentTime);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.18);
            osc.stop(ctx.currentTime + 0.18);
        } catch (e) {
            // Silencioso si el navegador bloquea audio sin gesto previo
        }
    }

    // -----------------------------------------------------------------
    // ELECCIÓN DE PESTAÑA LÍDER EN EL MISMO NAVEGADOR WINDOWS
    // -----------------------------------------------------------------
    function leerLease() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY_LEADER);
            return raw ? JSON.parse(raw) : null;
        } catch (e) {
            return null;
        }
    }

    function intentarTomarLiderazgo() {
        if (!esEstacionHabilitada()) {
            if (state.isLeader) liberarLiderazgo();
            return false;
        }

        const now = Date.now();
        const lease = leerLease();

        if (!lease || lease.tabId === state.tabId || (lease.expiresAt || 0) < now) {
            const nuevoLease = {
                tabId: state.tabId,
                stationId: getOrCreateStationId(),
                expiresAt: now + LEASE_DURATION_MS
            };
            localStorage.setItem(STORAGE_KEY_LEADER, JSON.stringify(nuevoLease));
            const verify = leerLease();
            const ganado = verify && verify.tabId === state.tabId;
            if (ganado && !state.isLeader) {
                state.isLeader = true;
                actualizarTopbarBadge();
                iniciarEscuchaEstacion();
            }
            return state.isLeader;
        }

        if (state.isLeader) {
            state.isLeader = false;
            detenerEscuchaEstacion();
            actualizarTopbarBadge();
        }
        return false;
    }

    function liberarLiderazgo() {
        if (state.leaderTimer) {
            clearInterval(state.leaderTimer);
            state.leaderTimer = null;
        }
        const lease = leerLease();
        if (lease && lease.tabId === state.tabId) {
            localStorage.removeItem(STORAGE_KEY_LEADER);
        }
        state.isLeader = false;
        detenerEscuchaEstacion();
        liberarWakeLock();
        try {
            state.bc?.postMessage({ type: 'LEADER_RELEASED', tabId: state.tabId });
        } catch (e) {}
    }

    function iniciarCicloLiderazgo() {
        if (state.leaderTimer) clearInterval(state.leaderTimer);
        intentarTomarLiderazgo();
        solicitarWakeLock();
        state.leaderTimer = setInterval(() => {
            intentarTomarLiderazgo();
        }, LEASE_RENEW_MS);
    }

    // -----------------------------------------------------------------
    // CONEXIÓN REALTIME + PRESENCE + POLLING DE RESPALDO
    // -----------------------------------------------------------------
    function iniciarPresence() {
        const sb = window.getSupabase ? window.getSupabase() : null;
        if (!sb) return;

        if (state.presenceChannel) {
            try { sb.removeChannel(state.presenceChannel); } catch (e) {}
            state.presenceChannel = null;
        }

        const channel = sb.channel(PRESENCE_CHANNEL_NAME, {
            config: {
                presence: {
                    key: state.tabId
                }
            }
        });

        channel
            .on('presence', { event: 'sync' }, () => {
                const presenceState = channel.presenceState() || {};
                const estaciones = [];
                Object.keys(presenceState).forEach(key => {
                    const metas = presenceState[key] || [];
                    metas.forEach(m => {
                        if (m && m.isStation) {
                            estaciones.push(m);
                        }
                    });
                });
                state.onlineStations = estaciones;
                actualizarTopbarBadge();
                actualizarModalSiAbierto();
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    await reportarPresencia();
                }
            });

        state.presenceChannel = channel;
    }

    async function reportarPresencia() {
        if (!state.presenceChannel) return;
        try {
            await state.presenceChannel.track({
                isStation: esEstacionHabilitada(),
                precuentas: true,
                onlineAt: new Date().toISOString()
            });
        } catch (e) {
            console.warn('[PrintStation Presence]', e);
        }
    }

    function iniciarEscuchaEstacion() {
        if (!state.isLeader || !esEstacionHabilitada()) return;
        const sb = window.getSupabase ? window.getSupabase() : null;
        if (!sb) return;

        if (!state.realtimeSub) {
            state.realtimeSub = sb
                .channel(REALTIME_CHANNEL_NAME + '_' + state.tabId)
                .on(
                    'postgres_changes',
                    { event: 'INSERT', schema: 'public', table: 'cola_impresion' },
                    (payload) => {
                        const job = payload?.new;
                        if (job && job.estado === 'pendiente') {
                            encolarTrabajoLocal(job);
                        }
                    }
                )
                .on(
                    'postgres_changes',
                    { event: 'UPDATE', schema: 'public', table: 'cola_impresion' },
                    (payload) => {
                        const job = payload?.new;
                        if (job && job.estado === 'pendiente') {
                            encolarTrabajoLocal(job, true);
                        }
                        actualizarModalSiAbierto();
                    }
                )
                .subscribe((status) => {
                    if (status === 'SUBSCRIBED') {
                        sincronizarPendientes();
                    }
                });
        }

        if (!state.pollTimer) {
            state.pollTimer = setInterval(() => {
                if (state.isLeader && esEstacionHabilitada()) {
                    sincronizarPendientes();
                }
            }, POLL_INTERVAL_MS);
        }

        sincronizarPendientes();
    }

    function detenerEscuchaEstacion() {
        const sb = window.getSupabase ? window.getSupabase() : null;
        if (state.realtimeSub && sb) {
            try { sb.removeChannel(state.realtimeSub); } catch (e) {}
        }
        state.realtimeSub = null;
        if (state.pollTimer) {
            clearInterval(state.pollTimer);
            state.pollTimer = null;
        }
    }

    async function sincronizarPendientes(forzarAntiguos = false) {
        if (!state.isLeader || !esEstacionHabilitada()) return;
        if (!window.DB || typeof DB.obtenerImpresionesPendientes !== 'function') return;

        const now = Date.now();
        if (typeof DB.recuperarTrabajosAtascados === 'function' && (forzarAntiguos || (now - state.lastRecoveryAt) > 30000)) {
            state.lastRecoveryAt = now;
            await DB.recuperarTrabajosAtascados(120);
        }

        const pendientes = await DB.obtenerImpresionesPendientes(30);
        pendientes.forEach(job => {
            const creadoMs = job.creado_en ? new Date(job.creado_en).getTime() : now;
            const esReciente = (now - creadoMs) <= AUTO_PRINT_MAX_AGE_MS;
            if (esReciente || forzarAntiguos) {
                encolarTrabajoLocal(job, forzarAntiguos);
            }
        });
    }

    function encolarTrabajoLocal(job, forceManual = false) {
        if (!job || !job.id) return;
        if (state.queuedJobIds.has(job.id)) return;
        state.queuedJobIds.add(job.id);
        state.localQueue.push({ ...job, _forceManual: !!forceManual });
        procesarColaLocal();
    }

    async function procesarColaLocal() {
        if (state.isProcessingQueue) return;
        if (!state.isLeader || !esEstacionHabilitada()) {
            state.localQueue = [];
            state.queuedJobIds.clear();
            return;
        }

        state.isProcessingQueue = true;

        try {
            while (state.localQueue.length > 0 && state.isLeader && esEstacionHabilitada()) {
                const job = state.localQueue.shift();
                if (!job || !job.id) continue;

                const creadoMs = job.creado_en ? new Date(job.creado_en).getTime() : Date.now();
                if (!job._forceManual && (Date.now() - creadoMs) > AUTO_PRINT_MAX_AGE_MS) {
                    state.queuedJobIds.delete(job.id);
                    continue;
                }

                const claim = await DB.reclamarTrabajoImpresion(job.id, getOrCreateStationId());
                if (!claim || !claim.claimed) {
                    state.queuedJobIds.delete(job.id);
                    continue;
                }

                emitirBeepSuave();

                const result = await ejecutarImpresionEnIframe(claim.job || job);
                if (result.ok) {
                    await DB.marcarTrabajoImpreso(job.id, 'impreso');
                } else {
                    await DB.marcarTrabajoImpreso(job.id, 'error', result.error || 'Error al imprimir en navegador');
                }

                state.queuedJobIds.delete(job.id);
                try {
                    state.bc?.postMessage({ type: 'QUEUE_UPDATED', jobId: job.id });
                } catch (e) {}
                actualizarModalSiAbierto();

                if (state.localQueue.length > 0) {
                    await sleep(BETWEEN_JOBS_DELAY_MS);
                }
            }
        } finally {
            state.isProcessingQueue = false;
        }
    }

    function obtenerOcrearIframeImpresion() {
        let iframe = document.getElementById('stationPrintFrame');
        if (!iframe) {
            iframe = document.createElement('iframe');
            iframe.id = 'stationPrintFrame';
            iframe.setAttribute('aria-hidden', 'true');
            iframe.style.position = 'fixed';
            iframe.style.left = '-9999px';
            iframe.style.top = '0';
            iframe.style.width = '340px';
            iframe.style.height = '650px';
            iframe.style.border = 'none';
            iframe.style.opacity = '0';
            iframe.style.pointerEvents = 'none';
            document.body.appendChild(iframe);
        }
        return iframe;
    }

    function ejecutarImpresionEnIframe(job) {
        return new Promise((resolve) => {
            const iframe = obtenerOcrearIframeImpresion();
            let resolved = false;
            let timeoutId = null;

            const finish = (res) => {
                if (resolved) return;
                resolved = true;
                if (timeoutId) clearTimeout(timeoutId);
                state.activePrintResolver = null;
                state.activePrintJobId = null;
                resolve(res);
            };

            state.activePrintJobId = job.id;
            state.activePrintResolver = finish;

            timeoutId = setTimeout(() => {
                finish({ ok: false, error: 'Tiempo de espera agotado al imprimir' });
            }, PRINT_JOB_TIMEOUT_MS);

            iframe.onerror = () => {
                finish({ ok: false, error: 'Error de red al cargar el formato de impresión' });
            };

            const ts = Date.now();
            if (job.tipo_documento === 'precuenta') {
                const pid = job.pedido_id || job.payload?.pedido_id || job.payload?.id || '';
                iframe.src = `/print/imprimir_precuenta.html?id=${encodeURIComponent(pid)}&job_id=${encodeURIComponent(job.id)}&auto=true&_t=${ts}`;
            } else {
                const pid = job.pedido_id || job.payload?.id || '';
                const anexoParam = job.es_anexo ? '&anexo=true' : '';
                const testParam = job.payload?.es_prueba ? '&test=true' : '';
                iframe.src = `/print/imprimir_comanda.html?id=${encodeURIComponent(pid)}&job_id=${encodeURIComponent(job.id)}&auto=true${anexoParam}${testParam}&_t=${ts}`;
            }
        });
    }

    function manejarMensajeIframe(event) {
        if (window.location.origin !== 'null' && event.origin !== window.location.origin) return;
        const msg = event.data;
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'POS_PRINT_DONE' || msg.type === 'POS_PRINT_ERROR') {
            if (state.activePrintResolver && String(msg.jobId) === String(state.activePrintJobId)) {
                state.activePrintResolver({
                    ok: msg.type === 'POS_PRINT_DONE',
                    error: msg.error || null
                });
            }
        }
    }

    // -----------------------------------------------------------------
    // API PÚBLICA DE ENVÍO (EMISORES: ANDROID, SECUNDARIOS Y PC)
    // -----------------------------------------------------------------
    function abrirVentanaLocalRespaldo(tipo, pedidoId, esAnexo = false) {
        const url = tipo === 'precuenta'
            ? `/print/imprimir_precuenta.html?id=${pedidoId}&auto=true`
            : `/print/imprimir_comanda.html?id=${pedidoId}&auto=true${esAnexo ? '&anexo=true' : ''}`;
        const win = window.open(url, `${tipo}_${pedidoId}_${Date.now()}`, 'width=440,height=680,top=80,left=80,scrollbars=yes');
        if (!win || win.closed || typeof win.closed === 'undefined') {
            const iframe = obtenerOcrearIframeImpresion();
            iframe.src = url;
        } else {
            win.focus();
        }
    }

    async function enviarTrabajoACola({ pedidoId, tipoDocumento, esAnexo = false, payload }) {
        if (!window.isSupabaseConfigured || !window.isSupabaseConfigured() || !window.DB?.encolarImpresion) {
            abrirVentanaLocalRespaldo(tipoDocumento, pedidoId, esAnexo);
            return { success: true, mode: 'local_fallback', stationOnline: true };
        }

        // Si estamos en un PC y NO hay ninguna Estación de Impresión activa,
        // imprimir localmente de inmediato como antes (sin dejar trabajos duplicados en cola).
        if (!esDispositivoMovil() && !hayEstacionOnline() && pedidoId && !payload?.es_prueba) {
            abrirVentanaLocalRespaldo(tipoDocumento, pedidoId, esAnexo);
            return { success: true, mode: 'local_fallback', stationOnline: true };
        }

        const u = getUsuarioActual();
        const origen = esDispositivoMovil() ? 'movil' : 'desktop';

        const res = await DB.encolarImpresion({
            pedido_id: pedidoId || null,
            tipo_documento: tipoDocumento,
            es_anexo: !!esAnexo,
            payload: payload || {},
            solicitado_por: u?.nombre || 'Usuario POS',
            dispositivo_origen: origen
        });

        if (!res.success) {
            if (window.posAlert) {
                posAlert(
                    'No se pudo enviar a la cola de impresión del PC principal. Verifica que ejecutaste sql/setup_cola_impresion.sql en Supabase. Detalle: ' + (res.error || ''),
                    'warning'
                );
            }
            if (!esDispositivoMovil() && pedidoId) {
                abrirVentanaLocalRespaldo(tipoDocumento, pedidoId, esAnexo);
            }
            return { success: false, error: res.error };
        }

        // Si este navegador es la Estación (o hay otra pestaña líder en este mismo PC), disparar de inmediato
        if (esEstacionHabilitada()) {
            if (state.isLeader) {
                encolarTrabajoLocal(res.job);
            } else {
                try {
                    state.bc?.postMessage({ type: 'NEW_JOB', job: res.job });
                } catch (e) {}
            }
        }

        return {
            success: true,
            mode: 'queue',
            job: res.job,
            stationOnline: hayEstacionOnline(tipoDocumento)
        };
    }

    function obtenerUltimoAnexo(pedidoId) {
        if (!pedidoId) return null;
        try {
            const raw = sessionStorage.getItem('comanda_anexo_imprimir_' + pedidoId)
                || localStorage.getItem('pos_ultimo_anexo_' + pedidoId);
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed && Array.isArray(parsed.items) && parsed.items.length > 0) {
                return { ...parsed, es_anexo: true };
            }
        } catch (e) {}
        return null;
    }

    function limpiarUltimoAnexo(pedidoId) {
        if (!pedidoId) return;
        try {
            sessionStorage.removeItem('comanda_anexo_imprimir_' + pedidoId);
            localStorage.removeItem('pos_ultimo_anexo_' + pedidoId);
        } catch (e) {}
    }

    async function enviarComanda(printData, opciones = {}) {
        if (!printData) return { success: false, error: 'Datos de comanda vacíos' };

        const pedidoId = printData.es_prueba ? null : (printData.id || null);
        const esAnexo = !!printData.es_anexo;

        if (pedidoId) {
            try {
                if (esAnexo) {
                    sessionStorage.setItem('comanda_anexo_imprimir_' + pedidoId, JSON.stringify(printData));
                    localStorage.setItem('pos_ultimo_anexo_' + pedidoId, JSON.stringify(printData));
                } else {
                    sessionStorage.setItem('comanda_imprimir_' + pedidoId, JSON.stringify(printData));
                }
            } catch (e) {}
        }

        const res = await enviarTrabajoACola({
            pedidoId,
            tipoDocumento: 'comanda',
            esAnexo,
            payload: printData
        });

        if (res.success && res.mode === 'queue' && !opciones.silencioso && window.posToast) {
            const etiqueta = esAnexo ? `Anexo #${pedidoId || ''} (solo productos nuevos)` : `Comanda #${pedidoId || ''}`;
            if (res.stationOnline) {
                posToast(`${etiqueta} enviada a cocina`, 'success');
            } else {
                posToast(`${etiqueta} en cola (PC impresora desconectado)`, 'warning');
            }
        }
        return res;
    }

    async function enviarComandaPorPedidoId(pedidoId, esAnexo = false, opciones = {}) {
        if (!pedidoId) return { success: false, error: 'ID de pedido inválido' };

        // Si se pide reimprimir el último anexo y tenemos su snapshot, usar SOLO esos productos nuevos
        if (esAnexo) {
            const ultimoAnexo = obtenerUltimoAnexo(pedidoId);
            if (ultimoAnexo) {
                return await enviarComanda(ultimoAnexo, opciones);
            }
        }

        let printData = null;
        try {
            const p = await DB.obtenerPedidoPorId(pedidoId);
            if (p) {
                printData = {
                    id: p.id,
                    es_anexo: !!esAnexo,
                    tipo_pedido: p.tipo_pedido,
                    mesa_numero: p.mesas?.numero || null,
                    cliente_nombre: p.cliente_nombre,
                    telefono_cliente: p.telefono_cliente,
                    direccion_entrega: p.direccion_entrega,
                    atendido_por: p.usuarios?.nombre || 'Administrador General',
                    fecha_hora: p.creado_en,
                    notas: p.notas || '',
                    empresa_nombre: localStorage.getItem('pos_empresa_nombre') || undefined,
                    items: (p.pedido_detalles || []).map(d => ({
                        cantidad: d.cantidad,
                        nombre: d.productos?.nombre || 'Producto',
                        sabores: d.sabores || '',
                        notas: d.notas || ''
                    }))
                };
            }
        } catch (err) {
            console.error('[PrintStation] Error preparando comanda:', err);
        }

        if (!printData) {
            printData = { id: pedidoId, es_anexo: !!esAnexo };
        }

        return await enviarComanda(printData, opciones);
    }

    async function enviarPrecuenta(pedidoId, opciones = {}) {
        if (!pedidoId) return { success: false, error: 'ID de pedido inválido' };

        const res = await enviarTrabajoACola({
            pedidoId,
            tipoDocumento: 'precuenta',
            esAnexo: false,
            payload: {
                id: pedidoId,
                pedido_id: pedidoId,
                solicitado_en: new Date().toISOString()
            }
        });

        if (res.success && res.mode === 'queue' && !opciones.silencioso && window.posToast) {
            if (res.stationOnline) {
                posToast(`Precuenta #${pedidoId} enviada a imprimir al PC principal`, 'success');
            } else {
                posToast(`Precuenta #${pedidoId} guardada en cola (PC principal desconectado)`, 'warning');
            }
        }
        return res;
    }

    // -----------------------------------------------------------------
    // INTERFAZ EN TOPBAR Y MODAL DE CONTROL DE ESTACIÓN (WINDOWS)
    // -----------------------------------------------------------------
    function actualizarTopbarBadge() {
        const slot = document.getElementById('topbarPrintStationSlot');
        if (!slot) return;

        const esOperador = puedeOperarEstacion();
        const activaAqui = esEstacionHabilitada();
        const online = hayEstacionOnline();

        if (!esOperador) {
            const cls = online
                ? 'bg-success-subtle text-success border-success-subtle'
                : 'bg-danger-subtle text-danger border-danger-subtle';
            const dot = online ? 'bg-success' : 'bg-danger';
            const txt = online ? 'PC Impresora OK' : 'PC Impresora Off';

            slot.innerHTML = `
                <button type="button" class="btn btn-sm border rounded-pill px-2.5 py-1 d-flex align-items-center gap-1.5 fw-semibold ${cls}" style="font-size: 0.78rem;" onclick="PrintStation.mostrarInfoMesero()" title="Estado de la impresora del computador principal">
                    <span class="rounded-circle d-inline-block ${dot}" style="width: 8px; height: 8px;"></span>
                    <i class="fa-solid fa-print"></i>
                    <span class="d-none d-md-inline">${txt}</span>
                </button>
            `;
            return;
        }

        let btnCls = 'btn-outline-secondary bg-body';
        let dotCls = 'bg-secondary';
        let label = 'Activar PC Impresora';

        if (activaAqui) {
            btnCls = 'bg-success-subtle text-success border-success-subtle';
            dotCls = 'bg-success';
            label = state.isLeader ? 'Estación PC Activa' : 'Estación PC (Otra pestaña)';
        } else if (online) {
            btnCls = 'bg-info-subtle text-info-emphasis border-info-subtle';
            dotCls = 'bg-info';
            label = 'PC Impresora Online';
        } else {
            btnCls = 'bg-warning-subtle text-warning-emphasis border-warning-subtle';
            dotCls = 'bg-warning';
            label = 'Impresora PC: Inactiva';
        }

        slot.innerHTML = `
            <button type="button" class="btn btn-sm border rounded-pill px-2.5 py-1 d-flex align-items-center gap-1.5 fw-semibold shadow-xs ${btnCls}" style="font-size: 0.8rem;" onclick="PrintStation.abrirModal()" title="Configurar Estación de Impresión y ver cola">
                <span class="rounded-circle d-inline-block ${dotCls}" style="width: 8px; height: 8px;"></span>
                <i class="fa-solid fa-print"></i>
                <span class="d-none d-md-inline">${label}</span>
            </button>
        `;
    }

    function mostrarInfoMesero() {
        const online = hayEstacionOnline();
        if (window.Swal) {
            Swal.fire({
                title: online ? 'PC Principal Conectado' : 'PC Principal Desconectado',
                text: online
                    ? (hayEstacionOnline('precuenta') ? 'La estación puede imprimir comandas y precuentas.' : 'Cocina puede imprimir comandas. Las precuentas quedan pendientes hasta que se conecte una estación de Caja o Admin.')
                    : 'El computador principal no tiene la Estación de Impresión abierta en este momento. Tus comandas quedarán en cola y se imprimirán cuando el PC se conecte.',
                icon: online ? 'success' : 'warning',
                confirmButtonColor: 'var(--pos-primary)'
            });
        }
    }

    function asegurarModalDOM() {
        if (document.getElementById('modalEstacionImpresion')) return;

        const modalHtml = `
            <div class="modal fade" id="modalEstacionImpresion" tabindex="-1" aria-hidden="true">
                <div class="modal-dialog modal-dialog-centered modal-lg modal-dialog-scrollable">
                    <div class="modal-content border-0 shadow rounded-4">
                        <div class="modal-header border-bottom py-3 px-4">
                            <h5 class="modal-title fw-bold d-flex align-items-center gap-2">
                                <i class="fa-solid fa-print text-primary"></i>
                                <span>Estación de Impresión (PC Principal)</span>
                            </h5>
                            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Cerrar"></button>
                        </div>
                        <div class="modal-body p-4">
                            <!-- Switch de activación en este PC -->
                            <div class="p-3 rounded-3 border bg-body-tertiary mb-3">
                                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2">
                                    <div>
                                        <div class="fw-bold d-flex align-items-center gap-2">
                                            <span>Usar este computador como Estación de Impresión</span>
                                            <span id="psModalBadgeRol" class="badge bg-secondary-subtle text-secondary">--</span>
                                        </div>
                                        <small class="text-secondary d-block mt-1">
                                            Actívalo únicamente en el PC Windows conectado por cable USB a la impresora térmica.
                                        </small>
                                    </div>
                                    <div class="form-check form-switch m-0">
                                        <input class="form-check-input" type="checkbox" id="psToggleEstacion" style="width: 3rem; height: 1.5rem; cursor: pointer;" onchange="PrintStation.toggleEstacion(this.checked)">
                                    </div>
                                </div>

                                <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-3 pt-2 border-top">
                                    <div class="form-check form-switch m-0">
                                        <input class="form-check-input" type="checkbox" id="psToggleSonido" style="cursor: pointer;" onchange="PrintStation.toggleSonido(this.checked)">
                                        <label class="form-check-label small fw-semibold" for="psToggleSonido">Sonido sutil al recibir impresión remota</label>
                                    </div>
                                    <div class="d-flex gap-2">
                                        <button type="button" class="btn btn-sm btn-outline-primary fw-semibold" onclick="PrintStation.imprimirPrueba()">
                                            <i class="fa-solid fa-vial me-1"></i> Probar Impresora
                                        </button>
                                        <button type="button" class="btn btn-sm btn-outline-success fw-semibold" onclick="PrintStation.procesarAntiguos()">
                                            <i class="fa-solid fa-play me-1"></i> Procesar Pendientes
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <!-- Guía para impresión 100% silenciosa en Windows -->
                            <div class="p-3 rounded-3 border border-primary-subtle bg-primary-subtle bg-opacity-25 mb-3">
                                <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
                                    <h6 class="fw-bold mb-0 text-primary-emphasis">
                                        <i class="fa-brands fa-windows me-1"></i> Instalador para PC Principal (Inicio Automático + Impresión Silenciosa)
                                    </h6>
                                    <button type="button" class="btn btn-sm btn-primary fw-semibold" onclick="PrintStation.descargarLanzadorWindows()">
                                        <i class="fa-solid fa-download me-1"></i> Descargar Instalador PC (.bat)
                                    </button>
                                </div>
                                <ol class="small mb-2 ps-3">
                                    <li>En Windows, asegúrate de que tu impresora térmica USB sea la <strong>impresora predeterminada</strong> (con tu tamaño de papel actual).</li>
                                    <li>Descarga y ejecuta <strong>una sola vez</strong> el archivo <strong>Instalar_Estacion_POS.bat</strong>. Esto instala la estación, crea un acceso directo en el Escritorio y configura Windows para que <strong>se abra automáticamente cada vez que prendas el PC</strong>.</li>
                                    <li>Inicia sesión una sola vez en la ventana que se abre: la Estación de Impresión se activará sola y quedará lista para recibir comandas desde los celulares. <em>(Si algún día quieres quitarlo, ejecuta <code>%LOCALAPPDATA%\POS_PrintStation_App\Desinstalar_Estacion_POS.bat</code>).</em></li>
                                </ol>
                                <div class="input-group input-group-sm">
                                    <input type="text" class="form-control font-monospace" id="psComandoWindows" readonly>
                                    <button type="button" class="btn btn-outline-secondary fw-semibold" onclick="PrintStation.copiarComandoWindows()">
                                        <i class="fa-regular fa-copy me-1"></i> Copiar
                                    </button>
                                </div>
                            </div>

                            <!-- Historial de Cola de Impresión -->
                            <div class="d-flex justify-content-between align-items-center mb-2">
                                <h6 class="fw-bold mb-0">Cola e Historial Reciente</h6>
                                <button type="button" class="btn btn-sm btn-outline-secondary" onclick="PrintStation.cargarHistorialModal()">
                                    <i class="fa-solid fa-rotate me-1"></i> Actualizar
                                </button>
                            </div>
                            <div class="table-responsive border rounded-3" style="max-height: 290px;">
                                <table class="table table-sm table-hover align-middle mb-0 small">
                                    <thead class="table-light sticky-top">
                                        <tr>
                                            <th>#</th>
                                            <th>Documento</th>
                                            <th>Solicitó</th>
                                            <th>Estado</th>
                                            <th>Hora</th>
                                            <th class="text-end">Acción</th>
                                        </tr>
                                    </thead>
                                    <tbody id="psTablaHistorialBody">
                                        <tr><td colspan="6" class="text-center py-3 text-muted">Cargando cola...</td></tr>
                                    </tbody>
                                </table>
                            </div>
                        </div>
                        <div class="modal-footer border-top py-2.5 px-4">
                            <button type="button" class="btn btn-secondary btn-sm px-3" data-bs-dismiss="modal">Cerrar</button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        document.body.insertAdjacentHTML('beforeend', modalHtml);
    }

    function comandoWindowsSilencioso() {
        const url = `${window.location.origin}/?estacion_impresion=1`;
        return `start "" chrome --kiosk-printing --user-data-dir="%LOCALAPPDATA%\\POS_PrintStation" "${url}"`;
    }

    async function abrirModal() {
        if (!puedeOperarEstacion()) {
            mostrarInfoMesero();
            return;
        }
        asegurarModalDOM();

        const modalEl = document.getElementById('modalEstacionImpresion');
        const toggleEl = document.getElementById('psToggleEstacion');
        const soundEl = document.getElementById('psToggleSonido');
        const cmdEl = document.getElementById('psComandoWindows');

        if (toggleEl) toggleEl.checked = esEstacionHabilitada();
        if (soundEl) soundEl.checked = sonidoEstacionHabilitado();
        if (cmdEl) cmdEl.value = comandoWindowsSilencioso();

        actualizarEstadoEnModal();
        await cargarHistorialModal();

        if (!state.modalInstance) {
            state.modalInstance = new bootstrap.Modal(modalEl);
        }
        state.modalInstance.show();
    }

    function actualizarEstadoEnModal() {
        const badge = document.getElementById('psModalBadgeRol');
        if (!badge) return;

        if (esEstacionHabilitada()) {
            if (state.isLeader) {
                badge.className = 'badge bg-success text-white';
                badge.textContent = 'Activa (Recibiendo en esta pestaña)';
            } else {
                badge.className = 'badge bg-info text-dark';
                badge.textContent = 'Activa en otra pestaña de este PC';
            }
        } else if (state.onlineStations.length > 0) {
            badge.className = 'badge bg-primary-subtle text-primary';
            badge.textContent = 'Otro PC está conectado como Estación';
        } else {
            badge.className = 'badge bg-warning-subtle text-warning-emphasis';
            badge.textContent = 'Inactiva';
        }
    }

    function actualizarModalSiAbierto() {
        const modalEl = document.getElementById('modalEstacionImpresion');
        if (!modalEl || !modalEl.classList.contains('show')) return;
        actualizarEstadoEnModal();
        cargarHistorialModal();
    }

    async function toggleEstacion(activar) {
        if (!puedeOperarEstacion()) return;

        if (activar && esDispositivoMovil() && window.Swal) {
            const conf = await Swal.fire({
                title: '¿Activar en celular?',
                text: 'La Estación de Impresión debe activarse únicamente en el PC Windows conectado a la impresora USB, no en los celulares.',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonText: 'Sí, activar aquí',
                cancelButtonText: 'Cancelar'
            });
            if (!conf.isConfirmed) {
                const toggleEl = document.getElementById('psToggleEstacion');
                if (toggleEl) toggleEl.checked = false;
                return;
            }
        }

        localStorage.setItem(STORAGE_KEY_ENABLED, activar ? 'true' : 'false');

        if (activar) {
            iniciarCicloLiderazgo();
            if (window.posToast) posToast('Este equipo ahora es la Estación de Impresión Principal', 'success');
        } else {
            liberarLiderazgo();
            if (window.posToast) posToast('Estación de Impresión desactivada en este navegador', 'info');
        }

        await reportarPresencia();
        actualizarTopbarBadge();
        actualizarEstadoEnModal();
    }

    function toggleSonido(activar) {
        localStorage.setItem(STORAGE_KEY_SOUND, activar ? 'true' : 'false');
        if (activar) emitirBeepSuave();
    }

    async function cargarHistorialModal() {
        const tbody = document.getElementById('psTablaHistorialBody');
        if (!tbody || !window.DB?.obtenerHistorialImpresiones) return;

        const items = await DB.obtenerHistorialImpresiones(25);
        state.historyItems = items;

        if (!items.length) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center py-3 text-muted">No hay trabajos de impresión registrados aún.</td></tr>';
            return;
        }

        const esc = window.escapeHtml || (s => String(s || ''));
        let html = '';

        items.forEach(job => {
            let docBadge = job.tipo_documento === 'precuenta'
                ? '<span class="badge bg-warning-subtle text-warning-emphasis border border-warning-subtle">Precuenta</span>'
                : (job.es_anexo
                    ? '<span class="badge bg-danger-subtle text-danger border border-danger-subtle">Comanda Anexo</span>'
                    : '<span class="badge bg-primary-subtle text-primary border border-primary-subtle">Comanda</span>');

            let estadoBadge = '<span class="badge bg-secondary">Pendiente</span>';
            if (job.estado === 'impreso') estadoBadge = '<span class="badge bg-success-subtle text-success border border-success-subtle">Impreso</span>';
            else if (job.estado === 'imprimiendo') estadoBadge = '<span class="badge bg-info-subtle text-info-emphasis border border-info-subtle">Imprimiendo</span>';
            else if (job.estado === 'pendiente') estadoBadge = '<span class="badge bg-warning text-dark">Pendiente</span>';
            else if (job.estado === 'error') estadoBadge = `<span class="badge bg-danger" title="${esc(job.error_detalle || '')}">Error</span>`;
            else if (job.estado === 'cancelado') estadoBadge = '<span class="badge bg-secondary-subtle text-secondary">Cancelado</span>';

            const origenIcon = job.dispositivo_origen === 'movil'
                ? '<i class="fa-solid fa-mobile-screen-button text-primary me-1" title="Celular"></i>'
                : '<i class="fa-solid fa-desktop text-secondary me-1" title="PC"></i>';

            const pedNum = job.pedido_id ? `#${job.pedido_id}` : (job.payload?.es_prueba ? 'Prueba' : '--');

            html += `
                <tr>
                    <td class="fw-semibold text-muted">#${job.id}</td>
                    <td>${docBadge} <strong class="ms-1">${pedNum}</strong></td>
                    <td>${origenIcon}${esc(job.solicitado_por || 'Sistema')}</td>
                    <td>${estadoBadge}</td>
                    <td>${formatHora(job.creado_en)}</td>
                    <td class="text-end">
                        <div class="btn-group btn-group-sm">
                            <button type="button" class="btn btn-outline-primary py-0 px-2" title="Reimprimir en PC Principal" onclick="PrintStation.reimprimirTrabajo(${job.id})">
                                <i class="fa-solid fa-rotate-right"></i>
                            </button>
                            ${job.estado === 'pendiente' ? `
                                <button type="button" class="btn btn-outline-danger py-0 px-2" title="Descartar pendiente" onclick="PrintStation.cancelarTrabajo(${job.id})">
                                    <i class="fa-solid fa-xmark"></i>
                                </button>
                            ` : ''}
                        </div>
                    </td>
                </tr>
            `;
        });

        tbody.innerHTML = html;
    }

    async function reimprimirTrabajo(jobId) {
        const res = await DB.reencolarTrabajoImpresion(jobId);
        if (res.success) {
            if (window.posToast) posToast(`Trabajo #${jobId} reenviado a imprimir`, 'success');
            if (esEstacionHabilitada() && state.isLeader) {
                encolarTrabajoLocal(res.job, true);
            }
            await cargarHistorialModal();
        } else if (window.posAlert) {
            posAlert(res.error || 'No se pudo reimprimir el trabajo');
        }
    }

    async function cancelarTrabajo(jobId) {
        await DB.actualizarEstadoTrabajoImpresion(jobId, 'cancelado');
        await cargarHistorialModal();
    }

    async function procesarAntiguos() {
        if (!esEstacionHabilitada()) {
            if (window.posAlert) posAlert('Activa primero este computador como Estación de Impresión.', 'info');
            return;
        }
        intentarTomarLiderazgo();
        if (state.isLeader) {
            await sincronizarPendientes(true);
            if (window.posToast) posToast('Cola de pendientes procesada', 'info');
        } else {
            try { state.bc?.postMessage({ type: 'PROCESS_OLD' }); } catch (e) {}
            if (window.posToast) posToast('Solicitud enviada a la pestaña líder', 'info');
        }
    }

    async function imprimirPrueba() {
        const ahora = new Date().toISOString();
        const u = getUsuarioActual();
        const testPayload = {
            id: 'TEST',
            es_prueba: true,
            es_anexo: false,
            tipo_pedido: 'mesa',
            mesa_numero: 'PRUEBA',
            cliente_nombre: 'Prueba de Impresión Silenciosa',
            atendido_por: u?.nombre || 'Administrador',
            fecha_hora: ahora,
            notas: 'Si ves este ticket impreso sin ventana previa, el PC está listo.',
            items: [
                { cantidad: 1, nombre: 'TICKET DE PRUEBA PC', sabores: 'Conexión USB OK', notas: '' }
            ]
        };

        await enviarComanda(testPayload, { silencioso: false });
        setTimeout(() => actualizarModalSiAbierto(), 800);
    }

    function copiarComandoWindows() {
        const cmd = comandoWindowsSilencioso();
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(cmd).then(() => {
                if (window.posToast) posToast('Comando copiado al portapapeles', 'success');
            });
        } else {
            const el = document.getElementById('psComandoWindows');
            if (el) {
                el.select();
                document.execCommand('copy');
                if (window.posToast) posToast('Comando copiado', 'success');
            }
        }
    }

    function descargarLanzadorWindows() {
        const posUrl = `${window.location.origin}/?estacion_impresion=1`;
        const batContent = [
            '@echo off',
            'setlocal',
            'title Instalador Estacion de Impresion POS',
            'echo ============================================================',
            'echo   INSTALADOR - ESTACION DE IMPRESION SILENCIOSA POS',
            'echo ============================================================',
            'echo.',
            `set "POS_URL=${posUrl}"`,
            'set "APP_DIR=%LOCALAPPDATA%\\POS_PrintStation_App"',
            'set "PROFILE_DIR=%LOCALAPPDATA%\\POS_PrintStation"',
            'set "STARTUP_DIR=%APPDATA%\\Microsoft\\Windows\\Start Menu\\Programs\\Startup"',
            'set "LAUNCHER=%APP_DIR%\\Iniciar_POS_Impresion_Silenciosa.bat"',
            'set "UNINSTALLER=%APP_DIR%\\Desinstalar_Estacion_POS.bat"',
            'set "STARTUP_VBS=%STARTUP_DIR%\\POS_Estacion_Impresion.vbs"',
            '',
            'if not exist "%APP_DIR%" mkdir "%APP_DIR%"',
            'if not exist "%PROFILE_DIR%" mkdir "%PROFILE_DIR%"',
            '',
            'echo [1/4] Creando lanzador de impresion silenciosa...',
            'echo @echo off> "%LAUNCHER%"',
            'echo setlocal>> "%LAUNCHER%"',
            'echo set "POS_URL=%POS_URL%">> "%LAUNCHER%"',
            'echo set "PROFILE_DIR=%%LOCALAPPDATA%%\\POS_PrintStation">> "%LAUNCHER%"',
            'echo if not exist "%%PROFILE_DIR%%" mkdir "%%PROFILE_DIR%%">> "%LAUNCHER%"',
            'echo set "CHROME_EXE=">> "%LAUNCHER%"',
            'echo if exist "%%ProgramFiles%%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%%ProgramFiles%%\\Google\\Chrome\\Application\\chrome.exe">> "%LAUNCHER%"',
            'echo if "%%CHROME_EXE%%"=="" if exist "%%ProgramFiles(x86)%%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%%ProgramFiles(x86)%%\\Google\\Chrome\\Application\\chrome.exe">> "%LAUNCHER%"',
            'echo if "%%CHROME_EXE%%"=="" if exist "%%LOCALAPPDATA%%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME_EXE=%%LOCALAPPDATA%%\\Google\\Chrome\\Application\\chrome.exe">> "%LAUNCHER%"',
            'echo if not "%%CHROME_EXE%%"=="" goto :RUN_CHROME>> "%LAUNCHER%"',
            'echo set "EDGE_EXE=">> "%LAUNCHER%"',
            'echo if exist "%%ProgramFiles(x86)%%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%%ProgramFiles(x86)%%\\Microsoft\\Edge\\Application\\msedge.exe">> "%LAUNCHER%"',
            'echo if "%%EDGE_EXE%%"=="" if exist "%%ProgramFiles%%\\Microsoft\\Edge\\Application\\msedge.exe" set "EDGE_EXE=%%ProgramFiles%%\\Microsoft\\Edge\\Application\\msedge.exe">> "%LAUNCHER%"',
            'echo if not "%%EDGE_EXE%%"=="" goto :RUN_EDGE>> "%LAUNCHER%"',
            'echo echo No se encontro Google Chrome ni Microsoft Edge instalado.>> "%LAUNCHER%"',
            'echo pause>> "%LAUNCHER%"',
            'echo exit /b 1>> "%LAUNCHER%"',
            'echo :RUN_CHROME>> "%LAUNCHER%"',
            'echo start "" "%%CHROME_EXE%%" --kiosk-printing --user-data-dir="%%PROFILE_DIR%%" --no-first-run --new-window "%%POS_URL%%">> "%LAUNCHER%"',
            'echo exit /b 0>> "%LAUNCHER%"',
            'echo :RUN_EDGE>> "%LAUNCHER%"',
            'echo start "" "%%EDGE_EXE%%" --kiosk-printing --user-data-dir="%%PROFILE_DIR%%" --no-first-run --new-window "%%POS_URL%%">> "%LAUNCHER%"',
            'echo exit /b 0>> "%LAUNCHER%"',
            '',
            'echo [2/4] Configurando inicio automatico al encender Windows...',
            'echo Set WshShell = CreateObject("WScript.Shell")> "%STARTUP_VBS%"',
            'echo WshShell.Run """%LAUNCHER%""", 0, False>> "%STARTUP_VBS%"',
            '',
            'echo [3/4] Creando acceso directo en el Escritorio...',
            'set "MK_SHORTCUT=%TEMP%\\pos_mk_shortcut.vbs"',
            'echo Set WshShell = CreateObject("WScript.Shell")> "%MK_SHORTCUT%"',
            'echo DesktopPath = WshShell.SpecialFolders("Desktop")>> "%MK_SHORTCUT%"',
            'echo Set Link = WshShell.CreateShortcut(DesktopPath ^& "\\Estacion POS Impresion.lnk")>> "%MK_SHORTCUT%"',
            'echo Link.TargetPath = "wscript.exe">> "%MK_SHORTCUT%"',
            'echo Link.Arguments = """%STARTUP_VBS%""">> "%MK_SHORTCUT%"',
            'echo Link.Description = "Abrir Estacion de Impresion Silenciosa POS">> "%MK_SHORTCUT%"',
            'echo Link.Save>> "%MK_SHORTCUT%"',
            'cscript //nologo "%MK_SHORTCUT%" >nul 2>&1',
            'del /f /q "%MK_SHORTCUT%" >nul 2>&1',
            '',
            'echo [4/4] Creando desinstalador en %APP_DIR%...',
            'echo @echo off> "%UNINSTALLER%"',
            'echo setlocal>> "%UNINSTALLER%"',
            'echo echo Eliminando inicio automatico de Estacion POS...>> "%UNINSTALLER%"',
            'echo if exist "%STARTUP_VBS%" del /f /q "%STARTUP_VBS%">> "%UNINSTALLER%"',
            'echo set "RM_VBS=%%TEMP%%\\pos_rm_shortcut.vbs">> "%UNINSTALLER%"',
            'echo echo Set WshShell = CreateObject("WScript.Shell")^> "%%RM_VBS%%">> "%UNINSTALLER%"',
            'echo echo Set fso = CreateObject("Scripting.FileSystemObject")^>^> "%%RM_VBS%%">> "%UNINSTALLER%"',
            'echo echo p = WshShell.SpecialFolders("Desktop") ^^^& "\\Estacion POS Impresion.lnk"^>^> "%%RM_VBS%%">> "%UNINSTALLER%"',
            'echo echo If fso.FileExists(p) Then fso.DeleteFile(p)^>^> "%%RM_VBS%%">> "%UNINSTALLER%"',
            'echo cscript //nologo "%%RM_VBS%%" ^>nul 2^>^&1>> "%UNINSTALLER%"',
            'echo del /f /q "%%RM_VBS%%" ^>nul 2^>^&1>> "%UNINSTALLER%"',
            'echo echo Listo. El inicio automatico fue desactivado.>> "%UNINSTALLER%"',
            'echo pause>> "%UNINSTALLER%"',
            '',
            'echo.',
            'echo ============================================================',
            'echo   INSTALACION COMPLETADA CON EXITO',
            'echo ============================================================',
            'echo - Inicio automatico con Windows: ACTIVADO',
            'echo - Acceso directo en Escritorio: Estacion POS Impresion',
            'echo - Desinstalador: %UNINSTALLER%',
            'echo.',
            'echo Abriendo Estacion de Impresion POS ahora...',
            'wscript.exe "%STARTUP_VBS%"',
            'timeout /t 4 /nobreak >nul',
            'exit /b 0',
            ''
        ].join('\r\n');

        const blob = new Blob([batContent], { type: 'application/x-bat' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'Instalar_Estacion_POS.bat';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    // -----------------------------------------------------------------
    // INICIALIZACIÓN GLOBAL
    // -----------------------------------------------------------------
    function init() {
        if (state.initialized) {
            actualizarTopbarBadge();
            return;
        }
        state.initialized = true;

        try {
            const params = new URLSearchParams(window.location.search);
            if (params.get('estacion_impresion') === '1' && !esDispositivoMovil()) {
                localStorage.setItem(STORAGE_KEY_ENABLED, 'true');
                params.delete('estacion_impresion');
                const cleanUrl = window.location.pathname + (params.toString() ? `?${params.toString()}` : '') + window.location.hash;
                window.history.replaceState({}, '', cleanUrl);
            }
        } catch (e) {}

        window.addEventListener('message', manejarMensajeIframe);
        window.addEventListener('beforeunload', liberarLiderazgo);
        window.addEventListener('pagehide', liberarLiderazgo);

        if (typeof BroadcastChannel !== 'undefined') {
            state.bc = new BroadcastChannel(BC_CHANNEL_NAME);
            state.bc.onmessage = (e) => {
                const msg = e.data || {};
                if (msg.type === 'LEADER_RELEASED') {
                    setTimeout(() => intentarTomarLiderazgo(), 40);
                } else if (msg.type === 'NEW_JOB' && state.isLeader && esEstacionHabilitada()) {
                    if (msg.job) encolarTrabajoLocal(msg.job);
                    else sincronizarPendientes();
                } else if (msg.type === 'PROCESS_OLD' && state.isLeader && esEstacionHabilitada()) {
                    sincronizarPendientes(true);
                } else if (msg.type === 'QUEUE_UPDATED') {
                    actualizarModalSiAbierto();
                }
            };
        }

        window.addEventListener('storage', (e) => {
            if (e.key === STORAGE_KEY_ENABLED) {
                if (esEstacionHabilitada()) {
                    iniciarCicloLiderazgo();
                } else {
                    liberarLiderazgo();
                }
                reportarPresencia();
                actualizarTopbarBadge();
            } else if (e.key === STORAGE_KEY_LEADER && !e.newValue) {
                setTimeout(() => intentarTomarLiderazgo(), 40);
            }
        });

        actualizarTopbarBadge();

        const reconectarSiActivo = () => {
            if (!window.isSupabaseConfigured || !window.isSupabaseConfigured()) return;
            iniciarPresence();
            if (esEstacionHabilitada()) {
                solicitarWakeLock();
                if (state.isLeader) {
                    detenerEscuchaEstacion();
                    iniciarEscuchaEstacion();
                } else {
                    intentarTomarLiderazgo();
                }
            }
        };

        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                reconectarSiActivo();
            }
        });
        window.addEventListener('online', reconectarSiActivo);

        if (window.isSupabaseConfigured && window.isSupabaseConfigured()) {
            iniciarPresence();
            if (esEstacionHabilitada()) {
                iniciarCicloLiderazgo();
            }
        }
    }

    window.PrintStation = {
        init,
        enviarComanda,
        enviarComandaPorPedidoId,
        enviarPrecuenta,
        obtenerUltimoAnexo,
        limpiarUltimoAnexo,
        abrirModal,
        toggleEstacion,
        toggleSonido,
        cargarHistorialModal,
        reimprimirTrabajo,
        cancelarTrabajo,
        procesarAntiguos,
        imprimirPrueba,
        copiarComandoWindows,
        descargarLanzadorWindows,
        mostrarInfoMesero,
        esEstacionHabilitada,
        hayEstacionOnline,
        esDispositivoMovil
    };
})();

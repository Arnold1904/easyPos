/**
 * COMPONENTES DE INTERFAZ Y HELPERS (UI.js)
 * Renderizado de Barra Lateral (Sidebar) según rol, navegación y utilidades visuales
 */

window.MONEDA = '$';

window.numberFormat = function(num) {
    const val = parseFloat(num || 0);
    return val.toLocaleString('es-CO', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
};

window.escapeHtml = function(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

window.posAlert = function(msg, type = 'error') {
    if (window.Swal) {
        Swal.fire({
            text: msg,
            icon: type,
            confirmButtonColor: 'var(--pos-primary)'
        });
    } else {
        alert(msg);
    }
};

window.posToast = function(msg, type = 'success') {
    if (window.Swal) {
        Swal.fire({
            toast: true,
            position: 'top-end',
            icon: type,
            title: msg,
            showConfirmButton: false,
            timer: 3000,
            timerProgressBar: true
        });
    } else {
        console.log(`[Toast ${type}]: ${msg}`);
    }
};

const UI = {
    // -----------------------------------------------------------------
    // INICIALIZACIÓN DE TEMA Y ESTILOS
    // -----------------------------------------------------------------
    initTheme() {
        const savedTheme = localStorage.getItem('pos_theme') || 'light';
        document.documentElement.setAttribute('data-bs-theme', savedTheme);

        const savedColor = localStorage.getItem('pos_primary_color') || '#10b981';
        document.documentElement.style.setProperty('--pos-primary', savedColor);
        document.documentElement.style.setProperty('--pos-primary-hover', savedColor);

        if (localStorage.getItem('sidebarPinned') === 'true') {
            document.documentElement.classList.add('sidebar-pinned');
        }
    },

    toggleTheme() {
        const current = document.documentElement.getAttribute('data-bs-theme') || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-bs-theme', next);
        localStorage.setItem('pos_theme', next);
        this.updateThemeIcon(next);
    },

    updateThemeIcon(theme) {
        const icon = document.getElementById('themeIcon');
        if (icon) {
            icon.className = theme === 'dark' ? 'fa-solid fa-sun text-warning fs-5' : 'fa-regular fa-moon text-secondary fs-5';
        }
    },

    // -----------------------------------------------------------------
    // RENDERIZADO DEL SIDEBAR SEGÚN ROL (CATEGORIZADO Y RESPONSIVE)
    // -----------------------------------------------------------------
    renderSidebar(seccionActiva = '') {
        const u = window.Auth ? window.Auth.obtenerUsuarioActual() : null;
        const rol = u ? (u.rol || 'admin') : 'admin';
        const nombre = u ? (u.nombre || 'Administrador General') : 'Administrador General';

        // Estructura de navegación con categorías (Screenshot 2)
        const categorias = [
            {
                nombre: 'PRINCIPAL',
                items: [
                    { id: 'dashboard', href: '/index.html', label: 'Inicio / Panel', icon: 'fa-gauge-high', roles: ['admin'] }
                ]
            },
            {
                nombre: 'OPERACIONES',
                items: [
                    { id: 'mesas', href: '/pages/mesas.html', label: 'Mesas', icon: 'fa-chair', roles: ['admin', 'mesero', 'cajero'] },
                    { id: 'pedidos', href: '/pages/pedidos.html', label: 'Pedidos', icon: 'fa-receipt', roles: ['admin', 'mesero', 'cajero'] },
                    { id: 'cocina', href: '/pages/cocina.html', label: 'Cocina', icon: 'fa-fire-burner', roles: ['admin', 'cocina'] },
                    { id: 'caja', href: '/pages/caja.html', label: 'Caja', icon: 'fa-cash-register', roles: ['admin', 'cajero', 'mesero'] },
                    { id: 'ventas', href: '/pages/ventas.html', label: 'Ventas', icon: 'fa-chart-line', roles: ['admin', 'cajero'] },
                    { id: 'inventario', href: '/pages/inventario.html', label: 'Inventario', icon: 'fa-boxes-stacked', roles: ['admin', 'cajero'] }
                ]
            },
            {
                nombre: 'ADMINISTRACIÓN',
                items: [
                    { id: 'configuraciones', href: '/pages/configuraciones.html', label: 'Configuración', icon: 'fa-gear', roles: ['admin'] }
                ]
            }
        ];

        let menuHtml = '';
        categorias.forEach(cat => {
            const itemsVisibles = cat.items.filter(it => it.roles.includes(rol));
            if (itemsVisibles.length > 0) {
                menuHtml += `<li class="sidebar-category-header">${cat.nombre}</li>`;
                itemsVisibles.forEach(it => {
                    const isActive = (seccionActiva === it.id) ? 'active' : '';
                    menuHtml += `
                        <li class="sidebar-item-wrapper">
                            <a href="${it.href}" class="sidebar-menu-link ${isActive}" title="${it.label}">
                                <i class="fa-solid ${it.icon} nav-icon"></i>
                                <span class="nav-label">${it.label}</span>
                            </a>
                        </li>
                    `;
                });
            }
        });

        const sidebarContainer = document.getElementById('sidebarContainer');
        if (sidebarContainer) {
            const logoUrl = localStorage.getItem('pos_logo') || '/assets/img/logo.png';
            const nombreEmpresa = localStorage.getItem('pos_empresa_nombre') || 'Pizzería La Jugada';

            sidebarContainer.innerHTML = `
                <aside class="sidebar" id="sidebarNav">
                    <div class="sidebar-brand-container">
                        <a href="/index.html" class="sidebar-brand-link text-decoration-none" title="${escapeHtml(nombreEmpresa)}">
                            <img src="${escapeHtml(logoUrl)}" alt="Logo" class="sidebar-logo-img" onerror="this.onerror=null;this.src='/assets/img/logo.png'">
                            <span class="sidebar-brand-text">${escapeHtml(nombreEmpresa)}</span>
                        </a>
                        <button type="button" class="pin-sidebar-btn d-none d-lg-block" id="pinSidebarBtn" title="Fijar barra lateral">
                            <i class="fa-solid fa-thumbtack"></i>
                        </button>
                        <button type="button" class="close-sidebar-btn d-lg-none" id="closeSidebarBtn" title="Cerrar menú">
                            <i class="fa-solid fa-xmark"></i>
                        </button>
                    </div>
                    <ul class="sidebar-menu">
                        ${menuHtml}
                    </ul>
                    <div class="sidebar-footer">
                        <div class="sidebar-footer-info">
                            <div class="sidebar-status-dot" title="Sistema en línea"></div>
                            <div class="footer-version-text">
                                <div class="version-label">Versión 1.0</div>
                                <div class="system-label">POS Sistema</div>
                            </div>
                        </div>
                    </div>
                </aside>
                <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
            `;

            // Fijar barra lateral (Desktop)
            const pinBtn = document.getElementById('pinSidebarBtn');
            if (pinBtn) {
                pinBtn.addEventListener('click', () => {
                    const isPinned = document.documentElement.classList.toggle('sidebar-pinned');
                    localStorage.setItem('sidebarPinned', isPinned ? 'true' : 'false');
                });
            }

            // Cerrar menú móvil con botón X
            const closeBtn = document.getElementById('closeSidebarBtn');
            if (closeBtn) {
                closeBtn.addEventListener('click', () => {
                    document.getElementById('sidebarNav')?.classList.remove('mobile-open');
                    document.getElementById('sidebarBackdrop')?.classList.remove('active');
                });
            }

            // Cerrar menú móvil al tocar el backdrop
            const backdrop = document.getElementById('sidebarBackdrop');
            if (backdrop) {
                backdrop.addEventListener('click', () => {
                    document.getElementById('sidebarNav')?.classList.remove('mobile-open');
                    backdrop.classList.remove('active');
                });
            }

            // Cerrar menú móvil al hacer clic en cualquier enlace de navegación
            sidebarContainer.querySelectorAll('.sidebar-menu-link').forEach(link => {
                link.addEventListener('click', () => {
                    if (window.innerWidth < 992) {
                        document.getElementById('sidebarNav')?.classList.remove('mobile-open');
                        document.getElementById('sidebarBackdrop')?.classList.remove('active');
                    }
                });
            });
        }

        // Renderizado del Topbar
        const topbarContainer = document.getElementById('topbarContainer');
        if (topbarContainer) {
            topbarContainer.innerHTML = `
                <header class="top-navbar">
                    <div class="d-flex align-items-center gap-2 gap-md-3 flex-grow-1 min-w-0 overflow-hidden me-2">
                        <button type="button" class="btn btn-outline-secondary d-lg-none flex-shrink-0" id="mobileMenuBtn" aria-label="Abrir menú lateral">
                            <i class="fa-solid fa-bars"></i>
                        </button>
                        <h4 class="mb-0 fw-bold flex-shrink-0" id="paginaTituloDisplay"></h4>
                        <div id="topbarActionsSlot" class="d-flex align-items-center gap-2 ms-1 ms-md-2 flex-grow-1 min-w-0 overflow-hidden"></div>
                    </div>
                    <div class="d-flex align-items-center gap-2 gap-md-3 flex-shrink-0">
                        <!-- Estado / Control de Estación de Impresión PC -->
                        <div id="topbarPrintStationSlot" class="d-flex align-items-center"></div>

                        <!-- Botón Tema Oscuro / Claro -->
                        <button type="button" class="btn btn-sm rounded-circle d-flex align-items-center justify-content-center theme-btn" id="themeToggleBtn" title="Cambiar tema">
                            <i class="fa-regular fa-moon fs-5" id="themeIcon"></i>
                        </button>

                        <!-- Usuario Actual -->
                        <div class="d-none d-sm-flex flex-column text-end">
                            <span class="fw-bold text-dark lh-sm" id="topbarUserName" style="font-size: 0.95rem;">${escapeHtml(nombre)}</span>
                            <span class="badge align-self-end mt-1 badge-role-${rol || 'admin'}" id="topbarUserRole">${escapeHtml(rol.toUpperCase())}</span>
                        </div>

                        <!-- Botón Salir -->
                        <button type="button" class="btn btn-outline-danger btn-sm px-3 py-1 d-flex align-items-center gap-2 fw-semibold btn-salir" onclick="Auth.cerrarSesion()">
                            <i class="fa-solid fa-arrow-right-from-bracket"></i>
                            <span>Salir</span>
                        </button>
                    </div>
                </header>
            `;

            // Mobile menu toggle
            document.getElementById('mobileMenuBtn')?.addEventListener('click', () => {
                document.getElementById('sidebarNav')?.classList.add('mobile-open');
                document.getElementById('sidebarBackdrop')?.classList.add('active');
            });

            // Theme toggle
            document.getElementById('themeToggleBtn')?.addEventListener('click', () => {
                UI.toggleTheme();
            });

            UI.updateThemeIcon(document.documentElement.getAttribute('data-bs-theme') || 'light');

            if (window.PrintStation && typeof window.PrintStation.init === 'function') {
                window.PrintStation.init();
            }
        }
    },

    // -----------------------------------------------------------------
    // HELPERS COMPARTIDOS DE IMPRESIÓN (COMANDA VS PRECUENTA) Y CANCELACIÓN
    // -----------------------------------------------------------------
    imprimirPrecuentaPedido(pedidoId) {
        if (!pedidoId) return;
        if (window.PrintStation && typeof window.PrintStation.enviarPrecuenta === 'function') {
            window.PrintStation.enviarPrecuenta(pedidoId);
            return;
        }
        window.open(`/print/imprimir_precuenta.html?id=${pedidoId}&auto=true`, `precuenta_${pedidoId}`, 'width=400,height=680,top=80,left=80,scrollbars=yes');
    },

    async reimprimirComandaInteractiva(pedidoId) {
        if (!pedidoId) return;

        const ultimoAnexo = (window.PrintStation && typeof window.PrintStation.obtenerUltimoAnexo === 'function')
            ? window.PrintStation.obtenerUltimoAnexo(pedidoId)
            : null;

        let imprimirSoloAnexo = false;

        if (ultimoAnexo && window.Swal) {
            const cantNuevos = (ultimoAnexo.items || []).reduce((acc, i) => acc + (parseInt(i.cantidad || 1)), 0);
            const r = await Swal.fire({
                title: `Reimprimir Comanda #${pedidoId}`,
                html: `Esta cuenta tiene un <b>anexo reciente</b> (${cantNuevos} producto(s) nuevos).<br>¿Qué deseas reimprimir en cocina?`,
                icon: 'question',
                showDenyButton: true,
                showCancelButton: true,
                confirmButtonColor: '#f97316',
                denyButtonColor: '#0284c7',
                cancelButtonColor: '#64748b',
                confirmButtonText: '<i class="fa-solid fa-bolt me-1"></i> Solo Último Anexo',
                denyButtonText: '<i class="fa-solid fa-fire-burner me-1"></i> Comanda Completa',
                cancelButtonText: 'Cancelar'
            });

            if (r.isDismissed) return;
            imprimirSoloAnexo = r.isConfirmed;
        }

        if (window.PrintStation && typeof window.PrintStation.enviarComandaPorPedidoId === 'function') {
            await window.PrintStation.enviarComandaPorPedidoId(pedidoId, imprimirSoloAnexo);
            return;
        }

        const url = `/print/imprimir_comanda.html?id=${pedidoId}&auto=true${imprimirSoloAnexo ? '&anexo=true' : ''}`;
        window.open(url, `comanda_${pedidoId}_${Date.now()}`, 'width=400,height=680,top=80,left=80,scrollbars=yes');
    },

    async confirmarYCancelarPedido(pedido, onSuccess = null) {
        if (!pedido || !pedido.id) return false;

        const pedidoId = pedido.id;
        let destino = `Pedido #${pedidoId}`;
        if (pedido.tipo_pedido === 'mesa') {
            const rawNum = String(pedido.mesas?.numero || pedido.mesa_numero || '').trim();
            destino = rawNum
                ? (rawNum.toLowerCase().startsWith('mesa') ? rawNum : `Mesa ${rawNum}`)
                : 'Mesa';
        } else if (pedido.tipo_pedido === 'llevar') {
            destino = 'Para Llevar';
        } else if (pedido.tipo_pedido === 'domicilio') {
            destino = 'Domicilio';
        }

        const totalTxt = `${window.MONEDA || '$'} ${window.numberFormat ? window.numberFormat(pedido.total || 0) : (pedido.total || 0)}`;

        let confirmado = false;
        let motivo = '';

        if (window.Swal) {
            const resSwal = await Swal.fire({
                title: `¿Eliminar cuenta #${pedidoId}?`,
                html: `
                    <div class="text-start small">
                        <p class="mb-2">Vas a eliminar el pedido activo de <b>${window.escapeHtml(destino)}</b> por <b>${totalTxt}</b>.</p>
                        <div class="alert alert-danger py-2 px-3 mb-2 border border-danger-subtle">
                            <i class="fa-solid fa-triangle-exclamation me-1"></i>
                            <strong>Esta cuenta se borrará</strong> (por ejemplo, si el cliente se fue o a la final no quiso llevar el producto) y <strong>NO aparecerá en el cuadre de caja</strong> ni en el reporte de ventas.
                        </div>
                        <p class="text-muted mb-0" style="font-size: 0.8rem;">
                            • Si tenía mesa asignada, quedará disponible.<br>
                            • Si tenía productos con inventario, el stock se devolverá automáticamente.
                        </p>
                    </div>
                `,
                input: 'text',
                inputLabel: 'Motivo (opcional)',
                inputPlaceholder: 'Ej: El cliente se fue / No quiso el producto',
                icon: 'warning',
                showCancelButton: true,
                confirmButtonColor: '#ef4444',
                cancelButtonColor: '#64748b',
                confirmButtonText: '<i class="fa-solid fa-trash-can me-1"></i> Sí, borrar cuenta',
                cancelButtonText: 'Cancelar'
            });
            confirmado = resSwal.isConfirmed;
            motivo = resSwal.value || '';
        } else {
            confirmado = confirm(`¿Eliminar el Pedido #${pedidoId} (${destino})? Esta cuenta se borrará y NO aparecerá en el cuadre de caja.`);
        }

        if (!confirmado) return false;

        const usuario = window.Auth ? window.Auth.obtenerUsuarioActual() : null;
        const res = await window.DB.cancelarPedidoActivo(pedidoId, usuario ? usuario.id : null, motivo);

        if (res.success) {
            if (window.PrintStation && typeof window.PrintStation.limpiarUltimoAnexo === 'function') {
                window.PrintStation.limpiarUltimoAnexo(pedidoId);
            }
            if (window.posToast) {
                window.posToast(`Cuenta #${pedidoId} eliminada (no saldrá en cuadre de caja).`, 'success');
            }
            if (typeof onSuccess === 'function') {
                await onSuccess();
            }
            return true;
        } else {
            if (window.posAlert) {
                window.posAlert(res.error || 'No se pudo eliminar la cuenta');
            }
            return false;
        }
    }
};

window.UI = UI;

window.manejarErrorImagenProducto = function(img) {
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
};

document.addEventListener('DOMContentLoaded', () => {
    UI.initTheme();
});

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
                    { id: 'dashboard', href: 'index.html', label: 'Inicio / Panel', icon: 'fa-gauge-high', roles: ['admin'] }
                ]
            },
            {
                nombre: 'OPERACIONES',
                items: [
                    { id: 'mesas', href: 'mesas.html', label: 'Mesas', icon: 'fa-chair', roles: ['admin', 'mesero', 'cajero'] },
                    { id: 'pedidos', href: 'pedidos.html', label: 'Pedidos', icon: 'fa-receipt', roles: ['admin', 'mesero', 'cajero'] },
                    { id: 'cocina', href: 'cocina.html', label: 'Cocina', icon: 'fa-fire-burner', roles: ['admin', 'cocina'] },
                    { id: 'caja', href: 'caja.html', label: 'Caja', icon: 'fa-cash-register', roles: ['admin', 'cajero', 'mesero'] },
                    { id: 'ventas', href: 'ventas.html', label: 'Ventas', icon: 'fa-chart-line', roles: ['admin', 'cajero'] },
                    { id: 'inventario', href: 'inventario.html', label: 'Inventario', icon: 'fa-boxes-stacked', roles: ['admin', 'cajero'] }
                ]
            },
            {
                nombre: 'ADMINISTRACIÓN',
                items: [
                    { id: 'configuraciones', href: 'configuraciones.html', label: 'Configuración', icon: 'fa-gear', roles: ['admin'] }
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
            const logoUrl = localStorage.getItem('pos_logo') || 'uploads/logo/logo_1789370051.png';
            const nombreEmpresa = localStorage.getItem('pos_empresa_nombre') || 'Pizzería La Jugada';

            sidebarContainer.innerHTML = `
                <aside class="sidebar" id="sidebarNav">
                    <div class="sidebar-brand-container">
                        <a href="index.html" class="sidebar-brand-link text-decoration-none" title="${escapeHtml(nombreEmpresa)}">
                            <img src="${escapeHtml(logoUrl)}" alt="Logo" class="sidebar-logo-img" onerror="this.src='uploads/logo/logo_1789370051.png'">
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

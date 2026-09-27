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

        const savedColor = localStorage.getItem('pos_primary_color') || '#f97316';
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
            icon.className = theme === 'dark' ? 'fa-solid fa-sun text-warning fs-6' : 'fa-solid fa-moon text-secondary fs-6';
        }
    },

    // -----------------------------------------------------------------
    // RENDERIZADO DEL SIDEBAR SEGÚN ROL
    // -----------------------------------------------------------------
    renderSidebar(seccionActiva = '') {
        const u = window.Auth ? window.Auth.obtenerUsuarioActual() : null;
        const rol = u ? u.rol : 'admin';
        const nombre = u ? u.nombre : 'Usuario';

        // Definición de ítems con sus roles permitidos
        const items = [
            { id: 'dashboard', href: 'index.html', label: 'Panel Principal', icon: 'fa-chart-pie', roles: ['admin'] },
            { id: 'mesas', href: 'mesas.html', label: 'Plano de Mesas', icon: 'fa-chair', roles: ['admin', 'mesero', 'cajero'] },
            { id: 'pedidos', href: 'pedidos.html', label: 'Comandas / POS', icon: 'fa-receipt', roles: ['admin', 'mesero', 'cajero'] },
            { id: 'cocina', href: 'cocina.html', label: 'Monitor Cocina', icon: 'fa-fire-burner', roles: ['admin', 'cocina'] },
            { id: 'caja', href: 'caja.html', label: 'Caja y Cobro', icon: 'fa-cash-register', roles: ['admin', 'cajero'] },
            { id: 'inventario', href: 'inventario.html', label: 'Inventario y Compras', icon: 'fa-boxes-stacked', roles: ['admin'] },
            { id: 'ventas', href: 'ventas.html', label: 'Reporte de Ventas', icon: 'fa-chart-line', roles: ['admin', 'cajero'] },
            { id: 'turnos', href: 'turnos.html', label: 'Turnos de Caja', icon: 'fa-clock-rotate-left', roles: ['admin', 'cajero'] },
            { id: 'configuraciones', href: 'configuraciones.html', label: 'Ajustes del Sistema', icon: 'fa-gear', roles: ['admin'] }
        ];

        let menuHtml = '';
        items.forEach(it => {
            if (it.roles.includes(rol)) {
                const isActive = (seccionActiva === it.id) ? 'active' : '';
                menuHtml += `
                    <li>
                        <a href="${it.href}" class="nav-link ${isActive}" title="${it.label}">
                            <i class="fa-solid ${it.icon}"></i>
                            <span>${it.label}</span>
                        </a>
                    </li>
                `;
            }
        });

        const sidebarContainer = document.getElementById('sidebarContainer');
        if (sidebarContainer) {
            sidebarContainer.innerHTML = `
                <div class="sidebar" id="sidebarNav">
                    <div class="sidebar-brand-container">
                        <a href="index.html" class="sidebar-brand">
                            <i class="fa-solid fa-utensils fs-4 text-warning"></i>
                            <span class="fw-bold">PosRestaurante</span>
                        </a>
                        <button type="button" class="pin-sidebar-btn d-none d-lg-block" id="pinSidebarBtn" title="Fijar barra lateral">
                            <i class="fa-solid fa-thumbtack"></i>
                        </button>
                    </div>
                    <ul class="sidebar-menu">
                        ${menuHtml}
                    </ul>
                    <div class="p-3 border-top border-secondary border-opacity-25 mt-auto">
                        <div class="d-flex align-items-center gap-2 text-white">
                            <i class="fa-solid fa-circle-user fs-4 text-warning"></i>
                            <div class="footer-text text-truncate" style="font-size: 0.85rem;">
                                <div class="fw-bold text-truncate">${escapeHtml(nombre)}</div>
                                <span class="badge bg-warning-subtle text-warning-emphasis text-uppercase" style="font-size: 0.65rem;">${escapeHtml(rol)}</span>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="sidebar-backdrop" id="sidebarBackdrop"></div>
            `;

            // Event listener fijar sidebar
            const pinBtn = document.getElementById('pinSidebarBtn');
            if (pinBtn) {
                pinBtn.addEventListener('click', () => {
                    const isPinned = document.documentElement.classList.toggle('sidebar-pinned');
                    localStorage.setItem('sidebarPinned', isPinned ? 'true' : 'false');
                });
            }

            // Event listener backdrop móvil
            const backdrop = document.getElementById('sidebarBackdrop');
            if (backdrop) {
                backdrop.addEventListener('click', () => {
                    document.getElementById('sidebarNav')?.classList.remove('mobile-open');
                    backdrop.classList.remove('active');
                });
            }
        }

        // Renderizado del Topbar
        const topbarContainer = document.getElementById('topbarContainer');
        if (topbarContainer) {
            topbarContainer.innerHTML = `
                <header class="top-navbar">
                    <div class="d-flex align-items-center gap-3">
                        <button type="button" class="btn btn-outline-secondary d-lg-none" id="mobileMenuBtn">
                            <i class="fa-solid fa-bars"></i>
                        </button>
                        <h5 class="mb-0 fw-bold d-none d-sm-block text-truncate" id="paginaTituloDisplay"></h5>
                    </div>
                    <div class="d-flex align-items-center gap-2">
                        <button type="button" class="btn btn-light border rounded-circle p-2" id="themeToggleBtn" title="Cambiar tema">
                            <i class="fa-solid fa-moon text-secondary fs-6" id="themeIcon"></i>
                        </button>
                        <div class="dropdown">
                            <button class="btn btn-light border dropdown-toggle d-flex align-items-center gap-2" type="button" data-bs-toggle="dropdown">
                                <i class="fa-solid fa-user-circle fs-5 text-secondary"></i>
                                <span class="d-none d-md-inline small fw-semibold">${escapeHtml(nombre)}</span>
                            </button>
                            <ul class="dropdown-menu dropdown-menu-end shadow-sm border-0">
                                <li><h6 class="dropdown-header">${escapeHtml(nombre)} (${escapeHtml(rol.toUpperCase())})</h6></li>
                                <li><a class="dropdown-item" href="configuraciones.html"><i class="fa-solid fa-gear me-2"></i>Ajustes</a></li>
                                <li><hr class="dropdown-divider"></li>
                                <li><button class="dropdown-item text-danger" type="button" onclick="Auth.cerrarSesion()"><i class="fa-solid fa-right-from-bracket me-2"></i>Cerrar Sesión</button></li>
                            </ul>
                        </div>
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
        }
    }
};

window.UI = UI;
document.addEventListener('DOMContentLoaded', () => {
    UI.initTheme();
});

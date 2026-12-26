/**
 * AUTENTICACIÓN Y CONTROL DE ROLES
 * Gestiona sesiones y permisos de usuario (admin, mesero, cajero, cocina)
 */

const Auth = {
    // Clave de almacenamiento
    STORAGE_KEY: 'pos_session_user',

    obtenerUsuarioActual() {
        try {
            const data = localStorage.getItem(this.STORAGE_KEY);
            return data ? JSON.parse(data) : null;
        } catch (e) {
            return null;
        }
    },

    obtenerRolActual() {
        const u = this.obtenerUsuarioActual();
        return u ? u.rol : '';
    },

    estaAutenticado() {
        return !!this.obtenerUsuarioActual();
    },

    tieneRol(roles) {
        if (!this.estaAutenticado()) return false;
        const rol = this.obtenerRolActual();
        if (Array.isArray(roles)) {
            return roles.includes(rol);
        }
        return rol === roles;
    },

    esAdmin() { return this.tieneRol('admin'); },
    esMesero() { return this.tieneRol('mesero'); },
    esCajero() { return this.tieneRol('cajero'); },
    esCocina() { return this.tieneRol('cocina'); },

    async iniciarSesion(usuario, password) {
        const sb = window.getSupabase();
        
        // Si Supabase está conectado, consultar tabla usuarios
        if (sb) {
            try {
                const { data, error } = await sb
                    .from('usuarios')
                    .select('id, nombre, usuario, password, rol, estado')
                    .eq('usuario', usuario.trim())
                    .eq('estado', true)
                    .single();

                if (error || !data) {
                    return { success: false, error: 'Usuario no encontrado o inactivo' };
                }

                // Verificación de contraseña (texto directo o hash)
                if (data.password !== password.trim()) {
                    return { success: false, error: 'Contraseña incorrecta' };
                }

                const sesion = {
                    id: data.id,
                    nombre: data.nombre,
                    usuario: data.usuario,
                    rol: data.rol
                };

                localStorage.setItem(this.STORAGE_KEY, JSON.stringify(sesion));
                return { success: true, usuario: sesion };
            } catch (err) {
                return { success: false, error: 'Error al conectar con la base de datos: ' + err.message };
            }
        }

        // Modo offline / inicial si Supabase no está configurado aún
        const usuariosMock = [
            { id: 1, nombre: 'Administrador General', usuario: 'admin', password: 'admin123', rol: 'admin' },
            { id: 2, nombre: 'Mesero Salón 1', usuario: 'mesero1', password: '1234', rol: 'mesero' },
            { id: 3, nombre: 'Mesero Salón 2', usuario: 'mesero2', password: '1234', rol: 'mesero' },
            { id: 4, nombre: 'Cajero Principal', usuario: 'cajero1', password: '1234', rol: 'cajero' },
            { id: 5, nombre: 'Chef Principal', usuario: 'cocina1', password: '1234', rol: 'cocina' }
        ];

        const encontrado = usuariosMock.find(u => u.usuario === usuario.trim() && u.password === password.trim());
        if (encontrado) {
            const sesion = {
                id: encontrado.id,
                nombre: encontrado.nombre,
                usuario: encontrado.usuario,
                rol: encontrado.rol
            };
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(sesion));
            return { success: true, usuario: sesion };
        }

        return { success: false, error: 'Credenciales inválidas. Verifica tu usuario y contraseña.' };
    },

    cerrarSesion() {
        localStorage.removeItem(this.STORAGE_KEY);
        window.location.href = '/pages/login.html';
    },

    obtenerRutaInicioPorRol(rol) {
        switch (rol) {
            case 'mesero': return '/pages/pedidos.html';
            case 'cajero': return '/pages/caja.html';
            case 'cocina': return '/pages/cocina.html';
            case 'admin':
            default: return '/index.html';
        }
    },

    protegerVista(rolesPermitidos = []) {
        if (!this.estaAutenticado()) {
            window.location.href = '/pages/login.html';
            return false;
        }

        if (rolesPermitidos.length > 0 && !this.tieneRol(rolesPermitidos)) {
            const ruta = this.obtenerRutaInicioPorRol(this.obtenerRolActual());
            window.location.href = ruta;
            return false;
        }

        return true;
    }
};

window.Auth = Auth;

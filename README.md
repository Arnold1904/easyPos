# POS Restaurante - Versión HTML, CSS y JS con Supabase y Vercel

Esta carpeta contiene la versión moderna y 100% desacoplada del sistema POS para restaurantes, construida exclusivamente con **HTML5, CSS3 y Vanilla JavaScript**, conectada directamente a **Supabase (PostgreSQL)** y lista para ser alojada y desplegada en **Vercel**.

---

## 🚀 Pasos para Configurar y Desplegar

### Paso 1: Configurar la Base de Datos en Supabase
1. Ingresa a [supabase.com](https://supabase.com) y crea un nuevo proyecto.
2. En el panel izquierdo de Supabase, dirígete a **SQL Editor**.
3. Ejecuta los scripts de soporte ubicados en la carpeta **`sql/`** (`sql/setup_storage.sql`, `sql/setup_cola_impresion.sql` y `sql/setup_caja_y_cancelacion.sql`).

### Paso 2: Vincular las Credenciales
1. En tu proyecto de Supabase, dirígete a **Project Settings -> API**.
2. Copia la **Project URL** y la clave pública **Project API Keys (anon / public)**.
3. Para uso local, crea un archivo **`.env`** en la raíz con:
   ```env
   SUPABASE_URL=https://TU_PROYECTO.supabase.co
   SUPABASE_ANON_KEY=TU_CLAVE_ANONIMA
   ```
   y ejecuta:
   ```bash
   node build-config.js
   ```
   Esto genera automáticamente `js/config.js` (ignorado en Git).

### Paso 3: Probar Localmente
Inicia un servidor web estático local desde la raíz del repositorio:
```bash
# Generar js/config.js desde .env
node build-config.js

# Con Python
python3 -m http.server 8000

# O con npx serve
npx serve .
```
Accede a `http://localhost:8000` en tu navegador.

### Paso 4: Desplegar en Vercel
1. En tu proyecto de [vercel.com](https://vercel.com), configura en **Settings -> Environment Variables**:
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
2. Despliega normalmente (`vercel` o conectando GitHub): `vercel.json` ejecuta automáticamente `node build-config.js` durante el build para generar `js/config.js`.

---

## 👥 Usuarios y Roles de Prueba Iniciales
| Rol | Usuario | Contraseña | Permisos |
|---|---|---|---|
| **Administrador** | `admin` | `admin123` | Acceso total a todos los módulos |
| **Mesero 1** | `mesero1` | `1234` | Plano de Mesas y Comandas |
| **Mesero 2** | `mesero2` | `1234` | Plano de Mesas y Comandas |
| **Cajero** | `cajero1` | `1234` | Caja, Cobros, Ventas, Mesas y Comandas |
| **Cocina** | `cocina1` | `1234` | Monitor KDS en tiempo real y tickets |

---

## 🌟 Características Incluidas
- **Sin Dependencias de Compilación**: 100% código nativo (HTML5, Bootstrap 5.3, FontAwesome 6, SweetAlert2 y `@supabase/supabase-js`).
- **Suscripciones en Tiempo Real**: El monitor de Cocina KDS y el Plano de Mesas se actualizan al instante usando `supabase.channel`.
- **Regla Estricta de Sabores**: Modal dinámico para 1 sabor, 2 sabores (mitad y mitad) o multisabor con bloqueo visual de tarjetas.
- **Tipos de Pedido**: Comandas en salón (asociadas a mesa), para llevar y a domicilio.
- **Inventario, Compras y Kardex**: Facturas de compra con múltiples ítems, control de existencias, productos inventariables vs no inventariables y trazabilidad de movimientos.
- **Caja y Turnos**: Arqueo inicial, registro de gastos menores, cobro multipago (efectivo con cambio, tarjeta, transferencia) y comprobantes de cuadre.
# easyPos

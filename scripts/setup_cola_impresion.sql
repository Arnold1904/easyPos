begin;
-- ==============================================================================
-- CONFIGURACIÓN DE COLA DE IMPRESIÓN REMOTA EN TIEMPO REAL
-- Ejecuta este script una sola vez en el SQL Editor de tu panel de Supabase
-- ==============================================================================

-- 1. Crear tabla cola_impresion
CREATE TABLE IF NOT EXISTS public.cola_impresion (
    id BIGSERIAL PRIMARY KEY,
    pedido_id BIGINT REFERENCES public.pedidos(id) ON DELETE CASCADE,
    tipo_documento TEXT NOT NULL CHECK (tipo_documento IN ('comanda', 'precuenta')),
    es_anexo BOOLEAN NOT NULL DEFAULT false,
    payload JSONB NOT NULL,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'imprimiendo', 'impreso', 'error', 'cancelado')),
    solicitado_por TEXT,
    dispositivo_origen TEXT DEFAULT 'desconocido',
    estacion_id TEXT,
    error_detalle TEXT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    impreso_en TIMESTAMPTZ
);

-- 2. Índices para acelerar consulta de trabajos pendientes e historial
CREATE INDEX IF NOT EXISTS idx_cola_impresion_estado_creado
    ON public.cola_impresion (estado, creado_en ASC);

CREATE INDEX IF NOT EXISTS idx_cola_impresion_pedido_id
    ON public.cola_impresion (pedido_id);

-- 3. Habilitar Row Level Security (RLS) y políticas consistentes con pos-app (modo sin Auth/roles)
ALTER TABLE public.cola_impresion ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Acceso lectura cola_impresion" ON public.cola_impresion;
DROP POLICY IF EXISTS "Acceso insercion cola_impresion" ON public.cola_impresion;
DROP POLICY IF EXISTS "Acceso actualizacion cola_impresion" ON public.cola_impresion;
DROP POLICY IF EXISTS "Acceso eliminacion cola_impresion" ON public.cola_impresion;

CREATE POLICY "Acceso lectura cola_impresion"
    ON public.cola_impresion FOR SELECT
    TO anon, authenticated
    USING (true);

CREATE POLICY "Acceso insercion cola_impresion"
    ON public.cola_impresion FOR INSERT
    TO anon, authenticated
    WITH CHECK (true);

CREATE POLICY "Acceso actualizacion cola_impresion"
    ON public.cola_impresion FOR UPDATE
    TO anon, authenticated
    USING (true)
    WITH CHECK (true);

CREATE POLICY "Acceso eliminacion cola_impresion"
    ON public.cola_impresion FOR DELETE
    TO anon, authenticated
    USING (true);

-- 4. Permisos explícitos para anon y authenticated (compatible antes de migrar roles)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cola_impresion TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.cola_impresion_id_seq TO anon, authenticated;

-- 5. Habilitar Realtime para la tabla cola_impresion (idempotente)
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'cola_impresion'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.cola_impresion;
    END IF;
END
$$;

commit;

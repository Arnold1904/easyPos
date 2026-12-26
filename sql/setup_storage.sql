-- ==============================================================================
-- CONFIGURACIÓN DE SUPABASE STORAGE PARA PRODUCTOS
-- Ejecuta este script en el SQL Editor de tu panel de Supabase
-- ==============================================================================

-- 1. Crear el bucket 'productos' si no existe y configurarlo como público
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'productos', 
    'productos', 
    true, 
    5242880, -- Límite de 5 MB por archivo
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml']
)
ON CONFLICT (id) DO UPDATE 
SET public = true, 
    file_size_limit = 5242880,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml'];

-- 2. Eliminar políticas previas si existían para evitar conflictos
DROP POLICY IF EXISTS "Lectura pública de imágenes de productos" ON storage.objects;
DROP POLICY IF EXISTS "Subida pública de imágenes de productos" ON storage.objects;
DROP POLICY IF EXISTS "Actualización pública de imágenes de productos" ON storage.objects;
DROP POLICY IF EXISTS "Eliminación pública de imágenes de productos" ON storage.objects;

-- 3. Crear políticas RLS para acceso al bucket 'productos'
-- Permitir que cualquier persona pueda ver las fotos del catálogo
CREATE POLICY "Lectura pública de imágenes de productos"
ON storage.objects FOR SELECT
USING (bucket_id = 'productos');

-- Permitir que usuarios puedan subir nuevas fotos
CREATE POLICY "Subida pública de imágenes de productos"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'productos');

-- Permitir actualizar / sobrescribir fotos existentes
CREATE POLICY "Actualización pública de imágenes de productos"
ON storage.objects FOR UPDATE
USING (bucket_id = 'productos');

-- Permitir eliminar fotos de productos
CREATE POLICY "Eliminación pública de imágenes de productos"
ON storage.objects FOR DELETE
USING (bucket_id = 'productos');

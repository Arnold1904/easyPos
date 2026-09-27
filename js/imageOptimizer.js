/**
 * IMAGE OPTIMIZER UTILITY (imageOptimizer.js)
 * Compresión y redimensionamiento automático en el cliente antes de subir a Supabase Storage
 */

const ImageOptimizer = {
    /**
     * Optimiza una imagen a máximo maxDimension (por defecto 800px) y la exporta a WebP/JPEG
     * @param {File|Blob} file 
     * @param {number} maxDimension 
     * @param {number} quality (0 a 1)
     * @returns {Promise<{blob: Blob, originalSizeText: string, optimizedSizeText: string, width: number, height: number, dataUrl: string}>}
     */
    async optimizar(file, maxDimension = 800, quality = 0.82) {
        if (!file || !file.type.startsWith('image/')) {
            throw new Error('El archivo seleccionado no es una imagen válida.');
        }

        // Si es SVG, no redimensionar
        if (file.type === 'image/svg+xml') {
            return {
                blob: file,
                originalSizeText: this.formatearTamano(file.size),
                optimizedSizeText: this.formatearTamano(file.size),
                width: 0,
                height: 0,
                dataUrl: URL.createObjectURL(file)
            };
        }

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const img = new Image();
                img.onload = () => {
                    let { width, height } = img;

                    // Calcular escala proporcional manteniendo aspect-ratio
                    if (width > maxDimension || height > maxDimension) {
                        if (width > height) {
                            height = Math.round((height * maxDimension) / width);
                            width = maxDimension;
                        } else {
                            width = Math.round((width * maxDimension) / height);
                            height = maxDimension;
                        }
                    }

                    const canvas = document.createElement('canvas');
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext('2d');

                    // Calidad de renderizado alta
                    ctx.imageSmoothingEnabled = true;
                    ctx.imageSmoothingQuality = 'high';
                    ctx.drawImage(img, 0, 0, width, height);

                    // Probar soporte de WebP
                    const mimeType = 'image/webp';
                    canvas.toBlob((blob) => {
                        // Si el navegador no soporta webp, exportar a jpeg
                        if (!blob) {
                            canvas.toBlob((fallbackBlob) => {
                                if (!fallbackBlob) return reject(new Error('No se pudo procesar la imagen.'));
                                resolve({
                                    blob: fallbackBlob,
                                    originalSizeText: ImageOptimizer.formatearTamano(file.size),
                                    optimizedSizeText: ImageOptimizer.formatearTamano(fallbackBlob.size),
                                    width,
                                    height,
                                    dataUrl: canvas.toDataURL('image/jpeg', quality)
                                });
                            }, 'image/jpeg', quality);
                            return;
                        }

                        resolve({
                            blob: blob,
                            originalSizeText: ImageOptimizer.formatearTamano(file.size),
                            optimizedSizeText: ImageOptimizer.formatearTamano(blob.size),
                            width,
                            height,
                            dataUrl: canvas.toDataURL('image/webp', quality)
                        });
                    }, mimeType, quality);
                };

                img.onerror = () => reject(new Error('No se pudo leer la imagen'));
                img.src = e.target.result;
            };

            reader.onerror = () => reject(new Error('Error al leer el archivo en memoria'));
            reader.readAsDataURL(file);
        });
    },

    formatearTamano(bytes) {
        if (!bytes || bytes === 0) return '0 KB';
        const k = 1024;
        if (bytes < k) return bytes + ' B';
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        const sizes = ['B', 'KB', 'MB', 'GB'];
        return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
    }
};

window.ImageOptimizer = ImageOptimizer;

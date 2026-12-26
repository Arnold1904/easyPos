/**
 * Genera js/config.js a partir de variables de entorno (Vercel o archivo .env local).
 * Sin dependencias externas: usa solo módulos nativos de Node.js.
 */

const fs = require('fs');
const path = require('path');

const ROOT_DIR = __dirname;
const ENV_PATH = path.join(ROOT_DIR, '.env');
const OUTPUT_PATH = path.join(ROOT_DIR, 'js', 'config.js');

function cargarEnvLocal(filePath) {
    if (!fs.existsSync(filePath)) return;

    const contenido = fs.readFileSync(filePath, 'utf8');
    for (const lineaRaw of contenido.split(/\r?\n/)) {
        const linea = lineaRaw.trim();
        if (!linea || linea.startsWith('#')) continue;

        const idx = linea.indexOf('=');
        if (idx === -1) continue;

        const clave = linea.slice(0, idx).trim();
        let valor = linea.slice(idx + 1).trim();

        if (
            (valor.startsWith('"') && valor.endsWith('"')) ||
            (valor.startsWith("'") && valor.endsWith("'"))
        ) {
            valor = valor.slice(1, -1);
        }

        if (clave && process.env[clave] === undefined) {
            process.env[clave] = valor;
        }
    }
}

cargarEnvLocal(ENV_PATH);

const supabaseUrl = (process.env.SUPABASE_URL || '').trim();
const supabaseAnonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

if (!supabaseUrl || !supabaseAnonKey) {
    console.error(
        '[build-config] Faltan variables de entorno requeridas: SUPABASE_URL y/o SUPABASE_ANON_KEY.\n' +
        'Configúralas en el archivo .env (local) o en Vercel -> Project Settings -> Environment Variables.'
    );
    process.exit(1);
}

const contenidoJs = `/**
 * CONFIGURACIÓN DE CONEXIÓN A SUPABASE
 * Generado automáticamente por build-config.js desde variables de entorno.
 */
window.CONFIG = {
    SUPABASE_URL: ${JSON.stringify(supabaseUrl)},
    SUPABASE_ANON_KEY: ${JSON.stringify(supabaseAnonKey)}
};
`;

fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, contenidoJs, 'utf8');
console.log('[build-config] js/config.js generado correctamente.');

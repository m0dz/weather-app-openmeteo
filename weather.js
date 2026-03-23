#!/usr/bin/env node
/**
 * ============================================================================
 * Weather App - Aplicación Meteorológica con Open-Meteo API
 * ============================================================================
 * Descripción: Obtiene datos meteorológicos actuales para una o varias ciudades
 * Autor: Generado con asistencia de IA - Revisado y validado por desarrollador
 * Licencia: MIT (ver archivo LICENSE)
 * Versión: 2.0.0
 * ============================================================================
 */

const https = require('https');
const fs = require('fs');
const path = require('path');

// ============================================================================
// CONFIGURACIÓN Y CONSTANTES
// ============================================================================

const CONFIG = {
    API_TIMEOUT: 8000,                    // Timeout para peticiones HTTP (ms)
    CACHE_TTL: 10 * 60 * 1000,           // Tiempo de vida del caché (10 minutos)
    CACHE_FILE: path.join(__dirname, '.weather_cache.json'),
    MAX_CITIES: 5,                        // Máximo de ciudades por consulta
    RETRY_ATTEMPTS: 2,                    // Reintentos ante fallos de red
    RETRY_DELAY: 1000                     // Delay entre reintentos (ms)
};

// ============================================================================
// SISTEMA DE CACHÉ (Funcionalidad Avanzada #1)
// ============================================================================

/**
 * Carga el caché desde archivo JSON
 * @returns {Object} Datos del caché o objeto vacío si no existe
 */
function loadCache() {
    try {
        if (fs.existsSync(CONFIG.CACHE_FILE)) {
            const data = fs.readFileSync(CONFIG.CACHE_FILE, 'utf8');
            const parsed = JSON.parse(data);

            // Limpiar entradas expiradas
            const now = Date.now();
            const validCache = {};
            for (const [key, value] of Object.entries(parsed)) {
                if (now - value.timestamp < CONFIG.CACHE_TTL) {
                    validCache[key] = value;
                }
            }

            return validCache;
        }
    } catch (err) {
        console.warn('⚠️  Advertencia: No se pudo cargar el caché:', err.message);
    }
    return {};
}

/**
 * Guarda el caché en archivo JSON
 * @param {Object} cache - Datos del caché a guardar
 */
function saveCache(cache) {
    try {
        fs.writeFileSync(CONFIG.CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');
    } catch (err) {
        console.warn('⚠️  Advertencia: No se pudo guardar el caché:', err.message);
    }
}

/**
 * Obtiene datos del caché si están disponibles y no expirados
 * @param {string} key - Clave del caché
 * @returns {Object|null} Datos del caché o null si no existe/expiró
 */
function getFromCache(key) {
    const cache = loadCache();
    const entry = cache[key];

    if (entry && (Date.now() - entry.timestamp < CONFIG.CACHE_TTL)) {
        console.log('💾 Datos obtenidos del caché');
        return entry.data;
    }
    return null;
}

/**
 * Guarda datos en el caché
 * @param {string} key - Clave del caché
 * @param {Object} data - Datos a almacenar
 */
function setInCache(key, data) {
    const cache = loadCache();
    cache[key] = {
        data: data,
        timestamp: Date.now()
    };
    saveCache(cache);
}

/**
 * Limpia todo el caché
 */
function clearCache() {
    try {
        if (fs.existsSync(CONFIG.CACHE_FILE)) {
            fs.unlinkSync(CONFIG.CACHE_FILE);
            console.log('✅ Caché limpiado exitosamente');
        }
    } catch (err) {
        console.error('❌ Error al limpiar caché:', err.message);
    }
}

// ============================================================================
// FUNCIONES HTTP CON REINTENTOS (Funcionalidad Avanzada #2)
// ============================================================================

/**
 * Realiza petición HTTPS con reintentos automáticos
 * @param {string} url - URL a consultar
 * @param {number} attempt - Número de intento actual
 * @returns {Promise<Object>} Datos parseados de la respuesta JSON
 */
function fetchJson(url, attempt = 1) {
    return new Promise((resolve, reject) => {
        https.get(url, { timeout: CONFIG.API_TIMEOUT }, (res) => {
            let data = '';

            // Validar código de estado HTTP - Seguridad: verificar status code
            if (res.statusCode !== 200) {
                reject(new Error(`Error HTTP ${res.statusCode}: ${res.statusMessage}`));
                return;
            }

            // Limitar tamaño de respuesta - Seguridad: prevenir DoS por memoria
            const MAX_RESPONSE_SIZE = 1024 * 1024; // 1MB máximo
            res.on('data', (chunk) => {
                data += chunk;
                if (data.length > MAX_RESPONSE_SIZE) {
                    res.destroy();
                    reject(new Error('Respuesta demasiado grande'));
                }
            });

            res.on('end', () => {
                try {
                    // Seguridad: validar que sea JSON válido antes de procesar
                    const parsed = JSON.parse(data);
                    resolve(parsed);
                } catch (err) {
                    reject(new Error('Respuesta JSON inválida del servidor'));
                }
            });
        })
            .on('error', (err) => {
                // Lógica de reintentos - Resiliencia ante fallos temporales
                if (attempt <= CONFIG.RETRY_ATTEMPTS) {
                    console.log(`🔄 Reintentando (${attempt}/${CONFIG.RETRY_ATTEMPTS})...`);
                    setTimeout(() => {
                        fetchJson(url, attempt + 1)
                            .then(resolve)
                            .catch(reject);
                    }, CONFIG.RETRY_DELAY * attempt);
                } else {
                    reject(new Error(`Error de conexión: ${err.message}`));
                }
            })
            .on('timeout', () => {
                reject(new Error('Tiempo de espera agotado en la petición'));
            });
    });
}

// ============================================================================
// FUNCIONES DE API
// ============================================================================

/**
 * Obtiene coordenadas geográficas de una ciudad
 * @param {string} city - Nombre de la ciudad
 * @returns {Promise<Object>} Coordenadas y información de la ciudad
 */
async function getCoordinates(city) {
    const cacheKey = `geo:${city.toLowerCase().trim()}`;

    // Intentar obtener del caché primero
    const cached = getFromCache(cacheKey);
    if (cached) {
        return cached;
    }

    // Sanitización de entrada - Seguridad: prevenir inyección en URL
    const encoded = encodeURIComponent(city.trim().substring(0, 100));
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encoded}&count=1&language=es&format=json`;

    const res = await fetchJson(url);

    if (!res || !res.results || res.results.length === 0) {
        throw new Error(`No se encontraron coordenadas para: "${city}"`);
    }

    const { latitude, longitude, name, country } = res.results[0];

    // Validación de coordenadas - Seguridad: verificar rangos válidos
    if (latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) {
        throw new Error('Coordenadas inválidas recibidas de la API');
    }

    const result = { latitude, longitude, name, country };
    setInCache(cacheKey, result);

    return result;
}

/**
 * Obtiene datos meteorológicos completos
 * @param {number} lat - Latitud
 * @param {number} lon - Longitud
 * @returns {Promise<Object>} Datos meteorológicos completos
 */
async function getWeatherData(lat, lon) {
    const cacheKey = `weather:${lat.toFixed(2)}:${lon.toFixed(2)}`;

    // Intentar obtener del caché primero
    const cached = getFromCache(cacheKey);
    if (cached) {
        return cached;
    }

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true&temperature_unit=celsius&windspeed_unit=kmh&timezone=auto`;

    const res = await fetchJson(url);

    if (!res || !res.current_weather) {
        throw new Error('No se pudo obtener el clima actual: datos incompletos');
    }

    const result = {
        temperature: res.current_weather.temperature,
        windspeed: res.current_weather.windspeed,
        winddirection: res.current_weather.winddirection,
        weathercode: res.current_weather.weathercode,
        time: res.current_weather.time
    };

    setInCache(cacheKey, result);

    return result;
}

/**
 * Obtiene información meteorológica completa para una ciudad
 * @param {string} city - Nombre de la ciudad
 * @returns {Promise<Object>} Información meteorológica completa
 */
async function getCityWeather(city) {
    const place = await getCoordinates(city);
    const weather = await getWeatherData(place.latitude, place.longitude);

    return {
        ciudad: place.name,
        pais: place.country,
        coordenadas: {
            lat: place.latitude,
            lon: place.longitude
        },
        clima: {
            temperatura: `${weather.temperature}°C`,
            viento: `${weather.windspeed} km/h`,
            direccion_viento: `${weather.winddirection}°`,
            codigo_clima: weather.weathercode,
            actualizado: weather.time
        },
        estado: 'éxito'
    };
}

/**
 * Obtiene clima para múltiples ciudades en paralelo
 * @param {Array<string>} cities - Lista de nombres de ciudades
 * @returns {Promise<Array<Object>>} Resultados para cada ciudad
 */
async function getMultipleCitiesWeather(cities) {
    const results = [];

    // Procesar ciudades en paralelo con Promise.all
    const promises = cities.map(async (city) => {
        try {
            const weather = await getCityWeather(city);
            return { ciudad: city, resultado: weather, error: null };
        } catch (err) {
            return { ciudad: city, resultado: null, error: err.message };
        }
    });

    const settled = await Promise.allSettled(promises);

    for (const result of settled) {
        if (result.status === 'fulfilled') {
            results.push(result.value);
        } else {
            results.push({ ciudad: 'Desconocida', resultado: null, error: result.reason.message });
        }
    }

    return results;
}

// ============================================================================
// INTERFAZ DE USUARIO MEJORADA (Funcionalidad Avanzada #3)
// ============================================================================

/**
 * Obtiene descripción del código climático WMO
 * @param {number} code - Código WMO
 * @returns {string} Descripción del clima
 */
function getWeatherDescription(code) {
    const descriptions = {
        0: '☀️  Cielo despejado',
        1: '🌤️  Mayormente despejado',
        2: '⛅  Parcialmente nublado',
        3: '☁️  Nublado',
        45: '🌫️  Niebla',
        48: '🌫️  Niebla con escarcha',
        51: '🌦️  Llovizna ligera',
        53: '🌦️  Llovizna moderada',
        55: '🌧️  Llovizna densa',
        61: '🌧️  Lluvia ligera',
        63: '🌧️  Lluvia moderada',
        65: '🌧️  Lluvia fuerte',
        71: '❄️  Nieve ligera',
        73: '❄️  Nieve moderada',
        75: '❄️  Nieve fuerte',
        95: '⛈️  Tormenta eléctrica',
        96: '⛈️  Tormenta con granizo',
        99: '⛈️  Tormenta fuerte con granizo'
    };
    return descriptions[code] || '🌡️  Condiciones desconocidas';
}

/**
 * Formatea salida para una sola ciudad
 * @param {Object} data - Datos meteorológicos
 */
function formatSingleOutput(data) {
    console.log('\n' + '═'.repeat(50));
    console.log(`📍 ${data.ciudad}, ${data.pais}`);
    console.log('═'.repeat(50));
    console.log(`🌡️  Temperatura: ${data.clima.temperatura}`);
    console.log(`💨 Viento: ${data.clima.viento} (${data.clima.direccion_viento})`);
    console.log(`🌤️  Condiciones: ${getWeatherDescription(data.clima.codigo_clima)}`);
    console.log(`🕐 Actualizado: ${data.clima.actualizado}`);
    console.log(`🗺️  Coordenadas: ${data.coordenadas.lat.toFixed(4)}, ${data.coordenadas.lon.toFixed(4)}`);
    console.log('═'.repeat(50) + '\n');
}

/**
 * Formatea salida para múltiples ciudades (tabla comparativa)
 * @param {Array<Object>} results - Resultados de múltiples ciudades
 */
function formatMultipleOutput(results) {
    console.log('\n' + '═'.repeat(70));
    console.log('🌍 INFORMACIÓN METEOROLÓGICA - MÚLTIPLES CIUDADES');
    console.log('═'.repeat(70));

    console.log(
        'CIUDAD'.padEnd(20),
        'TEMP'.padEnd(10),
        'VIENTO'.padEnd(12),
        'CONDICIONES'.padEnd(25),
        'ESTADO'
    );
    console.log('-'.repeat(70));

    for (const result of results) {
        if (result.error) {
            console.log(
                result.ciudad.padEnd(20),
                'N/A'.padEnd(10),
                'N/A'.padEnd(12),
                'Error'.padEnd(25),
                `❌ ${result.error.substring(0, 20)}`
            );
        } else {
            const data = result.resultado;
            console.log(
                `${data.ciudad}, ${data.pais}`.padEnd(20),
                data.clima.temperatura.padEnd(10),
                data.clima.viento.padEnd(12),
                getWeatherDescription(data.clima.codigo_clima).padEnd(25),
                '✅ Éxito'
            );
        }
    }

    console.log('═'.repeat(70) + '\n');
}

/**
 * Formatea salida en JSON (para integración con otros sistemas)
 * @param {Object|Array} data - Datos a formatear
 */
function formatJSONOutput(data) {
    console.log(JSON.stringify(data, null, 2));
}

// ============================================================================
// FUNCIÓN PRINCIPAL
// ============================================================================

/**
 * Función principal que orquesta todo el flujo
 */
async function main() {
    const args = process.argv.slice(2);

    // Manejo de comandos especiales
    if (args.includes('--help') || args.includes('-h')) {
        console.log(`
🌤️  Weather App - Aplicación Meteorológica

Uso: node weather.js [opciones] <ciudad1> [ciudad2] [ciudad3...]

Opciones:
  --help, -h          Mostrar esta ayuda
  --json              Salida en formato JSON
  --cache-clear       Limpiar el caché
  --max-cities=N      Máximo de ciudades a consultar (default: 5)

Ejemplos:
  node weather.js "Madrid"
  node weather.js "Madrid" "Barcelona" "Valencia"
  node weather.js --json "Buenos Aires"
  node weather.js --cache-clear
    `);
        process.exit(0);
    }

    if (args.includes('--cache-clear')) {
        clearCache();
        process.exit(0);
    }

    // Validación de entrada - Seguridad: verificar argumentos
    if (args.filter(a => !a.startsWith('--')).length === 0) {
        console.error('❌ Error: El nombre de al menos una ciudad es obligatorio.');
        console.error('💡 Uso: node weather.js "Nombre de la Ciudad"');
        console.error('💡 Usa --help para ver todas las opciones');
        process.exit(1);
    }

    // Filtrar opciones y obtener ciudades
    const cities = args.filter(a => !a.startsWith('--'));
    const useJSON = args.includes('--json');

    // Validar límite de ciudades - Seguridad: prevenir abuso de API
    if (cities.length > CONFIG.MAX_CITIES) {
        console.error(`❌ Error: Máximo ${CONFIG.MAX_CITIES} ciudades por consulta.`);
        process.exit(1);
    }

    try {
        if (cities.length === 1) {
            const data = await getCityWeather(cities[0]);

            if (useJSON) {
                formatJSONOutput(data);
            } else {
                formatSingleOutput(data);
            }
        } else {
            const results = await getMultipleCitiesWeather(cities);

            if (useJSON) {
                formatJSONOutput(results);
            } else {
                formatMultipleOutput(results);
            }

            // Resumen de errores
            const errors = results.filter(r => r.error);
            if (errors.length > 0) {
                console.warn(`⚠️  ${errors.length} de ${results.length} ciudades fallaron.`);
            }
        }

        process.exit(0);

    } catch (err) {
        console.error(`\n❌ Error: ${err.message}`);

        // Sugerencias contextuales
        if (err.message.includes('No se encontraron coordenadas')) {
            console.error('💡 Sugerencia: Verifica la ortografía o usa el nombre en inglés.');
        } else if (err.message.includes('conexión') || err.message.includes('timeout')) {
            console.error('💡 Sugerencia: Verifica tu conexión a internet.');
        } else if (err.message.includes('demasiado grande')) {
            console.error('💡 Sugerencia: Posible problema con la respuesta de la API.');
        }

        process.exit(1);
    }
}

// ============================================================================
// EXPORTACIONES PARA TESTING
// ============================================================================

if (require.main === module) {
    main();
}

module.exports = {
    fetchJson,
    getCoordinates,
    getWeatherData,
    getCityWeather,
    getMultipleCitiesWeather,
    getWeatherDescription,
    loadCache,
    saveCache,
    getFromCache,
    setInCache,
    clearCache,
    CONFIG,
    main
};
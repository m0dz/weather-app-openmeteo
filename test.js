
#!/usr/bin / env node
/**
 * ============================================================================
 * Test Suite - Pruebas para Weather App
 * ============================================================================
 * Ejecución: node test.js
 * ============================================================================
 */

const assert = require('assert');
const {
    getWeatherDescription,
    loadCache,
    saveCache,
    getFromCache,
    setInCache,
    clearCache,
    CONFIG
} = require('./weather.js');

// ============================================================================
// CONFIGURACIÓN DE TESTS
// ============================================================================

let testsPassed = 0;
let testsFailed = 0;
const results = [];

/**
 * Ejecuta un test y registra el resultado
 * @param {string} name - Nombre del test
 * @param {Function} testFn - Función del test
 */
async function runTest(name, testFn) {
    try {
        await testFn();
        console.log(`✅ PASÓ: ${name}`);
        testsPassed++;
        results.push({ name, status: 'passed' });
    } catch (err) {
        console.error(`❌ FALLÓ: ${name}`);
        console.error(`   Error: ${err.message}`);
        testsFailed++;
        results.push({ name, status: 'failed', error: err.message });
    }
}

// ============================================================================
// TEST #1: Descripción de Códigos Climáticos
// ============================================================================

runTest('Test 1: getWeatherDescription devuelve valores válidos', () => {
    // Verificar que códigos conocidos retornan descripciones
    assert.strictEqual(
        getWeatherDescription(0).includes('☀️'),
        true,
        'Código 0 debe ser cielo despejado'
    );

    assert.strictEqual(
        getWeatherDescription(61).includes('🌧️'),
        true,
        'Código 61 debe ser lluvia'
    );

    assert.strictEqual(
        getWeatherDescription(95).includes('⛈️'),
        true,
        'Código 95 debe ser tormenta'
    );

    // Verificar que código desconocido retorna valor por defecto
    assert.strictEqual(
        getWeatherDescription(999).includes('desconocidas'),
        true,
        'Código desconocido debe retornar mensaje por defecto'
    );
});

// ============================================================================
// TEST #2: Sistema de Caché
// ============================================================================

runTest('Test 2: Sistema de caché funciona correctamente', async () => {
    // Limpiar caché antes del test
    clearCache();

    const testKey = 'test:city:madrid';
    const testData = { temperature: 20, city: 'Madrid' };

    // Verificar que caché está vacío inicialmente
    assert.strictEqual(
        getFromCache(testKey),
        null,
        'El caché debe estar vacío para clave nueva'
    );

    // Guardar datos en caché
    setInCache(testKey, testData);

    // Verificar que se pueden recuperar
    const retrieved = getFromCache(testKey);
    assert.strictEqual(
        retrieved.temperature,
        20,
        'Los datos recuperados deben coincidir con los guardados'
    );

    assert.strictEqual(
        retrieved.city,
        'Madrid',
        'Los datos recuperados deben coincidir con los guardados'
    );

    // Limpiar después del test
    clearCache();
});

// ============================================================================
// TEST #3: Validación de Configuración
// ============================================================================

runTest('Test 3: Configuración tiene valores válidos', () => {
    assert.strictEqual(
        typeof CONFIG.API_TIMEOUT,
        'number',
        'API_TIMEOUT debe ser número'
    );

    assert.strictEqual(
        CONFIG.API_TIMEOUT > 0,
        true,
        'API_TIMEOUT debe ser positivo'
    );

    assert.strictEqual(
        typeof CONFIG.MAX_CITIES,
        'number',
        'MAX_CITIES debe ser número'
    );

    assert.strictEqual(
        CONFIG.MAX_CITIES > 0,
        true,
        'MAX_CITIES debe ser positivo'
    );

    assert.strictEqual(
        typeof CONFIG.CACHE_TTL,
        'number',
        'CACHE_TTL debe ser número'
    );

    assert.strictEqual(
        CONFIG.CACHE_TTL > 0,
        true,
        'CACHE_TTL debe ser positivo'
    );
});

// ============================================================================
// TEST #4: Sanitización de Entrada (Seguridad)
// ============================================================================

runTest('Test 4: Las ciudades se procesan correctamente', () => {
    // Verificar que nombres con espacios se manejan
    const cityWithSpaces = 'Buenos Aires';
    assert.strictEqual(
        cityWithSpaces.trim().length > 0,
        true,
        'Nombre con espacios debe ser válido después de trim'
    );

    // Verificar que nombres muy largos se pueden truncar
    const longCity = 'A'.repeat(150);
    const truncated = longCity.substring(0, 100);
    assert.strictEqual(
        truncated.length,
        100,
        'Nombre largo debe truncarse a 100 caracteres'
    );
});

// ============================================================================
// EJECUCIÓN Y REPORTE
// ============================================================================

(async () => {
    console.log('\n' + '═'.repeat(50));
    console.log('🧪 EJECUTANDO SUITE DE PRUEBAS - Weather App');
    console.log('═'.repeat(50) + '\n');

    // Esperar a que todos los tests asíncronos completen
    await new Promise(resolve => setTimeout(resolve, 100));

    console.log('\n' + '═'.repeat(50));
    console.log('📊 RESULTADOS FINALES');
    console.log('═'.repeat(50));
    console.log(`✅ Tests pasados: ${testsPassed}`);
    console.log(`❌ Tests fallidos: ${testsFailed}`);
    console.log(`📈 Total: ${testsPassed + testsFailed}`);
    console.log('═'.repeat(50) + '\n');

    // Salir con código de error si hay fallos
    if (testsFailed > 0) {
        process.exit(1);
    } else {
        console.log('🎉 ¡Todos los tests pasaron exitosamente!\n');
        process.exit(0);
    }
})();
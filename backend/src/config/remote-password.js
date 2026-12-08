// Política de contraseñas de los roles REMOTOS de demostración (ADR 0020).
// Formato esperado: 32 bytes CSPRNG en Base64URL sin relleno (43 caracteres), como genera
// el comando de docs/despliegue/supabase-demo.md. Se admite 32-128 caracteres del mismo alfabeto.
// Los problemas nombran la variable, NUNCA el valor. No se aplica a entornos locales.
const REMOTE_PASSWORD = /^[A-Za-z0-9_-]{32,128}$/;
const MIN_DISTINCT = 16;

/**
 * @param {unknown} value
 * @param {string} name nombre de la variable (solo para el mensaje)
 * @returns {string[]}
 */
function checkRemotePassword(value, name) {
  if (typeof value !== 'string' || value === '') return [`${name} es obligatoria`];
  if (!REMOTE_PASSWORD.test(value)) {
    return [`${name} debe tener 32-128 caracteres Base64URL (A-Z a-z 0-9 _ -), generada con CSPRNG`];
  }
  // Un valor aleatorio de 43 caracteres tiene ~30 símbolos distintos y casi seguro mayúsculas y minúsculas.
  if (new Set(value).size < MIN_DISTINCT || !/[A-Z]/.test(value) || !/[a-z]/.test(value)) {
    return [`${name} no parece generada aleatoriamente`];
  }
  return [];
}

/** App y migrador nunca comparten contraseña (solo se compara si ambas están presentes). */
function checkDistinctPasswords(appPassword, migratorPassword) {
  if (typeof appPassword === 'string' && appPassword !== '' && appPassword === migratorPassword) {
    return ['DB_APP_PASSWORD y DB_MIGRATOR_PASSWORD deben ser distintas'];
  }
  return [];
}

module.exports = { REMOTE_PASSWORD, checkDistinctPasswords, checkRemotePassword };

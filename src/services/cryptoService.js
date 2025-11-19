import crypto from 'crypto';

const ENCRYPTION_KEY = process.env.JIRA_ENCRYPTION_KEY || 'default-32-byte-key-change-this!!'; // 32 bytes
const IV_LENGTH = 16;

// Asegurar que la key tenga 32 bytes
const key = Buffer.from(ENCRYPTION_KEY.padEnd(32, '0').substring(0, 32));

/**
 * Encripta un texto usando AES-256-CBC
 * @param {string} text - Texto a encriptar
 * @returns {string} - Texto encriptado en formato "iv:encrypted"
 */
export function encrypt(text) {
    if (!text) return '';

    try {
        const iv = crypto.randomBytes(IV_LENGTH);
        const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);

        let encrypted = cipher.update(text, 'utf8', 'hex');
        encrypted += cipher.final('hex');

        return iv.toString('hex') + ':' + encrypted;
    } catch (error) {
        console.error('Encryption error:', error);
        throw new Error('Error al encriptar datos');
    }
}

/**
 * Desencripta un texto encriptado con encrypt()
 * @param {string} text - Texto encriptado en formato "iv:encrypted"
 * @returns {string} - Texto desencriptado
 */
export function decrypt(text) {
    if (!text) return '';

    try {
        const parts = text.split(':');
        if (parts.length !== 2) {
            throw new Error('Formato de encriptación inválido');
        }

        const iv = Buffer.from(parts[0], 'hex');
        const encrypted = Buffer.from(parts[1], 'hex');

        const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);

        let decrypted = decipher.update(encrypted, undefined, 'utf8');
        decrypted += decipher.final('utf8');

        return decrypted;
    } catch (error) {
        console.error('Decryption error:', error);
        throw new Error('Error al desencriptar datos');
    }
}

/**
 * Valida que un texto encriptado tenga el formato correcto
 * @param {string} text - Texto a validar
 * @returns {boolean}
 */
export function isEncrypted(text) {
    if (!text || typeof text !== 'string') return false;
    const parts = text.split(':');
    return parts.length === 2 && parts[0].length === IV_LENGTH * 2;
}

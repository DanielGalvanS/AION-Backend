import { supabase } from '../config/supabase.js';
import path from 'path';
import fs from 'fs/promises';

const BUCKET_NAME = 'task-attachments';
let bucketInitialized = false;

/**
 * Sube un archivo a Supabase Storage
 * @param {Object} file - Archivo de multer (req.file)
 * @param {string} folder - Carpeta destino (ej: 'tasks/123')
 * @returns {Promise<Object>} - { path, publicUrl }
 */
export async function uploadFile(file, folder = 'general') {
    try {
        // Lazy initialization: crear bucket la primera vez
        if (!bucketInitialized) {
            await ensureBucketExists();
            bucketInitialized = true;
        }

        const fileExt = path.extname(file.originalname);
        const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}${fileExt}`;
        const filePath = `${folder}/${fileName}`;

        // Leer el archivo
        const fileBuffer = await fs.readFile(file.path);

        // Subir a Supabase Storage
        const { data, error } = await supabase.storage
            .from(BUCKET_NAME)
            .upload(filePath, fileBuffer, {
                contentType: file.mimetype,
                cacheControl: '3600',
                upsert: false
            });

        if (error) {
            throw new Error(`Error al subir archivo a Supabase: ${error.message}`);
        }

        // Obtener URL pública
        const { data: { publicUrl } } = supabase.storage
            .from(BUCKET_NAME)
            .getPublicUrl(filePath);

        // Eliminar archivo temporal
        await fs.unlink(file.path).catch(() => {});

        return {
            path: data.path,
            publicUrl
        };
    } catch (error) {
        // Limpiar archivo temporal en caso de error
        if (file?.path) {
            await fs.unlink(file.path).catch(() => {});
        }
        throw error;
    }
}

/**
 * Elimina un archivo de Supabase Storage
 * @param {string} filePath - Ruta del archivo en storage
 * @returns {Promise<void>}
 */
export async function deleteFile(filePath) {
    try {
        const { error } = await supabase.storage
            .from(BUCKET_NAME)
            .remove([filePath]);

        if (error) {
            throw new Error(`Error al eliminar archivo de Supabase: ${error.message}`);
        }
    } catch (error) {
        console.error('Error eliminando archivo:', error);
        throw error;
    }
}

/**
 * Genera una URL firmada para descargar un archivo privado
 * @param {string} filePath - Ruta del archivo en storage
 * @param {number} expiresIn - Tiempo de expiración en segundos (default: 1 hora)
 * @returns {Promise<string>} - URL firmada
 */
export async function getSignedUrl(filePath, expiresIn = 3600) {
    try {
        const { data, error } = await supabase.storage
            .from(BUCKET_NAME)
            .createSignedUrl(filePath, expiresIn);

        if (error) {
            throw new Error(`Error al generar URL firmada: ${error.message}`);
        }

        return data.signedUrl;
    } catch (error) {
        console.error('Error generando URL firmada:', error);
        throw error;
    }
}

/**
 * Verifica si el bucket existe, si no, lo crea
 * @returns {Promise<void>}
 */
export async function ensureBucketExists() {
    try {
        const { data: buckets } = await supabase.storage.listBuckets();
        const bucketExists = buckets?.some(bucket => bucket.name === BUCKET_NAME);

        if (!bucketExists) {
            const { error } = await supabase.storage.createBucket(BUCKET_NAME, {
                public: true,
                fileSizeLimit: 10485760, // 10MB
                allowedMimeTypes: [
                    'image/jpeg',
                    'image/png',
                    'image/gif',
                    'application/pdf',
                    'application/msword',
                    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
                    'application/vnd.ms-excel',
                    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    'text/plain',
                    'application/zip'
                ]
            });

            if (error) {
                console.warn('Error creando bucket (puede que ya exista):', error.message);
            }
        }
    } catch (error) {
        console.warn('Error verificando/creando bucket:', error.message);
    }
}

import multer from 'multer';
import path from 'path';
import fs from 'fs';

// Asegurar que existe el directorio de uploads temporales
const uploadDir = './uploads/temp';
if (!fs.existsSync(uploadDir)) {
    fs.mkdirSync(uploadDir, { recursive: true });
}

// Configuración de almacenamiento temporal
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, uploadDir);
    },
    filename: (req, file, cb) => {
        const uniqueName = `${Date.now()}-${Math.random().toString(36).substring(7)}${path.extname(file.originalname)}`;
        cb(null, uniqueName);
    }
});

// Filtro de tipos de archivo permitidos
const fileFilter = (req, file, cb) => {
    // Tipos MIME permitidos
    const allowedMimeTypes = [
        'image/jpeg',
        'image/jpg',
        'image/png',
        'image/gif',
        'application/pdf',
        'application/msword', // .doc
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx
        'application/vnd.ms-excel', // .xls
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', // .xlsx
        'text/plain',
        'application/zip',
        'application/x-zip-compressed'
    ];

    // Extensiones permitidas (por si el MIME type no es confiable)
    const allowedExtensions = /jpeg|jpg|png|gif|pdf|doc|docx|xls|xlsx|txt|zip/;
    const extname = allowedExtensions.test(path.extname(file.originalname).toLowerCase());

    if (allowedMimeTypes.includes(file.mimetype) || extname) {
        cb(null, true);
    } else {
        cb(new Error(`Tipo de archivo no permitido: ${file.mimetype}. Solo se permiten: imágenes, PDFs, documentos de Office, texto y archivos ZIP.`));
    }
};

// Configuración de multer
export const upload = multer({
    storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10MB
        files: 5 // Máximo 5 archivos por request
    },
    fileFilter
});

// Middleware para manejo de errores de multer
export function handleMulterError(err, req, res, next) {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                message: 'El archivo excede el tamaño máximo permitido de 10MB',
                error: 'FILE_TOO_LARGE'
            });
        }
        if (err.code === 'LIMIT_FILE_COUNT') {
            return res.status(400).json({
                message: 'Se excedió el número máximo de archivos permitidos (5)',
                error: 'TOO_MANY_FILES'
            });
        }
        if (err.code === 'LIMIT_UNEXPECTED_FILE') {
            return res.status(400).json({
                message: 'Campo de archivo inesperado',
                error: 'UNEXPECTED_FIELD'
            });
        }
        return res.status(400).json({
            message: 'Error al subir archivo',
            error: 'UPLOAD_ERROR',
            details: err.message
        });
    }

    if (err) {
        return res.status(400).json({
            message: err.message || 'Error al procesar archivo',
            error: 'FILE_PROCESSING_ERROR'
        });
    }

    next();
}

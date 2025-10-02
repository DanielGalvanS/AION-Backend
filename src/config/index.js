const config = {
    env: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 8080),
    allowedOrigins: (process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
};

module.exports = config;



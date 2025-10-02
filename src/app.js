const express = require('express');
const cors = require('cors');
const routes = require('./routes');
const config = require('./config');
const requestLogger = require('./middlewares/requestLogger');
const notFound = require('./middlewares/notFound');
const errorHandler = require('./middlewares/errorHandler');

const app = express();

const allowedOrigins = config.allowedOrigins;

if (allowedOrigins.length > 0) {
    app.use(
        cors({
            origin(origin, callback) {
                if (!origin) return callback(null, true);
                if (allowedOrigins.includes(origin)) return callback(null, true);
                return callback(new Error('Not allowed by CORS'));
            },
            credentials: true,
        })
    );
} else {
    app.use(cors());
}

app.use(express.json());
app.use(requestLogger);

app.get('/', (req, res) => {
    res.send('API Aion Backend funcionando');
});

app.use('/', routes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;



// imports
const express = require("express");
const morgan = require("morgan");
const cors = require("cors");
const dotenv = require("dotenv");
const path = require("path");

// Local imports
const dbConnection  = require("./config/db");
const userRouter = require("./routes/user.routes");

// config
dotenv.config();

// settings
const app = express();

// Connection to Database
dbConnection();

// Trust proxy (for getting real IP addresses)
app.set('trust proxy', true);

// CORS configuration
const corsOptions = {
  origin: [
    'http://localhost:3000',
    'http://localhost:8000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:8000',
    'https://telegram.org'
  ],
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
};

// middlewares
app.use(morgan("dev"));
app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check route
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    message: 'Server is running',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    telegram_bot: process.env.TELEGRAM_BOT_USERNAME || 'Not configured',
    database: 'Connected'
  });
});

// API routes
app.use("/api/v1/auth", userRouter);

// Root route
app.get('/', (req, res) => {
  res.json({
    message: 'Marshub API Server',
    version: '1.0.0',
    endpoints: {
      auth: '/api/v1/auth',
      health: '/health'
    },
    telegram_bot: process.env.TELEGRAM_BOT_USERNAME || 'Not configured'
  });
});

// 404 handler (ловит всё)
app.use((req, res) => {
  res.status(404).json({
    message: 'Route not found',
    path: req.originalUrl,
    method: req.method,
    available_endpoints: {
      root: '/',
      health: '/health',
      auth: '/api/v1/auth'
    }
  });
});


// Basic error handling
app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    message: 'Internal Server Error',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// starting the server
const PORT = process.env.PORT || 8000;
app.listen(PORT, () => {
  console.log('');
  console.log('🚀 Marshub Server Started!');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`📍 Server running on: http://localhost:${PORT}`);
  console.log(`🔍 Health check: http://localhost:${PORT}/health`);
  console.log(`🧪 Test page: http://localhost:${PORT}/test`);
  console.log(`🤖 Telegram Bot: @${process.env.TELEGRAM_BOT_USERNAME || 'Not configured'}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('');
});

// Error handling for unhandled promises
process.on('unhandledRejection', (err) => {
  console.error('Unhandled Promise Rejection:', err);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
  process.exit(1);
});
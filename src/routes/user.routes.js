const express = require("express");
const router = express.Router();

// Controller'dan import
const { 
  register, 
  updatePassword, 
  login, 
  telegramLogin,
  getProfile 
} = require("../controllers/user.controller");

// Middleware import (agar middleware fayli mavjud bo'lsa)
let authRateLimit = { middleware: (req, res, next) => next() };
let validateTelegramRequest = (req, res, next) => next();

try {
  const middleware = require("../middleware/auth.middleware");
  authRateLimit = middleware.authRateLimit;
  validateTelegramRequest = middleware.validateTelegramRequest;
} catch (error) {
  console.log("Middleware not found, using default handlers");
}

// Auth routes with rate limiting
router.post("/register", authRateLimit.middleware, register);
router.post("/login", authRateLimit.middleware, login);
router.post("/telegram-login", authRateLimit.middleware, validateTelegramRequest, telegramLogin);
router.patch("/update/password", authRateLimit.middleware, updatePassword);

// User profile routes
router.get("/profile/:userId", getProfile);

// Health check route
router.get("/health", (req, res) => {
  res.status(200).json({ 
    message: "Auth service is running",
    timestamp: new Date().toISOString(),
    telegram_bot: process.env.TELEGRAM_BOT_USERNAME || 'Not configured'
  });
});

module.exports = router;
// middleware/auth.middleware.js

// Request logger middleware
const requestLogger = (req, res, next) => {
  const timestamp = new Date().toISOString();
  const ip = req.ip || req.connection.remoteAddress;
  
  console.log(`[${timestamp}] ${req.method} ${req.originalUrl} - IP: ${ip}`);
  
  if (req.body && Object.keys(req.body).length > 0) {
    // Sensitive data'ni log qilmaymiz
    const logBody = { ...req.body };
    if (logBody.password) logBody.password = '[HIDDEN]';
    if (logBody.telegramData?.hash) logBody.telegramData.hash = '[HIDDEN]';
    
    console.log(`[${timestamp}] Request Body:`, JSON.stringify(logBody, null, 2));
  }
  
  next();
};

// Error handler middleware
const errorHandler = (err, req, res, next) => {
  const timestamp = new Date().toISOString();
  console.error(`[${timestamp}] Error:`, err);
  
  // Mongoose validation errors
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map(e => e.message);
    return res.status(400).json({
      message: 'Validation Error',
      errors: errors
    });
  }
  
  // Mongoose duplicate key error
  if (err.code === 11000) {
    const field = Object.keys(err.keyPattern)[0];
    return res.status(400).json({
      message: `${field} already exists`,
      field: field
    });
  }
  
  // Default error
  res.status(500).json({
    message: 'Internal Server Error',
    error: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
};

// CORS middleware for specific routes
const telegramCORS = (req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
  
  if (req.method === 'OPTIONS') {
    res.sendStatus(200);
  } else {
    next();
  }
};

// Rate limiting for auth endpoints
const authRateLimit = {
  windowMs: 15 * 60 * 1000, // 15 minutes
  maxRequests: 10, // max 10 requests per window
  requests: new Map(),
  
  middleware: (req, res, next) => {
    const ip = req.ip || req.connection.remoteAddress;
    const now = Date.now();
    const windowStart = now - authRateLimit.windowMs;
    
    // Get or create request log for this IP
    if (!authRateLimit.requests.has(ip)) {
      authRateLimit.requests.set(ip, []);
    }
    
    const requests = authRateLimit.requests.get(ip);
    
    // Remove old requests outside the window
    const recentRequests = requests.filter(time => time > windowStart);
    authRateLimit.requests.set(ip, recentRequests);
    
    // Check if limit exceeded
    if (recentRequests.length >= authRateLimit.maxRequests) {
      return res.status(429).json({
        message: 'Too many authentication attempts',
        retryAfter: Math.ceil((recentRequests[0] + authRateLimit.windowMs - now) / 1000)
      });
    }
    
    // Add current request
    recentRequests.push(now);
    authRateLimit.requests.set(ip, recentRequests);
    
    next();
  }
};

// IP extractor helper
const getClientIP = (req) => {
  return req.headers['x-forwarded-for'] || 
         req.headers['x-real-ip'] || 
         req.connection.remoteAddress || 
         req.socket.remoteAddress ||
         (req.connection.socket ? req.connection.socket.remoteAddress : null) ||
         req.ip;
};

// Request validation middleware
const validateTelegramRequest = (req, res, next) => {
  const { telegramData } = req.body;
  
  if (!telegramData) {
    return res.status(400).json({
      message: 'Telegram data is required'
    });
  }
  
  // Check required fields
  const requiredFields = ['id', 'first_name'];
  const missingFields = requiredFields.filter(field => !telegramData[field]);
  
  if (missingFields.length > 0) {
    return res.status(400).json({
      message: 'Missing required Telegram fields',
      missingFields: missingFields,
      received: Object.keys(telegramData)
    });
  }
  
  // Validate ID format
  if (!Number.isInteger(parseInt(telegramData.id))) {
    return res.status(400).json({
      message: 'Invalid Telegram user ID format'
    });
  }
  
  // Validate auth_date if present (should be within last 24 hours)
  if (telegramData.auth_date) {
    const authDate = parseInt(telegramData.auth_date);
    if (isNaN(authDate)) {
      return res.status(400).json({
        message: 'Invalid auth_date format'
      });
    }
    
    const currentTime = Math.floor(Date.now() / 1000);
    const timeDiff = currentTime - authDate;
    
    if (timeDiff > 86400) { // 24 hours
      return res.status(400).json({
        message: 'Telegram authentication data is too old',
        maxAge: '24 hours',
        receivedAge: `${Math.floor(timeDiff / 3600)} hours ago`
      });
    }
    
    // Check if auth_date is not in the future
    if (authDate > currentTime + 300) { // 5 minutes tolerance
      return res.status(400).json({
        message: 'Telegram authentication date is in the future'
      });
    }
  }
  
  // Validate first_name
  if (typeof telegramData.first_name !== 'string' || telegramData.first_name.trim().length === 0) {
    return res.status(400).json({
      message: 'Invalid first_name format'
    });
  }
  
  // Validate username if present
  if (telegramData.username && (typeof telegramData.username !== 'string' || telegramData.username.length < 5)) {
    return res.status(400).json({
      message: 'Invalid username format'
    });
  }
  
  // Validate photo_url if present
  if (telegramData.photo_url && !telegramData.photo_url.startsWith('https://')) {
    return res.status(400).json({
      message: 'Invalid photo_url format'
    });
  }
  
  // Add IP to request
  req.clientIP = getClientIP(req);
  
  console.log(`✅ Telegram request validation passed for user ID: ${telegramData.id}`);
  
  next();
};

module.exports = {
  requestLogger,
  errorHandler,
  telegramCORS,
  authRateLimit,
  getClientIP,
  validateTelegramRequest
};
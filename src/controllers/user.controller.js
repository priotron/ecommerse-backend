const userSchema = require("../models/user.model");
const crypto = require('crypto');

// Register function
const register = async (req, res) => {
  try {
    const { phone } = req.body;

    if (!phone) {
      return res.status(400).json({ message: "Phone number is required" });
    }

    // Check if user already exists
    const existingUser = await userSchema.findOne({ phone });
    if (existingUser) {
      return res.status(400).json({ message: "User with this phone already exists" });
    }

    const user = await userSchema.create({ 
      phone,
      authMethod: 'phone'
    });
    
    res.status(200).json({ 
      message: "User registered successfully",
      user: {
        id: user._id,
        phone: user.phone,
        firstName: user.firstName
      }
    });
  } catch (error) {
    console.error("SERVER ERROR: | register", error);
    res.status(500).json({ error: "Server error | Register" });
  }
}

// Update Password function
const updatePassword = async (req, res) => {
  try {
    const { phone, password } = req.body;

    if (!password || password.trim().length < 8) {
      return res.status(400).json({ message: "Password must be at least 8 characters long" });
    }

    const user = await userSchema.findOne({ phone });
    
    if (user) {
      user.password = password;
      await user.save();
      return res.status(200).json({ message: "Password updated successfully" });
    } else {
      return res.status(404).json({ message: "User not found" });
    }

  } catch (error) {
    console.error("SERVER ERROR: | updatePassword", error);
    res.status(500).json({ error: "Server error | Update Password" });
  }
}

// Regular Login function
const login = async (req, res) => {
  try {
    const { email, password, phone } = req.body;

    // Email yoki phone orqali user qidirish
    const user = await userSchema.findOne({
      $or: [
        { email: email },
        { phone: phone }
      ]
    });

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    // Password tekshirish (real app'da bcrypt ishlatish kerak)
    if (user.password !== password) {
      return res.status(400).json({ message: "Invalid password" });
    }

    // Success response
    res.status(200).json({
      message: "Login successful",
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        phone: user.phone,
        authMethod: user.authMethod || 'email'
      },
      token: `token_${user._id}_${Date.now()}` // Real app'da JWT token yarating
    });

  } catch (error) {
    console.error("SERVER ERROR: | login", error);
    res.status(500).json({ error: "Server error | Login" });
  }
}

// Telegram hash validation function
const validateTelegramAuth = (authData, botToken) => {
  try {
    const { hash, ...userData } = authData;
    
    // Create data check string
    const dataCheckString = Object.keys(userData)
      .sort()
      .map(key => `${key}=${userData[key]}`)
      .join('\n');
    
    // Create secret key
    const secretKey = crypto.createHash('sha256').update(botToken).digest();
    
    // Create hash
    const computedHash = crypto.createHmac('sha256', secretKey)
      .update(dataCheckString)
      .digest('hex');
    
    return computedHash === hash;
  } catch (error) {
    console.error('Telegram validation error:', error);
    return false;
  }
};

// Telegram login function
const telegramLogin = async (req, res) => {
  try {
    const { telegramData } = req.body;
    
    if (!telegramData) {
      return res.status(400).json({ message: "Telegram data is required" });
    }

    console.log("Received Telegram login data:", {
      id: telegramData.id,
      first_name: telegramData.first_name,
      username: telegramData.username
    });

    // Bot token olish
    const botToken = process.env.TELEGRAM_BOT_TOKEN;
    
    if (!botToken) {
      console.error("TELEGRAM_BOT_TOKEN is not set in environment variables");
      return res.status(500).json({ message: "Server configuration error" });
    }

    // Required fields check
    if (!telegramData.id || !telegramData.first_name) {
      return res.status(400).json({ message: "Missing required Telegram data" });
    }

    // Telegram data validation (production'da yoqish tavsiya etiladi)
    // const isValid = validateTelegramAuth(telegramData, botToken);
    // if (!isValid) {
    //   return res.status(400).json({ message: 'Invalid Telegram authentication data' });
    // }

    // Check auth date if present (data 24 soatdan eski bo'lmasligi kerak)
    if (telegramData.auth_date) {
      const authDate = parseInt(telegramData.auth_date);
      const currentTime = Math.floor(Date.now() / 1000);
      const timeDiff = currentTime - authDate;
      
      if (timeDiff > 86400) { // 24 hours
        return res.status(400).json({ message: 'Telegram authentication data is too old' });
      }
    }
    
    // User'ni database'da qidirish
    let user = await userSchema.findOne({ 
      telegramId: telegramData.id.toString()
    });
    
    if (!user) {
      // Yangi user yaratish
      try {
        const userData = {
          telegramId: telegramData.id.toString(),
          firstName: telegramData.first_name || 'User',
          lastName: telegramData.last_name || '',
          username: telegramData.username || `telegram_user_${telegramData.id}`,
          photoUrl: telegramData.photo_url || '',
          authMethod: 'telegram',
          isVerified: true, // Telegram orqali kirganlar verified
          telegramData: {
            authDate: telegramData.auth_date ? parseInt(telegramData.auth_date) : null,
            languageCode: telegramData.language_code || 'en'
          }
        };

        user = await userSchema.create(userData);
        
        console.log("✅ New Telegram user created:", {
          id: user._id,
          telegramId: user.telegramId,
          firstName: user.firstName,
          username: user.username
        });
        
      } catch (createError) {
        console.error("❌ Error creating Telegram user:", createError);
        
        // Agar telegramId duplicate bo'lsa
        if (createError.code === 11000) {
          // Try to find the existing user
          user = await userSchema.findOne({ 
            telegramId: telegramData.id.toString()
          });
          
          if (user) {
            console.log("🔄 Found existing user with duplicate telegramId");
          } else {
            return res.status(400).json({ 
              message: "User with this Telegram account already exists" 
            });
          }
        } else {
          return res.status(500).json({ 
            message: "Error creating user account",
            error: process.env.NODE_ENV === 'development' ? createError.message : 'Database error'
          });
        }
      }
    } else {
      // Mavjud user ma'lumotlarini yangilash
      try {
        user.firstName = telegramData.first_name || user.firstName;
        user.lastName = telegramData.last_name || user.lastName;
        user.photoUrl = telegramData.photo_url || user.photoUrl;
        user.username = telegramData.username || user.username;
        user.lastLoginAt = new Date();
        
        if (user.telegramData) {
          user.telegramData.authDate = telegramData.auth_date ? parseInt(telegramData.auth_date) : user.telegramData.authDate;
          user.telegramData.languageCode = telegramData.language_code || user.telegramData.languageCode || 'en';
        } else {
          user.telegramData = {
            authDate: telegramData.auth_date ? parseInt(telegramData.auth_date) : null,
            languageCode: telegramData.language_code || 'en'
          };
        }

        await user.save();
        
        console.log("🔄 Existing Telegram user updated:", {
          id: user._id,
          telegramId: user.telegramId,
          firstName: user.firstName,
          username: user.username,
          lastLogin: user.lastLoginAt
        });
        
      } catch (updateError) {
        console.error("❌ Error updating Telegram user:", updateError);
        return res.status(500).json({ 
          message: "Error updating user account",
          error: process.env.NODE_ENV === 'development' ? updateError.message : 'Database error'
        });
      }
    }
    
    // Generate JWT token (development uchun sodda token)
    const token = `telegram_token_${user._id}_${Date.now()}`;
    
    // Client IP olish (optional)
    const clientIP = req.clientIP || req.ip || 'unknown';
    
    // Success response
    const responseData = {
      message: 'Telegram login successful',
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        username: user.username,
        photoUrl: user.photoUrl,
        authMethod: user.authMethod,
        telegramId: user.telegramId,
        isVerified: user.isVerified,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt
      },
      token: token,
      loginTime: new Date().toISOString()
    };

    console.log("✅ Telegram login successful for user:", user._id);
    
    res.status(200).json(responseData);
    
  } catch (error) {
    console.error('💥 Telegram login error:', error);
    res.status(500).json({ 
      message: 'Telegram login failed', 
      error: process.env.NODE_ENV === 'development' ? error.message : 'Internal server error'
    });
  }
};

// Get user profile
const getProfile = async (req, res) => {
  try {
    // Bu yerda token validation bo'lishi kerak
    const { userId } = req.params;
    
    const user = await userSchema.findById(userId).select('-password');
    
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }
    
    res.status(200).json({
      message: 'Profile retrieved successfully',
      user: user
    });
    
  } catch (error) {
    console.error('Get profile error:', error);
    res.status(500).json({ 
      message: 'Error retrieving profile', 
      error: error.message 
    });
  }
};

module.exports = {
  register,
  updatePassword,
  login,
  telegramLogin,
  getProfile
};
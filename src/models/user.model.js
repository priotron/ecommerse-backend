const mongoose = require("mongoose");
const uuid = require("uuid");

const unique = uuid.v4().replace(/-/g, "").slice(0, 8);

const userSchema = new mongoose.Schema({
  // Email/Phone login uchun
  phone: {
    type: String,
    sparse: true, // Telegram user'larda phone bo'lmasligi mumkin
    validate: {
      validator: function(v) {
        return !v || /^\+?[\d\s-()]+$/.test(v);
      },
      message: 'Invalid phone number format'
    }
  },
  email: {
    type: String,
    sparse: true,
    lowercase: true,
    validate: {
      validator: function(v) {
        return !v || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
      },
      message: 'Invalid email format'
    }
  },
  password: {
    type: String,
    default: unique,
    minLength: 8,
  },
  
  // Telegram login uchun
  telegramId: {
    type: String,
    sparse: true,
    unique: true,
    index: true
  },
  username: {
    type: String,
    sparse: true,
    minlength: 3,
    maxlength: 50
  },
  photoUrl: {
    type: String,
    default: '',
    validate: {
      validator: function(v) {
        return !v || /^https?:\/\/.+/.test(v);
      },
      message: 'Invalid URL format'
    }
  },
  
  // Umumiy ma'lumotlar
  firstName: {
    type: String,
    required: true,
    default: "User",
    trim: true,
    maxlength: 50
  },
  lastName: {
    type: String,
    default: unique,
    required: false,
    trim: true,
    maxlength: 50
  },
  
  // Auth method
  authMethod: {
    type: String,
    enum: ['email', 'phone', 'telegram', 'google', 'apple'],
    default: 'email',
  },
  
  // Account status
  isVerified: {
    type: Boolean,
    default: false,
  },
  
  // Profile status
  isActive: {
    type: Boolean,
    default: true,
  },
  
  // Last login information
  lastLoginAt: {
    type: Date,
    default: null
  },
  
  lastLoginIP: {
    type: String,
    default: ''
  },
  
  // Telegram specific data
  telegramData: {
    authDate: {
      type: Number, // Unix timestamp
      default: null
    },
    languageCode: {
      type: String,
      default: 'en'
    }
  },
  
  // Settings
  settings: {
    notifications: {
      email: { type: Boolean, default: true },
      telegram: { type: Boolean, default: true },
      push: { type: Boolean, default: true }
    },
    privacy: {
      showPhone: { type: Boolean, default: false },
      showEmail: { type: Boolean, default: false }
    }
  }
  
}, {
  timestamps: true, // createdAt va updatedAt avtomatik qo'shiladi
  toJSON: {
    transform: function(doc, ret) {
      delete ret.password; // JSON response'da password ko'rsatmaymiz
      return ret;
    }
  }
});

// Index'lar yaratish performance uchun
userSchema.index({ telegramId: 1 }, { sparse: true });
userSchema.index({ email: 1 }, { sparse: true });
userSchema.index({ phone: 1 }, { sparse: true });
userSchema.index({ username: 1 }, { sparse: true });
userSchema.index({ authMethod: 1 });
userSchema.index({ isActive: 1 });
userSchema.index({ createdAt: -1 });

// Virtual field - full name
userSchema.virtual('fullName').get(function() {
  return `${this.firstName} ${this.lastName}`.trim();
});

// Pre-save middleware
userSchema.pre('save', function(next) {
  // Update lastLoginAt agar bu yangi login bo'lsa
  if (this.isModified('lastLoginAt')) {
    this.lastLoginAt = new Date();
  }
  
  // Telegram user'lar uchun username'ni set qilish
  if (this.authMethod === 'telegram' && !this.username && this.telegramId) {
    this.username = `telegram_user_${this.telegramId}`;
  }
  
  next();
});

// Static methods
userSchema.statics.findByTelegramId = function(telegramId) {
  return this.findOne({ telegramId: telegramId.toString() });
};

userSchema.statics.findByEmailOrPhone = function(emailOrPhone) {
  return this.findOne({
    $or: [
      { email: emailOrPhone },
      { phone: emailOrPhone }
    ]
  });
};

// Instance methods
userSchema.methods.updateLastLogin = function(ip = '') {
  this.lastLoginAt = new Date();
  this.lastLoginIP = ip;
  return this.save();
};

userSchema.methods.isRecentlyCreated = function() {
  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  return this.createdAt > hourAgo;
};

module.exports = mongoose.model("Users", userSchema);
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true
    },
    phone: {
        type: String,
        required: true,
        unique: true
    },
    email: {
        type: String,
        required: false,
        unique: true,   // important for forgot password
        sparse: true    // users created during OTP signup have no email yet
    },
    password: {
        type: String,
        required: true
    },
    isVerified: {
        type: Boolean,
        default: false
    },
    mustChangePassword: {
    type: Boolean,
    default: false
    },

    // Local OTP fallback (used when Twilio Verify is not configured)
    otpHash: String,
    otpExpires: Date,

    // 🔐 Forgot Password Fields
    resetPasswordToken: String,
    resetPasswordExpires: Date

}, { timestamps: true });

module.exports = mongoose.model("User", userSchema);
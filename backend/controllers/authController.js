const User = require("../models/User");
const Profile = require("../models/Profile");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const nodemailer = require("nodemailer");
const twilio = require("twilio");

// ───────────────────────── helpers ─────────────────────────

const digitsOnly = (phone) => String(phone || "").replace(/\D/g, "").slice(-10);
const toE164 = (digits) => (digits.length === 10 ? `+91${digits}` : `+${digits}`);

const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: "7d" });

const twilioConfigured = () => {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  const service = process.env.TWILIO_VERIFY_SERVICE_SID;
  return Boolean(sid && sid.startsWith("AC") && token && service && service.startsWith("VA"));
};

// OTP_MODE=dev forces the local OTP flow (code is logged and returned to the client).
// Without Twilio credentials the local flow is used automatically.
const useLocalOtp = () => process.env.OTP_MODE === "dev" || !twilioConfigured();

let twilioClient = null;
const getTwilio = () => {
  if (!twilioClient) {
    twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  }
  return twilioClient;
};

const hashOtp = (otp) => crypto.createHash("sha256").update(String(otp)).digest("hex");

const loginPayload = async (user) => {
  const profile = await Profile.findOne({ user: user._id });
  let redirect = "HOME";
  if (user.mustChangePassword) redirect = "CHANGE_PASSWORD";
  else if (!profile || !profile.profileCompleted) redirect = "PROFILE_SETUP";

  return {
    token: signToken(user._id),
    user: { _id: user._id, name: user.name, phone: user.phone, email: user.email },
    profileCompleted: Boolean(profile?.profileCompleted),
    redirect,
  };
};

// ───────────────────────── OTP ─────────────────────────

exports.sendOTP = async (req, res) => {
  try {
    const phone = digitsOnly(req.body.phone);
    if (phone.length !== 10) {
      return res.status(400).json({ message: "Enter a valid 10-digit mobile number" });
    }

    let user = await User.findOne({ phone });

    if (user && user.isVerified && user.name !== "Temp") {
      return res.status(400).json({ message: "This number is already registered. Please login instead." });
    }

    if (!user) {
      user = await User.create({
        name: "Temp",
        phone,
        // unusable random password until signup completes
        password: await bcrypt.hash(crypto.randomBytes(16).toString("hex"), 10),
        isVerified: false,
      });
    }

    if (useLocalOtp()) {
      const otp = String(crypto.randomInt(100000, 1000000));
      user.otpHash = hashOtp(otp);
      user.otpExpires = new Date(Date.now() + 10 * 60 * 1000);
      await user.save();
      console.log(`[OTP] ${phone}: ${otp} (local OTP mode)`);

      return res.json({
        message: "OTP generated (development mode)",
        userId: user._id,
        devOtp: process.env.NODE_ENV === "production" ? undefined : otp,
      });
    }

    await getTwilio().verify.v2
      .services(process.env.TWILIO_VERIFY_SERVICE_SID)
      .verifications.create({ to: toE164(phone), channel: "sms" });

    res.json({ message: "OTP sent successfully", userId: user._id });
  } catch (error) {
    console.error("Send OTP Error:", error);
    res.status(500).json({ message: error.message || "Failed to send OTP" });
  }
};

exports.verifyOTP = async (req, res) => {
  try {
    const { userId, otp } = req.body;
    if (!userId || !otp) {
      return res.status(400).json({ message: "OTP is required" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(400).json({ message: "User not found. Please request a new OTP." });
    }

    let approved = false;
    if (user.otpHash) {
      approved = user.otpExpires > new Date() && user.otpHash === hashOtp(otp);
    } else {
      const check = await getTwilio().verify.v2
        .services(process.env.TWILIO_VERIFY_SERVICE_SID)
        .verificationChecks.create({ to: toE164(user.phone), code: String(otp) });
      approved = check.status === "approved";
    }

    if (!approved) {
      return res.status(400).json({ message: "Invalid or expired OTP" });
    }

    user.isVerified = true;
    user.otpHash = undefined;
    user.otpExpires = undefined;
    await user.save();

    res.json({ token: signToken(user._id), message: "Mobile number verified" });
  } catch (error) {
    console.error("Verify OTP Error:", error);
    res.status(500).json({ message: "OTP verification failed" });
  }
};

// ───────────────────────── SIGNUP ─────────────────────────

exports.signup = async (req, res) => {
  try {
    const { name, email, password, state, district } = req.body;
    const phone = digitsOnly(req.body.phone);
    const cleanEmail = String(email || "").trim();

    if (!name || String(name).trim().length < 3) {
      return res.status(400).json({ message: "Name must be at least 3 characters" });
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ message: "Enter a valid email address" });
    }
    if (!password || String(password).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }
    if (!state || !district) {
      return res.status(400).json({ message: "State and district are required" });
    }

    const user = await User.findOne({ phone });
    if (!user) {
      return res.status(400).json({ message: "Please request an OTP first" });
    }
    if (!user.isVerified) {
      return res.status(400).json({ message: "Please verify your mobile number first" });
    }
    if (user.name !== "Temp") {
      return res.status(400).json({ message: "This number is already registered. Please login." });
    }

    const existingEmail = await User.findOne({ email: cleanEmail, _id: { $ne: user._id } });
    if (existingEmail) {
      return res.status(400).json({ message: "Email already registered" });
    }

    user.name = String(name).trim();
    user.email = cleanEmail;
    user.password = await bcrypt.hash(password, 10);
    await user.save();

    await Profile.findOneAndUpdate(
      { user: user._id },
      { user: user._id, name: user.name, phone, state, district: String(district).trim(), profileCompleted: false },
      { upsert: true, new: true }
    );

    res.json({ message: "Account created successfully", ...(await loginPayload(user)) });
  } catch (error) {
    console.error("Signup Error:", error);
    res.status(500).json({ message: error.message });
  }
};

// ───────────────────────── LOGIN ─────────────────────────

exports.login = async (req, res) => {
  try {
    const phone = digitsOnly(req.body.phone);
    const { password } = req.body;

    if (phone.length !== 10 || !password) {
      return res.status(400).json({ message: "Enter your mobile number and password" });
    }

    const user = await User.findOne({ phone });
    if (!user || user.name === "Temp") {
      return res.status(400).json({ message: "No account found for this number. Please sign up." });
    }
    if (!user.isVerified) {
      return res.status(400).json({ message: "Please verify your mobile number first" });
    }

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Incorrect mobile number or password" });
    }

    res.json(await loginPayload(user));
  } catch (error) {
    console.error("Login Error:", error);
    res.status(500).json({ message: "Login failed" });
  }
};

// ───────────────────────── PASSWORDS ─────────────────────────

exports.forgotPassword = async (req, res) => {
  try {
    const email = String(req.body.email || "").trim();
    if (!email) {
      return res.status(400).json({ message: "Email is required" });
    }

    const user = await User.findOne({ email });
    if (!user) {
      return res.status(400).json({ message: "No account found with this email" });
    }

    if (!process.env.EMAIL || !process.env.EMAIL_PASSWORD) {
      return res.status(503).json({ message: "Email service is not configured on the server" });
    }

    const tempPassword = crypto.randomBytes(5).toString("hex");

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user: process.env.EMAIL, pass: process.env.EMAIL_PASSWORD },
    });

    // Send first so the account is not locked out if email delivery fails
    await transporter.sendMail({
      to: user.email,
      subject: "Your temporary password - FarmAssist",
      html: `
        <h3>Password reset</h3>
        <p>Your temporary FarmAssist password is:</p>
        <h2>${tempPassword}</h2>
        <p>Login with it and you will be asked to set a new password.</p>
      `,
    });

    user.password = await bcrypt.hash(tempPassword, 10);
    user.mustChangePassword = true;
    await user.save();

    res.json({ message: "A temporary password has been sent to your email" });
  } catch (error) {
    console.error("Forgot Password Error:", error);
    res.status(500).json({ message: "Could not send the reset email. Please try again." });
  }
};

exports.resetPassword = async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password || String(password).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const user = await User.findOne({
      resetPasswordToken: token,
      resetPasswordExpires: { $gt: Date.now() },
    });

    if (!user) {
      return res.status(400).json({ message: "Invalid or expired token" });
    }

    user.password = await bcrypt.hash(password, 10);
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    user.mustChangePassword = false;
    await user.save();

    res.json({ message: "Password reset successful" });
  } catch (error) {
    res.status(500).json({ message: "Reset failed" });
  }
};

exports.changePassword = async (req, res) => {
  try {
    const { newPassword } = req.body;
    if (!newPassword || String(newPassword).length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }

    const user = await User.findById(req.user.id);
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    user.password = await bcrypt.hash(newPassword, 10);
    user.mustChangePassword = false;
    await user.save();

    res.json({ message: "Password changed successfully", ...(await loginPayload(user)) });
  } catch (error) {
    res.status(500).json({ message: "Error changing password" });
  }
};

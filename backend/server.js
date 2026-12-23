// Load environment variables before any module reads process.env
const dotenv = require("dotenv");
dotenv.config();

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const connectDB = require("./config/db");
const authMiddleware = require("./middleware/authMiddleware");
const { getDashboard } = require("./controllers/dashboardController");

if (!process.env.JWT_SECRET) {
    console.error("JWT_SECRET is not set. Add it to backend/.env");
    process.exit(1);
}

connectDB();

// multer writes temporary uploads here
fs.mkdirSync(path.join(__dirname, "uploads"), { recursive: true });

const app = express();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.get("/", (req, res) => {
    res.send("FarmAssist API Running");
});

// Routes
app.use("/api/auth", require("./routes/authRoutes"));
app.use("/api/profile", require("./routes/profileRoutes"));
app.use("/api/crops", require("./routes/cropRoutes"));
app.use("/api/weather", require("./routes/weather"));
app.use("/api/schemes", require("./routes/schemeRoutes"));
app.use("/api/crop-calendar", require("./routes/cropCalendarRoutes"));
app.use("/api", require("./routes/marketRoutes"));
app.use("/api/disease", require("./routes/diseaseRoutes"));
app.use("/api", require("./routes/yieldRoutes"));
app.use("/api/equipment", require("./routes/equipmentRoutes"));
app.use("/api/community", require("./routes/communityRoutes"));
app.use("/api/fertilizers", require("./routes/fertilizerRoutes"));
app.use("/api/reports", require("./routes/reportRoutes"));
app.get("/api/dashboard", authMiddleware, getDashboard);

// Unknown API routes return JSON instead of Express's HTML page
app.use("/api", (req, res) => {
    res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
});

// Malformed JSON bodies, invalid ObjectIds and other unhandled errors
app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") {
        return res.status(400).json({ message: "Invalid JSON body" });
    }
    if (err.name === "CastError") {
        return res.status(400).json({ message: "Invalid id" });
    }
    console.error("Unhandled error:", err);
    res.status(500).json({ message: "Internal server error" });
});

const PORT = process.env.PORT || 5001;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});

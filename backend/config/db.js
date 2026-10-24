const mongoose = require("mongoose");

const connectDB = async () => {
    try {
        await mongoose.connect(process.env.MONGO_URI);
        console.log("MongoDB Connected");

        // The email index changed to sparse (optional email during OTP signup).
        // syncIndexes rebuilds it on databases created with the old definition.
        const User = require("../models/User");
        await User.syncIndexes().catch((err) =>
            console.warn("User index sync skipped:", err.message)
        );
    } catch (error) {
        console.error(error);
        process.exit(1);
    }
};

module.exports = connectDB;

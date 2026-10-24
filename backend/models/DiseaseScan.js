const mongoose = require("mongoose");

const diseaseScanSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    index: true
  },
  disease: String,
  crop: String,
  severity: String,
  confidence: Number,
  healthy: Boolean
}, { timestamps: true });

module.exports = mongoose.model("DiseaseScan", diseaseScanSchema);

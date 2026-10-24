const mongoose = require("mongoose");

const replySchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    },
    content: String,
    likes: {
        type: Number,
        default: 0
    },
    likedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }]
}, { timestamps: true });

const questionSchema = new mongoose.Schema({
    user: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
    },
    title: String,
    content: String,
    category: {
        type: String,
        default: "General"
    },
    likes: {
        type: Number,
        default: 0
    },
    likedBy: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    solved: {
        type: Boolean,
        default: false
    },
    replies: [replySchema]
}, { timestamps: true });

module.exports = mongoose.model("Question", questionSchema);

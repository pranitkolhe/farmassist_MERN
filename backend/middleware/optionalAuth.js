const jwt = require("jsonwebtoken");

// Attaches req.user when a valid token is present; never rejects the request.
module.exports = (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      const token = authHeader.split(" ")[1];
      if (token && token !== "null" && token !== "undefined") {
        req.user = jwt.verify(token, process.env.JWT_SECRET);
      }
    }
  } catch (error) {
    // Token expired or invalid - ignore for public endpoints
  }
  next();
};

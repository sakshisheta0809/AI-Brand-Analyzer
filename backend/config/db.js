const mongoose = require("mongoose");

async function connectDB() {
  const connectionString = process.env.MONGODB_URI;

  if (!connectionString) {
    console.warn("MONGODB_URI is not set; starting without a MongoDB connection.");
    return;
  }

  await mongoose.connect(connectionString, {
    serverSelectionTimeoutMS: 5000,
  });
  console.info("Connected to MongoDB.");
}

module.exports = connectDB;

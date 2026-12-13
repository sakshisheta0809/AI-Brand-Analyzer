require("dotenv").config();

const path = require("node:path");
const cors = require("cors");
const express = require("express");
const mongoose = require("mongoose");
const connectDB = require("./config/db");
const { getAllowedOrigins } = require("./config/origins");
const authRoutes = require("./routes/authRoutes");
const analyzerRoutes = require("./routes/analyzerRoutes");
const chatRoutes = require("./routes/chatRoutes");
const imageRoutes = require("./routes/imageRoutes");
const { errorMiddleware, notFound } = require("./middleware/errorMiddleware");
const { verifyRequestOrigin } = require("./middleware/originMiddleware");

const app = express();
const frontendPath = path.resolve(__dirname, "..", "frontend");
const allowedOrigins = getAllowedOrigins();

app.disable("x-powered-by");
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use(
  cors({
    credentials: true,
    origin(origin, callback) {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
  }),
);
app.use(express.json({ limit: "1mb" }));
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store");
  next();
});
app.use("/api", verifyRequestOrigin);

app.get("/api/health", (req, res) => {
  const databaseStates = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  const database = process.env.MONGODB_URI
    ? databaseStates[mongoose.connection.readyState] || "unknown"
    : "not_configured";

  res.json({
    status: "ok",
    service: "brandai-api",
    database,
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/analyzer", analyzerRoutes);
app.use("/api/analysis", analyzerRoutes);
app.use("/api/chat", chatRoutes);
app.use("/api/images", imageRoutes);
app.use(express.static(frontendPath));
app.use(notFound);
app.use(errorMiddleware);

function getPort() {
  const port = Number(process.env.PORT || 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new RangeError("PORT must be an integer between 1 and 65535.");
  }

  return port;
}

function listen(port) {
  return new Promise((resolve, reject) => {
    const server = app.listen(port);
    const handleError = (error) => {
      server.removeListener("listening", handleListening);
      reject(error);
    };
    const handleListening = () => {
      server.removeListener("error", handleError);
      resolve(server);
    };

    server.once("error", handleError);
    server.once("listening", handleListening);
  });
}

async function startServer() {
  const port = getPort();
  await connectDB();
  const server = await listen(port);
  console.info(`BrandAI API listening on port ${port}.`);

  let isShuttingDown = false;
  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    console.info(`${signal} received; closing the API server.`);

    server.close(async (error) => {
      if (error) {
        console.error("Failed to close the HTTP server cleanly.", error);
        process.exitCode = 1;
      }

      try {
        await mongoose.disconnect();
      } catch (disconnectError) {
        console.error("Failed to disconnect from MongoDB cleanly.", disconnectError);
        process.exitCode = 1;
      }
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  server.on("error", (error) => {
    console.error("The HTTP server encountered an error.", error);
    process.exitCode = 1;
    shutdown("SERVER_ERROR");
  });

  return server;
}

if (require.main === module) {
  startServer().catch(async (error) => {
    console.error("BrandAI API startup failed.", error);
    try {
      await mongoose.disconnect();
    } catch (disconnectError) {
      console.error("Failed to disconnect from MongoDB after startup failure.", disconnectError);
    }
    process.exitCode = 1;
  });
}

module.exports = { app, startServer };

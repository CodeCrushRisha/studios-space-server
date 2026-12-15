import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import dns from "node:dns/promises";
import "dotenv/config";
import { connectToMongoDB, getDb } from "./db.js";
import authRoutes from "./routes/auth.js";
import studioRoutes from "./routes/studios.js";
import bookingRoutes from "./routes/booking.js";
import wishlistRoutes from "./routes/wishlist.js";
import uploadRoutes from "./routes/upload.js";

// Use public DNS so MongoDB Atlas SRV records resolve reliably.
dns.setServers(["1.1.1.1", "8.8.8.8"]);

const app = express();

// ---------------------------------------------------------------------------
// CORS Configuration - Enhanced for Vercel Production
// ---------------------------------------------------------------------------
const allowedOrigins = new Set([
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
  "https://studios-space-murex.vercel.app", // আপনার প্রোডাকশন ডোমেইন
]);

// Add CLIENT_URL from environment variables (comma separated)
if (process.env.CLIENT_URL) {
  const originsFromEnv = process.env.CLIENT_URL.split(",").map(url => url.trim().replace(/\/+$/, ""));
  originsFromEnv.forEach(origin => {
    if (origin) allowedOrigins.add(origin);
  });
}

app.use(
  cors({
    credentials: true, // Cookie পাঠানোর জন্য অত্যন্ত জরুরি
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
    origin: function (origin, callback) {
      // Postman বা Server-to-Server রিকোয়েস্টের জন্য (origin = undefined)
      if (!origin) return callback(null, true);
      
      // যদি অনুমোদিত তালিকায় থাকে
      if (allowedOrigins.has(origin)) {
        return callback(null, true);
      }
      
      // এরর লগ করে রিকোয়েস্ট ব্লক করা
      console.error("CORS blocked origin:", origin);
      return callback(new Error("Not allowed by CORS"));
    },
  })
);

// Pre-flight requests handle করা
app.options("*", cors());

// 16mb JSON limit so base64 image uploads (≈10MB decoded) fit comfortably.
app.use(express.json({ limit: "16mb" }));
app.use(cookieParser());

// ---------------------------------------------------------------------------
// Database Connection Middleware for Vercel
// ---------------------------------------------------------------------------
app.use(async (req, res, next) => {
  try {
    await connectToMongoDB();
  } catch (err) {
    console.error("DB Connection Error:", err.message);
  }
  next();
});

// ---------------------------------------------------------------------------
// Basic routes
// ---------------------------------------------------------------------------
app.get("/", (req, res) => {
  res.send("Hello World");
});

// Health check
app.get("/api/health", (req, res) => {
  let database = "disconnected";
  try {
    getDb();
    database = "connected";
  } catch {
    database = "disconnected";
  }
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database,
  });
});

app.get("/health", (req, res) => {
  let database = "disconnected";
  try {
    getDb();
    database = "connected";
  } catch {
    database = "disconnected";
  }
  res.json({
    status: "ok",
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    database,
  });
});

app.post("/add-destination", (req, res) => {
  res.send("Destination added successfully");
});

// ---------------------------------------------------------------------------
// API routes
// ---------------------------------------------------------------------------
app.use("/api/auth", authRoutes);
app.use("/api/studios", studioRoutes);
app.use("/api/bookings", bookingRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/upload", uploadRoutes);

// ---------------------------------------------------------------------------
// 404 + Error Handling
// ---------------------------------------------------------------------------
app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use((err, req, res, next) => {
  // CORS এরর হ্যান্ডেল করা
  if (err.message === "Not allowed by CORS") {
    return res.status(403).json({ error: "CORS blocked" });
  }
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid request body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload too large" });
  }
  if (err.status === 503) {
    return res.status(503).json({ error: "Database not connected" });
  }
  console.error(err);
  res.status(err.status || 500).json({ error: "Internal server error" });
});

// ---------------------------------------------------------------------------
// Vercel Deployment Configuration
// ---------------------------------------------------------------------------
export default app;

// Local Development Server (Vercel-এ এটি রান হবে না)
if (process.env.NODE_ENV !== "production") {
  const PORT = Number(process.env.PORT) || 8000;
  connectToMongoDB()
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
      });
    })
    .catch((err) => {
      console.error("MongoDB connection failed:", err.message);
      app.listen(PORT, () => {
        console.log(`Server is running on port ${PORT} (without DB)`);
      });
    });
}
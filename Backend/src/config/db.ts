import mongoose from "mongoose";

let listenersBound = false;
let connecting: Promise<boolean> | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

export function isDatabaseConnected(): boolean {
  return mongoose.connection.readyState === 1;
}

function bindListeners(): void {
  if (listenersBound) {
    return;
  }
  listenersBound = true;

  mongoose.connection.on("connected", () => {
    console.log(
      `Connected to MongoDB database: ${mongoose.connection.name || "unknown"}`
    );
  });

  mongoose.connection.on("disconnected", () => {
    if (mongoose.connection.readyState === 1) {
      return;
    }
    console.error("MongoDB disconnected");
    scheduleReconnect();
  });

  mongoose.connection.on("error", (error) => {
    console.error(
      "MongoDB connection error:",
      error instanceof Error ? error.message : "Unknown error"
    );
  });
}

function scheduleReconnect(): void {
  if (reconnectTimer || isDatabaseConnected()) {
    return;
  }

  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    void ensureDatabaseConnected();
  }, 3000);
}

async function connectOnce(): Promise<boolean> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new Error("MONGODB_URI is not set");
  }

  mongoose.set("strictQuery", true);
  bindListeners();

  if (isDatabaseConnected()) {
    return true;
  }

  const options = {
    serverSelectionTimeoutMS: 12000,
  };

  try {
    await mongoose.connect(uri, { ...options, family: 4 });
  } catch {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect().catch(() => undefined);
    }
    await mongoose.connect(uri, options);
  }

  return isDatabaseConnected();
}

export async function ensureDatabaseConnected(): Promise<boolean> {
  if (isDatabaseConnected()) {
    return true;
  }

  if (!connecting) {
    connecting = connectOnce()
      .catch((error) => {
        console.error(
          "Failed to connect to MongoDB. Auth and chat history will be unavailable until the connection succeeds."
        );
        console.error(
          error instanceof Error ? error.message : "Unknown database error"
        );
        scheduleReconnect();
        return false;
      })
      .finally(() => {
        connecting = null;
      });
  }

  return connecting;
}

export async function connectDatabase(): Promise<void> {
  const ok = await ensureDatabaseConnected();
  if (!ok) {
    throw new Error("Could not connect to MongoDB");
  }
}

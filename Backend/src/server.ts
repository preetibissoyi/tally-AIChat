import "./config/env";
import { ensureDatabaseConnected } from "./config/db";
import app from "./app";

const PORT = Number(process.env.PORT) || 3000;

async function start(): Promise<void> {
  const connected = await ensureDatabaseConnected();
  if (!connected) {
    console.error(
      "Starting without MongoDB. Sign-in and chat history will retry connecting in the background."
    );
  }

  app.listen(PORT, () => {
    console.log(`AI chatbot backend running at http://localhost:${PORT}`);
  });
}

void start();

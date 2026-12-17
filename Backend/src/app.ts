import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import chatRoutes from "./modules/chat/chat.routes";
import authRoutes from "./modules/auth/auth.routes";
import conversationRoutes from "./modules/conversations/conversation.routes";
import { generateOpenAIResponse } from "./infrastructure/openai/openai.service";
import { isTallyReady } from "./infrastructure/tally/connector";
import { errorHandler } from "./middleware/errorHandler";

const app = express();
const frontendOrigin =
  process.env.FRONTEND_ORIGIN?.trim() || "http://localhost:5173";

app.use(
  cors({
    origin: frontendOrigin,
    credentials: true,
  })
);
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/api/health", async (_req, res) => {
  res.status(200).json({
    success: true,
    message: "AI chatbot backend is running",
    tally: {
      ready: await isTallyReady(),
    },
  });
});

app.get("/api/test-openai", async (_req, res) => {
  try {
    const reply = await generateOpenAIResponse(
      "Reply with: OpenAI API connection successful!"
    );

    res.status(200).json({
      success: true,
      reply,
    });
  } catch (error) {
    console.error("OpenAI test error:", error);

    res.status(500).json({
      success: false,
      message: "OpenAI API test failed. Check the backend terminal.",
    });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/conversations", conversationRoutes);
app.use("/api/chat", chatRoutes);

app.use(errorHandler);

export default app;

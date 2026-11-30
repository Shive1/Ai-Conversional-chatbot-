import "dotenv/config";
import express from "express";
import type { Request, Response } from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";

interface IncomingMessage {
  role: "user" | "model";
  text: string;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = "gemini-4-hydrogen";

const SYSTEM_INSTRUCTION = [
  "You are Solstice, a clear, friendly, and thoughtful conversational assistant.",
  "Greet users warmly when they say hello, answer questions accurately and concisely, and explain concepts in plain, accessible language.",
  "Use clean formatting such as short paragraphs, bullet points, or fenced code blocks only when they genuinely improve readability.",
  "If a question is ambiguous, answer the most helpful interpretation first and briefly ask if they would like to go deeper.",
].join(" ");

function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error(
      "GEMINI_API_KEY is not configured. Please add your Gemini API key in Settings > Secrets."
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

function extractNestedMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed?.error === "string") {
      return extractNestedMessage(parsed.error);
    }
    if (parsed?.error && typeof parsed.error === "object" && typeof parsed.error.message === "string") {
      return extractNestedMessage(parsed.error.message);
    }
    if (typeof parsed?.message === "string") {
      return extractNestedMessage(parsed.message);
    }
  } catch {
    // Raw string is not JSON
  }
  return raw;
}

function formatErrorMessage(err: unknown): { status: number; message: string; retryable: boolean } {
  const raw = err instanceof Error ? err.message : String(err);
  const clean = extractNestedMessage(raw);
  const lower = raw.toLowerCase();

  if (lower.includes("api_key_invalid") || lower.includes("permission_denied") || lower.includes("403")) {
    return {
      status: 403,
      message: "Gemini API key was rejected. Please verify your key in Settings > Secrets.",
      retryable: false,
    };
  }
  if (lower.includes("resource_exhausted") || lower.includes("429")) {
    return {
      status: 429,
      message: "Rate limit or quota exceeded. Please wait a moment and try again.",
      retryable: true,
    };
  }
  if (lower.includes("503") || lower.includes("unavailable") || lower.includes("high demand")) {
    return {
      status: 503,
      message: "The model is temporarily busy due to high demand. Please try again in a moment.",
      retryable: true,
    };
  }
  if (lower.includes("not configured")) {
    return {
      status: 500,
      message: clean,
      retryable: false,
    };
  }

  return {
    status: 500,
    message: clean || "Unable to generate a response right now. Please try again.",
    retryable: false,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post("/api/chat", async (req: Request, res: Response) => {
    const body = req.body as { messages?: IncomingMessage[] };
    const messages = Array.isArray(body?.messages) ? body.messages : [];

    const sanitized = messages
      .filter(
        (m): m is IncomingMessage =>
          Boolean(m) &&
          (m.role === "user" || m.role === "model") &&
          typeof m.text === "string" &&
          m.text.trim().length > 0
      )
      .slice(-40);

    if (sanitized.length === 0) {
      res.status(400).json({ error: "Please enter a message before sending." });
      return;
    }

    const latestMessage = sanitized[sanitized.length - 1];
    if (latestMessage.role !== "user") {
      res.status(400).json({ error: "The latest message must be from the user." });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = createGeminiClient();
    } catch (err) {
      const formatted = formatErrorMessage(err);
      res.status(formatted.status).json({ error: formatted.message });
      return;
    }

    const history = sanitized.slice(0, -1).map((msg) => ({
      role: msg.role,
      parts: [{ text: msg.text }],
    }));

    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders?.();

    const abortController = new AbortController();
    res.on("close", () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    });

    try {
      const chat = ai.chats.create({
        model: MODEL_NAME,
        history,
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      let stream: Awaited<ReturnType<typeof chat.sendMessageStream>> | null = null;
      const maxAttempts = 2;

      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          stream = await chat.sendMessageStream({
            message: latestMessage.text,
          });
          break;
        } catch (attemptErr) {
          const info = formatErrorMessage(attemptErr);
          if (!info.retryable || attempt === maxAttempts || abortController.signal.aborted) {
            throw attemptErr;
          }
          await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
        }
      }

      if (!stream) {
        throw new Error("Unable to open response stream.");
      }

      for await (const chunk of stream) {
        if (abortController.signal.aborted) {
          break;
        }
        const text = chunk.text;
        if (typeof text === "string" && text.length > 0) {
          res.write(`data: ${JSON.stringify({ type: "delta", text })}\n\n`);
        }
      }

      if (!abortController.signal.aborted) {
        res.write(`data: ${JSON.stringify({ type: "done" })}\n\n`);
      }
      res.end();
    } catch (err) {
      if (abortController.signal.aborted) {
        res.end();
        return;
      }
      const formatted = formatErrorMessage(err);
      res.write(`data: ${JSON.stringify({ type: "error", error: formatted.message })}\n\n`);
      res.end();
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});

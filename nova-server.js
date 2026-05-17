// nova-server.js — Amazon Nova 2 Sonic backend for Eden Novel
// Runs at project root on port NOVA_SERVER_PORT (default 3001)
// Auth: BEDROCK_API_KEY secret (Bearer token) — no AWS IAM keys needed

const express = require("express");
const { createServer } = require("http");
const { Server } = require("socket.io");
const cors = require("cors");
const { v4: uuidv4 } = require("uuid");

// ===== BEDROCK AUTH — set bearer token env var =====
process.env.AWS_BEARER_TOKEN_BEDROCK = process.env.BEDROCK_API_KEY;

const {
  BedrockRuntimeClient,
  InvokeModelWithBidirectionalStreamCommand,
} = require("@aws-sdk/client-bedrock-runtime");

const MODEL_ID = "amazon.nova-2-sonic-v1:0";
const REGION = "us-east-1";

// ===== Express + Socket.IO =====
const app = express();
app.use(cors({ origin: "*" }));
app.use(express.json({ limit: "10mb" }));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  maxHttpBufferSize: 10 * 1024 * 1024,
  path: "/nova/socket.io",
});

// ===== Health check =====
app.get("/nova/health", (req, res) => {
  res.json({
    status: "ok",
    model: MODEL_ID,
    region: REGION,
    keyConfigured: !!process.env.BEDROCK_API_KEY,
  });
});

// ===== Key guard middleware for Nova routes =====
function requireBedrockKey(req, res, next) {
  if (!process.env.BEDROCK_API_KEY) {
    return res.status(401).json({
      error: "BEDROCK_API_KEY not configured. Enter your Amazon Bedrock API key in the Nova provider setup screen.",
    });
  }
  next();
}

// ===== Runtime key update (dev convenience) =====
app.post("/nova/set-key", (req, res) => {
  const { key } = req.body;
  if (key && key.startsWith("ABSK")) {
    process.env.AWS_BEARER_TOKEN_BEDROCK = key;
    process.env.BEDROCK_API_KEY = key;
    console.log("[Nova] API key updated at runtime");
    res.json({ ok: true });
  } else {
    res.status(400).json({ error: "Invalid key format — must start with ABSK" });
  }
});

// ===== Create BedrockRuntimeClient with bearer token middleware =====
function createBedrockClient() {
  const client = new BedrockRuntimeClient({ region: REGION });

  client.middlewareStack.add(
    (next) => async (args) => {
      if (args.request && args.request.headers && process.env.BEDROCK_API_KEY) {
        args.request.headers["Authorization"] =
          `Bearer ${process.env.BEDROCK_API_KEY}`;
        delete args.request.headers["X-Amz-Security-Token"];
      }
      return next(args);
    },
    { step: "sign", priority: "high", name: "bedrockBearerTokenMiddleware" }
  );

  return client;
}

// ===== TTS: Text → base64 PCM audio chunks =====
async function textToAudio(text, systemPrompt) {
  const client = createBedrockClient();
  const promptName = uuidv4();
  const textContentName = uuidv4();
  const sysContentName = uuidv4();
  const audioChunks = [];

  const events = [
    JSON.stringify({
      event: {
        sessionStart: {
          inferenceConfiguration: { maxTokens: 1024, topP: 0.9, temperature: 0.7 },
        },
      },
    }),
    JSON.stringify({
      event: {
        promptStart: {
          promptName,
          textOutputConfiguration: { mediaType: "text/plain" },
          audioOutputConfiguration: {
            mediaType: "audio/lpcm",
            sampleRateHertz: 24000,
            sampleSizeBits: 16,
            channelCount: 1,
            voiceId: "matthew",
            encoding: "base64",
            audioType: "SPEECH",
          },
        },
      },
    }),
    JSON.stringify({
      event: {
        contentStart: {
          promptName,
          contentName: sysContentName,
          type: "TEXT",
          interactive: false,
          role: "SYSTEM",
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    }),
    JSON.stringify({
      event: {
        textInput: {
          promptName,
          contentName: sysContentName,
          content:
            systemPrompt ||
            "You are a narrator reading story text aloud. Read the text exactly as given, with appropriate emotion and pacing.",
        },
      },
    }),
    JSON.stringify({ event: { contentEnd: { promptName, contentName: sysContentName } } }),
    JSON.stringify({
      event: {
        contentStart: {
          promptName,
          contentName: textContentName,
          type: "TEXT",
          interactive: false,
          role: "USER",
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    }),
    JSON.stringify({
      event: { textInput: { promptName, contentName: textContentName, content: text } },
    }),
    JSON.stringify({ event: { contentEnd: { promptName, contentName: textContentName } } }),
    JSON.stringify({ event: { promptEnd: { promptName } } }),
    JSON.stringify({ event: { sessionEnd: {} } }),
  ];

  async function* generateEvents() {
    for (const e of events) {
      yield { chunk: { bytes: Buffer.from(e) } };
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  const command = new InvokeModelWithBidirectionalStreamCommand({
    modelId: MODEL_ID,
    body: generateEvents(),
  });

  const response = await client.send(command);
  for await (const chunk of response.body) {
    if (chunk.chunk?.bytes) {
      const data = JSON.parse(Buffer.from(chunk.chunk.bytes).toString("utf8"));
      if (data?.event?.audioOutput?.content) {
        audioChunks.push(data.event.audioOutput.content);
      }
    }
  }

  return audioChunks;
}

// ===== POST /nova/tts — bubble text → audio =====
app.post("/nova/tts", requireBedrockKey, async (req, res) => {
  const { text, speaker, isNarrator } = req.body;
  if (!text) return res.status(400).json({ error: "text is required" });

  try {
    const systemPrompt = isNarrator
      ? "You are a story narrator. Read the following narrative text with a calm, dramatic tone."
      : `You are voice acting the character "${speaker || "a character"}". Read their dialogue naturally.`;

    const audioChunks = await textToAudio(text.slice(0, 1000), systemPrompt);
    res.json({ audioChunks });
  } catch (err) {
    console.error("[Nova TTS] Error:", err.message);
    res.status(500).json({ error: err.message });
  }
});

// ===== POST /nova/generate — SSE story generation =====
app.post("/nova/generate", requireBedrockKey, async (req, res) => {
  const { systemPrompt, userPrompt } = req.body;

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const client = createBedrockClient();
  const promptName = uuidv4();
  const sysContentName = uuidv4();
  const userContentName = uuidv4();

  const events = [
    JSON.stringify({
      event: {
        sessionStart: {
          inferenceConfiguration: { maxTokens: 2000, topP: 0.9, temperature: 0.7 },
        },
      },
    }),
    JSON.stringify({
      event: {
        promptStart: {
          promptName,
          textOutputConfiguration: { mediaType: "text/plain" },
        },
      },
    }),
    JSON.stringify({
      event: {
        contentStart: {
          promptName,
          contentName: sysContentName,
          type: "TEXT",
          interactive: false,
          role: "SYSTEM",
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    }),
    JSON.stringify({
      event: { textInput: { promptName, contentName: sysContentName, content: systemPrompt } },
    }),
    JSON.stringify({ event: { contentEnd: { promptName, contentName: sysContentName } } }),
    JSON.stringify({
      event: {
        contentStart: {
          promptName,
          contentName: userContentName,
          type: "TEXT",
          interactive: false,
          role: "USER",
          textInputConfiguration: { mediaType: "text/plain" },
        },
      },
    }),
    JSON.stringify({
      event: { textInput: { promptName, contentName: userContentName, content: userPrompt } },
    }),
    JSON.stringify({ event: { contentEnd: { promptName, contentName: userContentName } } }),
    JSON.stringify({ event: { promptEnd: { promptName } } }),
    JSON.stringify({ event: { sessionEnd: {} } }),
  ];

  async function* makeEvents() {
    for (const e of events) {
      yield { chunk: { bytes: Buffer.from(e) } };
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  try {
    const command = new InvokeModelWithBidirectionalStreamCommand({
      modelId: MODEL_ID,
      body: makeEvents(),
    });
    const response = await client.send(command);

    for await (const chunk of response.body) {
      if (chunk.chunk?.bytes) {
        const data = JSON.parse(Buffer.from(chunk.chunk.bytes).toString("utf8"));
        if (data?.event?.textOutput?.content) {
          res.write(
            `data: ${JSON.stringify({ choices: [{ delta: { content: data.event.textOutput.content } }] })}\n\n`
          );
        }
      }
    }

    res.write("data: [DONE]\n\n");
    res.end();
  } catch (err) {
    console.error("[Nova Generate] Error:", err.message);
    res.write(`data: ${JSON.stringify({ error: err.message })}\n\n`);
    res.end();
  }
});

// ===== Socket.IO — story generation with audio =====
io.on("connection", (socket) => {
  console.log("[Nova] Client connected:", socket.id);

  socket.on("nova:generate", async ({ systemPrompt, userPrompt, sessionId }) => {
    const client = createBedrockClient();
    const promptName = uuidv4();
    const sysContentName = uuidv4();
    const userContentName = uuidv4();
    let fullText = "";

    const events = [
      JSON.stringify({
        event: {
          sessionStart: {
            inferenceConfiguration: { maxTokens: 2000, topP: 0.9, temperature: 0.7 },
          },
        },
      }),
      JSON.stringify({
        event: {
          promptStart: {
            promptName,
            textOutputConfiguration: { mediaType: "text/plain" },
            audioOutputConfiguration: {
              mediaType: "audio/lpcm",
              sampleRateHertz: 24000,
              sampleSizeBits: 16,
              channelCount: 1,
              voiceId: "matthew",
              encoding: "base64",
              audioType: "SPEECH",
            },
          },
        },
      }),
      JSON.stringify({
        event: {
          contentStart: {
            promptName,
            contentName: sysContentName,
            type: "TEXT",
            interactive: false,
            role: "SYSTEM",
            textInputConfiguration: { mediaType: "text/plain" },
          },
        },
      }),
      JSON.stringify({
        event: { textInput: { promptName, contentName: sysContentName, content: systemPrompt } },
      }),
      JSON.stringify({ event: { contentEnd: { promptName, contentName: sysContentName } } }),
      JSON.stringify({
        event: {
          contentStart: {
            promptName,
            contentName: userContentName,
            type: "TEXT",
            interactive: false,
            role: "USER",
            textInputConfiguration: { mediaType: "text/plain" },
          },
        },
      }),
      JSON.stringify({
        event: { textInput: { promptName, contentName: userContentName, content: userPrompt } },
      }),
      JSON.stringify({ event: { contentEnd: { promptName, contentName: userContentName } } }),
      JSON.stringify({ event: { promptEnd: { promptName } } }),
      JSON.stringify({ event: { sessionEnd: {} } }),
    ];

    async function* generateEvents() {
      for (const e of events) {
        yield { chunk: { bytes: Buffer.from(e) } };
        await new Promise((r) => setTimeout(r, 20));
      }
    }

    const command = new InvokeModelWithBidirectionalStreamCommand({
      modelId: MODEL_ID,
      body: generateEvents(),
    });

    try {
      const response = await client.send(command);
      for await (const chunk of response.body) {
        if (chunk.chunk?.bytes) {
          const data = JSON.parse(Buffer.from(chunk.chunk.bytes).toString("utf8"));
          if (data?.event?.textOutput?.content) {
            fullText += data.event.textOutput.content;
            socket.emit("nova:token", { token: data.event.textOutput.content, sessionId });
          }
          if (data?.event?.audioOutput?.content) {
            socket.emit("nova:audio", { audioBase64: data.event.audioOutput.content, sessionId });
          }
        }
      }
      socket.emit("nova:done", { fullText, sessionId });
    } catch (err) {
      console.error("[Nova Generate WS] Error:", err.message);
      socket.emit("nova:error", { error: err.message, sessionId });
    }
  });

  socket.on("disconnect", () => {
    console.log("[Nova] Client disconnected:", socket.id);
  });
});

// ===== Start =====
const PORT = process.env.NOVA_SERVER_PORT || 3001;
httpServer.listen(PORT, () => {
  console.log(`[Nova Server] Running on port ${PORT}`);
  console.log(`[Nova Server] Model: ${MODEL_ID} | Region: ${REGION}`);
  console.log(`[Nova Server] API Key configured: ${!!process.env.BEDROCK_API_KEY}`);
});

import { Router, type IRouter, type Request, type Response } from "express";
import { MongoClient, ServerApiVersion } from "mongodb";

const router: IRouter = Router();

let client: MongoClient | null = null;

async function getDb() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI not set");
  if (!client) {
    client = new MongoClient(process.env.MONGODB_URI as string, {
      serverApi: { version: ServerApiVersion.v1, strict: true, deprecationErrors: true },
    });
    await client.connect();
  }
  return client.db("eden_novel");
}

function param(req: Request, key: string): string {
  const v = req.params[key];
  return Array.isArray(v) ? v[0] : v;
}

// Health check
router.get("/mongo/status", async (_req: Request, res: Response) => {
  try {
    await getDb();
    res.json({ status: "connected" });
  } catch (e) {
    res.status(503).json({ status: "disconnected", error: (e as Error).message });
  }
});

// Save or update a novel
router.post("/mongo/novel/:novelId", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const data = { ...req.body as object, novel_id: novelId, synced_at: Date.now() };
    await db.collection("novels").updateOne({ novel_id: novelId }, { $set: data }, { upsert: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// Get a novel
router.get("/mongo/novel/:novelId", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const doc = await db.collection("novels").findOne({ novel_id: novelId });
    if (!doc) {
      res.status(404).json({ error: "not found" });
      return;
    }
    res.json(doc);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// Save or update a chapter
router.post("/mongo/chapter/:novelId/:chapterNumber", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const chapterNumber = parseInt(param(req, "chapterNumber"));
    const data = { ...req.body as object, novel_id: novelId, chapter_number: chapterNumber, synced_at: Date.now() };
    await db.collection("chapters").updateOne(
      { novel_id: novelId, chapter_number: chapterNumber },
      { $set: data },
      { upsert: true }
    );
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// Get all chapters for a novel
router.get("/mongo/chapters/:novelId", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const docs = await db.collection("chapters").find({ novel_id: novelId }).sort({ chapter_number: 1 }).toArray();
    res.json(docs);
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

// Save progression state
router.post("/mongo/progression/:novelId", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const data = { ...req.body as object, novel_id: novelId, synced_at: Date.now() };
    await db.collection("progression").updateOne({ novel_id: novelId }, { $set: data }, { upsert: true });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

interface SyncBody {
  novel?: Record<string, unknown>;
  chapters?: Record<string, unknown>[];
  characters?: Record<string, unknown>[];
  progression?: Record<string, unknown>;
  skills?: Record<string, unknown>[];
  worldState?: Record<string, unknown>;
}

// Batch sync — full novel snapshot
router.post("/mongo/sync/:novelId", async (req: Request, res: Response) => {
  try {
    const db = await getDb();
    const novelId = parseInt(param(req, "novelId"));
    const { novel, chapters, characters, progression, skills, worldState } = req.body as SyncBody;

    const ops: Promise<unknown>[] = [];

    if (novel) {
      ops.push(db.collection("novels").updateOne(
        { novel_id: novelId },
        { $set: { ...novel, novel_id: novelId, synced_at: Date.now() } },
        { upsert: true }
      ));
    }
    if (chapters?.length) {
      for (const ch of chapters) {
        ops.push(db.collection("chapters").updateOne(
          { novel_id: novelId, chapter_number: ch["chapter_number"] },
          { $set: { ...ch, novel_id: novelId, synced_at: Date.now() } },
          { upsert: true }
        ));
      }
    }
    if (characters?.length) {
      ops.push(db.collection("characters").updateOne(
        { novel_id: novelId },
        { $set: { novel_id: novelId, characters, synced_at: Date.now() } },
        { upsert: true }
      ));
    }
    if (progression) {
      ops.push(db.collection("progression").updateOne(
        { novel_id: novelId },
        { $set: { ...progression, novel_id: novelId, skills: skills ?? [], synced_at: Date.now() } },
        { upsert: true }
      ));
    }
    if (worldState) {
      ops.push(db.collection("world_state").updateOne(
        { novel_id: novelId },
        { $set: { ...worldState, novel_id: novelId, synced_at: Date.now() } },
        { upsert: true }
      ));
    }

    await Promise.all(ops);
    res.json({ ok: true, synced: ops.length });
  } catch (e) {
    res.status(500).json({ error: (e as Error).message });
  }
});

export default router;

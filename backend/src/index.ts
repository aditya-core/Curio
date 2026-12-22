import 'dotenv/config';
import express from 'express';
import cors from 'cors';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check — Milestone 2 verification: GET /health → {"status":"ok"}
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'curio-backend', version: '0.1.0' });
});

// Chat endpoint — full RAG implementation lands in Milestone 2/3.
// For now: echo stub so the mobile app can be wired and tested end-to-end.
app.post('/api/chat', (req, res) => {
  const { message } = req.body as { message?: string };
  if (!message || typeof message !== 'string' || !message.trim()) {
    return res.status(400).json({ error: 'message is required' });
  }
  res.json({
    answer: `Backend stub received: "${message.trim()}". Gemini + RAG wiring is Milestone 2 — this proves phone ↔ backend connectivity.`,
    sources: [],
    status: 'answered',
  });
});

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Curio backend listening on http://0.0.0.0:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

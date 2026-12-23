import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { chatRouter } from './routes/chat.js';

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check — Milestone 2 verification: GET /health → {"status":"ok"}
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'curio-backend', version: '0.1.0' });
});

// Chat endpoint — real Gemini wiring (Milestone 2). RAG lands in Milestone 3.
app.use(chatRouter);

const PORT = Number(process.env.PORT ?? 3000);
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Curio backend listening on http://0.0.0.0:${PORT}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

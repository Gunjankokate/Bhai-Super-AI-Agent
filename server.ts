import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import { invalidateAgentCache, runBhaiOrchestrator } from './lib/agent/orchestrator.ts';
import {
  addTasksToStudyPlan,
  deleteStudyTask,
  getAllStudents,
  getStudentById,
  recordModuleQuizAttempt,
  resetAllStudentData,
  toggleStudyTaskStatus,
} from './lib/db/store.ts';

const PORT = 3000;

const ChatRequestSchema = z.object({
  studentId: z.string().min(1),
  message: z.string().min(1).max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string(),
      })
    )
    .optional(),
  simulateFallback: z.boolean().optional(),
});

const AddPlanTasksSchema = z.object({
  studentId: z.string().min(1),
  tasks: z
    .array(
      z.object({
        title: z.string().min(1),
        subject: z.string().min(1),
        dueDate: z.string().min(1),
        dueLabel: z.string().min(1),
        durationMins: z.number().int().positive(),
        priority: z.enum(['critical', 'high', 'medium']),
        type: z.enum(['revision', 'quiz', 'pyq', 'notes', 'lab']),
      })
    )
    .min(1),
});

const ToggleTaskSchema = z.object({
  studentId: z.string().min(1),
  taskId: z.string().min(1),
});

const QuizAttemptSchema = z.object({
  studentId: z.string().min(1),
  moduleId: z.string().min(1),
  scorePercent: z.number().min(0).max(100),
});

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // -------------------------------------------------------------------------
  // API: Students & Snapshot
  // -------------------------------------------------------------------------
  app.get('/api/students', (_req, res) => {
    try {
      const students = getAllStudents();
      res.json({ students });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load students' });
    }
  });

  app.get('/api/students/:id', (req, res) => {
    const student = getStudentById(req.params.id);
    if (!student) {
      res.status(404).json({ error: 'Student not found' });
      return;
    }
    res.json({ student });
  });

  app.post('/api/students/reset', (_req, res) => {
    const students = resetAllStudentData();
    invalidateAgentCache();
    res.json({ students });
  });

  // -------------------------------------------------------------------------
  // API: Study Plan & Quiz Persistence Mutations
  // -------------------------------------------------------------------------
  app.post('/api/study-plan/add', (req, res) => {
    const parsed = AddPlanTasksSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid study plan payload', details: parsed.error.flatten() });
      return;
    }
    try {
      const { student, addedTasks } = addTasksToStudyPlan(
        parsed.data.studentId,
        parsed.data.tasks,
        true
      );
      invalidateAgentCache(parsed.data.studentId);
      res.json({ student, addedCount: addedTasks.length });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Mutation failed' });
    }
  });

  app.post('/api/study-plan/toggle', (req, res) => {
    const parsed = ToggleTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid toggle payload' });
      return;
    }
    try {
      const student = toggleStudyTaskStatus(parsed.data.studentId, parsed.data.taskId);
      invalidateAgentCache(parsed.data.studentId);
      res.json({ student });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Toggle failed' });
    }
  });

  app.post('/api/study-plan/delete', (req, res) => {
    const parsed = ToggleTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid delete payload' });
      return;
    }
    try {
      const student = deleteStudyTask(parsed.data.studentId, parsed.data.taskId);
      invalidateAgentCache(parsed.data.studentId);
      res.json({ student });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Delete failed' });
    }
  });

  app.post('/api/quiz/submit', (req, res) => {
    const parsed = QuizAttemptSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid quiz score payload' });
      return;
    }
    try {
      const student = recordModuleQuizAttempt(
        parsed.data.studentId,
        parsed.data.moduleId,
        parsed.data.scorePercent
      );
      invalidateAgentCache(parsed.data.studentId);
      res.json({ student });
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Quiz update failed' });
    }
  });

  // -------------------------------------------------------------------------
  // API: Bhai Agentic Orchestrator (SSE Streaming)
  // -------------------------------------------------------------------------
  app.post('/api/bhai', async (req, res) => {
    const parsed = ChatRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request body', details: parsed.error.flatten() });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (payload: unknown) => {
      if (!res.writableEnded) {
        res.write(`data: ${JSON.stringify(payload)}\n\n`);
      }
    };

    try {
      await runBhaiOrchestrator(parsed.data, (evt) => {
        sendEvent(evt);
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bhai orchestrator encountered an error.';
      sendEvent({ type: 'error', message: msg });
    } finally {
      if (!res.writableEnded) {
        res.end();
      }
    }
  });

  // -------------------------------------------------------------------------
  // Vite Middleware (Dev) or Static Assets (Prod)
  // -------------------------------------------------------------------------
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();

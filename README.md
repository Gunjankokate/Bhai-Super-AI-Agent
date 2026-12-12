# Bhai — BrainHeaters Mumbai University Study Orchestrator

**Bhai** is BrainHeaters' agentic Super-Agent tailored for **Mumbai University (R-2019 C-Scheme)** students. It connects student telemetry (Study Materials, Quizzes/Labs, Study Planner) with specialist AI agents (**Pluto** for notes, **Kabir** for MU QBanks/PYQs/VIVA IMPs, **Lilic** for deep concept doubts, and **Uzi** for Mumbai University ATKT & grace-mark rules) via Zod-validated tool calling, SSE streaming, automatic route fallback, and interactive persisted Action Cards.

---

## Architecture Diagram

```
+-------------------------------------------------------------------+
|               Responsive 2-Column Workspace (React)               |
|  Left: Chat with Bhai (SSE)     |  Right: Student Snapshot & Plan |
|  - 6 auto-filled starter prompts|  - Live Study Plan ("My Plan")  |
|  - Live tool-step pills         |  - Subject & Material Progress  |
|  - Clickable Action Cards       |  - Weak Modules (Quiz + Lab)    |
|  - Developer Trace Drawer       |  - Pluto / Kabir / Lilic Work   |
+---------------------------------+---------------------------------+
                                  |
                         POST /api/bhai (SSE)
                         POST /api/study-plan/*
                         POST /api/quiz/submit
                                  |
                                  v
+-------------------------------------------------------------------+
|           Bhai Agentic Orchestrator (lib/agent/orchestrator.ts)   |
|  - Primary: Bhai Core Engine (18s timeout)                        |
|  - Automatic Fallback: Bhai Fast Backup                           |
|  - Short-TTL Response Cache (60s, invalidated on DB mutation)     |
|  - Per-Turn Trace (tools, latency, tokens, cost, fallback, cache) |
+---------------------------------+---------------------------------+
                                  |
          +-----------------------+-----------------------+
          v                                               v
+-------------------------------+       +---------------------------+
|   Zod-Validated Agent Tools   |       |   Specialist Delegation   |
|      (lib/agent/tools.ts)     |       | (lib/agent/specialists.ts)|
| 1. get_student_progress       |       | - Uzi (MU ATKT & Grace)   |
| 2. get_weak_topics            |       | - Kabir (MU QBank & PYQs) |
| 3. get_agent_artifacts        |       | - Lilic (Concept Doubts)  |
| 4. get_study_plan             |       +---------------------------+
| 5. mutate_study_plan_or_      |
|    recommend_action           |
+---------------+---------------+
                |
                v
+-------------------------------+
|  Persisted JSON Store         |
|  (data/students-db.json)      |
| 3 Mumbai University personas: |
| Gunjan · Om · Nita            |
+-------------------------------+
```

---

## Quick Setup (< 3 Minutes)

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment:**
   Add your `GEMINI_API_KEY` to `.env` (see `.env.example`).

3. **Run the full-stack app:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`. Use the expandable **3-Persona Drag-and-Drop Selector** (`Gunjan`, `Om`, `Nita`) in the header to test immediately.

4. **Run Prompt/Tool Evals:**
   ```bash
   npm run eval
   ```

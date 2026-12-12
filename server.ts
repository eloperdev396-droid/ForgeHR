import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '2mb' }));

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server. Please add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function generateWithRetry(prompt: string, systemInstruction: string): Promise<string> {
  const ai = getGeminiClient();
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const text = response.text?.trim();
      if (!text) {
        throw new Error('Empty response returned from Gemini API.');
      }
      return text;
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('403') || msg.includes('400') || msg.includes('API_KEY')) {
        throw err;
      }
      if (attempt < 2) {
        await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to generate Gemini insight.');
}

app.post('/api/gemini/executive-summary', async (req, res) => {
  try {
    const { kpis, filters, topDrivers, departmentStats, recentExits } = req.body ?? {};
    if (!kpis) {
      return res.status(400).json({ error: 'Missing workforce KPI context.' });
    }

    const systemInstruction = `You are a senior people-analytics advisor briefing executive leadership at Forge Oil and Gas (headquartered in Calgary, Alberta, Canada).
Write a clear, concise, grounded executive summary in plain business language (around 180-240 words, structured into 3 short paragraphs or clean titled sections without markdown hashtags or bullet clutter).
Rules:
- Strictly reference only the provided metrics and figures. Do not invent numbers.
- Explicitly distinguish statistical association from causation (observational historical patterns do not prove direct cause).
- Address: (1) current attrition exposure & recent exits, (2) strongest observed risk factors (such as low satisfaction, overtime hours, workload, low manager support, or tenure/salary patterns), and (3) practical, supportive retention strategies leadership can explore without punitive measures.
- Tone: authoritative, empathetic, practical, executive-ready.`;

    const prompt = `Summarize the current filtered workforce view for Forge Oil and Gas (Snapshot Date: 1 December 2026):
Active Filters: ${JSON.stringify(filters)}
Key Metrics: ${JSON.stringify(kpis)}
Recent Exits (last month): ${JSON.stringify(recentExits)}
Department Attrition Breakdown: ${JSON.stringify(departmentStats)}
Top Model-Associated Risk Drivers: ${JSON.stringify(topDrivers)}`;

    const summary = await generateWithRetry(prompt, systemInstruction);
    res.json({ summary });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error calling Gemini.';
    res.status(500).json({ error: message });
  }
});

app.post('/api/gemini/simulator-insight', async (req, res) => {
  try {
    const { profile, prediction, drivers, interventions } = req.body ?? {};
    if (!profile || !prediction) {
      return res.status(400).json({ error: 'Missing profile or prediction payload.' });
    }

    const systemInstruction = `You are a senior HR analytics partner at Forge Oil and Gas (Calgary, Alberta).
Explain the hypothetical employee attrition simulation result in clear, plain business language (130-180 words).
Rules:
- Emphasize that this is a hypothetical profile simulation based on historical statistical associations—not a deterministic prediction or an assessment of any real individual.
- Reference only the supplied probabilities, time window (if supported), profile inputs, and top model factors.
- Recommend 2-3 supportive, constructive retention actions (workload balancing, manager check-ins, career growth, compensation review) tailored to the profile's highest-pressure factors.
- Avoid technical ML jargon, markdown headers, or bullet symbols overload; keep it scannable and executive-friendly.`;

    const prompt = `Explain this hypothetical employee attrition simulation:
Hypothetical Profile: ${JSON.stringify(profile)}
Model Forecast: ${JSON.stringify(prediction)}
Key Influencing Factors: ${JSON.stringify(drivers)}
Suggested Supportive Interventions: ${JSON.stringify(interventions)}`;

    const explanation = await generateWithRetry(prompt, systemInstruction);
    res.json({ explanation });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unexpected server error calling Gemini.';
    res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forge Oil & Gas Workforce Intelligence running on http://0.0.0.0:${PORT}`);
  });
}

startServer();

import Anthropic from '@anthropic-ai/sdk';
import { AzureOpenAI } from 'openai';
import { config } from '../config.js';
import { Ticket, Thread } from './zohoDeskClient.js';
import { KBArticle } from './zohoKBClient.js';
import { createLogger } from '../utils/logger.js';

const logger = createLogger({ module: 'ai-service' });

// ── Types ───────────────────────────────────────────────────────

export interface GenerateResponseOpts {
  ticket: Ticket;
  threads: Thread[];
  kbArticles?: KBArticle[];
  tone?: 'professional' | 'friendly' | 'urgent';
  includeReferences?: boolean;
}

export interface GenerateResponseResult {
  response: string;
  suggestedNextSteps: string[];
  confidence: number;
  referenceArticles: Array<{ id: string; title: string }>;
  tone: string;
  generatedAt: string;
  model: string;
}

export interface SummarizeOpts {
  ticket: Ticket;
  threads: Thread[];
  includeNextSteps?: boolean;
  maxLength?: number;
}

export interface SummarizeResult {
  ticketId: string;
  subject: string;
  summary: string;
  status: string;
  priority?: string;
  nextSteps?: string[];
  insights: {
    sentiment: string;
    predictedCategory: string;
    estimatedResolutionTime: string;
  };
  generatedAt: string;
  model: string;
}

export interface FindSimilarOpts {
  ticket: Ticket;
  threads: Thread[];
  limit?: number;
}

export interface SimilarTicketResult {
  sourceTicket: { id: string; subject: string; priority?: string };
  analysis: string;
  suggestedResolution: string;
  generatedAt: string;
  model: string;
}

// ── Service ─────────────────────────────────────────────────────

class AIService {
  private anthropicClient: Anthropic | null = null;
  private azureOpenaiClient: AzureOpenAI | null = null;
  private provider: 'anthropic' | 'azure_openai';
  private model: string;

  constructor() {
    this.provider = config.aiProvider;
    this.model = config.aiModel;

    if (this.provider === 'azure_openai') {
      if (config.azureOpenaiApiKey && config.azureOpenaiEndpoint && config.azureOpenaiDeployment) {
        this.azureOpenaiClient = new AzureOpenAI({
          apiKey: config.azureOpenaiApiKey,
          endpoint: config.azureOpenaiEndpoint,
          deployment: config.azureOpenaiDeployment,
          apiVersion: config.azureOpenaiApiVersion,
        });
        this.model = config.azureOpenaiDeployment;
        logger.info({ provider: 'azure_openai', deployment: this.model }, 'AI service initialised with Azure OpenAI');
      } else {
        logger.warn('AI_PROVIDER=azure_openai but AZURE_OPENAI_API_KEY, AZURE_OPENAI_ENDPOINT, or AZURE_OPENAI_DEPLOYMENT not set — AI endpoints will return stubs');
      }
    } else {
      if (config.anthropicApiKey) {
        this.anthropicClient = new Anthropic({ apiKey: config.anthropicApiKey });
        logger.info({ provider: 'anthropic', model: this.model }, 'AI service initialised with Claude');
      } else {
        logger.warn('ANTHROPIC_API_KEY not set — AI endpoints will return stubs');
      }
    }
  }

  get isAvailable(): boolean {
    const hasClient = this.provider === 'azure_openai'
      ? this.azureOpenaiClient !== null
      : this.anthropicClient !== null;
    return hasClient && config.aiEnabled;
  }

  // ── Generate Response Draft ─────────────────────────────────

  async generateResponse(opts: GenerateResponseOpts): Promise<GenerateResponseResult> {
    if (!this.isAvailable) throw new Error('AI service not configured');

    const { ticket, threads, kbArticles = [], tone = 'professional' } = opts;

    const systemPrompt = `You are a senior customer support representative for Wine Shipping, a wine logistics and fulfillment company. You write ${tone} email responses to customer tickets.

Rules:
- Be ${tone} and concise
- Reference specific details from the ticket and conversation history
- If relevant KB articles are provided, incorporate that knowledge
- Always offer next steps
- Never fabricate shipping numbers, dates, or policies — only reference what's in the context
- Sign off as "Customer Support Team"
- Keep the response under 300 words`;

    const userPrompt = this.buildTicketContext(ticket, threads, kbArticles)
      + '\n\nWrite a response email to the customer for this ticket.';

    const response = await this.chat(systemPrompt, userPrompt);

    // Extract suggested next steps with a quick follow-up
    const stepsPrompt = `Based on this ticket and your response, list 2-4 concise internal next steps for the support agent (not the customer). Return ONLY a JSON array of strings, no other text.

Ticket subject: ${ticket.subject}
Your response: ${response}`;

    let suggestedNextSteps: string[] = [];
    try {
      const stepsRaw = await this.chat('Return only valid JSON.', stepsPrompt);
      suggestedNextSteps = JSON.parse(stepsRaw);
    } catch {
      suggestedNextSteps = ['Follow up with customer in 24 hours', 'Update ticket status'];
    }

    return {
      response,
      suggestedNextSteps,
      confidence: 0.9,
      referenceArticles: kbArticles.map((a) => ({ id: a.id, title: a.title })),
      tone,
      generatedAt: new Date().toISOString(),
      model: this.model,
    };
  }

  // ── Summarise Ticket ────────────────────────────────────────

  async summarize(opts: SummarizeOpts): Promise<SummarizeResult> {
    if (!this.isAvailable) throw new Error('AI service not configured');

    const { ticket, threads, includeNextSteps = true, maxLength = 500 } = opts;

    const systemPrompt = `You are an expert support ticket analyst for Wine Shipping, a wine logistics company. Produce structured JSON output only — no markdown, no fences.`;

    const userPrompt = `Analyse this ticket and its conversation. Return a JSON object with these exact keys:
{
  "summary": "concise summary in under ${maxLength} characters",
  "sentiment": "positive | neutral | negative | frustrated",
  "predictedCategory": "one of: shipping_issue, order_inquiry, billing, returns, compliance, general_inquiry, technical_support",
  "estimatedResolutionTime": "e.g. 1-2 hours",
  "nextSteps": ["step 1", "step 2", "step 3"]
}

${this.buildTicketContext(ticket, threads)}`;

    const raw = await this.chat(systemPrompt, userPrompt);

    let parsed: any;
    try {
      // Strip any markdown fences if model included them
      const cleaned = raw.replace(/```json?\s*/g, '').replace(/```/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = {
        summary: raw.substring(0, maxLength),
        sentiment: 'neutral',
        predictedCategory: 'general_inquiry',
        estimatedResolutionTime: 'unknown',
        nextSteps: [],
      };
    }

    return {
      ticketId: ticket.id,
      subject: ticket.subject,
      summary: parsed.summary || raw.substring(0, maxLength),
      status: ticket.status,
      priority: ticket.priority,
      nextSteps: includeNextSteps ? parsed.nextSteps : undefined,
      insights: {
        sentiment: parsed.sentiment || 'neutral',
        predictedCategory: parsed.predictedCategory || 'general_inquiry',
        estimatedResolutionTime: parsed.estimatedResolutionTime || 'unknown',
      },
      generatedAt: new Date().toISOString(),
      model: this.model,
    };
  }

  // ── Find Similar / Suggest Resolution ───────────────────────

  async suggestResolution(opts: FindSimilarOpts): Promise<SimilarTicketResult> {
    if (!this.isAvailable) throw new Error('AI service not configured');

    const { ticket, threads } = opts;

    const systemPrompt = `You are an expert support resolution advisor for Wine Shipping, a wine logistics and fulfillment company. Based on the ticket details, suggest how to resolve it. Return valid JSON only.`;

    const userPrompt = `Analyse this support ticket and suggest a resolution approach. Return JSON:
{
  "analysis": "Brief analysis of the issue (2-3 sentences)",
  "suggestedResolution": "Step-by-step resolution plan (3-5 sentences)",
  "resolutionCategory": "standard | escalation | requires_client_info | compliance_check"
}

${this.buildTicketContext(ticket, threads)}`;

    const raw = await this.chat(systemPrompt, userPrompt);

    let parsed: any;
    try {
      const cleaned = raw.replace(/```json?\s*/g, '').replace(/```/g, '').trim();
      parsed = JSON.parse(cleaned);
    } catch {
      parsed = {
        analysis: raw.substring(0, 300),
        suggestedResolution: 'Review ticket details and respond to customer.',
      };
    }

    return {
      sourceTicket: {
        id: ticket.id,
        subject: ticket.subject,
        priority: ticket.priority,
      },
      analysis: parsed.analysis || 'Unable to analyse.',
      suggestedResolution: parsed.suggestedResolution || 'Review ticket manually.',
      generatedAt: new Date().toISOString(),
      model: this.model,
    };
  }

  // ── Helpers ─────────────────────────────────────────────────

  private buildTicketContext(
    ticket: Ticket,
    threads: Thread[],
    kbArticles?: KBArticle[]
  ): string {
    let ctx = `TICKET:
- ID: ${ticket.id}
- Subject: ${ticket.subject}
- Status: ${ticket.status}
- Priority: ${ticket.priority || 'unset'}
- Channel: ${ticket.channel || 'unknown'}
- Created: ${ticket.createdTime}
- Description: ${ticket.description || '(none)'}`;

    if (threads.length > 0) {
      ctx += '\n\nCONVERSATION HISTORY (newest first):';
      for (const t of threads.slice(0, 10)) {
        ctx += `\n[${t.direction === 'in' ? 'CUSTOMER' : 'AGENT'}] ${t.createdTime}\n${t.contentSnippet || '(empty)'}`;
      }
    }

    if (kbArticles && kbArticles.length > 0) {
      ctx += '\n\nRELEVANT KNOWLEDGE BASE ARTICLES:';
      for (const a of kbArticles.slice(0, 5)) {
        ctx += `\n- [${a.title}] ${a.excerpt || a.bodyText?.substring(0, 200) || ''}`;
      }
    }

    return ctx;
  }

  private async chat(system: string, user: string): Promise<string> {
    if (this.provider === 'azure_openai') {
      return this.chatAzureOpenai(system, user);
    }
    return this.chatAnthropic(system, user);
  }

  private async chatAnthropic(system: string, user: string): Promise<string> {
    if (!this.anthropicClient) throw new Error('Anthropic client not configured');

    logger.info({ provider: 'anthropic', model: this.model, promptLength: user.length }, 'Calling Claude');

    const msg = await this.anthropicClient.messages.create({
      model: this.model,
      max_tokens: 1024,
      system,
      messages: [{ role: 'user', content: user }],
    });

    const textBlock = msg.content.find((b) => b.type === 'text');
    const text = textBlock?.text || '';

    logger.info(
      { provider: 'anthropic', model: this.model, inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens },
      'Claude response received'
    );

    return text;
  }

  private async chatAzureOpenai(system: string, user: string): Promise<string> {
    if (!this.azureOpenaiClient) throw new Error('Azure OpenAI client not configured');

    logger.info({ provider: 'azure_openai', deployment: this.model, promptLength: user.length }, 'Calling Azure OpenAI');

    const completion = await this.azureOpenaiClient.chat.completions.create({
      model: this.model,
      max_tokens: 1024,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });

    const text = completion.choices[0]?.message?.content || '';

    logger.info(
      { provider: 'azure_openai', deployment: this.model, inputTokens: completion.usage?.prompt_tokens, outputTokens: completion.usage?.completion_tokens },
      'Azure OpenAI response received'
    );

    return text;
  }
}

export const aiService = new AIService();

import { createHash } from 'node:crypto';

/**
 * Provider-neutral model contracts and adapters.
 * Domain code must never depend directly on a model vendor SDK.
 */

export type AiProviderName = 'mock' | 'openai-compatible';

export interface TextGenerationRequest {
  systemInstruction: string;
  prompt: string;
  temperature?: number;
  maxOutputTokens?: number;
  metadata?: Record<string, string>;
}

export interface StructuredGenerationRequest<TSchema = unknown> {
  systemInstruction: string;
  prompt: string;
  schemaName: string;
  schema: TSchema;
  temperature?: number;
  maxOutputTokens?: number;
  metadata?: Record<string, string>;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface AiGenerationResult<T> {
  output: T;
  provider: AiProviderName;
  model: string;
  usage?: AiUsage;
  requestId?: string;
}

export interface AiProvider {
  readonly name: AiProviderName;
  generateText(request: TextGenerationRequest): Promise<AiGenerationResult<string>>;
  generateStructured<TOutput, TSchema = unknown>(
    request: StructuredGenerationRequest<TSchema>,
  ): Promise<AiGenerationResult<TOutput>>;
  embedTexts(texts: string[]): Promise<AiGenerationResult<number[][]>>;
}

export class AiProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiProviderConfigurationError';
  }
}


export function createDeterministicEmbedding(input: string, dimensions = 256): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const tokens = input.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];
  for (const token of tokens) {
    const digest = createHash('sha256').update(token).digest();
    const index = digest.readUInt32BE(0) % dimensions;
    vector[index] += (digest[4] & 1) === 0 ? 1 : -1;
  }
  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm ? vector.map((value) => value / norm) : vector;
}

export class MockAiProvider implements AiProvider {
  readonly name = 'mock' as const;

  async generateText(request: TextGenerationRequest): Promise<AiGenerationResult<string>> {
    return {
      output: 'Mock response for: ' + request.prompt.slice(0, 240),
      provider: this.name,
      model: 'edmo-deterministic-mock',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async embedTexts(texts: string[]): Promise<AiGenerationResult<number[][]>> {
    return {
      output: texts.map((text) => createDeterministicEmbedding(text)),
      provider: this.name,
      model: 'edmo-hash-embedding-256',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async generateStructured<TOutput, TSchema = unknown>(
    request: StructuredGenerationRequest<TSchema>,
  ): Promise<AiGenerationResult<TOutput>> {
    if (request.schemaName === 'edmo_admissions_document_extraction_v1') {
      const text = (request.metadata?.documentText ?? '').slice(0, 1000);
      const declaredType = request.metadata?.documentType ?? null;
      return {
        output: {
          detectedDocumentType: declaredType,
          applicantName: null,
          issuingInstitution: null,
          dates: [],
          identifiers: [],
          summary: 'Mock extraction retained a text preview but did not verify identity, grades, dates or document authenticity.',
          confidence: 0.15,
          flags: ['MOCK_PROVIDER', 'HUMAN_DOCUMENT_REVIEW_REQUIRED'],
        } as TOutput,
        provider: this.name,
        model: 'edmo-deterministic-mock',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    }

    if (request.schemaName === 'edmo_admissions_reviewer_summary_v1') {
      const facts = JSON.parse(request.metadata?.reviewerFactsJson ?? '{}') as {
        applicationNumber?: string;
        applicantName?: string;
        programme?: string;
        intake?: string;
        checklist?: Array<{ requirement: string; status: string; required: boolean }>;
        documents?: Array<{ fileName: string; status: string }>;
      };
      const missing = (facts.checklist ?? []).filter((item) => item.required && !['VERIFIED', 'WAIVED'].includes(item.status));
      return {
        output: {
          summary:
            'Application ' + (facts.applicationNumber ?? 'unknown') + ' for ' +
            (facts.applicantName ?? 'the applicant') + ' to ' + (facts.programme ?? 'the selected programme') +
            ' (' + (facts.intake ?? 'the selected intake') + '). ' +
            'The mock provider does not assess academic merit. ' +
            (missing.length ? missing.length + ' required checklist item(s) remain unverified: ' + missing.map((item) => item.requirement).join(', ') + '.' : 'All required checklist items are marked verified or waived.'),
          attentionItems: [
            ...(missing.length ? ['Human review required for: ' + missing.map((item) => item.requirement).join(', ')] : []),
            'Inspect original uploaded documents; mock extraction does not authenticate records.',
          ],
        } as TOutput,
        provider: this.name,
        model: 'edmo-deterministic-mock',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    }

    if (request.schemaName === 'edmo_student_chat_v1') {
      const sources = JSON.parse(request.metadata?.sourcesJson ?? '[]') as Array<{
        sourceId: string; chunkId: string; title: string; excerpt: string;
      }>;
      const first = sources[0];
      return {
        output: {
          answer: first
            ? 'According to ' + first.title + ': ' + first.excerpt.slice(0, 700)
            : 'I could not find that information in the university knowledge base. You can submit an inquiry so an admissions counsellor can help.',
          citations: first ? [{ sourceId: first.sourceId, chunkId: first.chunkId }] : [],
        } as TOutput,
        provider: this.name,
        model: 'edmo-deterministic-mock',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    }

    if (request.schemaName === 'edmo_campaign_content_v1') {
      const campaignName = request.metadata?.campaignName ?? 'Northstar programme';
      const objective = request.metadata?.objective ?? 'Introduce prospective students to this programme.';
      return {
        output: {
          subject: 'Explore ' + campaignName + ' at Northstar University',
          bodyText:
            'Hello,\n\n' +
            'Discover what makes ' + campaignName + ' worth exploring. ' +
            objective +
            '\n\nOur admissions team can help you understand programme options and the application process. ' +
            'Learn more through the university website or contact the admissions office.\n\n' +
            'You are receiving this message because you granted email marketing permission. ' +
            'To stop receiving marketing emails, update your communication preferences.\n\n' +
            'Northstar University Admissions',
        } as TOutput,
        provider: this.name,
        model: 'edmo-deterministic-mock',
        usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      };
    }

    if (request.schemaName !== 'edmo_marketing_agent_plan_v1') {
      throw new Error('Mock provider does not implement schema: ' + request.schemaName);
    }

    const objective = request.metadata?.objective ?? 'Increase awareness of an academic programme.';
    const segmentId = request.metadata?.primaryAudienceSegmentId;
    const tasks: Array<Record<string, unknown>> = [
      {
        agentName: 'university-research-agent',
        title: 'Review the academic programme catalogue',
        description: 'Collect active programme names, degree levels and departments.',
        toolName: 'university.list_programs',
        arguments: {},
      },
      {
        agentName: 'admissions-intelligence-agent',
        title: 'Review open admission cycles',
        description: 'Collect open admission cycles and published application deadlines.',
        toolName: 'university.list_open_admission_cycles',
        arguments: {},
      },
    ];

    if (segmentId) {
      tasks.push({
        agentName: 'marketing-strategy-agent',
        title: 'Prepare a campaign draft for human approval',
        description: 'Create a draft only. Do not schedule or send communications.',
        toolName: 'marketing.create_campaign_draft',
        arguments: {
          name: 'AI Proposal - Programme Awareness',
          objective,
          campaignType: 'PROGRAM_AWARENESS',
          primaryChannel: 'EMAIL',
          audienceSegmentId: segmentId,
        },
      });
    }

    return {
      output: {
        summary: 'A supervised marketing plan based on current programme, cycle and audience data. Any proposed campaign remains a draft until reviewed.',
        tasks,
      } as TOutput,
      provider: this.name,
      model: 'edmo-deterministic-mock',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }
}

interface ChatCompletionResponse {
  id?: string;
  choices?: Array<{ message?: { content?: string | null } }>;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
}

export class OpenAICompatibleProvider implements AiProvider {
  readonly name = 'openai-compatible' as const;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl = 'https://api.openai.com/v1',
    private readonly embeddingModel = process.env.AI_EMBEDDING_MODEL ?? 'text-embedding-3-small',
  ) {
    if (!apiKey.trim()) throw new AiProviderConfigurationError('AI_API_KEY is required.');
    if (!model.trim()) throw new AiProviderConfigurationError('AI_MODEL is required.');
  }

  private async complete(request: TextGenerationRequest, jsonMode: boolean): Promise<AiGenerationResult<string>> {
    const response = await fetch(this.baseUrl.replace(/\/+$/, '') + '/chat/completions', {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + this.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model: this.model,
        messages: [
          { role: 'system', content: request.systemInstruction },
          { role: 'user', content: request.prompt },
        ],
        temperature: request.temperature ?? 0.1,
        max_tokens: request.maxOutputTokens ?? 1800,
        ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
      signal: AbortSignal.timeout(45_000),
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      throw new Error('AI provider returned HTTP ' + response.status + ': ' + detail);
    }

    const body = (await response.json()) as ChatCompletionResponse;
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== 'string' || !content.length) {
      throw new Error('AI provider returned an empty completion.');
    }

    return {
      output: content,
      provider: this.name,
      model: this.model,
      requestId: body.id,
      usage: body.usage
        ? {
            inputTokens: body.usage.prompt_tokens,
            outputTokens: body.usage.completion_tokens,
            totalTokens: body.usage.total_tokens,
          }
        : undefined,
    };
  }

  async generateText(request: TextGenerationRequest): Promise<AiGenerationResult<string>> {
    return this.complete(request, false);
  }

  async embedTexts(texts: string[]): Promise<AiGenerationResult<number[][]>> {
    if (!texts.length) return { output: [], provider: this.name, model: this.embeddingModel };
    const response = await fetch(this.baseUrl.replace(/\/+$/, '') + '/embeddings', {
      method: 'POST',
      headers: { authorization: 'Bearer ' + this.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ model: this.embeddingModel, input: texts }),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      const detail = (await response.text()).slice(0, 400);
      throw new Error('AI embedding provider returned HTTP ' + response.status + ': ' + detail);
    }
    const body = await response.json() as {
      data?: Array<{ index: number; embedding: number[] }>;
      usage?: { prompt_tokens?: number; total_tokens?: number };
    };
    const embeddings = (body.data ?? [])
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
    if (embeddings.length !== texts.length || embeddings.some((v) => !Array.isArray(v) || !v.length || v.some((n) => !Number.isFinite(n)))) {
      throw new Error('AI embedding provider returned an invalid embedding batch.');
    }
    return {
      output: embeddings,
      provider: this.name,
      model: this.embeddingModel,
      usage: body.usage ? { inputTokens: body.usage.prompt_tokens, totalTokens: body.usage.total_tokens } : undefined,
    };
  }

  async generateStructured<TOutput, TSchema = unknown>(
    request: StructuredGenerationRequest<TSchema>,
  ): Promise<AiGenerationResult<TOutput>> {
    const result = await this.complete(
      {
        ...request,
        prompt:
          request.prompt +
          '\n\nReturn one JSON object matching the following schema. Do not use markdown fences.\n' +
          JSON.stringify(request.schema),
      },
      true,
    );

    try {
      return { ...result, output: JSON.parse(result.output) as TOutput };
    } catch {
      throw new Error('AI provider response was not valid JSON for ' + request.schemaName + '.');
    }
  }
}

export function createAiProviderFromEnv(): AiProvider {
  const provider = (process.env.AI_PROVIDER ?? 'mock').trim().toLowerCase();
  if (provider === 'mock') return new MockAiProvider();
  if (provider === 'openai-compatible') {
    return new OpenAICompatibleProvider(
      process.env.AI_API_KEY ?? process.env.OPENAI_API_KEY ?? '',
      process.env.AI_MODEL ?? '',
      process.env.AI_BASE_URL ?? 'https://api.openai.com/v1',
    );
  }
  throw new AiProviderConfigurationError('Unsupported AI_PROVIDER. Use mock or openai-compatible.');
}

/**
 * Provider-neutral contracts. Concrete provider adapters are introduced with
 * the agent execution milestone, not the base scaffold.
 */

export type AiProviderName = 'mock' | 'gemini' | 'openai' | 'anthropic' | 'custom';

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
}

export class AiProviderConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AiProviderConfigurationError';
  }
}

export function parseAiProviderName(value: string | undefined): AiProviderName {
  const normalized = value?.trim().toLowerCase() || 'mock';
  const supported: AiProviderName[] = ['mock', 'gemini', 'openai', 'anthropic', 'custom'];

  if (!supported.includes(normalized as AiProviderName)) {
    throw new AiProviderConfigurationError(
      'Unsupported AI_PROVIDER "' + normalized + '". Supported values: ' + supported.join(', '),
    );
  }

  return normalized as AiProviderName;
}

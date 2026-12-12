import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { AIPromptKey, AIProviderConfig, AITokenUsage } from '../../shared/types.js';
import type { JsonStorage } from './storage.js';
import { checkedEndpoint, fetchEndpoint, UnsafeEndpointError } from './urlSafety.js';

interface Generation {
  key: AIPromptKey;
  system: string;
  user: string;
  offline: () => string;
  imageDataUrl?: string;
  validate?: (content: string) => void;
}

interface Result {
  content: string;
  mode: 'provider' | 'offline';
  cached: boolean;
  tokens: number;
  estimatedUsd: number;
}

interface Flight {
  chunks: string[];
  listeners: Set<(chunk: string) => void>;
  result: Promise<Result>;
}

export class ProviderError extends Error {}

const usageField = {
  snap_analyze: 'snapAnalyze', story_rewrite: 'storyRewrite',
  confusable_variants: 'confusableVariants', context_story: 'contextStory',
} satisfies Record<AIPromptKey, keyof AITokenUsage>;

function endpoint(provider: AIProviderConfig) {
  if (!provider.baseUrl) throw new ProviderError('Enter a provider base URL first.');
  const url = checkedEndpoint(provider.baseUrl);
  const path = url.pathname.replace(/\/+$/, '');
  url.pathname = path.endsWith('/chat/completions') ? path : path + '/chat/completions';
  return url;
}

function estimateTokens(value: string) {
  const nonAscii = value.match(/[^\x00-\x7F]/gu)?.length ?? 0;
  return Math.ceil((value.length - nonAscii) / 4 + nonAscii);
}

function tokenCount(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value < 100_000_000 ? value : fallback;
}

// USD per million input and output tokens for reference models. DeepSeek uses peak, uncached rates.
const referenceRates: Record<string, [number, number]> = {
  'gpt-5.4-mini': [0.75, 4.50],
  'gpt-4o-mini': [0.15, 0.60],
  'gemini-3.1-flash-lite': [0.25, 1.50],
  'deepseek-flash': [0.30, 1.20],
  'deepseek-v4-flash': [0.30, 1.20],
};

interface CompletionPart {
  choices?: { delta?: { content?: string }; message?: { content?: string }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };
  error?: unknown;
}

async function* sseData(body: ReadableStream<Uint8Array>) {
  let pending = '';
  let data: string[] = [];
  const reader = body.getReader();
  const decoder = new TextDecoder();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      pending += decoder.decode(value, { stream: true });
      let end: number;
      while ((end = pending.indexOf('\n')) !== -1) {
        const line = pending.slice(0, end).replace(/\r$/, '');
        pending = pending.slice(end + 1);
        if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
        if (line === '' && data.length) {
          yield data.join('\n');
          data = [];
        }
      }
      if (pending.length > 200_000) throw new ProviderError('The provider sent an oversized event.');
    }
    pending += decoder.decode();
    if (pending.startsWith('data:')) data.push(pending.slice(5).trim());
    if (data.length) yield data.join('\n');
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export class AIService {
  private readonly inFlight = new Map<string, Flight>();

  constructor(private readonly db: JsonStorage, private readonly request = fetchEndpoint) {}

  private async complete(provider: AIProviderConfig, body: object, timeoutMs: number) {
    if (!provider.apiKey.trim()) throw new ProviderError('Enter an API key first.');
    try {
      const response = await this.request(endpoint(provider), {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { Authorization: 'Bearer ' + provider.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new ProviderError('The provider returned HTTP ' + response.status + '.');
      }
      return response;
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      if (error instanceof UnsafeEndpointError) throw new ProviderError(error.message);
      throw new ProviderError('Could not connect to the configured provider.');
    }
  }

  async testProvider(provider: AIProviderConfig) {
    const start = performance.now();
    try {
      if (!provider.textModel) throw new ProviderError('Enter a text model first.');
      const response = await this.complete(provider, {
        model: provider.textModel, messages: [{ role: 'user', content: 'Reply with OK.' }],
        ...(provider.id === 'openai' ? { max_completion_tokens: 32 } : { max_tokens: 32 }),
        ...(provider.id === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
        stream: false,
      }, 15_000);
      const data = await response.json() as CompletionPart;
      if (data.error || !data.choices?.length) throw new ProviderError('The provider returned an invalid completion.');
      return { ok: true as const, status: 'ready' as const, latencyMs: Math.round(performance.now() - start) };
    } catch (error) {
      return {
        ok: false as const, status: 'error' as const, latencyMs: Math.round(performance.now() - start),
        error: error instanceof ProviderError ? error.message : 'The provider returned an unreadable response.',
      };
    }
  }

  async generate(input: Generation, emit: (chunk: string) => void = () => {}): Promise<Result> {
    const state = this.db.read();
    const provider = state.preferences.providers[state.preferences.activeProviderId];
    const mode = provider.apiKey.trim() ? 'provider' : 'offline';
    const model = input.imageDataUrl ? provider.visionModel : provider.textModel;
    const cacheKey = createHash('sha256').update(JSON.stringify([
      'generation-v1', input.key, input.system, input.user, input.imageDataUrl, mode,
      mode === 'provider' ? [provider.id, provider.baseUrl, model] : null,
    ])).digest('hex');
    const cached = state.aiCache[cacheKey];
    if (cached) {
      emit(cached.value);
      return { content: cached.value, mode, cached: true, tokens: 0, estimatedUsd: 0 };
    }
    const ongoing = this.inFlight.get(cacheKey);
    if (ongoing) {
      ongoing.chunks.forEach(emit);
      ongoing.listeners.add(emit);
      try {
        const result = await ongoing.result;
        return { ...result, cached: true, tokens: 0, estimatedUsd: 0 };
      } finally {
        ongoing.listeners.delete(emit);
      }
    }
    const chunks: string[] = [];
    const listeners = new Set([emit]);
    const result = this.generateUncached(input, provider, model, mode, chunk => {
      chunks.push(chunk);
      for (const listener of listeners) listener(chunk);
    }).then(async output => {
      input.validate?.(output.content);
      await this.db.transaction(draft => {
        draft.aiCache[cacheKey] = { value: output.content, updatedAt: new Date().toISOString() };
        draft.tokenUsage[usageField[input.key]] += output.tokens;
        draft.tokenUsage.totalTokens += output.tokens;
        draft.tokenUsage.estimatedUsd += output.estimatedUsd;
      });
      return output;
    });
    this.inFlight.set(cacheKey, { chunks, listeners, result });
    try {
      return await result;
    } finally {
      this.inFlight.delete(cacheKey);
    }
  }

  private async generateUncached(
    input: Generation, provider: AIProviderConfig, model: string, mode: Result['mode'], emit: (chunk: string) => void,
  ): Promise<Result> {
    if (mode === 'offline') {
      const content = input.offline();
      const chars = Array.from(content);
      for (let i = 0; i < chars.length; i += 24) {
        emit(chars.slice(i, i + 24).join(''));
        await new Promise(resolve => setTimeout(resolve, 12));
      }
      return { content, mode, cached: false, tokens: 0, estimatedUsd: 0 };
    }
    if (!model) throw new ProviderError(input.imageDataUrl ? 'Configure a vision model or submit the question text.' : 'Enter a text model first.');
    const userContent = input.imageDataUrl ? [
      { type: 'text', text: input.user }, { type: 'image_url', image_url: { url: input.imageDataUrl } },
    ] : input.user;
    const response = await this.complete(provider, {
      model, stream: true,
      ...(provider.id === 'openai' ? { max_completion_tokens: 1500 } : { max_tokens: 1500 }),
      ...(provider.id === 'deepseek' ? { thinking: { type: 'disabled' } } : {}),
      ...(provider.id !== 'custom' ? { stream_options: { include_usage: true } } : {}),
      messages: [{ role: 'system', content: input.system }, { role: 'user', content: userContent }],
    }, 90_000);
    let content = '';
    let usage: CompletionPart['usage'];
    let finished = false;
    function consume(data: CompletionPart) {
      if (data.error) throw new ProviderError('The provider could not complete the request.');
      usage = data.usage ?? usage;
      const choice = data.choices?.[0];
      if (choice?.finish_reason && choice.finish_reason !== 'stop') throw new ProviderError('The provider ended the response early.');
      if (choice?.finish_reason === 'stop') finished = true;
      const chunk = choice?.delta?.content ?? choice?.message?.content;
      if (typeof chunk === 'string' && chunk) {
        content += chunk;
        if (content.length > 150_000) throw new ProviderError('The provider response exceeded the size limit.');
        emit(chunk);
      }
    }
    try {
      if (response.body && response.headers.get('content-type')?.includes('text/event-stream')) {
        for await (const payload of sseData(response.body)) {
          if (payload === '[DONE]') {
            finished = true;
            break;
          }
          consume(JSON.parse(payload));
        }
        if (!finished) throw new ProviderError('The provider stream ended before completion.');
      } else {
        consume(await response.json() as CompletionPart);
      }
    } catch (error) {
      if (error instanceof ProviderError) throw error;
      throw new ProviderError('The provider stream could not be read.');
    }
    if (!content.trim()) throw new ProviderError('The provider returned an empty response.');
    const inputTokens = tokenCount(usage?.prompt_tokens, estimateTokens(input.system + input.user) + (input.imageDataUrl ? 700 : 0));
    const outputTokens = tokenCount(usage?.completion_tokens, estimateTokens(content));
    const [inputRate, outputRate] = Object.hasOwn(referenceRates, model) ? referenceRates[model] : [0, 0];
    return {
      content, mode, cached: false, tokens: tokenCount(usage?.total_tokens, inputTokens + outputTokens),
      estimatedUsd: (inputTokens * inputRate + outputTokens * outputRate) / 1_000_000,
    };
  }
}

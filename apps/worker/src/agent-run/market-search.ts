export interface MarketSearchHit {
  title: string;
  url: string;
  content: string;
  score: number | null;
  publishedDate: string | null;
  retrievedAt: string;
}

export interface MarketSearchResponse {
  query: string;
  results: MarketSearchHit[];
}

export interface MarketSearchProvider {
  search(query: string): Promise<MarketSearchResponse>;
}

class MissingMarketSearchProvider implements MarketSearchProvider {
  async search(): Promise<MarketSearchResponse> {
    throw new Error(
      'External market research is not configured. Set TAVILY_API_KEY in the worker environment and restart the worker.',
    );
  }
}

export class TavilyMarketSearchProvider implements MarketSearchProvider {
  constructor(
    private readonly apiKey: string,
    private readonly endpoint = 'https://api.tavily.com/search',
  ) {
    if (!apiKey.trim()) throw new Error('TAVILY_API_KEY is required for external market research.');
  }

  async search(query: string): Promise<MarketSearchResponse> {
    const normalizedQuery = query.trim();
    if (!normalizedQuery || normalizedQuery.length > 400) {
      throw new Error('Market research query must contain 1 to 400 characters.');
    }

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + this.apiKey,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        query: normalizedQuery,
        search_depth: 'basic',
        topic: 'general',
        max_results: 5,
        include_answer: false,
        include_raw_content: false,
      }),
      signal: AbortSignal.timeout(30_000),
    });

    if (!response.ok) {
      const detail = (await response.text()).slice(0, 500);
      throw new Error('Market search provider returned HTTP ' + response.status + ': ' + detail);
    }

    const payload = await response.json() as {
      results?: Array<{
        title?: unknown;
        url?: unknown;
        content?: unknown;
        score?: unknown;
        published_date?: unknown;
      }>;
    };
    const retrievedAt = new Date().toISOString();
    const results = (payload.results ?? []).flatMap((item): MarketSearchHit[] => {
      if (typeof item.title !== 'string' || typeof item.url !== 'string' || typeof item.content !== 'string') {
        return [];
      }
      let url: URL;
      try {
        url = new URL(item.url);
      } catch {
        return [];
      }
      if (url.protocol !== 'https:' && url.protocol !== 'http:') return [];
      const score = typeof item.score === 'number' && Number.isFinite(item.score)
        ? Math.max(0, Math.min(1, item.score))
        : null;
      return [{
        title: item.title.slice(0, 240),
        url: url.toString().slice(0, 1000),
        content: item.content.slice(0, 1800),
        score,
        publishedDate: typeof item.published_date === 'string' ? item.published_date.slice(0, 40) : null,
        retrievedAt,
      }];
    }).slice(0, 5);

    return { query: normalizedQuery, results };
  }
}

export function createMarketSearchProviderFromEnv(): MarketSearchProvider {
  const apiKey = process.env.TAVILY_API_KEY?.trim();
  return apiKey ? new TavilyMarketSearchProvider(apiKey) : new MissingMarketSearchProvider();
}

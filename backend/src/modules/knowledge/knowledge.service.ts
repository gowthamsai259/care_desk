import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pinecone } from '@pinecone-database/pinecone';

export type KnowledgePassage = {
  id: string;
  text: string;
  title: string;
  sourceUrl: string;
  topicId: string;
  score: number | null;
};
@Injectable()
export class KnowledgeService {
  private pinecone: Pinecone | null = null;

  constructor(private readonly config: ConfigService) {}

  async search(query: string, topK = 5): Promise<KnowledgePassage[]> {
    const normalizedQuery = query.trim().slice(0, 8_000);
    if (!normalizedQuery) return [];

    const indexName = this.config.get<string>('PINECONE_INDEX');
    const namespace = this.config.get<string>('PINECONE_NAMESPACE') || 'medlineplus-en';
    const index = this.client().index({ name: indexName!, namespace });
    const result = await index.documents.search({
      topK: Math.max(1, Math.min(Math.trunc(topK), 20)),
      scoreBy: [{ type: 'embed', field: 'chunk_text', query: normalizedQuery }],
      includeFields: ['chunk_text', 'title', 'source_url', 'topic_id'],
    });

    return result.matches.map((match) => ({
      id: match._id,
      text: typeof match.chunk_text === 'string' ? match.chunk_text : '',
      title: typeof match.title === 'string' ? match.title : 'Health topic',
      sourceUrl: typeof match.source_url === 'string' ? match.source_url : '',
      topicId: typeof match.topic_id === 'string' ? match.topic_id : '',
      score: typeof match._score === 'number' ? match._score : null,
    }));
  }

  private client() {
    if (this.pinecone) return this.pinecone;
    const apiKey = this.config.get<string>('PINECONE_API_KEY');
    if (!apiKey) throw new ServiceUnavailableException('Pinecone is not configured. Set PINECONE_API_KEY in the backend environment.');
    if (!this.config.get<string>('PINECONE_INDEX')) throw new ServiceUnavailableException('Pinecone is not configured. Set PINECONE_INDEX in the backend environment.');
    this.pinecone = new Pinecone({ apiKey });
    return this.pinecone;
  }
}

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { XMLParser } from 'fast-xml-parser';
import { decode } from 'he';
import { Pinecone } from '@pinecone-database/pinecone';

type Topic = Record<string, unknown> & {
  '@_id'?: string;
  '@_title'?: string;
  '@_url'?: string;
  '@_language'?: string;
  '@_meta-desc'?: string;
  'also-called'?: unknown[] | unknown;
  'full-summary'?: unknown;
};

type PineconeDocument = {
  _id: string;
  chunk_text: string;
  title: string;
  source_url: string;
  topic_id: string;
  chunk_number: number;
  language: string;
  source: string;
  source_updated: string;
  alternate_names?: string[];
};

const batchSize = 48;
const chunkSize = 1_800;
const chunkOverlap = 180;

async function main() {
  const xmlPath = argumentValue('--file') || process.env.MEDLINEPLUS_XML_PATH;
  const apiKey = process.env.PINECONE_API_KEY;
  const indexName = process.env.PINECONE_INDEX;
  const namespace = process.env.PINECONE_NAMESPACE || 'medlineplus-en';
  if (!xmlPath) throw new Error('Provide --file <path-to-xml> or set MEDLINEPLUS_XML_PATH.');
  if (!apiKey || !indexName) throw new Error('Set PINECONE_API_KEY and PINECONE_INDEX in the backend environment.');

  const inputPath = resolve(xmlPath);
  const xml = await readFile(inputPath, 'utf8');
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    textNodeName: '#text',
    trimValues: true,
    parseTagValue: false,
    isArray: (tagName) => tagName === 'health-topic' || tagName === 'also-called',
  });
  const parsed = parser.parse(xml) as { 'health-topics'?: { '@_date-generated'?: string; 'health-topic'?: Topic[] } };
  const root = parsed['health-topics'];
  const topics = root?.['health-topic'] ?? [];
  if (!topics.length) throw new Error('No health-topic records were found in the XML file.');

  const documents: PineconeDocument[] = [];
  for (const topic of topics) {
    if (topic['@_language'] !== 'English') continue;
    const title = cleanText(topic['@_title']);
    const topicId = cleanText(topic['@_id']);
    const sourceUrl = cleanText(topic['@_url']);
    const summary = htmlToText(topic['full-summary']) || cleanText(topic['@_meta-desc']);
    if (!title || !topicId || !sourceUrl || !summary) continue;

    const aliases = listOfStrings(topic['also-called']).map(cleanText).filter(Boolean).slice(0, 12);
    const body = [
      `Health topic: ${title}`,
      aliases.length ? `Also called: ${aliases.join('; ')}` : '',
      `Reference summary: ${summary}`,
    ].filter(Boolean).join('\n\n');

    splitIntoChunks(body, chunkSize, chunkOverlap).forEach((chunk, chunkNumber) => {
      documents.push({
        _id: `medlineplus-${topicId}-${chunkNumber}`,
        chunk_text: chunk,
        title,
        source_url: sourceUrl,
        topic_id: topicId,
        chunk_number: chunkNumber,
        language: 'English',
        source: 'MedlinePlus',
        source_updated: root?.['@_date-generated'] ?? '',
        ...(aliases.length ? { alternate_names: aliases } : {}),
      });
    });
  }

  if (!documents.length) throw new Error('No English health-topic summaries were available to index.');

  const pc = new Pinecone({ apiKey });
  const index = pc.index({ name: indexName, namespace });
  for (let offset = 0; offset < documents.length; offset += batchSize) {
    await index.documents.upsert({ documents: documents.slice(offset, offset + batchSize) });
    const completed = Math.min(offset + batchSize, documents.length);
    process.stdout.write(`Indexed ${completed}/${documents.length} chunks\n`);
  }

  process.stdout.write(`Finished: ${documents.length} English reference chunks in namespace "${namespace}".\n`);
  process.stdout.write('Source: MedlinePlus.gov. This index contains reference material, not patient diagnoses.\n');
}

function argumentValue(name: string) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function listOfStrings(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  return (Array.isArray(value) ? value : [value]).map((entry) => {
    if (typeof entry === 'string') return entry;
    if (entry && typeof entry === 'object' && '#text' in entry) return String((entry as { '#text': unknown })['#text'] ?? '');
    return '';
  });
}

function htmlToText(value: unknown) {
  if (typeof value !== 'string') return '';
  const decoded = decode(value);
  return cleanText(decoded.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' '));
}

function cleanText(value: unknown): string {
  return typeof value === 'string'
    ? decode(value).replace(/\s+/g, ' ').trim()
    : '';
}

function splitIntoChunks(text: string, maxLength: number, overlap: number) {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + maxLength, text.length);
    if (end < text.length) {
      const boundary = Math.max(text.lastIndexOf('. ', end), text.lastIndexOf('; ', end), text.lastIndexOf(' ', end));
      if (boundary > start + Math.floor(maxLength * 0.6)) end = boundary + 1;
    }
    const chunk = text.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    start = Math.max(start + 1, end - overlap);
  }
  return chunks;
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Unknown ingestion failure.';
  process.stderr.write(`MedlinePlus ingestion failed: ${message}\n`);
  process.exitCode = 1;
});

/**
 * The Claude call for mention classification (R4).
 *
 * The prompt, schema and answer validation live in src/lib/monitoring/classify
 * and are unit-tested there. This file only sends the request.
 */

import Anthropic from '@anthropic-ai/sdk';
import {
  CLASSIFICATION_SCHEMA,
  CLASSIFIER_SYSTEM,
  buildUserPrompt,
  parseClassification,
  type Classification,
  type ClassifierInput,
} from '@/lib/monitoring/classify';

const DEFAULT_MODEL = 'claude-opus-5-5';
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_OUTPUT_TOKENS = 1024;

export function classifierModel(): string {
  return process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
}

export function isClassifierConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

let client: Anthropic | null = null;

/** @throws on any API error or unusable answer. The caller records the failure and retries later. */
export async function classifyWithClaude(input: ClassifierInput): Promise<Classification> {
  client ??= new Anthropic({ maxRetries: 1, timeout: REQUEST_TIMEOUT_MS });

  const response = await client.messages.create({
    model: classifierModel(),
    max_tokens: MAX_OUTPUT_TOKENS,
    system: CLASSIFIER_SYSTEM,
    messages: [{ role: 'user', content: buildUserPrompt(input) }],
    output_config: { format: { type: 'json_schema', schema: CLASSIFICATION_SCHEMA } },
  });

  const block = response.content.find((b) => b.type === 'text');
  if (!block || block.type !== 'text') throw new Error('Classifier returned no text');

  const parsed = parseClassification(JSON.parse(block.text));
  if (!parsed) throw new Error('Classifier returned an answer that failed validation');
  return parsed;
}

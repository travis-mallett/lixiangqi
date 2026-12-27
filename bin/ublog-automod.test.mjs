import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  assessmentInput,
  assessmentWrite,
  completionPayload,
  mergeAssessments,
  parseArgs,
  parseAssessment,
} from './ublog-automod.mjs';

const trace = '<think>{"quality":"great"}</think>';
const json = '{"quality":"weak","flagged":"example }","detail":{"n":1}}';

test('assessment parsing accepts a single final object, with optional fences', () => {
  for (const text of [
    json,
    `  ${trace}\n${json} `,
    `${trace}${trace} \`\`\`json\n${json}\n\`\`\``,
    `\`\`\`\r\n${json}\r\n\`\`\``,
  ]) {
    assert.deepEqual(parseAssessment(text), { quality: 1, flagged: 'example }', version: 1 });
  }
});

test('an absent evergreen decision stays absent and an explicit false stays false', () => {
  const score = { quality: 2, version: 1 };
  const read = evergreen => parseAssessment(JSON.stringify({ quality: ' Good ', evergreen, flagged: '' }));
  for (const value of [undefined, null, 'unknown']) assert.deepEqual(read(value), score);
  for (const value of [false, 'False']) assert.deepEqual(read(value), { ...score, evergreen: false });
  for (const value of [true, ' TRUE ']) assert.deepEqual(read(value), { ...score, evergreen: true });
});

test('incomplete or ambiguous model output cannot supply an assessment', () => {
  for (const text of [
    `<think>${json}`,
    `${trace}<think>${json}`,
    `<think>${trace}${json}`,
    `</think>${json}`,
    trace,
    `prose ${json}`,
    `${json} outside`,
    `${json} ${json}`,
    `\`\`\`json\n${json}`,
    '{"quality":"constructor"}',
    '[]',
    '{',
    '',
    undefined,
  ]) {
    assert.throws(() => parseAssessment(text));
  }
});

test('the request asks for structured output without reasoning', () => {
  const payload = completionPayload('model', 'system', 'input', 0.2);
  assert.deepEqual(payload.reasoning, { enabled: false });
  assert.deepEqual(payload.response_format, { type: 'json_object' });
  assert.equal(payload.temperature, 0.2);
  assert.deepEqual(payload.messages, [
    { role: 'system', content: 'system' },
    { role: 'user', content: 'input' },
  ]);
});

test('only assessment needs the environment credential', () => {
  const env = { TOGETHER_API_KEY: '  fixture  ' };
  const options = parseArgs(['--force', 'abcdefgh'], env);
  assert.equal(options.key, 'fixture');
  assert.equal(options.force, true);
  assert.deepEqual(options.ids, ['abcdefgh']);
  assert.throws(() => parseArgs([], {}), /TOGETHER_API_KEY/);
  assert.throws(() => parseArgs([], { TOGETHER_API_KEY: '  ' }), /TOGETHER_API_KEY/);
  assert.throws(() => parseArgs(['--dry-run=typo'], env), /Invalid argument/);
  assert.throws(() => parseArgs(['--merge='], env), /Invalid argument/);
  for (const mode of ['--help', '--dry-run', '--merge=results.ndjson']) {
    assert.equal(parseArgs([mode], {}).key, undefined);
    assert.equal(parseArgs([mode], env).key, undefined);
  }
});

test('the CLI rejects the old option before connecting and never echoes its value', () => {
  const cli = fileURLToPath(new URL('./ublog-automod.mjs', import.meta.url));
  for (const args of [
    ['--key=retired-value'],
    ['--key', 'retired-value'],
    ['--dry-run', '--key=retired-value'],
  ]) {
    const run = spawnSync(process.execPath, [cli, ...args], {
      env: { TOGETHER_API_KEY: 'environment-value' },
      encoding: 'utf8',
      windowsHide: true,
    });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /TOGETHER_API_KEY/);
    assert.doesNotMatch(run.stdout + run.stderr, /retired-value|environment-value/);
  }
});

const post = {
  _id: 'Example1',
  live: true,
  title: 'Title',
  intro: 'Intro',
  markdown: 'Body',
  translations: [
    { language: 'zh', published: { title: '标题', intro: '简介', markdown: '正文' } },
    { language: 'vi', draft: { title: 'Draft' } },
  ],
  automod: { quality: 3, hash: 'earlier', version: 1 },
};
const score = { quality: 0, version: 1, hash: assessmentInput(post).hash };
const locked = { ...post, automod: { quality: 3, lockedBy: 'moderator', flagged: 'manual review' } };

test('assessments match the published editions and retain the current decision as a write condition', () => {
  assert.equal(assessmentInput(post).content, 'Title Intro Body\n标题 简介 正文');
  const write = assessmentWrite(post, score).updateOne;
  assert.deepEqual(write.filter, { ...post, 'automod.lockedBy': null });
  assert.deepEqual(write.update, { $set: { automod: score } });
  assert.equal(assessmentWrite(locked, score), undefined);
  assert.equal(assessmentWrite({ ...post, live: false }, score), undefined);
  assert.equal(assessmentWrite({ ...post, markdown: 'Changed' }, score), undefined);
  assert.equal(assessmentWrite({ ...post, translations: [] }, score), undefined);
  assert.equal(assessmentWrite(post, { ...score, lockedBy: 'other' }), undefined);
  assert.equal(assessmentWrite(post, { quality: 1 }), undefined);
  const first = assessmentWrite({ ...post, automod: undefined }, score);
  assert.equal(first.updateOne.filter.automod, null);
});

test('merging saved results checks current publication, ownership of the decision and edition', async () => {
  const current = [post, { ...locked, _id: 'Locked01' }, { ...post, _id: 'Changed1', title: 'Revised' }];
  const rows = current.map(({ _id }) => ({ _id, automod: score }));
  let written = [];
  const collection = {
    find(filter, { projection }) {
      assert.deepEqual(filter, { live: true, 'automod.lockedBy': null, _id: { $in: rows.map(r => r._id) } });
      assert.equal(projection.translations, 1);
      assert.equal(projection.automod, 1);
      return { toArray: async () => current.filter(p => !p.automod.lockedBy) };
    },
    async bulkWrite(operations) {
      written = operations;
      return { matchedCount: operations.length };
    },
  };
  assert.equal(await mergeAssessments(collection, rows), 2);
  assert.deepEqual(written, [assessmentWrite(post, score)]);
  collection.bulkWrite = async () => ({ matchedCount: 0 });
  assert.equal(await mergeAssessments(collection, rows), rows.length);
});

#!/usr/bin/env node

import crypto from 'node:crypto';
import fs from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

// see also:
//   file://./../modules/ublog/src/main/UblogAutomod.scala

const usage = `
usage: ./ublog-automod.mjs --help
       ./ublog-automod.mjs [options] [arguments]
       ./ublog-automod.mjs --merge=out_file.ndjson [options]

overview:
  assess ublog posts with a together.ai llm using db.flag.ublogAutomodPrompt and process results.
  store results in ndjson files with --out option or directly update db.ublog_post. ndjsons can be
  merged later into db.ublog_post using the --merge option

  Provide TOGETHER_API_KEY through the process environment for assessment.
    in assessment mode:
      - if no --out option is given, results are incrementally stored in db.ublog_post
      - provide post ids, --[to/from] filters, or process all of db.ublog_post
      - stored hashes will prevent reprocessing posts in both --out and direct db mode.
        progress is saved and resumeable on abort. to force reprocessing, use --force

other modes (no API key required):
  --dry-run                    # count matching posts with stale hashes
  --merge=<ndjson file>        # apply results still matching the current unlocked, published post

optional (all modes):
  --host=<mongodb host>  # (default '127.0.0.1:27017')
  --db=<mongodb db>      # (default 'lichess')

optional (assessment or --dry-run):
  --from=<YYYY-MM-DD>    # process posts created on or after this date (inclusive UTC from 00:00)
  --to=<YYYY-MM-DD>      # process posts created on or before this date (inclusive UTC until 23:59)
  --print-ids            # print ids that require processing or were successfully processed
  id1 id2 ...            # process only id1, id2, etc (overrides --from/to)

optional (assessment only):
  --out=<ndjson file>    # output file for { _id, automod } objects, otherwise assessments go in ublog_post
  --log=<log file>       # append errors to log file (default silent)
  --ppm=<int>            # throttle posts per minute (default 500 - https://docs.together.ai/docs/rate-limits)
  --force                # reassess unlocked posts even if hashes and versions match

examples:
  ./ublog-automod.mjs --dry-run --from=2024-01-01 --print-ids
    count posts from 2024 onwards that lack or have outdated automod results, print the ids and exit

  ./ublog-automod.mjs --from=2025-01-01 --out=objects.ndjson
    assess posts from 2025 onwards, incrementally save results to 'objects.ndjson',
    reuse results from previous 'objects.ndjson' if it exists where hashes match

  ./ublog-automod.mjs --force ublogId1 ublogId2
    fetches automod assessments for ublogId1 & ublogId2 and force update ublog_post
    regardless of hashes\n`;

const qualities = { spam: 0, weak: 1, good: 2, great: 3 }; // in sync with UblogAutomod.scala
const schemaVersion = 1;
const flushEvery = 100; // bulk write after every <flushEvery> assessments
const concurrentRequests = 32;
const eligible = { live: true, 'automod.lockedBy': null };
const projection = { _id: 1, live: 1, title: 1, intro: 1, markdown: 1, translations: 1, automod: 1 };

let client, args, db, model, prompt, posts, progress, previous, nextAllowedAfter;
const retry = {};
const bulkOps = [];

if (import.meta.main) {
  try {
    args = parseArgs(process.argv.slice(2), process.env);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  if (args.help) exit(usage);
  const { MongoClient } = await import('mongodb');
  const url = `mongodb://${args.host}/${args.db}?directConnection=true&serverSelectionTimeoutMS=2000&appName=ublog-automod`;
  client = new MongoClient(url);
  db = client.db();

  if (args.merge) await mergeAndExit();

  model = (await db.collection('flag').findOne({ _id: 'ublogAutomodModel' })).setting;
  prompt = (await db.collection('flag').findOne({ _id: 'ublogAutomodPrompt' })).setting;
  posts = await db.collection('ublog_post').find(getQuery(), { projection }).toArray();
  progress = { total: posts.length, processed: 0, errors: 0, skipped: 0 };
  previous = previousAutomods();
  nextAllowedAfter = Date.now();

  await Promise.all(Array.from({ length: concurrentRequests }, worker));
  await client.close();
  report();
}

// ===========================================================================================================

async function worker() {
  const post = posts.shift();
  if (!post) return undefined;
  const id = post._id;
  retry[id] ??= { count: 0, result: 'unchanged' };
  try {
    const automod = await assess(post);
    if (automod) {
      if (args.out) {
        await fs.promises.appendFile(args.out, JSON.stringify({ _id: post._id, automod }) + '\n');
      } else if (needsUpdate(post.automod, automod.hash)) {
        const write = assessmentWrite(post, automod);
        if (write) bulkOps.push(write);
      }
    }
    progress.processed++;
  } catch (e) {
    if (args.log) await fs.promises.appendFile(args.log, `${id} ${e}\n`);

    progress.errors++;
    if (++retry[id].count < 5) {
      posts.push(post); // try again later
    } else if (args.log) {
      await fs.promises.appendFile(args.log, `${id} gave up after ${retry[id].count} attempts\n`);
    }
  }
  // Mongo bulk counts cannot identify which IDs were skipped. Only flush individually when listing successes.
  await maybeBulkWrite(args.printIds ? 1 : Math.min(flushEvery, posts.length));
  return worker();
}

// ===========================================================================================================

export function assessmentInput(post) {
  const editions = [
    `${post.title} ${post.intro} ${post.markdown}`,
    ...(post.translations || [])
      .filter(t => t.published)
      .map(t => `${t.published.title} ${t.published.intro} ${t.published.markdown}`),
  ];
  const content = editions.map(text => text.slice(0, Math.floor(40_000 / editions.length))).join('\n'); // UblogAutomod.scala
  return { content, hash: crypto.createHash('sha256').update(content).digest('hex').slice(0, 12) };
}

// Match the edition and decision that were read. A moderator or editor can save while a request is in flight.
function snapshot(post) {
  return {
    ...eligible,
    _id: post._id,
    title: post.title,
    intro: post.intro,
    markdown: post.markdown,
    translations: post.translations ?? null,
    automod: post.automod ?? null,
  };
}

export function assessmentWrite(post, automod) {
  if (!post.live || post.automod?.lockedBy != null || automod?.lockedBy != null) return undefined;
  if (automod?.hash !== assessmentInput(post).hash) return undefined;
  return { updateOne: { filter: snapshot(post), update: { $set: { automod } } } };
}

async function assess(post) {
  const { content, hash } = assessmentInput(post);
  const id = post._id;
  const existing = previous[id] ?? post.automod;
  const backoff = retry[id].result !== 'network' ? 0 : 5_000 * 2 ** (retry[id].count - 1);
  const sleepTime = Math.max(0, nextAllowedAfter - Date.now()) + backoff;

  if (!needsUpdate(existing, hash)) return existing;
  if (args.dryRun) {
    retry[id].result = 'dirty';
    return false;
  }

  showProgress();
  nextAllowedAfter += (60 * 1000) / args.ppm;
  await sleep(sleepTime);
  // A post may have been queued for some time. Recheck before sending its text.
  if (!(await db.collection('ublog_post').findOne(snapshot(post), { projection: { _id: 1 } }))) {
    retry[id].result = 'skipped';
    progress.skipped++;
    return false;
  }

  const response = await fetch('https://api.together.xyz/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${args.key}` },
    body: JSON.stringify(completionPayload(model, prompt, content, 0.1 * retry[id].count)),
  });
  if (response.status === 429) {
    const retryAfter = Number(response.headers.get('Retry-After'));
    nextAllowedAfter = Date.now() + (isNaN(retryAfter) ? 30 : retryAfter) * 1000;
  }
  if (!response.ok) {
    retry[id].result = 'network';
    throw response.statusText;
  }

  try {
    const body = await response.json();
    const automod = parseAssessment(body.choices[0].message.content);
    automod.hash = hash;
    retry[id].result = 'success';
    return automod;
  } catch {
    retry[id].result = 'bad payload';
    throw new Error('Invalid assessment response');
  }
}

// ===========================================================================================================

function previousAutomods() {
  const prev = Object.fromEntries(posts.filter(p => p.automod).map(p => [p._id, p.automod]));

  if (args.out && fs.existsSync(args.out)) {
    const selected = new Set(posts.map(p => p._id));
    const retained = [];
    for (const line of fs.readFileSync(args.out, 'utf-8').split('\n').filter(Boolean)) {
      const { _id, automod } = JSON.parse(line);
      if (selected.has(_id) && automod?.lockedBy == null) prev[_id] = automod;
      else retained.push(line);
    }
    fs.writeFileSync(args.out, retained.length ? retained.join('\n') + '\n' : '');
  }
  return prev;
}

// ===========================================================================================================

function needsUpdate(automod, hash) {
  if (!automod || args.force) return true;
  if (automod.version !== schemaVersion) return true;
  if (automod.hash !== hash) return true;
  return false;
}

// ===========================================================================================================

export function completionPayload(model, prompt, content, temperature) {
  return {
    model,
    max_tokens: 4096,
    temperature,
    reasoning: { enabled: false },
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: prompt },
      { role: 'user', content },
    ],
  };
}

export function parseAssessment(content) {
  if (typeof content !== 'string') throw new Error('Missing assessment content');
  const open = '<think>',
    close = '</think>';
  let text = content.trim();
  while (text.startsWith(open)) {
    const end = text.indexOf(close);
    if (end < 0) throw new Error('Truncated reasoning block in LLM response');
    if (text.slice(open.length, end).includes(open)) throw new Error('Nested reasoning in response');
    text = text.slice(end + close.length).trimStart();
  }
  if (text.includes(open) || text.includes(close)) throw new Error('Unexpected reasoning in response');
  const fenced = /^```(?:json)?[ \t]*\r?\n([\s\S]*)\r?\n```$/i.exec(text);
  const original = JSON.parse(fenced ? fenced[1] : text);
  if (!original || typeof original !== 'object' || Array.isArray(original))
    throw new Error('Expected an assessment object');
  const q = original.quality?.trim().toLowerCase();
  if (!Object.hasOwn(qualities, q)) throw new Error('Invalid assessment quality');
  const fixed = { quality: qualities[q], version: schemaVersion };
  if (q === 'good' || q === 'great') {
    const value = original.evergreen;
    if (typeof value === 'boolean') fixed.evergreen = value;
    else if (typeof value === 'string' && /^(true|false)$/i.test(value.trim()))
      fixed.evergreen = value.trim().toLowerCase() === 'true';
  }
  if (q !== 'spam') maybeCopy(original, fixed, 'commercial');
  maybeCopy(original, fixed, 'flagged');
  return fixed;
}

// ===========================================================================================================

function maybeCopy(src, dest, key) {
  if (typeof src[key] !== 'string') return;
  const v = src[key].trim().toLowerCase();
  if (v === '' || v === 'none' || v === 'false') return;
  dest[key] = src[key].trim();
}

// ===========================================================================================================

async function maybeBulkWrite(bufferSize) {
  if (bulkOps.length === 0 || bulkOps.length < bufferSize) return;
  const ops = bulkOps.slice();
  bulkOps.length = 0;
  const result = await db.collection('ublog_post').bulkWrite(ops, { ordered: false });
  progress.skipped += ops.length - result.matchedCount;
  if (args.printIds && !result.matchedCount) retry[ops[0].updateOne.filter._id].result = 'skipped';
}

// ===========================================================================================================

// Exported rows contain the hash of the exact prompt input. Re-read current editions in bounded batches.
export async function mergeAssessments(collection, rows) {
  let matched = 0;
  for (let i = 0; i < rows.length; i += flushEvery) {
    const batch = new Map(rows.slice(i, i + flushEvery).map(({ _id, automod }) => [_id, automod]));
    const current = await collection
      .find({ ...eligible, _id: { $in: [...batch.keys()] } }, { projection })
      .toArray();
    const writes = current.map(post => assessmentWrite(post, batch.get(post._id))).filter(Boolean);
    if (writes.length) matched += (await collection.bulkWrite(writes, { ordered: false })).matchedCount;
  }
  return rows.length - matched;
}

async function mergeAndExit() {
  if (!fs.existsSync(args.merge)) await exit(`merge file '${args.merge}' not found`, 1);
  let [msg, code] = [undefined, 1];
  try {
    const rows = fs.readFileSync(args.merge, 'utf-8').split('\n').filter(Boolean).map(JSON.parse);
    const skipped = await mergeAssessments(db.collection('ublog_post'), rows);
    if (skipped) console.warn(`Skipped ${skipped} unavailable, locked or outdated assessments.`);
    code = 0;
  } catch (e) {
    msg = `merge error: ${String(e)} ${JSON.stringify(e)}`;
  }
  await exit(msg, code);
}

// ===========================================================================================================

function report() {
  if (process.stdout.isTTY) {
    process.stdout.clearLine(0);
    process.stdout.cursorTo(0);
  }
  if (progress.skipped)
    console.warn(`Skipped ${progress.skipped} unavailable, locked or outdated assessments.`);

  const [successIds, errorIds, dirtyIds] = [[], [], []];

  for (const [id, r] of Object.entries(retry)) {
    if (r.result === 'dirty') dirtyIds.push(id);
    else if (r.result === 'success' || r.result === 'unchanged') successIds.push(id);
    else if (r.result !== 'skipped') errorIds.push(id);
  }

  if (args.dryRun) {
    console.log(`${dirtyIds.length}/${progress.total} needs update`);
    if (args.printIds) console.log(dirtyIds.join(' '));
  } else {
    if (args.printIds) console.log(`succeeded: ${successIds.join(' ')}`);
    if (errorIds.length > 0) {
      const report = `failed: ` + errorIds.join(' ');
      console.error(report);
      if (args.log) fs.appendFileSync(args.log, report + '\n');
    }
  }
}

// ===========================================================================================================

export function parseArgs(argv, env) {
  if (argv.some(arg => arg === '--key' || arg.startsWith('--key=')))
    throw new Error('The --key option has been removed. Set TOGETHER_API_KEY in the environment.');
  if (argv.includes('--help') || argv.includes('-h')) return { help: true };
  const boolArgs = new Set(['dry-run', 'print-ids', 'force']);
  const stringArgs = new Set(['host', 'db', 'from', 'to', 'out', 'merge', 'log']);

  const args = { ppm: 500, host: '127.0.0.1', db: 'lichess', ids: [] };
  argv.forEach(arg => {
    if (/^[A-Za-z0-9]{8}$/.test(arg)) args.ids.push(arg);
    else if (!parseDashArg(arg)) throw new Error('Invalid argument. Run with --help for usage.');
  });
  if (!args.merge && !args.dryRun) {
    args.key = env.TOGETHER_API_KEY?.trim();
    if (!args.key) throw new Error('Set TOGETHER_API_KEY in the environment before running assessments.');
  }
  if (isNaN(args.ppm) || args.ppm <= 0 || args.ppm > 10000) throw new Error('Invalid --ppm value');
  return args;

  function parseDashArg(arg) {
    if (!arg.startsWith('--')) return false;
    const [key, value] = arg.slice(2).split(/=(.*)/s);
    const jsKey = key.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (boolArgs.has(key)) {
      if (![undefined, 'true', '1', 'false', '0'].includes(value)) return false;
      args[jsKey] = [undefined, 'true', '1'].includes(value);
    } else if (stringArgs.has(key) && value) args[jsKey] = value;
    else if (key === 'ppm') args.ppm = Number(value);
    else return false;
    return true;
  }
}

// ===========================================================================================================

function getQuery() {
  const filters = [eligible];
  if (args.ids.length > 0) filters.push({ _id: { $in: args.ids } });
  else {
    if (args.from) {
      const fromDate = new Date(`${args.from}T00:00:00.000Z`);
      if (isNaN(fromDate.valueOf())) exit(`bad --from date ${args.from}. use YYYY-MM-DD`, 1);
      filters.push({ 'lived.at': { $gte: fromDate } });
    }
    if (args.to) {
      const toDate = new Date(`${args.to}T23:59:59.999Z`);
      if (isNaN(toDate.valueOf())) exit(`bad --to date ${args.to}. use YYYY-MM-DD`, 1);
      filters.push({ 'lived.at': { $lte: toDate } });
    }
  }
  return { $and: filters };
}

// ===========================================================================================================

function showProgress() {
  if (!process.stdout.isTTY) return;
  const { processed, total, errors } = progress;
  process.stdout.clearLine(0);
  process.stdout.cursorTo(0);
  process.stdout.write(
    `${processed}/${total} processed, ${errors} retries, ${Math.floor((processed * 100) / total)}% complete`,
  );
}

// ===========================================================================================================

function exit(message, code = 0) {
  if (message) console.log(message);
  if (!client) process.exit(code);
  return client.close().then(() => process.exit(code));
}

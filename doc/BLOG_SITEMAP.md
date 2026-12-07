# Blog sitemap

Production publishes `https://lixiangqi.com/sitemap.xml`, advertised in
`https://lixiangqi.com/robots.txt`. The sitemap is generated from published official
blog data, including each published language edition. No manually maintained URL
list or per-post deployment is required. Its metadata cache expires after 30 seconds.

`UblogApi` uses the existing visibility query: source posts must be live, their
blogs must be above the unlisted tier, and their authors must be enabled. Translation
drafts and revisions without a publication timestamp are excluded. Ordinary community
posts retain their existing crawler policy; this change does not make them indexable.
The sitemap endpoint returns 404 when production crawling is disabled or the host
is not the configured canonical host. Authentication on private pages is unchanged.

Every published article edition has a self-canonical location, its actual revision
timestamp and reciprocal language alternatives. Before exceeding 10,000 source
articles or 50,000 edition URLs, split the article feed into smaller files.

## Coverage reports

The deployment readiness probe and the publication workflow read the complete
URL set at `/sitemap.xml`. The same entries are available by section through
`/sitemap-core.xml`, `/sitemap-learn.xml`, `/sitemap-training.xml`,
`/sitemap-variants.xml` and `/sitemap-blog.xml`. Robots.txt advertises all six.
Root-level paths keep every URL in scope for crawlers discovering feeds through
robots.txt. Counts from the five sections add up to the aggregate. Do not add the aggregate
a second time. Search Console only reports a submitted feed after it processes it.

The unprefixed official archive negotiates language. Anonymous readers can use
`/en/blog/official`, `/zh/blog/official` and `/vi/blog/official` directly. The existing
archive cards and next-page links lead to older articles in that language.
Each page keeps its archive path, including requests from the mobile reader.
The adult app recognizes all three explicit paths and requests that article
language even if the app interface uses a different one. Deploy the server
routes before releasing that app update. Xiangqi Kids has no blog reader.
Individual practice positions, private tournaments and empty scheduled events
in progress or awaiting players are excluded from search. Completed public
events and puzzle themes retain their normal indexing policy.

## Repeatable checks

Use a crawlable isolated preview with its canonical host set to the preview
origin. From the repository root in PowerShell, run the following with the
preview address in `BASE_URL`.

```powershell
$env:DISCOVERABILITY_TEST = '1'
pnpm exec playwright test tests/discoverability.spec.ts --project chromium --workers 1
if ($LASTEXITCODE) { exit $LASTEXITCODE }
```

The test checks the section totals and fetches each aggregate URL without
following redirects. It checks origin, HTTP status, indexing directives,
canonical and language links, and initial page content. Use a stable fixture
while testing so that publications and puzzle counts cannot change mid-run.
For full coverage, use more than one page of published articles and set
`DISCOVERABILITY_PUZZLE_ID` to a playable puzzle. Set
`DISCOVERABILITY_TOURNAMENT_IDS` to four comma-separated IDs in order,
an empty upcoming scheduled event, a private event, a finished public event
and a public event with players. The two fixture-specific tests skip when
their corresponding variables are absent.

For monthly comparisons, export two non-overlapping, equal-length periods from
the same Search Console property with identical filters and daily granularity.
Use the English Web performance CSV ZIPs containing `Chart.csv` and `Queries.csv`.
Keep both exports and any saved output outside Git.

```powershell
python scripts/search_performance.py previous.zip current.zip
if ($LASTEXITCODE) { exit $LASTEXITCODE }
```

The script reads the two ZIPs locally without a Google account or network access.
It compares property totals, exact brand share and priority terms. Missing query
rows are unreported. Review submitted and indexed counts separately by section
and compare mobile and desktop results with the same market and time filters.

## November 8, 2026 verification and deployment

- Both blog test suites passed: 18 tests, including published-versus-draft sitemap
  coverage. Scala formatting and compilation passed. Frontend formatting, lint and
  format verification passed. `git diff --check` passed.
- The deployment readiness check now verifies the robots sitemap declaration, valid
  XML and unique canonical blog URLs. All 84 deployment tests passed.
- All 21 production URLs returned HTTP 200 without redirect, with self-canonical
  tags, no `noindex` header/meta directive, and matching reciprocal language links.
- The live database inventory contained exactly seven live source articles, all
  official, each with Chinese and Vietnamese published editions.
- Deployed only the application, blog and generated-route jars; retained the existing
  Linux runtime dependencies, frontend assets, configuration and persistent data.
  No data migration was needed. Source comparison against the previous release found
  only sitemap changes. A bytecode audit explained other changed classes as compiler
  metadata/order and three unused compiler-generated locals in the unchanged blog UI.
- Deployment held the shared operation lock, checked original and uploaded artifact
  hashes, and retained rollback copies at
  `/opt/lixiangqi-beta-sitemap-20261109T015513Z`. Public homepage, training, video,
  explorer, stylesheet, crawler policy and private-page authentication checks passed.
- Full backend/integration tests and a Linux rebuild were not rerun for this narrow
  sitemap change; the two blog suites, compilation and live checks are the validation
  performed here. No commit or push was made.

## November 8 mobile reconciliation

LiXiangQi Mobile: not applicable. Its existing blog API and edition URLs are unchanged;
it does not consume robots.txt or XML sitemaps. No app release is needed.

Xiangqi Kids: not applicable. It has no blog consumer, and this crawler endpoint changes
none of its gameplay, puzzle, account or board contracts. No app release is needed.

The reconciliation scanner was run for both siblings. This review covers only the
original sitemap files; no broad checkpoint was advanced.
Account-specific Search Console outcomes and submission records are kept privately
under the Git-ignored `blog/private-operations/` directory. They must not be committed.

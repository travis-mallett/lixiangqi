# Public pages and search

## Adding a page or language

1. Serve the heading and useful content in the first HTML response. Keep it available to readers after the app starts. Give the page an accurate translated title and summary. Link it from the next logical step in an existing lesson, game or reference page.
2. Decide whether the URL represents a distinct, public resource. Use `Page.noRobots` on private views, searches, transient results and personal state. Enforce access control separately. Keep crawler access to public exclusions so a crawler can read the directive. Avoid putting a URL with private state in metadata.
3. Define real editions in [PageLinks](../modules/ui/src/main/PageLinks.scala). A translated menu alone does not create an edition. Check the actual copy, language tag, explicit route and region fallback. The neutral URL negotiates a language. Its alternate label is `x-default`. Use `zh-Hans` for Simplified and `zh-Hant` for Traditional. Only advertise Traditional URLs that serve Traditional content.
4. For a durable entry point, register the route once in [PublicSitemap](../modules/web/src/main/PublicSitemap.scala). The section feeds and aggregate share that list. Official posts use their published language sets and actual publication or revision timestamps. Follow [the publishing workflow](../blog/AGENTS.md) for article work.
5. Match structured fields to the visible content. For video, provide a single watch URL. Supply the actual upload date, thumbnail and accessible player before emitting video data. For articles, check each translated title, public URL and image. Verify each [encyclopedia](../modules/ui/src/main/Xiangqipedia.scala) target and heading in its destination language after a move or translation.

## Crawl boundaries

- Link each real result page through ordinary anchors. Preserve meaningful filters in navigation. Omit default sorts and tracking parameters in canonicals. Return a missing-page response past the end. Test with a full last page and with filtered-out records.
- Prefer public topics and courses over individual puzzle attempts. Never add personal training, game tokens, position parameters, viewer frames or open challenges to the sitemap.
- [ReplayIndex](../modules/round/src/main/ui/ReplayIndex.scala) filters games before the public event lookup. The spectator page for an eligible completed score includes the same moves for readers and search crawlers. Review the eligibility tests before expanding this policy.
- Crawler identifiers are hints. They grant no permissions. Compare anonymous browsers and bot user agents with identical language preferences. Keep API and mobile representations separate in caches.

## Repeatable preview checks

Use a staged site with an isolated database, working catalog and published example posts. Set `BASE_URL` and `WEB_ORIGIN` to the preview origin. Set `DISCOVERABILITY_TEST=1`. Supply test records from the same instance.

| Variable                         | Required records, in order                                                                     |
| -------------------------------- | ---------------------------------------------------------------------------------------------- |
| `DISCOVERABILITY_PUZZLE_ID`      | A playable public puzzle                                                                       |
| `DISCOVERABILITY_TOURNAMENT_IDS` | Empty scheduled event, private event, completed public event, populated public event           |
| `DISCOVERABILITY_REPLAY_IDS`     | Eligible game, private event game, unscheduled event game, assisted game, live game, challenge |

Separate IDs with commas. Missing fixture variables skip those cases. Run the browser tests after building both server and assets.

```sh
pnpm exec playwright test tests/discoverability.spec.ts --project=chromium --workers=1
pnpm exec playwright test tests/board-editor.spec.ts --grep "localized editor" --project=chromium
```

Compare `/sitemap.xml` with the union of `/sitemap-{core,learn,training,variants,blog}.xml`. Check for duplicate URLs, bad statuses, conflicting language or robot signals, missing reciprocal links and dates in the future. Check the rendered and source HTML for the same sample in each language. Include small screens, keyboard navigation, reduced motion and a session with external players blocked. Release the staged server and matching browser assets together.

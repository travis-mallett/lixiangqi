# Windows local preview

Double-click `Start Lixiangqi.cmd` in the repository root. It starts local
MongoDB and Redis, the native Lila websocket service, the read-only Xiangqi
explorer, the Pikafish move worker, the native Xiangqi image exporter, and the full Lixiangqi application.
It then opens `http://lixiangqi.localhost:9663`, a trusted loopback origin that
allows the browser Pikafish engine to use shared memory.

## Local dependencies

Keep the Git-ignored `.runtime/` directory with the checkout. The launcher
requires MongoDB Server under `.runtime/mongodb/`, Redis under `.runtime/redis/`,
a full JDK 21 under `.runtime/jdk-21/`, and `.runtime/sbt/sbt-launch-2.0.3.jar`.
Use the Node version from `.node-version` on PATH or under `.runtime/node/`.
Python runs from `.venv/Scripts/python.exe`.

The launcher installs the MongoDB shell and database tools, Pikafish, Swiss
pairing engine and patched WebSocket service under `.runtime/` as needed.
Keep the cached Swiss ZIP there for offline installation. On an existing
checkout, stop preview before moving these dependencies from `.tools/`.
Keep any unrelated experiments and backups separate. Preview does not
require `.tools/`.

After stopping the application and gateway, the launcher clears generated
`target/bg-jobs` directories in both the checkout and `.runtime/lila-ws/`.
Use `scripts/windows/Start-Lixiangqi.ps1 -StopOnly` for the same cleanup
without starting a preview.

## Preview data and services

All processes bind to the local machine. Runtime data is under `data/local`,
generated assets are under `public`, and diagnostic output is under `logs`.
The launcher refreshes the disposable preview from a verified production
snapshot, preserving a backup of existing preview content before replacement.
It then applies the native study and analysis schemas while writers remain
stopped. Source games remain in their independent read-only catalog databases.

### Snapshot retention

The current snapshot counts toward the three retained exports on each machine.
After a verified download the capture tool rotates the server's preview exports
under the deployment data lock. It also removes recognized interrupted captures
older than 24 hours. It does not install a scheduled job on the server.

Once the website passes its health check, the launcher keeps the three newest
downloads in `data/local/production-snapshots` and the one rollback archive
identified by `data/local/preview-environment/state.json` in
`data/local/preview-backups`. A failed launch can temporarily leave extra
copies. Cleanup checks retained files against their SHA-256 manifests and
leaves unrelated files, separate migration recovery records and the professional
games catalogue alone.

To preview local cleanup without changing files, run from the repository root

```powershell
$id = (Get-Content data/local/production-snapshots/current.json -Raw | ConvertFrom-Json).snapshotId
& .venv/Scripts/python.exe -m tools.environment_data.retention data/local $id --dry-run
if ($LASTEXITCODE) { exit $LASTEXITCODE }
```

Set `LIXIANGQI_FISHNET_KEY` to a key registered in the preview database to run
the native server-analysis worker. With no key, startup reports that the local
worker is unconfigured. Browser analysis and other services remain available.
`-StopOnly` stops the application, gateway, explorer, image exporter and both
Pikafish worker modes using process ownership checks.

For a non-interactive check without opening a browser:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\windows\Start-Lixiangqi.ps1 -NoBrowser
```

Pass `-LanAccess` to serve the site at this computer's local-network address.
Plain HTTP LAN origins cannot expose `SharedArrayBuffer`, so browser Pikafish
analysis requires the default loopback mode or a trusted HTTPS proxy.

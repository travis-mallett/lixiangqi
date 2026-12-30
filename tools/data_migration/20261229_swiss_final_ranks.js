// Run with the application stopped. Requeue interrupted final rounds, then add fr to historical players.
// Backups keep the original event and player documents keyed by their respective IDs.
// Restore a migrated event with replaceOne({_id: original._id}, original) per backup row.
(() => {
  const players = db.swiss_player;
  const backup = db.swiss_player_before_final_ranks_20261229;
  function backupRows(source, affected, target, id) {
    // Copy server-side to preserve BSON types. An interrupted run must never overwrite recovery data.
    source
      .aggregate([
        { $match: affected },
        // A no-op update pipeline also preserves insertion order, unlike keepExisting.
        {
          $merge: {
            into: target.getName(),
            whenMatched: [{ $replaceWith: '$$ROOT' }],
            whenNotMatched: 'insert',
          },
        },
      ])
      .toArray();
    // Mongo equality coerces numeric subtypes. Check the stored field types too.
    const types = path => ({
      $map: { input: { $objectToArray: path }, in: { $type: '$$this.v' } },
    });
    const signature = path => [path, types(path), types(path + '.settings')];
    const mismatch = source.aggregate([
      { $match: affected },
      { $project: { original: '$$ROOT' } },
      { $lookup: { from: target.getName(), localField: '_id', foreignField: '_id', as: 'saved' } },
      { $set: { saved: { $arrayElemAt: ['$saved', 0] } } },
      { $match: { $expr: { $ne: [signature('$original'), signature('$saved')] } } },
      { $limit: 1 },
    ]);
    if (mismatch.hasNext()) throw new Error('Swiss ' + id + ' - missing or conflicting backup');
  }

  // A legacy last-game handler could persist the last result and then stop before
  // recording finishedAt. Only requeue an unambiguous completed final round.
  const prior = db.swiss_before_finish_retry_20261229;
  const stranded = {
    finishedAt: { $exists: false },
    nextRoundAt: { $exists: false },
    winnerId: { $exists: false },
    nbOngoing: { $gte: 0 },
    nbPlayers: { $gte: 2 },
    round: { $gt: 0 },
    'settings.i': { $ne: 99999999 }, // manual rounds
    $expr: { $eq: ['$round', '$settings.n'] },
  };
  for (const event of db.swiss.find(stranded)) {
    const id = event._id;
    const pairs = db.swiss_pairing.find({ s: id }, { r: 1, t: 1 }).toArray();
    const last = pairs.filter(pair => pair.r === event.round);
    if (!last.length || pairs.some(pair => ![0, 1, null].includes(pair.t))) continue;
    if (players.countDocuments({ s: id }) !== event.nbPlayers) continue;
    // A positive counter may be stale after a crash before its decrement. Require
    // a terminal, matching game for every pairing in that case, even with ranks.
    const stale = event.nbOngoing > 0;
    const ids = (stale ? pairs : last).map(pair => pair._id);
    // The game store can expire old games. Missing games alone are not proof
    // of completion. A partial allocation also establishes that scoring started.
    const games = db.game5.find({ _id: { $in: ids } }, { s: 1, iid: 1 }).toArray();
    if (games.some(game => game.iid !== id || !Number.isInteger(game.s) || game.s < 25)) continue;
    if (games.length !== ids.length && (stale || !players.findOne({ s: id, fr: { $exists: true } })))
      continue;
    const filter = { ...stranded, _id: id };
    backupRows(db.swiss, filter, prior, id);
    const result = db.swiss.updateOne(filter, { $set: { nextRoundAt: new Date() } });
    if (result.modifiedCount !== 1 || !db.swiss.findOne({ _id: id, nextRoundAt: { $type: 'date' } }))
      throw new Error('Could not reschedule Swiss ' + id);
    print('Rescheduled finalization of Swiss ' + id);
  }

  // Use the player index on s rather than issuing a round trip for every historical tournament.
  const unranked = { fr: { $exists: false } };
  const pending = db.swiss
    .aggregate([
      { $match: { finishedAt: { $exists: true } } },
      {
        $lookup: {
          from: players.getName(),
          localField: '_id',
          foreignField: 's',
          pipeline: [{ $match: unranked }, { $limit: 1 }, { $project: { _id: 1 } }],
          as: 'unranked',
        },
      },
      { $match: { 'unranked.0': { $exists: true } } },
      { $project: { winnerId: 1, nbPlayers: 1 } },
    ])
    .toArray();
  if (!pending.length) {
    print('Swiss final ranks are up to date.');
    return;
  }

  // Activity records use the actual award order. Some may already have aged out.
  const awards = new Map(pending.map(event => [event._id, new Map()]));
  for (const row of db.activity2.find({ 'w.i': { $in: [...awards.keys()] } }, { w: 1 })) {
    const user = row._id.split(':')[0];
    for (const entry of row.w) {
      const ranks = awards.get(entry.i);
      if (!ranks) continue;
      if (ranks.has(user) && ranks.get(user) !== entry.r)
        throw new Error('Conflicting activity ranks in Swiss ' + entry.i);
      ranks.set(user, entry.r);
    }
  }

  let migrated = 0;
  for (const event of pending) {
    const id = event._id;
    const rows = players.find({ s: id }).sort({ c: -1, u: 1 }).toArray();
    const fail = reason => {
      throw new Error('Swiss ' + id + ' - ' + reason);
    };
    if (rows.length !== event.nbPlayers || new Set(rows.map(row => row.u)).size !== rows.length)
      fail('unexpected player count or duplicate user');
    const ranks = awards.get(id);
    const places = new Map();
    function place(row, rank) {
      if (!Number.isInteger(rank) || rows[rank - 1]?.c !== row.c) fail('rank contradicts score');
      if (places.has(rank) && places.get(rank) !== row) fail('duplicate rank');
      places.set(rank, row);
    }
    for (const row of rows) {
      if (!Number.isInteger(row.c)) fail('invalid score');
      if (row.fr !== undefined) place(row, row.fr);
      if (ranks.has(row.u)) place(row, ranks.get(row.u));
      if (row.u === event.winnerId) place(row, 1);
    }
    if (event.winnerId === 'ghost' && !places.has(1)) {
      const ghosts = rows.filter(row => row.u.startsWith('!') && row.c === rows[0].c);
      if (ghosts.length !== 1) fail('cannot identify deleted winner');
      place(ghosts[0], 1);
    } else if (event.winnerId && event.winnerId !== 'ghost' && places.get(1)?.u !== event.winnerId) {
      fail('winner missing');
    }
    const known = new Set(places.values());
    if (known.size !== places.size) fail('conflicting winner or activity');
    const unplaced = rows.filter(row => !known.has(row));
    // Fill only unrecorded slots, by score and then canonical ID.
    let next = 0;
    const ordered = rows.map((_, i) => places.get(i + 1) ?? unplaced[next++]);
    if (event.winnerId === 'ghost' && !ordered[0].u.startsWith('!')) fail('cannot identify deleted winner');
    const updates = [];
    for (const [index, row] of ordered.entries()) {
      if (row.fr !== undefined) continue;
      updates.push({
        updateOne: {
          filter: { _id: row._id, s: id, c: row.c, fr: { $exists: false } },
          update: { $set: { fr: NumberInt(index + 1) } },
        },
      });
    }
    backupRows(players, { s: id, ...unranked }, backup, id);
    const result = players.bulkWrite(updates);
    if (result.modifiedCount !== updates.length) fail('partial update');
    const checked = players.find({ s: id }).sort({ fr: 1 }).toArray();
    if (
      checked.length !== ordered.length ||
      checked.some((row, i) => row.fr !== i + 1 || row._id !== ordered[i]._id)
    )
      fail('failed to verify final order');
    migrated += updates.length;
    print('Verified Swiss ' + id + ', ' + updates.length + ' final ranks added.');
  }
  print('Swiss final ranks added: ' + migrated);
})();

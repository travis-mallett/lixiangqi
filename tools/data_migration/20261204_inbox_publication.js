// Run against the application database while its writers are stopped.
(() => {
  const version = '20261204_inbox_publication';
  const progress = db.getCollection('__data_migrations');
  db.msg_msg.createIndex({ tid: 1, date: -1, _id: -1 }, { name: 'msg_timeline_cursor' });
  db.msg_msg.createIndex({ dispatchAt: 1 }, { partialFilterExpression: { dispatchAt: { $exists: true } } });
  db.msg_thread.createIndex({ notifyAt: 1 }, { partialFilterExpression: { notifyAt: { $exists: true } } });
  if (progress.findOne({ _id: version, done: true })) {
    print('Inbox publication repair is already complete.');
    return;
  }
  const backup = db.getCollection('__recovery_' + version);
  function preserve(collection, id, original) {
    const key = { collection, id };
    const write = backup.updateOne(
      { _id: key },
      { $setOnInsert: { original, savedAt: new Date() } },
      { upsert: true },
    );
    const saved = backup.findOne({ _id: key });
    if (!saved || !Object.hasOwn(saved, 'original')) throw new Error('Missing inbox recovery snapshot');
    if (write.upsertedCount && EJSON.stringify(saved.original) !== EJSON.stringify(original))
      throw new Error('Inbox recovery snapshot differs from its source');
  }
  const counts = { scanned: 0, rebuilt: 0, stale: 0, tombstones: 0, ambiguous: 0 };
  // Old muted sends share storage with locally hidden messages. Never infer an audience from those rows.
  const candidates = db.msg_msg.aggregate(
    [
      { $match: { tid: { $regex: '^[^~/]+/[^/]+$' }, requestDigest: { $exists: true } } },
      { $sort: { tid: 1, date: -1, _id: -1 } },
      { $group: { _id: '$tid', id: { $first: '$_id' } } },
    ],
    { allowDiskUse: true },
  );
  for (const candidate of candidates) {
    counts.scanned++;
    const thread = db.msg_thread.findOne({ _id: candidate._id });
    const m = db.msg_msg.findOne({ _id: candidate.id });
    if (thread && thread.lastMsg.date >= m.date) continue;
    const users = candidate._id.split('/');
    const dest = users.find(u => u !== m.user);
    if (
      !users.includes(m.user) ||
      !dest ||
      !m._id.startsWith(m.user + '_') ||
      m.del?.length ||
      m.deletedAt ||
      (m.deliveryTo !== dest && !m.deliveredAt) ||
      thread?.del?.length ||
      thread?.maskFor ||
      Object.keys(thread?.preview ?? {}).length ||
      db.msg_msg.countDocuments({ tid: m.tid, date: { $gte: m.date }, _id: { $ne: m._id } }, { limit: 1 })
    ) {
      db.getCollection('__review_' + version).updateOne(
        { _id: candidate._id },
        { $set: { candidate: candidate.id, reason: 'visibility or order requires review' } },
        { upsert: true },
      );
      counts.ambiguous++;
      continue;
    }
    const lastMsg = {
      id: m._id,
      user: m.user,
      text: m.text.slice(0, 60),
      date: m.date,
      read: !!m.readAt,
      deleted: false,
      ...(m.readAt && { readAt: m.readAt }),
      ...(m.deliveredAt && { deliveredAt: m.deliveredAt }),
    };
    preserve('msg_thread', candidate._id, thread);
    if (thread) {
      db.msg_thread.updateOne({ _id: candidate._id }, { $set: { lastMsg, maskWith: { date: m.date } } });
      counts.stale++;
    } else {
      db.msg_thread.insertOne({ _id: candidate._id, users, lastMsg, maskWith: { date: m.date }, del: [] });
      counts.rebuilt++;
    }
    if (db.msg_thread.findOne({ _id: candidate._id })?.lastMsg?.id !== m._id)
      throw new Error('Inbox thread repair could not be verified');
  }
  // Older servers left deleted group previews unread. Preserve the whole previous room once.
  for (const group of db.msg_group.find()) {
    const changes = {};
    for (const [user, preview] of Object.entries(group.previews ?? {})) {
      if (preview.deleted && !preview.read) changes['previews.' + user + '.read'] = true;
    }
    if (Object.keys(changes).length) {
      preserve('msg_group', group._id, group);
      const result = db.msg_group.updateOne({ _id: group._id }, { $set: changes });
      if (result.modifiedCount !== 1 || !db.msg_group.findOne({ _id: group._id, ...changes }))
        throw new Error('Group tombstone repair could not be verified');
      counts.tombstones += Object.keys(changes).length;
    }
  }
  progress.updateOne(
    { _id: version },
    { $set: { done: true, completedAt: new Date(), counts } },
    { upsert: true },
  );
  print('Inbox publication repair: ' + JSON.stringify(counts) + '. Recovery snapshots retained.');
})();

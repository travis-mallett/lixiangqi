// Run with the app stopped. Restore the removed value from the matching backup _id if needed.
(() => {
  const prefs = db.pref;
  const backup = db.pref_before_retire_rook_castle_20261229;
  const affected = { rookCastle: { $exists: true } };
  const count = prefs.countDocuments(affected);
  if (!count) {
    print('No castling preferences to retire.');
    return;
  }

  const invalid = prefs.findOne({
    ...affected,
    $expr: { $or: [{ $ne: [{ $type: '$_id' }, 'string'] }, { $not: [{ $in: ['$rookCastle', [0, 1]] }] }] },
  });
  if (invalid) throw new Error('Unexpected preference identifier or castling value.');

  // A shell round trip can silently change BSON numeric types in unrelated preferences.
  print('Backing up ' + count + ' preferences.');
  prefs
    .aggregate([
      { $match: affected },
      // A no-op update pipeline also preserves insertion order, unlike keepExisting.
      {
        $merge: {
          into: backup.getName(),
          whenMatched: [{ $replaceWith: '$$ROOT' }],
          whenNotMatched: 'insert',
        },
      },
    ])
    .toArray();

  // MongoDB equates numeric subtypes. A previous backup must also preserve the type of the field we remove.
  const signature = path => [path, { $type: path + '.rookCastle' }];
  const mismatch = prefs.aggregate([
    { $match: affected },
    { $project: { original: '$$ROOT' } },
    { $lookup: { from: backup.getName(), localField: '_id', foreignField: '_id', as: 'saved' } },
    { $set: { saved: { $arrayElemAt: ['$saved', 0] } } },
    { $match: { $expr: { $ne: [signature('$original'), signature('$saved')] } } },
    { $limit: 1 },
  ]);
  if (mismatch.hasNext()) throw new Error('Missing or conflicting preference backup.');
  const result = prefs.updateMany(affected, { $unset: { rookCastle: '' } });
  if (result.modifiedCount !== count || prefs.findOne(affected))
    throw new Error('Incomplete removal of castling preferences.');
  print('Verified removal of ' + count + ' castling preferences.');
})();

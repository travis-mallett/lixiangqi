package reactivemongo.api

import reactivemongo.api.bson.collection.BSONCollection

/** ReactiveMongo RC20 creates a session-bound DB when starting a transaction. Its public
  * connection.database(name) starts an independent handle. Retain the driver's session when the transaction
  * spans databases on the same deployment.
  */
object TransactionCollection:
  def apply(transaction: DB, target: BSONCollection): BSONCollection =
    val database =
      if transaction.name == target.db.name then transaction
      else
        new DB(
          target.db.name,
          transaction.connection,
          transaction.connectionState,
          transaction.failoverStrategy,
          transaction.session
        )
    database.collection[BSONCollection](target.name)

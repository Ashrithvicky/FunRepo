import { DatabaseSync } from 'node:sqlite';

type SqliteDatabase = InstanceType<typeof DatabaseSync>;

export function withImmediateTransaction<T>(database: SqliteDatabase, operation: () => T): T {
  let transactionStarted = false;

  try {
    database.exec('BEGIN IMMEDIATE;');
    transactionStarted = true;
    const result = operation();
    database.exec('COMMIT;');
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        database.exec('ROLLBACK;');
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], 'Database operation failed and could not be rolled back');
      }
    }
    throw error;
  }
}

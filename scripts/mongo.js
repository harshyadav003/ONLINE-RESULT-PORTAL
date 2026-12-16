import { MongoMemoryServer } from 'mongodb-memory-server-core';

// This launches the official mongod executable on loopback. Tests omit dbPath.
export async function startMongo(dbPath) {
  return MongoMemoryServer.create({
    binary: { version: '7.0.28', checkMD5: true },
    instance: { args: process.platform === 'win32' ? [] : ['--nounixsocket'], ip: '127.0.0.1', storageEngine: 'wiredTiger', ...(dbPath ? { dbPath } : {}) }
  });
}

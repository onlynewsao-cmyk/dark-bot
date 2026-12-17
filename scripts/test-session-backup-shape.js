'use strict';

const assert = require('assert');
const mongoose = require('mongoose');
const { docsParaBackup, entradasBackup } = require('../src/bot/sessionBackup');

const docs = [
  { fileName: 'creds', content: '{"noiseKey":"test"}' },
  { fileName: 'session-test:1.0@example.test', content: '{"registrationId":123}' },
];
const data = docsParaBackup(docs);
assert.deepStrictEqual(data, docs);

const backupSchema = new mongoose.Schema({ dados: { type: mongoose.Schema.Types.Mixed } });
const Backup = mongoose.models.SessionBackupShapeTest || mongoose.model('SessionBackupShapeTest', backupSchema);
const backup = new Backup({ dados: data });
assert.ifError(backup.validateSync());
assert.deepStrictEqual(backup.dados, docs);
assert.deepStrictEqual(entradasBackup(backup.dados), docs.map(({ fileName, content }) => [fileName, content]));

const oldMapSchema = new mongoose.Schema({ dados: { type: Map, of: String } });
const OldMap = mongoose.models.SessionBackupOldMapTest || mongoose.model('SessionBackupOldMapTest', oldMapSchema);
const oldMap = new OldMap({ dados: Object.fromEntries(docs.map(({ fileName, content }) => [fileName, content])) });
assert.ok(oldMap.validateSync(), 'Mongoose Map cannot represent dotted Baileys file names');
assert.deepStrictEqual(entradasBackup(new Map(docs.map(({ fileName, content }) => [fileName, content]))), docs.map(({ fileName, content }) => [fileName, content]));
assert.deepStrictEqual(entradasBackup(Object.fromEntries(docs.map(({ fileName, content }) => [fileName, content]))), docs.map(({ fileName, content }) => [fileName, content]));
assert.deepStrictEqual(entradasBackup(docs), docs.map(({ fileName, content }) => [fileName, content]));
assert.deepStrictEqual(entradasBackup(docs.map(({ fileName, content }) => [fileName, content])), docs.map(({ fileName, content }) => [fileName, content]));

console.log('Session backup: Mixed supports dotted Baileys names and restores current/legacy formats.');

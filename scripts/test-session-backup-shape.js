'use strict';

const assert = require('assert');
const mongoose = require('mongoose');
const { docsParaMapa } = require('../src/bot/sessionBackup');

const docs = [
  { fileName: 'creds', content: '{"noiseKey":"test"}' },
  { fileName: 'session-sender-device', content: '{"registrationId":123}' },
];
const data = docsParaMapa(docs);
assert.deepStrictEqual(data, {
  creds: '{"noiseKey":"test"}',
  'session-sender-device': '{"registrationId":123}',
});

const schema = new mongoose.Schema({ dados: { type: Map, of: String } });
const Model = mongoose.models.SessionBackupShapeTest || mongoose.model('SessionBackupShapeTest', schema);
const backup = new Model({ dados: data });
assert.ifError(backup.validateSync());
assert.deepStrictEqual(Array.from(backup.dados.entries()), Object.entries(data));

console.log('Session backup Map: Mongo/Mongoose accepts the serialized fileName → content map.');

'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const entry = require.resolve('baileys-v6');
const packageRoot = path.resolve(path.dirname(entry), '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
const receiveFile = path.join(packageRoot, 'lib', 'Socket', 'messages-recv.js');
const source = fs.readFileSync(receiveFile, 'utf8');

assert.strictEqual(packageJson.version, '6.7.24', 'test is pinned to the production baileys-v6 version');
assert.ok(source.includes('// DARK BOT PATCH: ack top-level WhatsApp status stanzas.'), 'postinstall patch marker is present');
assert.match(source, /const handleStatus = async \(node\) => \{[\s\S]*?await sendMessageAck\(node\);[\s\S]*?onUnexpectedError\(error, 'acking status stanza'\);[\s\S]*?\};/);

const offlineMap = source.match(/const nodeProcessorMap = new Map\(\[([\s\S]*?)\]\);/);
assert.ok(offlineMap, 'offline processor map exists');
assert.ok(offlineMap[1].includes("['status', handleStatus]"), 'offline status nodes enter the ordered queue');
assert.match(source, /ws\.on\('CB:status', \(node\) => \{\s*processNode\('status', node, 'acking status stanza', handleStatus\);\s*\}\);/);

const ackBuilder = source.match(/const sendMessageAck = async \(\{ tag, attrs, content \}, errorCode\) => \{([\s\S]*?)\n    \};/);
assert.ok(ackBuilder, 'Baileys ack builder exists');
assert.ok(ackBuilder[1].includes('class: tag'), 'ack copies the incoming stanza class');
assert.ok(ackBuilder[1].includes('stanza.attrs.type = attrs.type'), 'status ack preserves the stanza type');

require('baileys-v6');
console.log('Baileys status-ack patch: live/offline routing, ack fields, and module load verified.');

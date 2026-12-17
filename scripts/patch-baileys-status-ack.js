#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const entry = require.resolve('baileys-v6');
const packageRoot = path.resolve(path.dirname(entry), '..');
const packageJson = JSON.parse(fs.readFileSync(path.join(packageRoot, 'package.json'), 'utf8'));
const receiveFile = path.join(packageRoot, 'lib', 'Socket', 'messages-recv.js');
const marker = '// DARK BOT PATCH: ack top-level WhatsApp status stanzas.';

if (packageJson.version !== '6.7.24') {
  throw new Error(`Expected baileys-v6 6.7.24, found ${packageJson.version || 'unknown'}`);
}

let source = fs.readFileSync(receiveFile, 'utf8');
const complete = source.includes(marker)
  && source.includes("['status', handleStatus]")
  && source.includes("ws.on('CB:status'");

if (source.includes(marker)) {
  if (!complete) throw new Error('Baileys status-ack patch is incomplete; refusing to build.');
  console.log('[Baileys patch] top-level status acknowledgement already applied.');
  process.exit(0);
}

function replaceOnce(input, before, after, label) {
  const count = input.split(before).length - 1;
  if (count !== 1) {
    throw new Error(`Cannot apply Baileys status-ack patch: expected one ${label} anchor, found ${count}.`);
  }
  return input.replace(before, after);
}

const processorAnchor = '    const makeOfflineNodeProcessor = () => {';
const statusProcessor = `    ${marker}\n    const handleStatus = async (node) => {\n        try {\n            await sendMessageAck(node);\n        }\n        catch (error) {\n            onUnexpectedError(error, 'acking status stanza');\n        }\n    };\n`;
source = replaceOnce(source, processorAnchor, `${statusProcessor}${processorAnchor}`, 'offline processor');

const offlineMapAnchor = `            ['notification', handleNotification]\n        ]);`;
const offlineMapReplacement = `            ['notification', handleNotification],\n            ['status', handleStatus]\n        ]);`;
source = replaceOnce(source, offlineMapAnchor, offlineMapReplacement, 'offline node map');

const liveHandlerAnchor = `    ws.on('CB:notification', async (node) => {\n        processNode('notification', node, 'handling notification', handleNotification);\n    });`;
const liveHandlerReplacement = `${liveHandlerAnchor}\n    ws.on('CB:status', (node) => {\n        processNode('status', node, 'acking status stanza', handleStatus);\n    });`;
source = replaceOnce(source, liveHandlerAnchor, liveHandlerReplacement, 'live status handler');

fs.writeFileSync(receiveFile, source, 'utf8');
console.log('[Baileys patch] enabled live/offline status acknowledgements for baileys-v6 6.7.24.');

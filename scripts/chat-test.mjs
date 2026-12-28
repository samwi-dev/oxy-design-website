import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chatLinks } from '../src/lib/chat.ts';

const urls = (line) => chatLinks({ whatsapp: '886953721610', line }).map((l) => l.url);

test('LINE hidden until configured', () => assert.deepEqual(urls(''), ['https://wa.me/886953721610']));
test('official account', () => assert.equal(urls('@oxy')[1], 'https://line.me/R/ti/p/%40oxy'));
test('personal ID', () => assert.equal(urls('oxy.bags_1')[1], 'https://line.me/R/ti/p/~oxy.bags_1'));

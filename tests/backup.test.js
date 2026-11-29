import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApi } from '../extension/storage.js';

// 每日自动备份：以前整库拼成 data: 地址下载，库一过 2MB 就被 Chrome 拒收、备份静默跳过。
// 现在大库走 offscreen 的 blob: 地址；高亮笔记也在备份里。
const values = { paperTagConfig: { provider: 'qwen', autoDescribeTags: false } };
const queues = new Map();
if (!globalThis.navigator) Object.defineProperty(globalThis, 'navigator', { value: {} });
Object.defineProperty(navigator, 'locks', { value: { request(name, run) { const result = (queues.get(name) || Promise.resolve()).then(run); queues.set(name, result.catch(() => {})); return result; } } });
const event = { addListener() {} };
let alarmListener = null;
const downloads = [];
const offscreenMessages = [];
globalThis.chrome = {
  storage: { local: {
    async get(keys) { return Object.fromEntries([].concat(keys).map((key) => [key, structuredClone(values[key])])); },
    async set(data) { Object.assign(values, structuredClone(data)); },
    async remove(key) { delete values[key]; }
  } },
  runtime: {
    id: 'test', onMessage: event, onInstalled: event, onStartup: event, getPlatformInfo(fn) { fn?.({}); },
    async getContexts() { return [{}]; },
    async sendMessage(message) {
      if (message?.target !== 'offscreen') return undefined;
      offscreenMessages.push(message);
      return { ok: true, objectUrl: `blob:chrome-extension://test/${offscreenMessages.length}` };
    }
  },
  alarms: { onAlarm: { addListener(fn) { alarmListener = fn; } }, async get() { return null; }, async create() {}, async clear() {} },
  downloads: {
    async download(options) { downloads.push(options); return downloads.length; },
    async search({ id }) { return [{ id, state: 'complete' }]; },
    onChanged: { addListener() {}, removeListener() {} }
  }
};

async function runBackupAt(iso) {
  values.paperTagDailyBackupMeta = undefined;
  test.mock.timers.enable({ apis: ['Date'], now: new Date(iso) });
  try {
    alarmListener({ name: 'daily-json-backup' });
    for (let i = 0; i < 200 && !values.paperTagDailyBackupMeta; i += 1) await new Promise((resolve) => setImmediate(resolve));
  } finally {
    test.mock.timers.reset();
  }
}

test('a large library is backed up through a blob address and keeps highlights; a small one still uses a data address', async () => {
  await handleApi('/api/import', { method: 'POST', body: { papers: [{ id: 'paper_small', title: 'Small' }], tags: [], annotations: [] } });
  await import('../extension/background.js');
  assert.ok(alarmListener, '后台注册了备份闹钟');

  await runBackupAt('2026-11-24T17:00:00');
  assert.equal(downloads.length, 1);
  assert.match(downloads[0].url, /^data:application\/json;base64,/);
  assert.equal(downloads[0].filename, 'Paper_Mind-backup-2026-11-24.json');

  // 3MB 的剪藏正文：以前这里会因为超过 2MB 被悄悄跳过
  const markdown = '具身智能 world model '.repeat(170000);
  await handleApi('/api/import', { method: 'POST', body: { papers: [{ id: 'paper_big', title: 'Big', clips: [{ id: 'clip_big', markdown, sourceUrl: 'https://mp.weixin.qq.com/s/big' }] }], tags: [], annotations: [{ id: 'ann_1', docKeys: ['url:mp.weixin.qq.com/s/big'], surface: 'web', quote: { exact: '具身智能' }, paperId: 'paper_big' }] } });
  await runBackupAt('2026-11-25T17:00:00');
  assert.equal(downloads.length, 2);
  assert.match(downloads[1].url, /^blob:/);
  const blob = offscreenMessages.find((message) => message.type === 'text-blob');
  assert.ok(blob.text.length > 2 * 1024 * 1024);
  const backup = JSON.parse(blob.text);
  assert.equal(backup.store.annotations[0].id, 'ann_1', '高亮笔记在备份里');
  assert.equal(values.paperTagDailyBackupMeta.lastDate, '2026-11-25');
  assert.ok(offscreenMessages.some((message) => message.type === 'clip-blob-release'), '下载完释放 blob 地址');
});

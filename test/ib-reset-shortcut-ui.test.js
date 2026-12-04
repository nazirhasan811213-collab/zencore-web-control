'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

async function clientRows(demo = false) {
  const nodes = new Map();
  const document = {
    body: {dataset: {managementRole: 'ib'}},
    addEventListener() {},
    getElementById(id) {
      if (!nodes.has(id)) nodes.set(id, {addEventListener() {}, removeAttribute() {}, dataset: {}, style: {}});
      return nodes.get(id);
    }
  };
  const clients = [
    {id: 'approved', displayName: 'Akaun diluluskan', status: 'active'},
    {id: 'waiting', displayName: 'Akaun menunggu', status: 'pending'}
  ];
  const window = {location: {origin: 'https://example.invalid'}, ...(demo && {ZenCoreDemoLocation: {}})};
  const results = {
    '/auth/me': {user: {role: 'ib'}},
    '/api/ib/overview': {clients},
    '/api/ib/promotion': {promotion: {}}
  };
  const fetch = async url => ({ok: true, json: async () => results[url] || {}});
  vm.runInNewContext(fs.readFileSync(require.resolve('../management.js'), 'utf8'), {document, window, fetch});
  await new Promise(setImmediate);
  return document.getElementById('clientTable').innerHTML;
}

test('IB password shortcut is visible beneath the approved client name, before the scrollable columns', async () => {
  const markup = await clientRows();
  const rows = [...markup.matchAll(/<tr>\s*<td>([\s\S]*?)<\/td>/g)].map(match => match[1]);
  assert.equal(rows.length, 2, markup);
  assert.match(rows[0], /Akaun diluluskan/);
  assert.match(rows[0], /href="\/ib\/client\/approved#adminClientPasswordForm">Reset kata laluan/);
  assert.match(rows[1], /Reset tersedia selepas kelulusan Admin/);
  assert.doesNotMatch(rows[1], /#adminClientPasswordForm/);
  assert.doesNotMatch(await clientRows(true), /#adminClientPasswordForm/);
});

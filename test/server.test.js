// Needs no database. Run from the repo root (`npm test`), because server.js
// serves `public` relative to the working directory.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const express = require('express');
const { Client } = require('pg');

// Spy before loading the server, to see what loading it does.
const connect = test.mock.method(Client.prototype, 'connect', () => {});
const listen = test.mock.method(express.application, 'listen', () => {});
const { app, client } = require('../server');
const loadCalls = { connect: connect.mock.callCount(), listen: listen.mock.callCount() };

let server;
let base;
test.before(async () => {
  // Not app.listen: express() copied the mock onto app.
  server = http.createServer(app).listen(0);
  await once(server, 'listening');
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

test('loading server.js neither connects to Postgres nor listens', () => {
  assert.deepEqual(loadCalls, { connect: 0, listen: 0 });
});

test('GET / redirects to /Webpage.html', async () => {
  const res = await fetch(`${base}/`, { redirect: 'manual' });
  assert.equal(res.status, 302);
  assert.equal(res.headers.get('location'), '/Webpage.html');
});

const pages = {
  '/Webpage.html': 'Webpage.html',
  '/addproduct.html': 'AddProduct.html',
  '/cart.html': 'ShoppingCart.html',
  '/CreateAccount.html': 'LotsOfUserInfo.html',
  '/BuyerView.html': 'BuyerViewTable.html',
};
for (const [route, view] of Object.entries(pages)) {
  test(`GET ${route} serves views/${view}`, async () => {
    const res = await fetch(base + route);
    assert.equal(res.status, 200);
    const file = path.join(__dirname, '..', 'views', view);
    assert.equal(await res.text(), fs.readFileSync(file, 'utf8'));
  });
}

const assets = [
  '/javascripts/Webpage.js',
  '/stylesheets/webpage.css',
  '/css/bootstrap.min.css',
  '/jquery/jquery.min.js',
  '/axios/axios.min.js',
];
for (const asset of assets) {
  test(`GET ${asset} is served`, async () => {
    const res = await fetch(base + asset);
    assert.equal(res.status, 200);
    await res.arrayBuffer();
  });
}

// The client is never connected, so always stub client.query before calling a
// database route.
test('GET /get_buyers returns the rows as JSON', async (t) => {
  const rows = [{ buyer_id: 1, name: 'Test Buyer' }];
  t.mock.method(client, 'query', async () => ({ rows }));
  const res = await fetch(`${base}/get_buyers`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), rows);
});

test('GET /get_all_listings returns the whole result as JSON', async (t) => {
  const result = { rowCount: 1, rows: [{ listing_id: 1, name: 'Test Shoe' }] };
  t.mock.method(client, 'query', async () => result);
  const res = await fetch(`${base}/get_all_listings`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), result);
});

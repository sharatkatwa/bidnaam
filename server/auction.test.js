import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import mongoose from "mongoose";
import nodemailer from "nodemailer";
import { io } from "../client/node_modules/socket.io-client/build/esm/index.js";

test("live auction, reconnect, settlement, history and password reset", async t => {
  const db = "bidnaam_test_" + crypto.randomUUID().replaceAll("-", "");
  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/" + db;
  process.env.NODE_ENV = "test";
  process.env.SMTP_HOST = "test.invalid";
  process.env.SMTP_FROM = "test@example.com";
  process.env.JWT_ACCESS_SECRET = crypto.randomUUID();
  process.env.JWT_REFRESH_SECRET = crypto.randomUUID();
  let link;
  t.mock.method(nodemailer, "createTransport", () => ({
    sendMail: async mail => { link = mail.text.split("#").at(-1); },
  }));
  const { default: app } = await import("./src/app/app.js");
  const { default: Engine } = await import("./src/auction-engine/engine/auction.engine.js");
  const { initSocketServer } = await import("./src/sockets/socket.server.js");
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 3000 });
  const server = createServer(app);
  const engine = new Engine();
  const sockets = initSocketServer(server, engine);
  engine.emitter = sockets.emitter;
  app.set("engine", engine);
  app.set("io", sockets.io);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = "http://127.0.0.1:" + server.address().port;
  const socket = io(url, { autoConnect: false });
  t.after(async () => {
    socket.close();
    sockets.io.close();
    for (const room of engine.roomManager.getAllRooms()) room.timer.stop();
    if (mongoose.connection.name === db) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  async function api(path, body, token, expected = 200) {
    const res = await fetch(url + "/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(5000),
    });
    const json = await res.json();
    assert.equal(res.status, expected, path + " " + json.message);
    return json.data ?? json;
  }
  const seller = { email: "seller@example.com", password: crypto.randomUUID() };
  await api("auth/register", seller, null, 201);
  const { accessToken } = await api("auth/login", seller);
  const buyer = await api("auth/register", { ...seller, email: "buyer@example.com" }, null, 201);
  await api("dashboard", null, null, 401);
  const end = Date.now() + 15000;
  const { auction } = await api("auctions", {
    title: "Test auction", startPrice: 100, minimumIncrement: 5, endTime: new Date(end),
  }, accessToken, 201);
  const auctionId = auction._id;
  const details = "auctions/" + auctionId;
  socket.auth = { token: buyer.accessToken };
  socket.on("connect", () => socket.emit("join_room", { auctionId }));
  async function join() {
    const state = once(socket, "room_state", { signal: AbortSignal.timeout(5000) });
    socket.connect();
    return (await state)[0];
  }
  assert.equal((await join()).highestBid, 100);
  const bid = amount => socket.timeout(3000).emitWithAck("submit_bid", { auctionId, amount });
  assert.equal((await bid(20)).ok, false);
  const extension = once(socket, "time_extended", { signal: AbortSignal.timeout(5000) });
  assert.equal((await bid(110)).ok, true);
  assert.equal(Date.parse((await extension)[0].newEndTime), end + 30000);
  assert.equal(Date.parse((await api(details + "?view=1")).auction.endTime), end + 30000);
  socket.disconnect();
  assert.equal((await join()).bidCount, 1);
  assert.equal((await bid(150)).ok, false);
  const closed = once(socket, "auction_ended", { signal: AbortSignal.timeout(5000) });
  engine.roomManager.getRoom(auctionId).timer.restart(Date.now() + 100);
  assert.equal((await closed)[0].winner, buyer.user._id);
  const result = (await api(details)).auction;
  assert.equal(result.paymentStatus, "pending");
  assert.equal(result.replay[0].amount, 110);
  assert.equal((await api("profile", null, buyer.accessToken)).auctionsWon, 1);
  const stats = await api("dashboard", null, accessToken);
  assert.equal(stats.totalViews, 1);
  assert.equal(stats.auctions[0].bids, 1);
  assert.equal(stats.totalRevenue, 0);
  await api("auth/forgot-password", { email: seller.email });
  assert.equal(link.length, 64);
  const password = crypto.randomUUID();
  await api("auth/reset-password", { token: link, password });
  await api("auth/reset-password", { token: link, password }, null, 400);
  await api("profile", null, accessToken, 401);
  await api("auth/login", { email: seller.email, password });
});

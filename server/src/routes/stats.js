import { Router } from "express";
import Auction from "../models/auction.model.js";
import Bid from "../models/bid.model.js";
import { authenticate } from "../middlewares/auth.middleware.js";

const router = Router();

function listing(a) {
  return {
    id: a._id,
    title: a.title,
    currentBid: a.currentHighestBid?.amount ?? a.startPrice,
    status: a.status === "active" ? "live" : a.status,
    views: a.views ?? 0,
  };
}

router.get("/profile", authenticate, async (req, res) => {
  const id = req.user._id;
  const [mine, wins, totalBids, bids] = await Promise.all([
    Auction.find({ seller: id }).sort({ createdAt: -1 }).lean(),
    Auction.countDocuments({ winner: id }),
    Bid.countDocuments({ bidder: id }),
    Bid.find({ bidder: id }).sort({ createdAt: -1 }).limit(50)
      .populate("auction", "title currentHighestBid status winner").lean(),
  ]);
  res.json({
    auctionsCreated: mine.length, auctionsWon: wins, totalBids,
    myAuctions: mine.map(listing),
    bidHistory: bids.map(b => {
      const a = b.auction;
      const leading = b._id.equals(a?.currentHighestBid?.bidId);
      return {
        id: b._id, lotTitle: a?.title ?? "Removed auction", amount: b.amount,
        status: leading && id.equals(a.winner) ? "won" :
          leading && a.status === "active" ? "active" : "outbid",
      };
    }),
  });
});

router.get("/dashboard", authenticate, async (req, res) => {
  const mine = await Auction.find({ seller: req.user._id }).sort({ createdAt: -1 }).lean();
  const filter = { auction: { $in: mine.map(a => a._id) } };
  const [summary] = await Bid.aggregate([
    { $match: filter },
    { $facet: {
      totals: [{ $group: { _id: "$auction", n: { $sum: 1 } } }],
      week: [
        { $match: { $expr: { $gte: ["$createdAt", { $dateTrunc: {
          date: "$$NOW", unit: "week", startOfWeek: "Monday", timezone: "Asia/Kolkata",
        } }] } } },
        { $group: { _id: { $isoDayOfWeek: { date: "$createdAt", timezone: "Asia/Kolkata" } }, n: { $sum: 1 } } },
      ],
    } },
  ]);
  const totals = new Map(summary.totals.map(t => [String(t._id), t.n]));
  const weeklyBids = Array(7).fill(0);
  for (const day of summary.week) weeklyBids[day._id - 1] = day.n;
  const auctions = mine.map(a => ({ ...listing(a), bids: totals.get(String(a._id)) ?? 0 }));
  res.json({
    auctions, weeklyBids, totalListings: mine.length,
    totalViews: auctions.reduce((n, a) => n + a.views, 0),
    avgBidsPerAuction: mine.length ? +(auctions.reduce((n, a) => n + a.bids, 0) / mine.length).toFixed(1) : 0,
    totalRevenue: mine.filter(a => ["paid", "successful"].includes(a.paymentStatus))
      .reduce((n, a) => n + a.currentHighestBid.amount, 0),
  });
});

export default router;

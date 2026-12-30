import { useState, useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getSocket } from "../../api/socket.js";
import { SOCKET_EVENTS as E } from "../data/socketEvents.js";
import { getAuctionById } from "../../features/auction-discovery/service/auctionService.js";
import { formatCurrency } from "../utils/formatTime.js";

export function useAuctionRoom(auctionId, spectator = false) {
  const token = useSelector(state => state.auth.token);
  const cache = useQueryClient();
  const viewed = useRef(null);
  const query = useQuery({
    queryKey: ["auction", auctionId],
    queryFn: async () => {
      const result = await getAuctionById(auctionId, viewed.current !== auctionId);
      viewed.current = auctionId;
      return result;
    },
    staleTime: 0,
    retry: false,
    refetchInterval: ({ state: { data } }) =>
      data?.status === "upcoming" || (data?.status === "live" && data.endTime <= Date.now()) ? 3000 : false,
  });
  const room = query.data;
  const live = room?.status === "live";
  const [now, setNow] = useState(Date.now);
  const [bidError, setBidError] = useState(null);
  const remaining = live ? Math.max(0, Math.ceil((room.endTime - now) / 1000)) : 0;

  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [live]);

  useEffect(() => {
    if (!live || remaining > 0) return;
    cache.invalidateQueries({ queryKey: ["auction", auctionId] });
  }, [live, remaining, cache, auctionId]);

  useEffect(() => {
    if (!live) return;
    const socket = getSocket();
    const key = ["auction", auctionId];
    const update = change => cache.setQueryData(key, old =>
      old?.status === "live" ? { ...old, ...change(old) } : old);
    const counts = p => ({ activeBidders: p.participantsCount ?? 0, spectators: p.spectatorsCount ?? 0 });
    const join = () => {
      setBidError(null);
      socket.emit(E.JOIN_ROOM, { auctionId, role: token && !spectator ? "participant" : "spectator" });
    };
    const sync = p => {
      if (p.auctionId !== auctionId) return;
      update(() => ({
        ...counts(p), currentBid: p.highestBid, bidCount: p.bidCount,
        currentBidder: p.highestBidderEmail?.split("@")[0] ?? "No bids yet",
        endTime: Date.now() + p.timeRemaining,
        timeline: p.timeline.map(t => ({ id: t._id, label: t.message })).slice(-8).reverse(),
      }));
    };
    const bid = p => {
      if (p.auctionId !== auctionId) return;
      const name = p.highestBidderEmail?.split("@")[0] ?? "Bidder";
      update(old => ({
        currentBid: p.highestBid, currentBidder: name, bidCount: old.bidCount + 1,
        timeline: [{ id: p.bid._id, label: name + " bid " + formatCurrency(p.highestBid) },
          ...(old.timeline ?? [])].slice(0, 8),
      }));
      cache.invalidateQueries({ queryKey: ["auctions"] });
    };
    const extend = p => {
      if (p.auctionId === auctionId) update(() => ({ endTime: Date.now() + p.remaining }));
    };
    const end = p => {
      if (p.auctionId !== auctionId) return;
      update(() => ({ status: "completed", winnerId: p.winner, paymentStatus: p.auction.paymentStatus }));
      cache.invalidateQueries({ queryKey: key });
      cache.invalidateQueries({ queryKey: ["auctions"] });
    };
    const presence = p => update(() => counts(p));
    const fail = p => {
      setBidError(p.error);
      cache.invalidateQueries({ queryKey: key });
    };
    const listeners = { connect: join, [E.ROOM_STATE]: sync, [E.BID_UPDATED]: bid,
      [E.TIME_EXTENDED]: extend, [E.AUCTION_ENDED]: end, [E.USER_JOINED]: presence,
      [E.USER_LEFT]: presence, [E.ERROR]: fail };
    for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler);
    if (socket.connected) join();
    else socket.connect();
    return () => {
      for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler);
      socket.disconnect();
    };
  }, [auctionId, live, token, spectator, cache]);

  async function placeBid(amount) {
    const socket = getSocket();
    if (!live || !remaining || !socket.connected || !token || spectator)
      return { ok: false, error: "Bidding unavailable. Check your connection and sign-in." };
    if (!Number.isFinite(amount) || amount <= 0 || amount < room.currentBid + (room.bidCount ? room.minimumIncrement : 0))
      return { ok: false, error: "Enter a valid bid meeting the minimum." };
    try {
      return await socket.timeout(8000).emitWithAck(E.SUBMIT_BID, { auctionId, amount });
    } catch {
      cache.invalidateQueries({ queryKey: ["auction", auctionId] });
      return { ok: false, error: "Bid unconfirmed. Check the current bid before retrying." };
    }
  }

  return {
    room, isLoading: query.isLoading, retry: query.refetch, remaining, bidError, placeBid,
    currentBid: room?.currentBid, currentBidder: room?.currentBidder,
    bidCount: room?.bidCount, heat: Math.min(100, (room?.bidCount ?? 0) * 15),
    timeline: room?.timeline ?? [],
  };
}

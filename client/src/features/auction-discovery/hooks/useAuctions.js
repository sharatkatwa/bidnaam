import { useQuery } from "@tanstack/react-query";
import { getAuctions } from "../service/auctionService.js";

export function useAuctions() {
  const query = useQuery({
    queryKey: ["auctions"],
    queryFn: getAuctions,
    retry: false,
    refetchInterval: 10000,
    staleTime: 0,
  });

  return {
    ...query,
    auctions: query.data ?? [],
  };
}

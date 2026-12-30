import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { createAuction } from "../service/auctionCreateService.js";

export function useCreateAuction() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createAuction,
    onSuccess: (auction) => {
      queryClient.invalidateQueries({ queryKey: ["auctions"] });
      navigate(`/auction/${auction._id}`);
    },
  });
}

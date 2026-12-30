import { useQuery } from "@tanstack/react-query";
import { getProfileStats } from "../service/profileService.js";
import { useSelector } from "react-redux";

export function useProfileStats() {
  const id = useSelector(state => state.auth.user?._id);
  const query = useQuery({
    queryKey: ["profile", id],
    staleTime: 0,
    queryFn: getProfileStats,
    retry: false,
  });

  return {
    ...query,
    profile: query.data,
  };
}

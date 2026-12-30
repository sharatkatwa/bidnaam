import { useQuery } from "@tanstack/react-query";
import { getDashboardStats } from "../service/dashboardService.js";
import { useSelector } from "react-redux";

export function useDashboardStats() {
  const id = useSelector(state => state.auth.user?._id);
  const query = useQuery({
    queryKey: ["dashboard", id],
    staleTime: 0,
    queryFn: getDashboardStats,
    retry: false,
  });

  return {
    ...query,
    dashboard: query.data,
  };
}

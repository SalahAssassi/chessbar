"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";

import { api, ApiError, auth } from "@/lib/api";
import type { Me } from "@/lib/types";

export const ME_KEY = ["me"] as const;

/** Utilisateur connecté, ou `null` si personne n'est connecté. */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async () => {
      try {
        return await api<Me>("accounts/me");
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) return null;
        throw error;
      }
    },
  });
}

export function useLogout() {
  const client = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: auth.logout,
    onSuccess: () => {
      client.clear();
      client.setQueryData(ME_KEY, null);
      router.push("/");
      router.refresh();
    },
  });
}

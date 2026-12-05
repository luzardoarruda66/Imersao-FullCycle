"use client";

import { useRouter } from "next/navigation";
import useSWR from "swr";
import { UNREAD_NOTIFICATIONS_URL, type UnreadNotifications } from "@/lib/notifications";
import { fetchJson, SessionEndedError } from "./fetch-json";

/**
 * As não lidas, no total e por aba: lidas do BFF e depois atualizadas pelos eventos (`useNotificationEvents`). Enquanto
 * não chegam, ou se a leitura falha, nenhum selo aparece.
 */
export function useUnreadNotifications(): UnreadNotifications | undefined {
  const router = useRouter();
  const { data } = useSWR<UnreadNotifications>(UNREAD_NOTIFICATIONS_URL, fetchJson, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    onError: (failure) => {
      if (failure instanceof SessionEndedError) router.refresh();
    },
  });
  return data;
}

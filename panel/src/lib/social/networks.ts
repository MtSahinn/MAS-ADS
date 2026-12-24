import type { Network, PostKind } from "@/lib/db/schema";
export const NETWORKS: Network[] = ["instagram", "facebook"];
export const NETWORK_LABEL: Record<Network, string> = { instagram: "Instagram", facebook: "Facebook" };
export const OPEN_LABEL: Record<Network, string> = { instagram: "Instagram'da aç", facebook: "Facebook'ta aç" };
export const KIND_LABEL: Record<PostKind, string> = { image: "Fotoğraf", video: "Video", carousel: "Kaydırmalı", text: "Yazı" };

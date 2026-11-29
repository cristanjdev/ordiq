import type { Metadata } from "next";
import { RoomsWorkspace } from "@/features/rooms/rooms-workspace";

export const metadata: Metadata = { title: "Facilities" };

export default function FacilitiesPage() {
  return <RoomsWorkspace />;
}

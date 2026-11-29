import { redirect } from "next/navigation";

/** Rooms & Laboratories is now Facilities; old links still work. */
export default function RoomsPage() {
  redirect("/facilities");
}

import { redirect } from "next/navigation";

/** Cancelled is now a tab on Members; this keeps old links and bookmarks working. */
export default function GymCancelledPage() {
  redirect("/gym?tab=cancelled");
}

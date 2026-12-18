import { redirect } from "next/navigation";

/** Archive is now the Block history tab on Members; this keeps old links and bookmarks working. */
export default function GymArchivePage() {
  redirect("/gym?tab=history");
}

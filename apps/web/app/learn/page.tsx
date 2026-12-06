/** /learn (PRD M4): Learn mode starts at the dashboard — sign in as a guest and get demo money, nothing to install. */
import { redirect } from "next/navigation";

export default function LearnPage() {
  redirect("/dashboard");
}

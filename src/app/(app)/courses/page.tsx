import { redirect } from "next/navigation";

export default function CoursesIndexPage() {
  redirect("/learn?tab=course");
}

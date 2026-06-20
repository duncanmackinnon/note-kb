import { LectureWorkspace } from "@/components/lecture-workspace";
import { demoWorkspace } from "@/lib/demo-data";

export default function Home() {
  return <LectureWorkspace data={demoWorkspace} />;
}

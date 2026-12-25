import { getGuide } from "./guide";
import { LoopStudio } from "./loop-studio";
export const metadata = { title: "Loops · Outbound Studio" };
export default function Preview() {
  return <LoopStudio guide={getGuide()} />;
}

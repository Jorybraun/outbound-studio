import "@xyflow/react/dist/style.css";
import "./studio.css";
export const metadata = {
  title: "Outbound Studio",
  description: "Step through local workflows and review drafts.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}

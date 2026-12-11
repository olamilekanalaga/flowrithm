import { Header } from "@/components/workspace";
import { ActionLink, Card, PageTitle } from "@/components/ui";

export default function NotFound() {
  return <><Header /><main className="site-container"><PageTitle title="Workspace not found" />
    <Card><ActionLink href="/">Return to demo workspaces</ActionLink></Card>
  </main></>;
}

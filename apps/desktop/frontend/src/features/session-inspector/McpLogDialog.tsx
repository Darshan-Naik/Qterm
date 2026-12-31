import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { McpLog } from "./McpLog";
import { closeMcpLog, useMcpLogTarget } from "./mcpLogTarget";

/** A tool server's connection log. Mounted once; opened with openMcpLog. */
export function McpLogDialog() {
  const target = useMcpLogTarget();
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && closeMcpLog()}>
      <DialogContent size="lg" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>{target?.label} connection log</DialogTitle>
        </DialogHeader>
        <DialogBody>
          {target ? <McpLog key={target.server} target={target} /> : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}

import { useState } from "react";
import { toast } from "sonner";
import { PluginAutoUpdateRows } from "@/features/plugin-updates";
import { ProviderUpdatesSection } from "@/features/provider-updates";
import { SettingsGroup } from "@/features/settings/ui/SettingsGroup";
import { errorMessage } from "@/lib/errorMessage";
import { CheckForAppUpdate, StartAppUpdateDownload } from "../../../wailsjs/go/main/App";
import { installAppUpdate } from "./appUpdate";
import { AppUpdateCard } from "./AppUpdateCard";
import { useAppUpdate } from "./appUpdateStore";
import { IdleInstallRow } from "./IdleInstallRow";
import { ReleaseChannelRow } from "./ReleaseChannelRow";
import { UpdatesToolbar } from "./UpdatesToolbar";

export function UpdatesPage() {
  const update = useAppUpdate();
  const [checkError, setCheckError] = useState("");
  const [installing, setInstalling] = useState(false);

  const check = async () => {
    setCheckError("");
    try {
      const answer = await CheckForAppUpdate();
      if (answer.status === "error") setCheckError(answer.message || "Couldn't check for updates.");
    } catch (e) {
      setCheckError(errorMessage(e, "Couldn't check for updates."));
    }
  };

  const install = async () => {
    setInstalling(true);
    const problem = await installAppUpdate();
    if (problem === null) return;
    setInstalling(false);
    if (problem) toast.error("Couldn't install the update", { description: problem });
  };

  return (
    <>
      <UpdatesToolbar onCheckApp={check} onInstallApp={install} />
      <SettingsGroup title="Qterm">
        <AppUpdateCard
          update={update}
          checkError={checkError}
          installing={installing}
          onCheck={() => void check()}
          onDownload={() => void StartAppUpdateDownload()}
          onInstall={() => void install()}
        />
        <ReleaseChannelRow onChanged={() => void check()} />
        <IdleInstallRow />
      </SettingsGroup>

      <ProviderUpdatesSection />
      <PluginAutoUpdateRows />
    </>
  );
}

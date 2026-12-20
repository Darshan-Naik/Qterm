/** Re-exported adapter helpers backed by the central provider registry. */
export {
  adapterDisplayLabel as adapterLabel,
  filterInstalledAdapters as installedAdapters,
  filterChatAdapters as chatAdapters,
  type AgentAdapterOption as AgentCLIOption,
} from "@/lib/providers";

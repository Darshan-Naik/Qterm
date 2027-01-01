export type PluginUpdate = { ref: string; latestVersion: string; updateAvailable: boolean };

export type PluginAutoUpdateSettings = { refreshMarketplaces: boolean; updatePlugins: boolean };

export type PluginsAutoUpdated = { adapterId: string; displayName: string; plugins: string[] };

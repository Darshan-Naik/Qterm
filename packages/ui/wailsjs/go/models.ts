export namespace appmode {
	
	export class AboutInfo {
	    title: string;
	    description: string;
	    version: string;
	    author: string;
	
	    static createFrom(source: any = {}) {
	        return new AboutInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.description = source["description"];
	        this.version = source["version"];
	        this.author = source["author"];
	    }
	}

}

export namespace config {

	export class BotMeta {
	    id: string;
	    name: string;
	    purpose: string;
	    soul: string;
	    adapterId: string;
	    icon?: string;
	    color: string;
	    sessionId: string;
	    showBubble?: boolean;
	    createdAt?: any;

	    static createFrom(source: any = {}) {
	        return new BotMeta(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.purpose = source["purpose"];
	        this.soul = source["soul"];
	        this.adapterId = source["adapterId"];
	        this.icon = source["icon"];
	        this.color = source["color"];
	        this.sessionId = source["sessionId"];
	        this.showBubble = source["showBubble"];
	        this.createdAt = source["createdAt"];
	    }
	}

	export class BotJobMeta {
	    id: string;
	    botId: string;
	    title: string;
	    brief: string;
	    projectId: string;
	    sessionId?: string;
	    status: string;
	    question?: string;
	    result?: string;
	    createdAt?: any;

	    static createFrom(source: any = {}) {
	        return new BotJobMeta(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.botId = source["botId"];
	        this.title = source["title"];
	        this.brief = source["brief"];
	        this.projectId = source["projectId"];
	        this.sessionId = source["sessionId"];
	        this.status = source["status"];
	        this.question = source["question"];
	        this.result = source["result"];
	        this.createdAt = source["createdAt"];
	    }
	}
	
	export class SplitNode {
	    type: string;
	    id?: string;
	    sessionId?: string;
	    direction?: string;
	    size?: number;
	    children?: SplitNode[];
	
	    static createFrom(source: any = {}) {
	        return new SplitNode(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.type = source["type"];
	        this.id = source["id"];
	        this.sessionId = source["sessionId"];
	        this.direction = source["direction"];
	        this.size = source["size"];
	        this.children = this.convertValues(source["children"], SplitNode);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SessionMeta {
	    id: string;
	    name: string;
	    projectId: string;
	    cwd: string;
	    pinned: boolean;
	    // Go type: time
	    createdAt?: any;
	    nameLocked?: boolean;
	    autoTitled?: boolean;
	    agentCli?: string;
	    agentSessionId?: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.projectId = source["projectId"];
	        this.cwd = source["cwd"];
	        this.pinned = source["pinned"];
	        this.createdAt = this.convertValues(source["createdAt"], null);
	        this.nameLocked = source["nameLocked"];
	        this.autoTitled = source["autoTitled"];
	        this.agentCli = source["agentCli"];
	        this.agentSessionId = source["agentSessionId"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class ProjectMeta {
	    id: string;
	    name: string;
	    path: string;
	    // Go type: time
	    addedAt?: any;
	    worktreeSetup?: string;
	    worktreeCleanup?: string;
	    worktreeShared?: string;
	
	    static createFrom(source: any = {}) {
	        return new ProjectMeta(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.path = source["path"];
	        this.addedAt = this.convertValues(source["addedAt"], null);
	        this.worktreeSetup = source["worktreeSetup"];
	        this.worktreeCleanup = source["worktreeCleanup"];
	        this.worktreeShared = source["worktreeShared"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class AppConfig {
	    projects: ProjectMeta[];
	    sessions: SessionMeta[];
	    layouts: Record<string, SplitNode>;
	    activeScope: string;
	    theme: string;
	    shell: string;
	    fontSize: number;
	    defaultIDE?: string;
	    sidebarOpen?: boolean;
	    sidebarWidth?: number;
	    uiZoom?: number;
	    collapsedProjects?: Record<string, boolean>;
	    sidebarFooter: string[];
	    agentCLIs?: Record<string, string>;
	    keybindings?: Record<string, Array<KeyChord>>;
	    snippets?: Snippet[];
	    skippedAppUpdate?: string;
	    setupComplete?: boolean;
	    notifyAgent?: boolean;
	    notifyCommand?: boolean;
	    notifyCommandMinSec?: number;
	    globalHotkey?: KeyChord;
	
	    static createFrom(source: any = {}) {
	        return new AppConfig(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.projects = this.convertValues(source["projects"], ProjectMeta);
	        this.sessions = this.convertValues(source["sessions"], SessionMeta);
	        this.layouts = this.convertValues(source["layouts"], SplitNode, true);
	        this.activeScope = source["activeScope"];
	        this.theme = source["theme"];
	        this.shell = source["shell"];
	        this.fontSize = source["fontSize"];
	        this.defaultIDE = source["defaultIDE"];
	        this.sidebarOpen = source["sidebarOpen"];
	        this.sidebarWidth = source["sidebarWidth"];
	        this.uiZoom = source["uiZoom"];
	        this.collapsedProjects = source["collapsedProjects"];
	        this.sidebarFooter = source["sidebarFooter"];
	        this.agentCLIs = source["agentCLIs"];
	        this.keybindings = this.convertValues(source["keybindings"], Array<KeyChord>, true);
	        this.snippets = this.convertValues(source["snippets"], Snippet);
	        this.skippedAppUpdate = source["skippedAppUpdate"];
	        this.setupComplete = source["setupComplete"];
	        this.notifyAgent = source["notifyAgent"];
	        this.notifyCommand = source["notifyCommand"];
	        this.notifyCommandMinSec = source["notifyCommandMinSec"];
	        this.globalHotkey = this.convertValues(source["globalHotkey"], KeyChord);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class Snippet {
	    id: string;
	    name: string;
	    body: string;
	    keyword?: string;
	    chord?: KeyChord;
	    send?: boolean;

	    static createFrom(source: any = {}) {
	        return new Snippet(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.body = source["body"];
	        this.keyword = source["keyword"];
	        this.chord = this.convertValues(source["chord"], KeyChord);
	        this.send = source["send"];
	    }

		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class KeyChord {
	    key: string;
	    codes?: string[];
	    metaOrCtrl?: boolean;
	    ctrlOnly?: boolean;
	    shift?: boolean;
	    alt?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new KeyChord(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.key = source["key"];
	        this.codes = source["codes"];
	        this.metaOrCtrl = source["metaOrCtrl"];
	        this.ctrlOnly = source["ctrlOnly"];
	        this.shift = source["shift"];
	        this.alt = source["alt"];
	    }
	}
	
	
	
	export class UIPrefs {
	    sidebarOpen: boolean;
	    sidebarWidth: number;
	    uiZoom: number;
	    collapsedProjects: Record<string, boolean>;
	    sidebarFooter: string[];
	
	    static createFrom(source: any = {}) {
	        return new UIPrefs(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sidebarOpen = source["sidebarOpen"];
	        this.sidebarWidth = source["sidebarWidth"];
	        this.uiZoom = source["uiZoom"];
	        this.collapsedProjects = source["collapsedProjects"];
	        this.sidebarFooter = source["sidebarFooter"];
	    }
	}

}

export namespace core {
	
	export class CLIInfo {
	    id: string;
	    name: string;
	    available: boolean;
	    path: string;
	    installed: boolean;
	    version?: string;
	    expectedVersion?: string;
	    outdated?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new CLIInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.available = source["available"];
	        this.path = source["path"];
	        this.installed = source["installed"];
	        this.version = source["version"];
	        this.expectedVersion = source["expectedVersion"];
	        this.outdated = source["outdated"];
	    }
	}
	export class InstallResult {
	    cli: string;
	    installed: boolean;
	    message: string;
	
	    static createFrom(source: any = {}) {
	        return new InstallResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.cli = source["cli"];
	        this.installed = source["installed"];
	        this.message = source["message"];
	    }
	}
	export class Session {
	    id: string;
	    cli: string;
	    cliName: string;
	    title: string;
	    cwd?: string;
	    preview?: string;
	    updatedAt: number;
	    match?: string;
	
	    static createFrom(source: any = {}) {
	        return new Session(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.cli = source["cli"];
	        this.cliName = source["cliName"];
	        this.title = source["title"];
	        this.cwd = source["cwd"];
	        this.preview = source["preview"];
	        this.updatedAt = source["updatedAt"];
	        this.match = source["match"];
	    }
	}
	export class ToolPart {
	    name: string;
	    description?: string;
	
	    static createFrom(source: any = {}) {
	        return new ToolPart(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.description = source["description"];
	    }
	}
	export class ToolItem {
	    id: string;
	    name: string;
	    kind: string;
	    version?: string;
	    source?: string;
	    description?: string;
	    enabled: boolean;
	    scope?: string;
	    system?: boolean;
	    available?: boolean;
	    installCount?: number;
	    managedBy?: string;
	    skills?: ToolPart[];
	    hooks?: ToolPart[];
	    agents?: ToolPart[];
	    mcpServers?: ToolPart[];
	
	    static createFrom(source: any = {}) {
	        return new ToolItem(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.version = source["version"];
	        this.source = source["source"];
	        this.description = source["description"];
	        this.enabled = source["enabled"];
	        this.scope = source["scope"];
	        this.system = source["system"];
	        this.available = source["available"];
	        this.installCount = source["installCount"];
	        this.managedBy = source["managedBy"];
	        this.skills = this.convertValues(source["skills"], ToolPart);
	        this.hooks = this.convertValues(source["hooks"], ToolPart);
	        this.agents = this.convertValues(source["agents"], ToolPart);
	        this.mcpServers = this.convertValues(source["mcpServers"], ToolPart);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	
	export class ToolsCaps {
	    list: boolean;
	    install: boolean;
	    uninstall: boolean;
	    enable: boolean;
	    update: boolean;
	    browse: boolean;
	    kinds: string[];
	    installPlaceholder?: string;
	    hint?: string;
	
	    static createFrom(source: any = {}) {
	        return new ToolsCaps(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.list = source["list"];
	        this.install = source["install"];
	        this.uninstall = source["uninstall"];
	        this.enable = source["enable"];
	        this.update = source["update"];
	        this.browse = source["browse"];
	        this.kinds = source["kinds"];
	        this.installPlaceholder = source["installPlaceholder"];
	        this.hint = source["hint"];
	    }
	}

}

export namespace git {
	
	export class Branch {
	    name: string;
	    current: boolean;
	    date: number;
	
	    static createFrom(source: any = {}) {
	        return new Branch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.current = source["current"];
	        this.date = source["date"];
	    }
	}
	export class BranchSet {
	    local: string[];
	    remote: string[];
	    current: string;

	    static createFrom(source: any = {}) {
	        return new BranchSet(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.local = source["local"] || [];
	        this.remote = source["remote"] || [];
	        this.current = source["current"] || "";
	    }
	}
	export class WorktreeSuggest {
	    path: string;
	    branch: string;
	    baseBranch: string;
	    unavailableBranches: string[];

	    static createFrom(source: any = {}) {
	        return new WorktreeSuggest(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"] || "";
	        this.branch = source["branch"] || "";
	        this.baseBranch = source["baseBranch"] || "";
	        this.unavailableBranches = source["unavailableBranches"] || [];
	    }
	}
	export class WorktreeAddOptions {
	    path: string;
	    newBranch: string;
	    commitish: string;
	    detach: boolean;
	    force: boolean;
	    shared: string;
	    setupScript: string;

	    static createFrom(source: any = {}) {
	        return new WorktreeAddOptions(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"] || "";
	        this.newBranch = source["newBranch"] || "";
	        this.commitish = source["commitish"] || "";
	        this.detach = !!source["detach"];
	        this.force = !!source["force"];
	        this.shared = source["shared"] || "";
	        this.setupScript = source["setupScript"] || "";
	    }
	}
	export class File {
	    path: string;
	    code: string;
	    staged: boolean;
	    unstaged: boolean;
	
	    static createFrom(source: any = {}) {
	        return new File(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.code = source["code"];
	        this.staged = source["staged"];
	        this.unstaged = source["unstaged"];
	    }
	}
	export class Result {
	    ok: boolean;
	    stdout: string;
	    stderr: string;
	    cmd: string;
	
	    static createFrom(source: any = {}) {
	        return new Result(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.stdout = source["stdout"];
	        this.stderr = source["stderr"];
	        this.cmd = source["cmd"];
	    }
	}
	export class Snapshot {
	    path: string;
	    isRepo: boolean;
	    branch: string;
	    dirty: boolean;
	    ahead: number;
	    behind: number;
	    upstream: string;
	    inProgress: string;
	    stashCount: number;
	    files: File[];
	
	    static createFrom(source: any = {}) {
	        return new Snapshot(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.isRepo = source["isRepo"];
	        this.branch = source["branch"];
	        this.dirty = source["dirty"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	        this.upstream = source["upstream"];
	        this.inProgress = source["inProgress"];
	        this.stashCount = source["stashCount"];
	        this.files = this.convertValues(source["files"], File);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class StashEntry {
	    ref: string;
	    message: string;
	    age: string;
	
	    static createFrom(source: any = {}) {
	        return new StashEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ref = source["ref"];
	        this.message = source["message"];
	        this.age = source["age"];
	    }
	}
	export class Status {
	    path: string;
	    isRepo: boolean;
	    branch: string;
	    dirty: boolean;
	    ahead: number;
	    behind: number;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.isRepo = source["isRepo"];
	        this.branch = source["branch"];
	        this.dirty = source["dirty"];
	        this.ahead = source["ahead"];
	        this.behind = source["behind"];
	    }
	}
	export class Worktree {
	    path: string;
	    branch: string;
	    bare: boolean;
	    locked: boolean;
	    main: boolean;
	
	    static createFrom(source: any = {}) {
	        return new Worktree(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.branch = source["branch"];
	        this.bare = source["bare"];
	        this.locked = source["locked"];
	        this.main = source["main"];
	    }
	}
	export class WorktreeAddResult {
	    ok: boolean;
	    path: string;
	    branch: string;
	    stdout: string;
	    stderr: string;
	    cmd: string;
	    copied?: string[];
	    linked?: string[];
	    setupCommand?: string;
	
	    static createFrom(source: any = {}) {
	        return new WorktreeAddResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.path = source["path"];
	        this.branch = source["branch"] || "";
	        this.stdout = source["stdout"];
	        this.stderr = source["stderr"];
	        this.cmd = source["cmd"];
	        this.copied = source["copied"];
	        this.linked = source["linked"];
	        this.setupCommand = source["setupCommand"];
	    }
	}

}

export namespace pullrequest {

	export class Summary {
	    number: number;
	    title: string;
	    url: string;
	    state: string;
	    checks: string;
	    headRefName: string;
	    baseRefName: string;

	    static createFrom(source: any = {}) {
	        return new Summary(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.number = source["number"] || 0;
	        this.title = source["title"] || "";
	        this.url = source["url"] || "";
	        this.state = source["state"] || "";
	        this.checks = source["checks"] || "none";
	        this.headRefName = source["headRefName"] || "";
	        this.baseRefName = source["baseRefName"] || "";
	    }
	}

	export class Lookup {
	    available: boolean;
	    pr?: Summary;

	    static createFrom(source: any = {}) {
	        return new Lookup(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = !!source["available"];
	        this.pr = source["pr"] ? Summary.createFrom(source["pr"]) : undefined;
	    }
	}

	export class ListItem {
	    number: number;
	    title: string;
	    url: string;
	    state: string;
	    checks: string;
	    headRefName: string;
	    baseRefName: string;
	    author: string;
	    updatedAt: string;

	    static createFrom(source: any = {}) {
	        return new ListItem(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.number = source["number"] || 0;
	        this.title = source["title"] || "";
	        this.url = source["url"] || "";
	        this.state = source["state"] || "";
	        this.checks = source["checks"] || "none";
	        this.headRefName = source["headRefName"] || "";
	        this.baseRefName = source["baseRefName"] || "";
	        this.author = source["author"] || "";
	        this.updatedAt = source["updatedAt"] || "";
	    }
	}

	export class List {
	    available: boolean;
	    prs: ListItem[];
	    more: boolean;

	    static createFrom(source: any = {}) {
	        return new List(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = !!source["available"];
	        this.prs = Array.isArray(source["prs"]) ? source["prs"].map((p: any) => ListItem.createFrom(p)) : [];
	        this.more = !!source["more"];
	    }
	}

	export class ActionResult {
	    ok: boolean;
	    error?: string;
	    url?: string;

	    static createFrom(source: any = {}) {
	        return new ActionResult(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = !!source["ok"];
	        this.error = source["error"];
	        this.url = source["url"];
	    }
	}

	export class CreateOptions {
	    title: string;
	    body: string;
	    base: string;
	    draft: boolean;

	    static createFrom(source: any = {}) {
	        return new CreateOptions(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"] || "";
	        this.body = source["body"] || "";
	        this.base = source["base"] || "";
	        this.draft = !!source["draft"];
	    }
	}

	export class DetailResult {
	    ok: boolean;
	    pr?: any;
	    error?: string;

	    static createFrom(source: any = {}) {
	        return new DetailResult(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = !!source["ok"];
	        this.pr = source["pr"];
	        this.error = source["error"];
	    }
	}
	export class ReviewScope {
	    kind: string;
	    base?: string;
	    hash?: string;
	
	    static createFrom(source: any = {}) {
	        return new ReviewScope(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.base = source["base"];
	        this.hash = source["hash"];
	    }
	}
	export class ReviewCommit {
	    hash: string;
	    subject: string;
	    author: string;
	    ts: number;
	
	    static createFrom(source: any = {}) {
	        return new ReviewCommit(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.hash = source["hash"];
	        this.subject = source["subject"];
	        this.author = source["author"];
	        this.ts = source["ts"];
	    }
	}
	export class ReviewDiff {
	    ok: boolean;
	    patch?: string;
	    fullContext?: boolean;
	    base: string | null;
	    head: string | null;
	    commits?: ReviewCommit[];
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new ReviewDiff(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.patch = source["patch"];
	        this.fullContext = source["fullContext"];
	        this.base = source["base"];
	        this.head = source["head"];
	        this.commits = this.convertValues(source["commits"], ReviewCommit);
	        this.error = source["error"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class FileVersions {
	    original: string | null;
	    modified: string | null;
	    language: string;
	
	    static createFrom(source: any = {}) {
	        return new FileVersions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.original = source["original"] ?? null;
	        this.modified = source["modified"] ?? null;
	        this.language = source["language"];
	    }
	}

}

export namespace fsx {
	
	export class DirEntry {
	    name: string;
	    path: string;
	    kind: string;
	    ignored?: boolean;
	
	    static createFrom(source: any = {}) {
	        return new DirEntry(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.path = source["path"];
	        this.kind = source["kind"];
	        this.ignored = source["ignored"];
	    }
	}
	export class FileRead {
	    path: string;
	    kind: string;
	    size?: number;
	    mtimeMs?: number;
	    content?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new FileRead(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.kind = source["kind"];
	        this.size = source["size"];
	        this.mtimeMs = source["mtimeMs"];
	        this.content = source["content"];
	        this.error = source["error"];
	    }
	}
	export class WriteResult {
	    ok: boolean;
	    size?: number;
	    mtimeMs?: number;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new WriteResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.size = source["size"];
	        this.mtimeMs = source["mtimeMs"];
	        this.error = source["error"];
	    }
	}
	export class MutateResult {
	    ok: boolean;
	    path?: string;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new MutateResult(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.path = source["path"];
	        this.error = source["error"];
	    }
	}
	export class SearchMatch {
	    path: string;
	    line: number;
	    column: number;
	    snippet: string;
	
	    static createFrom(source: any = {}) {
	        return new SearchMatch(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.path = source["path"];
	        this.line = source["line"];
	        this.column = source["column"];
	        this.snippet = source["snippet"];
	    }
	}
	export class SearchOptions {
	    caseSensitive: boolean;
	    wholeWord: boolean;
	    include: string[];
	    exclude: string[];
	
	    static createFrom(source: any = {}) {
	        return new SearchOptions(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.caseSensitive = source["caseSensitive"];
	        this.wholeWord = source["wholeWord"];
	        this.include = source["include"];
	        this.exclude = source["exclude"];
	    }
	}

}

export namespace symbols {
	
	export class Symbol {
	    name: string;
	    kind: string;
	    path: string;
	    line: number;
	    col: number;
	
	    static createFrom(source: any = {}) {
	        return new Symbol(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.kind = source["kind"];
	        this.path = source["path"];
	        this.line = source["line"];
	        this.col = source["col"];
	    }
	}

}

export namespace lsp {
	
	export class ServerStatus {
	    projectId: string;
	    languageId: string;
	    state: string;
	    detail?: string;
	
	    static createFrom(source: any = {}) {
	        return new ServerStatus(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.projectId = source["projectId"];
	        this.languageId = source["languageId"];
	        this.state = source["state"];
	        this.detail = source["detail"];
	    }
	}
	export class Response {
	    ok: boolean;
	    result?: any;
	    error?: string;
	
	    static createFrom(source: any = {}) {
	        return new Response(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.ok = source["ok"];
	        this.result = source["result"];
	        this.error = source["error"];
	    }
	}

}

export namespace update {
	
	export class Applied {
	    from: string;
	    to: string;
	
	    static createFrom(source: any = {}) {
	        return new Applied(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.from = source["from"];
	        this.to = source["to"];
	    }
	}

	export class Status {
	    available: boolean;
	    currentVersion: string;
	    latestVersion: string;
	    downloadUrl: string;
	    releaseUrl: string;
	    releaseNotes: string;
	    skipped: boolean;
	    state: string;
	    bytes: number;
	    total: number;
	    error: string;
	
	    static createFrom(source: any = {}) {
	        return new Status(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.available = source["available"];
	        this.currentVersion = source["currentVersion"];
	        this.latestVersion = source["latestVersion"];
	        this.downloadUrl = source["downloadUrl"];
	        this.releaseUrl = source["releaseUrl"];
	        this.releaseNotes = source["releaseNotes"];
	        this.skipped = source["skipped"];
	        this.state = source["state"];
	        this.bytes = source["bytes"];
	        this.total = source["total"];
	        this.error = source["error"];
	    }
	}

}

export namespace main {
	
	export class IDEInfo {
	    id: string;
	    label: string;
	
	    static createFrom(source: any = {}) {
	        return new IDEInfo(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.label = source["label"];
	    }
	}
	export class BusyTerminal {
	    id: string;
	    name: string;
	    commands: string[];
	
	    static createFrom(source: any = {}) {
	        return new BusyTerminal(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.commands = source["commands"];
	    }
	}
	export class UpdateRisk {
	    sessionCount: number;
	    busy: BusyTerminal[];
	
	    static createFrom(source: any = {}) {
	        return new UpdateRisk(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionCount = source["sessionCount"];
	        this.busy = this.convertValues(source["busy"], BusyTerminal);
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}
	export class SessionDTO {
	    id: string;
	    name: string;
	    projectId: string;
	    cwd: string;
	    pinned: boolean;
	    // Go type: time
	    createdAt: any;
	    agentCli?: string;
	    kind?: string;
	    view?: string;
	    adapterId?: string;
	    parentSessionId?: string;
	    createdBy?: string;
	    botId?: string;
	
	    static createFrom(source: any = {}) {
	        return new SessionDTO(source);
	    }
	
	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.name = source["name"];
	        this.projectId = source["projectId"];
	        this.cwd = source["cwd"];
	        this.pinned = source["pinned"];
	        this.createdAt = this.convertValues(source["createdAt"], null);
	        this.agentCli = source["agentCli"];
	        this.kind = source["kind"];
	        this.view = source["view"];
	        this.adapterId = source["adapterId"];
	        this.parentSessionId = source["parentSessionId"];
	        this.createdBy = source["createdBy"];
	        this.botId = source["botId"];
	    }
	
		convertValues(a: any, classs: any, asMap: boolean = false): any {
		    if (!a) {
		        return a;
		    }
		    if (a.slice && a.map) {
		        return (a as any[]).map(elem => this.convertValues(elem, classs));
		    } else if ("object" === typeof a) {
		        if (asMap) {
		            for (const key of Object.keys(a)) {
		                a[key] = new classs(a[key]);
		            }
		            return a;
		        }
		        return new classs(a);
		    }
		    return a;
		}
	}

	export class OrchestratorMemberInput {
	    role: string;
	    name: string;
	    adapterId: string;

	    static createFrom(source: any = {}) {
	        return new OrchestratorMemberInput(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.role = source["role"];
	        this.name = source["name"];
	        this.adapterId = source["adapterId"];
	    }
	}

	export class CreateOrchestratorInput {
	    title: string;
	    projectId: string;
	    lead: OrchestratorMemberInput;
	    members: OrchestratorMemberInput[];

	    static createFrom(source: any = {}) {
	        return new CreateOrchestratorInput(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.title = source["title"];
	        this.projectId = source["projectId"];
	        this.lead = source["lead"] ? new OrchestratorMemberInput(source["lead"]) : source["lead"];
	        this.members = Array.isArray(source["members"])
	            ? source["members"].map((m: any) => new OrchestratorMemberInput(m))
	            : source["members"];
	    }
	}

	export class OrchestratorDTO {
	    id: string;
	    title: string;
	    projectId?: string;
	    leadSessionId?: string;
	    status: string;
	    members: any[];

	    static createFrom(source: any = {}) {
	        return new OrchestratorDTO(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.id = source["id"];
	        this.title = source["title"];
	        this.projectId = source["projectId"];
	        this.leadSessionId = source["leadSessionId"];
	        this.status = source["status"];
	        this.members = source["members"] || [];
	    }
	}

}

export namespace bots {
	export class Input {
	    name: string;
	    purpose: string;
	    soul: string;
	    adapterId?: string;
	    icon?: string;
	    color?: string;
	    showBubble?: boolean;

	    static createFrom(source: any = {}) {
	        return new Input(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.name = source["name"];
	        this.purpose = source["purpose"];
	        this.soul = source["soul"];
	        this.adapterId = source["adapterId"];
	        this.icon = source["icon"];
	        this.color = source["color"];
	        this.showBubble = source["showBubble"];
	    }
	}
}

export namespace chat {
	export class State {
	    sessionId: string;
	    items: any[];
	    working: boolean;
	    permissionMode?: string;
	    model?: string;
	    suggestion?: string;
	    error?: string;

	    static createFrom(source: any = {}) {
	        return new State(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.sessionId = source["sessionId"];
	        this.items = source["items"] || [];
	        this.working = source["working"];
	        this.permissionMode = source["permissionMode"];
	        this.model = source["model"];
	        this.suggestion = source["suggestion"];
	        this.error = source["error"];
	    }
	}
}

export namespace managed {
	export class Manager {
	    kind: string;
	    ownerSessionId?: string;
	    ownerName: string;
	    readOnly: boolean;

	    static createFrom(source: any = {}) {
	        return new Manager(source);
	    }

	    constructor(source: any = {}) {
	        if ('string' === typeof source) source = JSON.parse(source);
	        this.kind = source["kind"];
	        this.ownerSessionId = source["ownerSessionId"];
	        this.ownerName = source["ownerName"];
	        this.readOnly = source["readOnly"];
	    }
	}
}


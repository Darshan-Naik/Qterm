/**
 * How what is on another machine is named here (internal/machines/names.go
 * writes it): a path is "/@devbox/home/me/api", and a machine's own Home is
 * the project "home@devbox". Pure.
 */

export type MachineStatus = "off" | "connecting" | "installing" | "connected" | "unreachable" | "refused";

export type Machine = {
  id: string;
  name: string;
  address: string;
  status: MachineStatus;
  /** Why it isn't connected. */
  problem?: string;
  /** Set when that is because it doesn't know this Mac: how it can be let in. */
  signIn?: "password" | "key";
  /** Who it was asked for there, as user@host. */
  login?: string;
  os?: string;
  arch?: string;
  /** It isn't connected to by itself at launch. */
  manual?: boolean;
  /** The user keeps it out of the sidebar. What runs there goes on. */
  hidden?: boolean;
  version?: string;
  /** It runs another build of Qterm, and is too busy to be restarted on this one. */
  updateWaiting?: boolean;
  /** The app itself is what answers there. */
  app?: boolean;
  home?: string;
};

const ON_MACHINE = /^\/@([a-z0-9-]+)(?=\/|$)/;

/** The machine a path is on, "" for this computer. */
export function machineOfPath(path: string | undefined): string {
  return ON_MACHINE.exec(path ?? "")?.[1] ?? "";
}

/** A path as the machine itself writes it. */
export function pathOnMachine(path: string): string {
  return path.replace(ON_MACHINE, "") || "/";
}

/** A machine's own Home, as a project. */
export const homeOnMachine = (machineId: string): string => `home@${machineId}`;

/** Whether a project is one: it is no folder to rename, colour or remove. */
export function isMachineHome(projectId: string): boolean {
  return projectId.startsWith("home@");
}

/** One line on how things stand, for under its name. */
export function machineStatusLine(m: Pick<Machine, "status" | "problem" | "updateWaiting" | "app">): string {
  switch (m.status) {
    case "connected":
      if (m.app) return "Connected to the Qterm on it";
      return m.updateWaiting ? "Connected. Updates when its agents are done." : "Connected";
    case "connecting":
      return "Connecting…";
    case "installing":
      return "Setting up Qterm on it…";
    case "off":
      return "Not connected";
    default:
      return m.problem || "Can't connect";
  }
}

/** What kind of computer it is, in words; "" until it has said. */
export function machineSystem(m: Pick<Machine, "os" | "arch">): string {
  const system = { darwin: "macOS", linux: "Linux" }[m.os ?? ""] ?? m.os;
  const chip = m.os === "darwin" ? { arm64: "Apple silicon", amd64: "Intel" }[m.arch ?? ""] : { arm64: "ARM", amd64: "Intel or AMD" }[m.arch ?? ""];
  return system ? (chip ? `${system}, ${chip}` : system) : "";
}

export type MachineTone = "ok" | "busy" | "bad" | "off";

export function machineTone(status: MachineStatus): MachineTone {
  switch (status) {
    case "connected":
      return "ok";
    case "connecting":
    case "installing":
      return "busy";
    case "off":
      return "off";
    default:
      return "bad";
  }
}

/** What to say where something on a machine is shown, while the machine can't be reached. */
export function machineAway(m: Pick<Machine, "name" | "status" | "problem" | "signIn">): {
  busy: boolean;
  title: string;
  why: string;
  /** What the button that gets it back says; "" while that is under way. */
  action: string;
} {
  if (machineTone(m.status) === "busy") {
    const title = m.status === "installing" ? `Setting up Qterm on ${m.name}…` : `Connecting to ${m.name}…`;
    return { busy: true, title, why: "", action: "" };
  }
  if (m.status === "off") return { busy: false, title: `${m.name} isn't connected`, why: "", action: "Connect" };
  return { busy: false, title: `${m.name} is offline`, why: m.problem ?? "", action: m.signIn ? "Sign in" : "Try again" };
}

/** The projects, or their groups, the sidebar lists: not those of a machine kept out of it. */
export function listedPlaces<T extends { machine?: string }>(all: readonly T[], hidden: ReadonlySet<string>): readonly T[] {
  return hidden.size === 0 ? all : all.filter((x) => !x.machine || !hidden.has(x.machine));
}

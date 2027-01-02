# Qterm

**One app for your coding agents, wherever they run.**

Claude Code, Codex and dozens more, on macOS, Linux, Windows, or your other computers, with the subscriptions you already pay for. Free and open source.

[Install Qterm](https://qterm.in/#download) · [Latest release](https://github.com/Darshan-Naik/Qterm/releases/latest)

<p align="center">
  <img src="docs/images/hero.png" alt="Qterm with a shell and Claude side by side" width="920" />
</p>

<p align="center">
  <img src="docs/images/hero-input.png" alt="Qterm when an agent needs input" width="920" />
</p>

---

## What it does

- **Any agent.** More than 40 agent CLIs, installed from the app. Many have a chat view as well as a terminal.
- **Your other computers.** Run sessions on a Linux box or another Mac over your own SSH, with no server of ours in between.
- **Set up once.** MCP servers added and signed in to once for every agent that takes them. Several accounts side by side for Claude Code and Codex.
- **Parallel work.** A git worktree per task, cleanup by hand or by rule, teams of agents, bots and schedules.
- **Check the work.** Diff review with line notes, pull requests, a built-in browser, and replies from the MacBook notch.

---

## Get started

**macOS (Apple silicon) and Linux (`x86_64`, `arm64`):**

```sh
curl -fsSL https://qterm.in/install | bash
```

**Windows (`x64`, `ARM64`) in PowerShell:**

```powershell
irm https://qterm.in/install.ps1 | iex
```

Each script detects your platform and architecture, installs the latest Qterm, and opens it. On Linux, Qterm uses WebKit2GTK 4.1 (`libwebkit2gtk-4.1-0` on Debian/Ubuntu, `webkit2gtk4.1` on Fedora, `webkit2gtk-4.1` on Arch), and the installer prints the exact command for your distro if it is missing.

Create a terminal, or add a project folder and go. Newer versions download by themselves and install when you restart.

---

## Contributors

Qterm is built together with the community. ❤️

Thanks to everyone who has contributed code, ideas, fixes, documentation, testing, and feedback.

[View all contributors →](https://qterm.in/contributors)

## License

Qterm is licensed under the [MIT License](LICENSE).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for setup, coding guidelines, and pull request expectations.

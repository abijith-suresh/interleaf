FROM mcr.microsoft.com/devcontainers/base:2-trixie

# mise installs the tool versions pinned in the repository's mise.toml.
COPY --from=docker.io/jdxcode/mise:2026.12.7 /usr/local/bin/mise /usr/local/bin/mise

# Put those tools on PATH for terminals, tasks and editor extensions.
ENV PATH="/home/vscode/.local/share/mise/shims:$PATH"

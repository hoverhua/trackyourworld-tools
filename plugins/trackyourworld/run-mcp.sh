#!/bin/sh
set -eu

# The desktop host can have a shorter PATH than an interactive terminal.
runtime_dir=$(dirname "$0")/runtime
for node_bin in "$(command -v node || true)" /opt/homebrew/bin/node /usr/local/bin/node /usr/bin/node; do
    if [ -x "$node_bin" ] && "$node_bin" -e 'const [major,minor] = process.versions.node.split(".").map(Number); process.exit(major > 22 || (major === 22 && minor >= 12) ? 0 : 1)'; then
        exec "$node_bin" "$runtime_dir/mcp.cjs"
    fi
done

printf '%s\n' 'TrackYourWorld 插件需要 Node.js 22.12 或更高版本。请安装 Node.js 并重新启动 Codex。' >&2
exit 1
